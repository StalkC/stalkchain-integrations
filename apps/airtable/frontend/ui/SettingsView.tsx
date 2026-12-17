import { useState } from 'react';
import type { KeyScope } from '../core/keyStore';

export interface SettingsViewProps {
  dark?: boolean;
  current: { scope: KeyScope; masked: string } | null;
  canSaveToBase: boolean;
  browserStorageAvailable: boolean;
  busy: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
  onSave(key: string, scope: KeyScope): void;
  onRemove(): void;
  onDone(): void;
}

export function SettingsView(props: SettingsViewProps) {
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [scope, setScope] = useState<KeyScope>(props.canSaveToBase ? 'base' : 'browser');
  return (
    <div className={`sc${props.dark ? ' dark' : ''}`}>
      <div className="header">
        <h1>
          <span className="logo">S</span> StalkChain API key
        </h1>
        <button className="btn" onClick={props.onDone}>
          Done
        </button>
      </div>

      <p>
        The extension calls the StalkChain Data API with your own key. Lookups use credits from your StalkChain plan, and you see
        the estimate before every run. Create a key at{' '}
        <a href="https://data.stalkchain.com/dashboard" target="_blank" rel="noreferrer">
          data.stalkchain.com/dashboard
        </a>
        .
      </p>

      {props.current && (
        <div className="note">
          Using key <code>{props.current.masked}</code>, saved {props.current.scope === 'base' ? 'to this base' : 'in this browser only'}.{' '}
          <button className="btn" style={{ marginLeft: 6 }} disabled={props.busy} onClick={props.onRemove}>
            Remove
          </button>
        </div>
      )}

      <h2>{props.current ? 'Replace the key' : 'Add a key'}</h2>
      <label className="field">
        API key
        <input
          type={show ? 'text' : 'password'}
          placeholder="sc_..."
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <label className="row" style={{ marginTop: 6 }}>
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show key
      </label>

      <h2>Where to keep it</h2>
      <label className="choice">
        <input type="radio" name="scope" checked={scope === 'base'} disabled={!props.canSaveToBase} onChange={() => setScope('base')} />
        <span>
          <b>This base, shared.</b> Every collaborator who opens this extension uses this key and can read it. Only editors can save it.
        </span>
      </label>
      <label className="choice" style={{ marginTop: 6 }}>
        <input
          type="radio"
          name="scope"
          checked={scope === 'browser'}
          disabled={!props.browserStorageAvailable}
          onChange={() => setScope('browser')}
        />
        <span>
          <b>This browser only.</b> Private to you on this computer. Each collaborator adds their own key.
        </span>
      </label>

      {props.message && <div className={`note ${props.message.kind === 'error' ? 'error' : ''}`}>{props.message.text}</div>}

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn primary" disabled={props.busy || key.trim() === ''} onClick={() => props.onSave(key, scope)}>
          {props.busy ? 'Checking...' : 'Check and save'}
        </button>
      </div>
    </div>
  );
}
