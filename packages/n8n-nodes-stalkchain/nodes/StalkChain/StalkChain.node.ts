import type {
	IDataObject,
	INode,
	JsonObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const BASE_URL = 'https://data.stalkchain.com';
const CHAINS = ['robinhood', 'ethereum', 'base', 'bsc', 'monad', 'hyperliquid', 'solana'];

async function stalkChainRequest(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${BASE_URL}${path}`,
		headers: { Accept: 'application/json' },
		json: true,
	};
	if (body !== undefined) options.body = body;
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'stalkChainApi',
			options,
		)) as IDataObject;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
}

/** GET /api/v1/tools wraps its array; accept the shapes it can come in. */
export function extractTools(body: unknown): Array<{ name: string; description?: string }> {
	const b = body as IDataObject | undefined;
	const data = b?.data as IDataObject | undefined;
	const list = [body, b?.tools, data, data?.tools].find(Array.isArray) as unknown[] | undefined;
	if (!list) return [];
	return list
		.map((t) => (typeof t === 'string' ? { name: t } : (t as { name: string; description?: string })))
		.filter((t) => t && typeof t.name === 'string');
}

type Get = (name: string, fallback?: unknown) => unknown;

/** Maps an operation and its parameters to the tool and JSON body the REST API expects. */
export function buildRequest(
	node: INode,
	itemIndex: number,
	operation: string,
	get: Get,
): { tool: string; body: IDataObject } {
	const fail = (message: string): never => {
		throw new NodeOperationError(node, message, { itemIndex });
	};
	const extra = (name: string) => (get(name, {}) as IDataObject) ?? {};
	switch (operation) {
		case 'runTool': {
			const raw = get('parameters', '{}');
			let body: unknown = raw;
			if (typeof raw === 'string') {
				try {
					body = raw.trim() ? JSON.parse(raw) : {};
				} catch (error) {
					fail(`Parameters must be valid JSON: ${(error as Error).message}`);
				}
			}
			if (typeof body !== 'object' || body === null || Array.isArray(body)) {
				fail('Parameters must be a JSON object');
			}
			const tool = String(get('tool'));
			if (!/^[a-z0-9_]+$/i.test(tool)) fail(`Invalid tool name: ${tool}`);
			return { tool, body: body as IDataObject };
		}
		case 'tokenSafety':
			return { tool: 'stalkchain_token_onchain', body: { token: String(get('mint')).trim() } };
		case 'walletPortfolio': {
			const options = extra('walletOptions');
			const body: IDataObject = { wallet: String(get('wallet')).trim() };
			const chains = (options.chains as string[] | undefined) ?? [];
			if (chains.length) body.chains = chains;
			if (typeof options.minValueUsd === 'number' && options.minValueUsd > 0) {
				body.minValueUsd = options.minValueUsd;
			}
			return { tool: 'stalkchain_wallet_portfolio', body };
		}
		case 'leaderboard': {
			const options = extra('leaderboardOptions');
			const body: IDataObject = {
				window: get('window', '7d') as string,
				limit: get('limit', 50) as number,
			};
			if (options.verifiedOnly === true) body.verifiedOnly = true;
			if (typeof options.minPnlUsd === 'number') body.minPnlUsd = options.minPnlUsd;
			return { tool: 'stalkchain_fomo_leaderboard', body };
		}
		case 'multiTraderEntries': {
			const options = extra('entriesOptions');
			const body: IDataObject = {
				windowMinutes: get('windowMinutes', 60) as number,
				minTraders: get('minTraders', 3) as number,
				side: get('side', 'buy') as string,
				limit: get('entriesLimit', 20) as number,
			};
			if (options.chain) body.chain = options.chain;
			return { tool: 'stalkchain_fomo_multi_trader_entries', body };
		}
		case 'createAlert': {
			const kind = get('kind') as string;
			const options = extra('alertOptions');
			const body: IDataObject = { kind, token: String(get('address')).trim() };
			if (kind === 'price_above' || kind === 'price_below') body.priceUsd = get('priceUsd') as number;
			const channel = get('channel', 'email') as string;
			body.channel = channel;
			if (channel === 'webhook') body.webhookUrl = get('webhookUrl') as string;
			if (options.chain) body.chain = options.chain;
			if (kind === 'smart_money_buy' && typeof options.minTraders === 'number') {
				body.minTraders = options.minTraders;
			}
			if (options.note) body.note = options.note;
			return { tool: 'stalkchain_alert_create', body };
		}
		default:
			return fail(`Unknown operation: ${operation}`);
	}
}

const show = (resource: string, operation: string) => ({
	show: { resource: [resource], operation: [operation] },
});

export class StalkChain implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'StalkChain',
		name: 'stalkChain',
		icon: { light: 'file:../../icons/stalkchain.svg', dark: 'file:../../icons/stalkchain.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Read-only crypto research: token safety, wallet portfolios, smart-money traders and alerts',
		defaults: {
			name: 'StalkChain',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'stalkChainApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Alert', value: 'alert' },
					{ name: 'Token', value: 'token' },
					{ name: 'Tool', value: 'tool' },
					{ name: 'Trader', value: 'trader' },
					{ name: 'Wallet', value: 'wallet' },
				],
				default: 'token',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['alert'] } },
				options: [
					{
						name: 'Create',
						value: 'createAlert',
						description: 'Get notified when a token crosses a price or smart money buys it',
						action: 'Create an alert',
					},
				],
				default: 'createAlert',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['token'] } },
				options: [
					{
						name: 'Safety Check',
						value: 'tokenSafety',
						description:
							'Solana token holders, LP burn, mint/freeze authority, snipers, insiders and risk score',
						action: 'Check token safety',
					},
				],
				default: 'tokenSafety',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['tool'] } },
				options: [
					{
						name: 'Run',
						value: 'runTool',
						description: 'Run any of the 125+ StalkChain tools with JSON parameters',
						action: 'Run any tool',
					},
				],
				default: 'runTool',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['trader'] } },
				options: [
					{
						name: 'Get Leaderboard',
						value: 'leaderboard',
						description: 'Top traders by PnL for 24h, 7d, 30d or all time',
						action: 'Get trader leaderboard',
					},
					{
						name: 'Get Multi-Trader Entries',
						value: 'multiTraderEntries',
						description: 'Tokens that several tracked traders entered in the same window',
						action: 'Get multi trader entries',
					},
				],
				default: 'leaderboard',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['wallet'] } },
				options: [
					{
						name: 'Get Portfolio',
						value: 'walletPortfolio',
						description: 'Holdings and USD value of any EVM or Solana wallet across chains',
						action: 'Get wallet portfolio',
					},
				],
				default: 'walletPortfolio',
			},

			// Tool > Run
			{
				displayName: 'Tool Name or ID',
				name: 'tool',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getTools' },
				required: true,
				default: '',
				description:
					'The StalkChain tool to run. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				displayOptions: show('tool', 'runTool'),
			},
			{
				displayName: 'Parameters (JSON)',
				name: 'parameters',
				type: 'json',
				required: true,
				default: '{}',
				description:
					"Arguments for the tool, as a JSON object. See https://data.stalkchain.com/docs for each tool's schema.",
				displayOptions: show('tool', 'runTool'),
			},

			// Token > Safety Check
			{
				displayName: 'Token Mint',
				name: 'mint',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
				description: 'Solana token mint address',
				displayOptions: show('token', 'tokenSafety'),
			},

			// Wallet > Get Portfolio
			{
				displayName: 'Wallet Address',
				name: 'wallet',
				type: 'string',
				required: true,
				default: '',
				placeholder: '0x... or a Solana address',
				displayOptions: show('wallet', 'walletPortfolio'),
			},
			{
				displayName: 'Options',
				name: 'walletOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: show('wallet', 'walletPortfolio'),
				options: [
					{
						displayName: 'Chain Names or IDs',
						name: 'chains',
						type: 'multiOptions',
						options: CHAINS.map((c) => ({ name: c, value: c })),
						default: [],
						description: 'Chains to check. Leave empty for all chains.',
					},
					{
						displayName: 'Minimum Value (USD)',
						name: 'minValueUsd',
						type: 'number',
						default: 0,
						description: 'Hide holdings worth less than this',
					},
				],
			},

			// Trader > Get Leaderboard
			{
				displayName: 'Window',
				name: 'window',
				type: 'options',
				required: true,
				options: [
					{ name: '24 Hours', value: '24h' },
					{ name: '7 Days', value: '7d' },
					{ name: '30 Days', value: '30d' },
					{ name: 'All Time', value: 'all' },
				],
				default: '7d',
				displayOptions: show('trader', 'leaderboard'),
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 150 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: show('trader', 'leaderboard'),
			},
			{
				displayName: 'Options',
				name: 'leaderboardOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: show('trader', 'leaderboard'),
				options: [
					{
						displayName: 'Minimum PnL (USD)',
						name: 'minPnlUsd',
						type: 'number',
						default: 0,
						description: 'Only traders with at least this PnL in the window',
					},
					{
						displayName: 'Verified Only',
						name: 'verifiedOnly',
						type: 'boolean',
						default: false,
						description: 'Whether to return only verified traders',
					},
				],
			},

			// Trader > Get Multi-Trader Entries
			{
				displayName: 'Window (Minutes)',
				name: 'windowMinutes',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 1440 },
				default: 60,
				displayOptions: show('trader', 'multiTraderEntries'),
			},
			{
				displayName: 'Minimum Traders',
				name: 'minTraders',
				type: 'number',
				required: true,
				typeOptions: { minValue: 2, maxValue: 50 },
				default: 3,
				displayOptions: show('trader', 'multiTraderEntries'),
			},
			{
				displayName: 'Side',
				name: 'side',
				type: 'options',
				required: true,
				options: [
					{ name: 'Buy', value: 'buy' },
					{ name: 'Sell', value: 'sell' },
				],
				default: 'buy',
				displayOptions: show('trader', 'multiTraderEntries'),
			},
			{
				displayName: 'Limit',
				name: 'entriesLimit',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 50 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: show('trader', 'multiTraderEntries'),
			},
			{
				displayName: 'Options',
				name: 'entriesOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: show('trader', 'multiTraderEntries'),
				options: [
					{
						displayName: 'Chain',
						name: 'chain',
						type: 'options',
						options: [
							{ name: 'Base', value: 'base' },
							{ name: 'BNB Chain', value: 'bsc' },
							{ name: 'Ethereum', value: 'eth' },
							{ name: 'Monad', value: 'monad' },
							{ name: 'Robinhood Chain', value: 'robinhood' },
							{ name: 'Solana', value: 'solana' },
						],
						default: 'solana',
					},
				],
			},

			// Alert > Create
			{
				displayName: 'Alert Kind',
				name: 'kind',
				type: 'options',
				required: true,
				options: [
					{ name: 'Cluster Grows', value: 'cluster_grows' },
					{ name: 'Cluster Sells', value: 'cluster_sells' },
					{ name: 'Insider Buy Back', value: 'insider_buy_back' },
					{ name: 'Insider Moves Supply', value: 'insider_moves_supply' },
					{ name: 'Liquidity Drop', value: 'liquidity_drop' },
					{ name: 'Lock Ending', value: 'lock_ending' },
					{ name: 'Price Above', value: 'price_above' },
					{ name: 'Price Below', value: 'price_below' },
					{ name: 'Smart Money Buy', value: 'smart_money_buy' },
				],
				default: 'price_above',
				displayOptions: show('alert', 'createAlert'),
			},
			{
				displayName: 'Mint or Contract Address',
				name: 'address',
				type: 'string',
				required: true,
				default: '',
				description: 'The mint on Solana, or the 0x contract address on EVM chains',
				displayOptions: show('alert', 'createAlert'),
			},
			{
				displayName: 'Price (USD)',
				name: 'priceUsd',
				type: 'number',
				typeOptions: { numberPrecision: 10 },
				required: true,
				default: 0,
				displayOptions: {
					show: { resource: ['alert'], operation: ['createAlert'], kind: ['price_above', 'price_below'] },
				},
			},
			{
				displayName: 'Notify By',
				name: 'channel',
				type: 'options',
				required: true,
				options: [
					{ name: 'Email (Account Address)', value: 'email' },
					{ name: 'Webhook (Discord, Slack or Telegram)', value: 'webhook' },
				],
				default: 'email',
				displayOptions: show('alert', 'createAlert'),
			},
			{
				displayName: 'Webhook URL',
				name: 'webhookUrl',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'https://discord.com/api/webhooks/...',
				displayOptions: {
					show: { resource: ['alert'], operation: ['createAlert'], channel: ['webhook'] },
				},
			},
			{
				displayName: 'Options',
				name: 'alertOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: show('alert', 'createAlert'),
				options: [
					{
						displayName: 'Chain',
						name: 'chain',
						type: 'options',
						options: [
							{ name: 'Base', value: 'base' },
							{ name: 'BNB Chain', value: 'bsc' },
							{ name: 'Ethereum', value: 'ethereum' },
							{ name: 'Solana', value: 'solana' },
						],
						default: 'solana',
						description: 'Defaults to Solana, or Ethereum for 0x addresses',
					},
					{
						displayName: 'Minimum Traders',
						name: 'minTraders',
						type: 'number',
						typeOptions: { minValue: 2, maxValue: 20 },
						default: 2,
						description: 'For Smart Money Buy: how many tracked traders must buy',
					},
					{
						displayName: 'Note',
						name: 'note',
						type: 'string',
						default: '',
						description: 'A short reminder of why the alert was set (max 200 characters)',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getTools(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const body = await stalkChainRequest.call(this, 'GET', '/api/v1/tools');
				return extractTools(body)
					.map((t) => ({
						name: t.name,
						value: t.name,
						description: t.description ? t.description.split('\n')[0].slice(0, 200) : undefined,
					}))
					.sort((a, b) => a.name.localeCompare(b.name));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const operation = this.getNodeParameter('operation', itemIndex) as string;
				const { tool, body } = buildRequest(this.getNode(), itemIndex, operation, (name, fallback) =>
					this.getNodeParameter(name, itemIndex, fallback),
				);
				const response = await stalkChainRequest.call(this, 'POST', `/api/v1/tools/${tool}`, body);
				returnData.push({ json: response, pairedItem: { item: itemIndex } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				// Both constructors hand back an error that is already of their type.
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex });
			}
		}

		return [returnData];
	}
}
