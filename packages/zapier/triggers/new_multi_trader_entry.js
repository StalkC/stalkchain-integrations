'use strict';

const { callTool, compact } = require('../lib/api');

const perform = async (z, bundle) => {
  const input = bundle.inputData;
  const payload = await callTool(
    z,
    'stalkchain_fomo_multi_trader_entries',
    compact({
      windowMinutes: input.window_minutes ? Number(input.window_minutes) : 60,
      minTraders: input.min_traders ? Number(input.min_traders) : 3,
      side: input.side || 'buy',
      chain: input.chain,
      limit: 50,
    }),
  );
  const matches = (payload && payload.data && payload.data.matches) || [];
  // Zapier dedupes on id: one Zap run per token per chain, however many more traders pile in later.
  return matches
    .filter((m) => m && m.tokenAddress)
    .map((m) => ({
      id: `${m.chain || 'unknown'}:${m.tokenAddress}`,
      ...m,
      trader_handles: (m.traders || []).map((t) => t.handle).filter(Boolean).join(', '),
    }));
};

module.exports = {
  key: 'new_multi_trader_entry',
  noun: 'Multi-Trader Entry',
  display: {
    label: 'New Multi-Trader Entry',
    description: 'Triggers when several tracked traders enter the same token within a time window.',
  },
  operation: {
    type: 'polling',
    perform,
    inputFields: [
      {
        key: 'min_traders',
        label: 'Minimum Traders',
        type: 'integer',
        default: '3',
        helpText: 'How many distinct tracked traders must enter the token (2-50).',
      },
      {
        key: 'window_minutes',
        label: 'Window (Minutes)',
        type: 'integer',
        default: '60',
        helpText: 'Look-back window in minutes (1-1440).',
      },
      { key: 'side', label: 'Side', choices: { buy: 'Buy', sell: 'Sell' }, default: 'buy' },
      {
        key: 'chain',
        label: 'Chain',
        required: false,
        choices: {
          solana: 'Solana',
          robinhood: 'Robinhood Chain',
          base: 'Base',
          bsc: 'BNB Chain',
          eth: 'Ethereum',
          monad: 'Monad',
        },
        helpText: 'Leave empty for every chain.',
      },
    ],
    sample: {
      id: 'solana:2s9ycNwMgVCB4SWtXmTu14w1ospd88MVYZdHLVEHLdVC',
      token: 'SKYNET',
      tokenAddress: '2s9ycNwMgVCB4SWtXmTu14w1ospd88MVYZdHLVEHLdVC',
      chain: 'solana',
      distinctTraders: 2,
      firstEntryAt: '2026-12-17T06:27:00.000Z',
      lastEntryAt: '2026-12-17T06:28:45.000Z',
      traders: [
        { handle: 'iruletrenches', userId: '4b5d8c3d-419c-5734-8a9b-830f2c1b4d9d', usdValue: 25278.01, at: '2026-12-17T06:28:45.000Z' },
        { handle: 'BoflynnW', userId: 'c6412d79-981f-50b7-9625-956c2c773683', usdValue: 8022.93, at: '2026-12-17T06:27:00.000Z' },
      ],
      trader_handles: 'iruletrenches, BoflynnW',
    },
    outputFields: [
      { key: 'id', label: 'ID' },
      { key: 'token', label: 'Token Symbol' },
      { key: 'tokenAddress', label: 'Token Address' },
      { key: 'chain', label: 'Chain' },
      { key: 'distinctTraders', label: 'Distinct Traders', type: 'integer' },
      { key: 'firstEntryAt', label: 'First Entry At', type: 'datetime' },
      { key: 'lastEntryAt', label: 'Last Entry At', type: 'datetime' },
      { key: 'trader_handles', label: 'Trader Handles' },
    ],
  },
};
