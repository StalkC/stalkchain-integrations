// Runs against the compiled output (npm test builds first).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { StalkChain, buildRequest, extractTools } = require('../dist/nodes/StalkChain/StalkChain.node.js');
const { StalkChainApi } = require('../dist/credentials/StalkChainApi.credentials.js');
const pkg = require('../package.json');

const params = (values) => (name, fallback) => (name in values ? values[name] : fallback);
const NODE = { name: 'StalkChain', type: 'n8n-nodes-stalkchain.stalkChain', typeVersion: 1, parameters: {}, id: '1', position: [0, 0] };
const build = (op, values) => buildRequest(NODE, 0, op, params(values));

test('credential tests the key against GET /api/v1/me with a bearer header', () => {
	const c = new StalkChainApi();
	assert.equal(c.name, 'stalkChainApi');
	assert.equal(c.test.request.baseURL + c.test.request.url, 'https://data.stalkchain.com/api/v1/me');
	assert.equal(c.authenticate.properties.headers.Authorization, '=Bearer {{$credentials.apiKey}}');
});

test('package.json follows the community node conventions', () => {
	assert.ok(pkg.keywords.includes('n8n-community-node-package'));
	assert.equal(pkg.n8n.n8nNodesApiVersion, 1);
	for (const f of [...pkg.n8n.nodes, ...pkg.n8n.credentials]) require(`../${f}`);
});

test('node exposes the six operations', () => {
	const ops = new StalkChain().description.properties.filter((p) => p.name === 'operation');
	assert.deepEqual(ops.flatMap((op) => op.options.map((o) => o.value)).sort(), [
		'createAlert', 'leaderboard', 'multiTraderEntries', 'runTool', 'tokenSafety', 'walletPortfolio',
	]);
});

test('buildRequest maps operations to tools and bodies', () => {
	assert.deepEqual(build('tokenSafety', ({ mint: ' Mint1 ' })), {
		tool: 'stalkchain_token_onchain', body: { token: 'Mint1' },
	});
	assert.deepEqual(build('walletPortfolio', ({ wallet: '0xabc', walletOptions: { chains: ['base'], minValueUsd: 5 } })), {
		tool: 'stalkchain_wallet_portfolio', body: { wallet: '0xabc', chains: ['base'], minValueUsd: 5 },
	});
	assert.deepEqual(build('walletPortfolio', ({ wallet: '0xabc' })).body, { wallet: '0xabc' });
	assert.deepEqual(build('leaderboard', ({ window: '30d', limit: 10, leaderboardOptions: { verifiedOnly: true } })), {
		tool: 'stalkchain_fomo_leaderboard', body: { window: '30d', limit: 10, verifiedOnly: true },
	});
	assert.deepEqual(build('multiTraderEntries', ({ entriesOptions: { chain: 'solana' } })), {
		tool: 'stalkchain_fomo_multi_trader_entries',
		body: { windowMinutes: 60, minTraders: 3, side: 'buy', limit: 20, chain: 'solana' },
	});
	assert.deepEqual(build('createAlert', ({ kind: 'price_below', address: 'Mint1', priceUsd: 0.5, alertOptions: { note: 'dip' } })), {
		tool: 'stalkchain_alert_create', body: { kind: 'price_below', token: 'Mint1', priceUsd: 0.5, channel: 'email', note: 'dip' },
	});
	assert.deepEqual(
		build('createAlert', ({ kind: 'smart_money_buy', address: 'Mint1', channel: 'webhook', webhookUrl: 'https://x', alertOptions: { minTraders: 3 } })).body,
		{ kind: 'smart_money_buy', token: 'Mint1', channel: 'webhook', webhookUrl: 'https://x', minTraders: 3 },
	);
	assert.deepEqual(build('runTool', ({ tool: 'stalkchain_token_info', parameters: '{"chain":"solana"}' })), {
		tool: 'stalkchain_token_info', body: { chain: 'solana' },
	});
	assert.deepEqual(build('runTool', ({ tool: 'stalkchain_health', parameters: { a: 1 } })).body, { a: 1 });
});

test('buildRequest rejects bad JSON and unsafe tool names with NodeOperationError', () => {
	assert.throws(() => build('runTool', { tool: 'x', parameters: '{bad' }), (e) => e.constructor.name === 'NodeOperationError');
	assert.throws(() => build('runTool', ({ tool: 'x', parameters: '{bad' })), /valid JSON/);
	assert.throws(() => build('runTool', ({ tool: 'x', parameters: '[1]' })), /JSON object/);
	assert.throws(() => build('runTool', ({ tool: '../me', parameters: '{}' })), /Invalid tool name/);
});

test('extractTools handles the wrapped shapes', () => {
	assert.deepEqual(extractTools({ data: { tools: [{ name: 'a' }] } }), [{ name: 'a' }]);
	assert.deepEqual(extractTools({ tools: ['b'] }), [{ name: 'b' }]);
	assert.deepEqual(extractTools(null), []);
});

test('execute posts to the tool endpoint with credentials and loadOptions lists tools', async () => {
	const calls = [];
	const ctx = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, i, fallback) => ({ resource: 'token', operation: 'tokenSafety', mint: 'Mint1' })[name] ?? fallback,
		getNode: () => ({ name: 'StalkChain', type: 'n8n-nodes-stalkchain.stalkChain', typeVersion: 1 }),
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async function (cred, opts) {
				calls.push({ cred, opts });
				return opts.method === 'GET' ? { data: { tools: [{ name: 'z_tool' }, { name: 'a_tool', description: 'A\nB' }] } } : { data: { ok: true } };
			},
		},
	};
	const node = new StalkChain();
	const [out] = await node.execute.call(ctx);
	assert.deepEqual(out, [{ json: { data: { ok: true } }, pairedItem: { item: 0 } }]);
	assert.equal(calls[0].cred, 'stalkChainApi');
	assert.equal(calls[0].opts.url, 'https://data.stalkchain.com/api/v1/tools/stalkchain_token_onchain');
	assert.deepEqual(calls[0].opts.body, { token: 'Mint1' });
	const opts = await node.methods.loadOptions.getTools.call(ctx);
	assert.deepEqual(opts, [{ name: 'a_tool', value: 'a_tool', description: 'A' }, { name: 'z_tool', value: 'z_tool', description: undefined }]);
});
