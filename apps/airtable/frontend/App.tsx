import { globalConfig } from '@airtable/blocks/base';
import { FieldType, type Record as AirtableRecord, type RecordQueryResult, type Table, type View } from '@airtable/blocks/base/models';
import {
  useBase,
  useColorScheme,
  useGlobalConfig,
  useRecordQueryResult,
  useRecords,
  useSession,
  useSettingsButton,
} from '@airtable/blocks/base/ui';
import { useRef, useState } from 'react';
import { isWritableType, newFieldSpec, type WritableType } from './core/fields';
import { CONFIG_KEY, clearApiKey, looksLikeApiKey, readApiKey, safeLocalStorage, saveApiKey, type KeyScope } from './core/keyStore';
import { outputById, outputsFor, type InputKind } from './core/outputs';
import { buildPlan, estimate as estimatePlan, type Estimate, type Plan, type Target } from './core/plan';
import { runEnrichment, type Progress, type RunResult } from './core/runner';
import { StalkChainClient, StalkChainError } from './core/stalkchain';
import { EnrichView, NEW_FIELD, type Status } from './ui/EnrichView';
import { SettingsView } from './ui/SettingsView';
import { CSS } from './ui/styles';

const KEYS = {
  table: 'tableId',
  view: 'viewId',
  input: 'inputFieldId',
  kind: 'kind',
  mapping: 'mapping',
  overwrite: 'overwrite',
} as const;

const storage = safeLocalStorage();

// useRecords accepts null at runtime (it returns null), but its overloads do not take a nullable union.
const useRecordsOrNull = useRecords as (query: RecordQueryResult | null) => AirtableRecord[] | null;

function mask(key: string): string {
  return key.length <= 10 ? 'sc_****' : `${key.slice(0, 6)}...${key.slice(-4)}`;
}

function errorText(err: unknown): string {
  if (err instanceof StalkChainError) {
    const next = err.nextSteps[0] ? ` ${err.nextSteps[0]}` : '';
    return `${err.message}${next}`;
  }
  return err instanceof Error ? err.message : String(err);
}

/**
 * Setup is kept in globalConfig so the next person opening the extension finds it configured.
 * Read-only collaborators cannot write globalConfig, so their choices stay in component state.
 */
function useSetting<T>(key: string, fallback: T): [T, (v: T) => void] {
  useGlobalConfig();
  const [local, setLocal] = useState<{ v: T } | null>(null);
  const stored = globalConfig.get(key) as T | undefined;
  const value = local ? local.v : (stored ?? fallback);
  const set = (v: T) => {
    if (globalConfig.hasPermissionToSet(key, v as never)) {
      setLocal(null);
      void globalConfig.setAsync(key, v as never);
    } else {
      setLocal({ v });
    }
  };
  return [value, set];
}

