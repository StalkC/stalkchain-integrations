// Run after openapi-to-postmanv2: defines the bearer token as a collection variable
// (the converter references {{bearerToken}} but does not declare it).
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('./stalkchain.postman_collection.json', import.meta.url);
const c = JSON.parse(readFileSync(file, 'utf8'));
c.info.description = {
  content:
    'StalkChain Data API: read-only crypto research (token safety, wallets, smart-money traders, alerts). ' +
    'Set the `bearerToken` collection variable to your API key (sc_...) from https://data.stalkchain.com/dashboard. ' +
    'Docs: https://data.stalkchain.com/docs  Site: https://stalkchain.com',
  type: 'text/plain',
};
c.auth = { type: 'bearer', bearer: [{ key: 'token', value: '{{bearerToken}}', type: 'string' }] };
const vars = (c.variable || []).filter((v) => v.key !== 'bearerToken');
vars.push({ key: 'bearerToken', value: '', type: 'secret', description: 'Your StalkChain API key (sc_...)' });
c.variable = vars;
writeFileSync(file, `${JSON.stringify(c)}\n`);
console.log(`collection variables: ${c.variable.map((v) => v.key).join(', ')}`);
