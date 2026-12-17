'use strict';

const { BASE_URL } = require('../lib/api');

// Hidden trigger that feeds the "Tool" dropdown of Run Any Tool.
const perform = async (z) => {
  const response = await z.request({ url: `${BASE_URL}/api/v1/tools`, method: 'GET' });
  const body = response.data || {};
  const list = [body, body.tools, body.data, body.data && body.data.tools].find(Array.isArray) || [];
  return list
    .map((t) => (typeof t === 'string' ? { name: t } : t))
    .filter((t) => t && t.name)
    .map((t) => ({ id: t.name, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

module.exports = {
  key: 'tool_list',
  noun: 'Tool',
  display: {
    label: 'List Tools',
    description: 'Lists StalkChain tools for the Run Any Tool dropdown.',
    hidden: true,
  },
  operation: {
    perform,
    sample: { id: 'stalkchain_token_onchain', name: 'stalkchain_token_onchain' },
    outputFields: [{ key: 'id' }, { key: 'name' }],
  },
};
