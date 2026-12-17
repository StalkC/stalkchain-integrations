'use strict';

const { BASE_URL } = require('./lib/api');

module.exports = {
  type: 'custom',
  fields: [
    {
      key: 'apiKey',
      label: 'API Key',
      type: 'password',
      required: true,
      helpText:
        'Create a key (it starts with `sc_`) in your [StalkChain dashboard](https://data.stalkchain.com/dashboard).',
    },
  ],
  test: {
    url: `${BASE_URL}/api/v1/me`,
    method: 'GET',
  },
  connectionLabel: (z, bundle) => {
    const data = (bundle.inputData && bundle.inputData.data) || {};
    return data.email || 'StalkChain';
  },
};
