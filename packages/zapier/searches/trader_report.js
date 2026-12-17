'use strict';

const { callTool, toRecord, compact } = require('../lib/api');

const perform = async (z, bundle) => {
  const trader = String(bundle.inputData.trader).trim().replace(/^@/, '');
  const body = compact({ trader, includeTheses: bundle.inputData.include_theses === true || bundle.inputData.include_theses === 'true' ? true : undefined });
  return [toRecord(await callTool(z, 'stalkchain_fomo_trader_report', body), trader)];
};

module.exports = {
  key: 'trader_report',
  noun: 'Trader',
  display: {
    label: 'Find Trader Report',
    description: "Finds a tracked trader's public track record: PnL, win rate, wallets, holdings and closed positions.",
  },
  operation: {
    perform,
    inputFields: [
      { key: 'trader', label: 'Trader', required: true, helpText: 'Trader handle (with or without @) or userId.' },
      {
        key: 'include_theses',
        label: 'Include Theses',
        type: 'boolean',
        required: false,
        default: 'false',
        helpText: "Add the trader's most-liked written theses (costs extra credits).",
      },
    ],
    sample: { id: 'unipcs', handle: 'unipcs', credits_charged: 1000, credits_remaining: 100000 },
    outputFields: [
      { key: 'id', label: 'Trader' },
      { key: 'credits_charged', label: 'Credits Charged', type: 'integer' },
    ],
  },
};
