import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class StalkChainApi implements ICredentialType {
	name = 'stalkChainApi';

	displayName = 'StalkChain API';

	icon: Icon = { light: 'file:../icons/stalkchain.svg', dark: 'file:../icons/stalkchain.dark.svg' };

	documentationUrl = 'https://data.stalkchain.com/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'sc_...',
			description: 'Create a key at https://data.stalkchain.com/dashboard',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://data.stalkchain.com',
			url: '/api/v1/me',
			method: 'GET',
		},
	};
}
