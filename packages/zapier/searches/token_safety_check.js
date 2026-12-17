'use strict';

const { callTool, toRecord } = require('../lib/api');

const perform = async (z, bundle) => {
  const token = String(bundle.inputData.token).trim();
  return [toRecord(await callTool(z, 'stalkchain_token_onchain', { token }), token)];
};

module.exports = {
  key: 'token_safety_check',
  noun: 'Token',
  display: {
    label: 'Token Safety Check',
    description:
      'Checks a Solana token: total holders, LP burn, mint/freeze authority, top-10 and developer share, snipers, insiders and a risk score.',
  },
  operation: {
    perform,
    inputFields: [
      {
        key: 'token',
        label: 'Token Mint',
        required: true,
        helpText: 'Solana token mint address, e.g. DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263.',
      },
    ],
    sample: {
      id: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      name: 'Bonk',
      symbol: 'Bonk',
      holders: 980000,
      riskScore: 1,
      credits_charged: 250,
      credits_remaining: 100000,
    },
    outputFields: [
      { key: 'id', label: 'Token Mint' },
      { key: 'credits_charged', label: 'Credits Charged', type: 'integer' },
      { key: 'credits_remaining', label: 'Credits Remaining', type: 'integer' },
    ],
  },
};
