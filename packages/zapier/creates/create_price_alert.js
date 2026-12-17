'use strict';

const { callTool, toRecord, compact } = require('../lib/api');

const perform = async (z, bundle) => {
  const input = bundle.inputData;
  const body = compact({
    kind: input.direction === 'below' ? 'price_below' : 'price_above',
    token: String(input.token).trim(),
    chain: input.chain,
    priceUsd: Number(input.price_usd),
    channel: input.webhook_url ? 'webhook' : 'email',
    webhookUrl: input.webhook_url,
    note: input.note,
  });
  const payload = await callTool(z, 'stalkchain_alert_create', body);
  const data = (payload && payload.data) || {};
  const alert = data.alert || data;
  return toRecord(payload, alert.id || alert.alertId || `${body.token}:${body.kind}:${body.priceUsd}`);
};

module.exports = {
  key: 'create_price_alert',
  noun: 'Price Alert',
  display: {
    label: 'Create Price Alert',
    description: 'Creates an alert that notifies you once by email or webhook when a token crosses a price.',
  },
  operation: {
    perform,
    inputFields: [
      { key: 'token', label: 'Token Address', required: true, helpText: 'Mint on Solana, or 0x... address on EVM chains.' },
      { key: 'direction', label: 'Direction', required: true, choices: { above: 'Price goes above', below: 'Price goes below' }, default: 'above' },
      { key: 'price_usd', label: 'Price (USD)', type: 'number', required: true },
      {
        key: 'chain',
        label: 'Chain',
        required: false,
        choices: { solana: 'Solana', ethereum: 'Ethereum', base: 'Base', bsc: 'BNB Chain' },
        helpText: 'Defaults to Solana, or Ethereum for 0x addresses.',
      },
      {
        key: 'webhook_url',
        label: 'Webhook URL',
        required: false,
        helpText: 'Discord, Slack or Telegram bot webhook (https). Leave empty to be emailed at your StalkChain account address.',
      },
      { key: 'note', label: 'Note', required: false, helpText: 'A short reminder of why you set it (max 200 characters).' },
    ],
    sample: { id: 'alert_123', kind: 'price_above', token: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', priceUsd: 0.00003, credits_charged: 0 },
    outputFields: [
      { key: 'id', label: 'Alert ID' },
      { key: 'kind', label: 'Kind' },
      { key: 'credits_charged', label: 'Credits Charged', type: 'integer' },
    ],
  },
};