export function App() {
  const base = useBase();
  // Re-render when the user's permission level changes.
  useSession();
  const { colorScheme } = useColorScheme();
  const dark = colorScheme === 'dark';
  useGlobalConfig();

  const [showSettings, setShowSettings] = useState(false);
  useSettingsButton(() => setShowSettings((s) => !s));

  const [tableId, setTableId] = useSetting<string | null>(KEYS.table, base.tables[0]?.id ?? null);
  const [viewId, setViewId] = useSetting<string | null>(KEYS.view, null);
  const [inputFieldId, setInputFieldId] = useSetting<string | null>(KEYS.input, null);
  const [kind, setKind] = useSetting<InputKind>(KEYS.kind, 'token');
  const [mapping, setMapping] = useSetting<Record<string, string>>(KEYS.mapping, {});
  const [overwrite, setOverwrite] = useSetting<boolean>(KEYS.overwrite, false);

  const table: Table | null = tableId ? base.getTableByIdIfExists(tableId) : null;
  const view: View | null = table && viewId ? table.getViewByIdIfExists(viewId) : null;
  const inputField = table && inputFieldId ? table.getFieldByIdIfExists(inputFieldId) : null;

  // Only the selected outputs of the current kind, pointing at fields that still exist.
  // Recomputed every render: the Table model mutates in place when fields are deleted.
  const activeMapping: Record<string, string> = {};
  for (const o of outputsFor(kind)) {
    const target = mapping[o.id];
    if (target === undefined) continue;
    activeMapping[o.id] = target === NEW_FIELD || table?.getFieldByIdIfExists(target) ? target : NEW_FIELD;
  }

  const targetFieldIds = Object.values(activeMapping).filter((id) => id !== NEW_FIELD);
  // Load only the input and target fields: the extension must not read more of the base than it needs.
  const query = useRecordQueryResult(view ?? table, {
    fields: [...(inputField ? [inputField.id] : []), ...targetFieldIds],
  });
  const records = useRecordsOrNull(query);

  const apiKey = readApiKey(globalConfig, storage, base.id);

  const [status, setStatus] = useState<Status>('idle');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [budget, setBudget] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const resetRun = () => {
    setStatus('idle');
    setPlan(null);
    setEstimate(null);
    setProgress(null);
    setResult(null);
    setError(null);
  };
  const changed =
    <A extends unknown[]>(fn: (...a: A) => void) =>
    (...a: A) => {
      fn(...a);
      resetRun();
    };

  let blocker: string | null = null;
  if (!apiKey) blocker = 'Add your StalkChain API key first.';
  else if (!table) blocker = 'Pick a table.';
  else if (!inputField) blocker = 'Pick the field that holds the addresses.';
  else if (!table.hasPermissionToUpdateRecords()) blocker = 'You do not have permission to edit records in this table.';
  else if (Object.values(activeMapping).includes(NEW_FIELD) && !table.hasPermissionToCreateField()) {
    blocker = 'Creating new fields needs creator permission. Map every output to an existing field instead.';
  }

  function currentTargets(): Target[] | null {
    if (!table) return null;
    const targets: Target[] = [];
    for (const [outputId, fieldId] of Object.entries(activeMapping)) {
      const output = outputById(outputId)!;
      if (fieldId === NEW_FIELD) {
        // Placeholder until the field is created at run time; planning treats it as empty.
        targets.push({ output, fieldId: `${NEW_FIELD}:${outputId}`, fieldType: newFieldSpec(output.valueType).type });
        continue;
      }
      const field = table.getFieldByIdIfExists(fieldId);
      if (!field || !isWritableType(field.type)) return null;
      targets.push({ output, fieldId: field.id, fieldType: field.type as WritableType });
    }
    return targets;
  }

  async function onEstimate() {
    if (!apiKey || !table || !inputField || !records) return;
    const targets = currentTargets();
    if (!targets) {
      setError('One of the target fields changed type. Pick the fields again.');
      return;
    }
    setStatus('estimating');
    setError(null);
    setResult(null);
    setProgress(null);
    const rows = records.map((r) => ({
      recordId: r.id,
      input: r.getCellValueAsString(inputField),
      existing: Object.fromEntries(targets.map((t) => [t.fieldId, t.fieldId.startsWith(NEW_FIELD) ? null : r.getCellValue(t.fieldId)])),
    }));
    const p = buildPlan(rows, targets, overwrite);
    try {
      const client = new StalkChainClient(apiKey.key);
      const e = await estimatePlan(p, (tool, params) => client.quote(tool, params));
      setPlan(p);
      setEstimate(e);
      setBudget(e.credits);
      setStatus('ready');
    } catch (err) {
      setError(errorText(err));
      setStatus('idle');
    }
  }

  async function onRun() {
    if (!apiKey || !table || !plan || !estimate) return;
    setStatus('running');
    setError(null);
    try {
      // Create any new fields first, then point the plan's placeholders at them.
      let targets = plan.targets;
      if (targets.some((t) => t.fieldId.startsWith(NEW_FIELD))) {
        const nextMapping = { ...mapping };
        targets = [];
        for (const t of plan.targets) {
          if (!t.fieldId.startsWith(NEW_FIELD)) {
            targets.push(t);
            continue;
          }
          const spec = newFieldSpec(t.output.valueType);
          const existing = table.getFieldByNameIfExists(t.output.fieldName);
          const field =
            existing && existing.type === spec.type
              ? existing
              : await table.createFieldAsync(
                  existing ? `${t.output.fieldName} (2)` : t.output.fieldName,
                  spec.type as FieldType,
                  spec.options as never,
                  'Filled by the StalkChain enrich extension',
                );
          nextMapping[t.output.id] = field.id;
          targets.push({ ...t, fieldId: field.id });
        }
        setMapping(nextMapping);
      }
      const runPlan: Plan = { ...plan, targets };
      const client = new StalkChainClient(apiKey.key);
      abort.current = new AbortController();
      const r = await runEnrichment({
        plan: runPlan,
        estimate,
        callTool: (tool, args, max) => client.call(tool, args, max),
        writer: table,
        maxCredits: budget,
        signal: abort.current.signal,
        onProgress: setProgress,
      });
      setResult(r);
    } catch (err) {
      setError(errorText(err));
    } finally {
      abort.current = null;
      setStatus('finished');
    }
  }

  async function onSaveKey(key: string, scope: KeyScope) {
    if (!looksLikeApiKey(key)) {
      setSettingsMessage({ kind: 'error', text: 'StalkChain keys start with sc_. Copy it from data.stalkchain.com/dashboard.' });
      return;
    }
    setSettingsBusy(true);
    setSettingsMessage(null);
    try {
      const me = await new StalkChainClient(key.trim()).me();
      await saveApiKey(globalConfig, storage, base.id, scope, key);
      setSettingsMessage({ kind: 'ok', text: `Key saved. Balance: ${me.credits.toLocaleString('en-US')} credits.` });
    } catch (err) {
      setSettingsMessage({ kind: 'error', text: errorText(err) });
    } finally {
      setSettingsBusy(false);
    }
  }

  async function onRemoveKey() {
    if (!apiKey) return;
    setSettingsBusy(true);
    try {
      await clearApiKey(globalConfig, storage, base.id, apiKey.scope);
      setSettingsMessage({ kind: 'ok', text: 'Key removed.' });
    } catch (err) {
      setSettingsMessage({ kind: 'error', text: errorText(err) });
    } finally {
      setSettingsBusy(false);
    }
  }

  return (
    <>
      <style>{CSS}</style>
      {showSettings ? (
        <SettingsView
          dark={dark}
          current={apiKey ? { scope: apiKey.scope, masked: mask(apiKey.key) } : null}
          canSaveToBase={globalConfig.hasPermissionToSet(CONFIG_KEY)}
          browserStorageAvailable={storage !== null}
          busy={settingsBusy}
          message={settingsMessage}
          onSave={onSaveKey}
          onRemove={onRemoveKey}
          onDone={() => {
            setShowSettings(false);
            setSettingsMessage(null);
          }}
        />
      ) : (
        <EnrichView
          dark={dark}
          tables={base.tables.map((t) => ({ id: t.id, name: t.name }))}
          tableId={table?.id ?? null}
          onTable={changed((id: string) => {
            setTableId(id);
            setViewId(null);
            setInputFieldId(null);
            setMapping({});
          })}
          views={table ? table.views.map((v) => ({ id: v.id, name: v.name })) : []}
          viewId={view?.id ?? null}
          onView={changed(setViewId)}
          fields={table ? table.fields.map((f) => ({ id: f.id, name: f.name, type: f.type })) : []}
          inputFieldId={inputField?.id ?? null}
          onInputField={changed(setInputFieldId)}
          kind={kind}
          onKind={changed(setKind)}
          mapping={activeMapping}
          onToggleOutput={changed((id: string, on: boolean) => {
            const next = { ...activeMapping };
            if (on) next[id] = NEW_FIELD;
            else delete next[id];
            setMapping(next);
          })}
          onMapOutput={changed((id: string, fieldId: string) => setMapping({ ...activeMapping, [id]: fieldId }))}
          overwrite={overwrite}
          onOverwrite={changed(setOverwrite)}
          hasKey={apiKey !== null}
          onOpenSettings={() => setShowSettings(true)}
          blocker={blocker}
          status={status}
          plan={plan}
          estimate={estimate}
          budget={budget}
          onBudget={setBudget}
          progress={progress}
          result={result}
          error={error}
          onEstimate={() => void onEstimate()}
          onRun={() => void onRun()}
          onCancel={() => abort.current?.abort()}
        />
      )}
    </>
  );
}
