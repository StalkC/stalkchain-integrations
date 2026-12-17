'use strict';

const { callTool, toRecord, compact } = require('../lib/api');

const perform = async (z, bundle) => {
  const wallet = String(bundle.inputData.wallet).trim();
  const body = compact({
    wallet,
    chains: bundle.inputData.chains,
    minValueUsd: bundle.inputData.min_value_usd ? Number(bundle.inputData.min_value_usd) : undefined,
  });
  return [toRecord(await callTool(z, 'stalkchain_wallet_portfolio', body), wallet)];
};

module.exports = {
  key: 'wallet_portfolio',
  noun: 'Wallet',
  display: {
    label: 'Find Wallet Portfolio',
    description: 'Finds every token any EVM or Solana wallet holds and its USD value, across 7 chains.',
  },
  operation: {
    perform,
    inputFields: [
      { key: 'wallet', label: 'Wallet Address', required: true, helpText: '0x... for EVM chains or a base58 Solana address.' },
      {
        key: 'chains',
        label: 'Chains',
        list: true,
        required: false,
        choices: {
          solana: 'Solana',
          ethereum: 'Ethereum',
          base: 'Base',
          bsc: 'BNB Chain',
          monad: 'Monad',
          hyperliquid: 'HyperEVM',
          robinhood: 'Robinhood Chain',
        },
        helpText: 'Leave empty for all chains.',
      },
      { key: 'min_value_usd', label: 'Minimum Value (USD)', type: 'number', required: false, helpText: 'Hide holdings worth less than this.' },
    ],
    sample: {
      id: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      totalUsd: 1234567.89,
      credits_charged: 250,
      credits_remaining: 100000,
    },
    outputFields: [
      { key: 'id', label: 'Wallet' },
      { key: 'credits_charged', label: 'Credits Charged', type: 'integer' },
    ],
  },
};
