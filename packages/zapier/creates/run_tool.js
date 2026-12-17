'use strict';

const { callTool, toRecord } = require('../lib/api');

const perform = async (z, bundle) => {
  const tool = String(bundle.inputData.tool).trim();
  let args = {};
  const raw = bundle.inputData.arguments;
  if (raw && String(raw).trim()) {
    try {
      args = JSON.parse(raw);
    } catch (e) {
      throw new z.errors.Error(`Arguments must be valid JSON: ${e.message}`, 'InvalidInput', 400);
    }
    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
      throw new z.errors.Error('Arguments must be a JSON object', 'InvalidInput', 400);
    }
  }
  const payload = await callTool(z, tool, args);
  return toRecord(payload, (payload && payload.meta && payload.meta.generatedAt) || tool);
};

module.exports = {
  key: 'run_tool',
  noun: 'Tool Run',
  display: {
    label: 'Run Any Tool',
    description: 'Runs any of the 125+ StalkChain research tools with JSON arguments.',
  },
  operation: {
    perform,
    inputFields: [
      {
        key: 'tool',
        label: 'Tool',
        required: true,
        dynamic: 'tool_list.id.name',
        helpText: 'Pick a tool. Schemas are listed at [data.stalkchain.com/docs](https://data.stalkchain.com/docs).',
      },
      {
        key: 'arguments',
        label: 'Arguments (JSON)',
        type: 'text',
        required: false,
        helpText: 'A JSON object, e.g. `{"chain":"solana","address":"DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"}`.',
      },
    ],
    sample: { id: '2026-12-17T06:40:43.366Z', data: {}, credits_charged: 250, credits_remaining: 100000 },
    outputFields: [
      { key: 'id', label: 'ID' },
      { key: 'credits_charged', label: 'Credits Charged', type: 'integer' },
      { key: 'credits_remaining', label: 'Credits Remaining', type: 'integer' },
    ],
  },
};
