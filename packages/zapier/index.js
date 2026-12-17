'use strict';

const { version } = require('./package.json');
const { version: platformVersion } = require('zapier-platform-core');
const authentication = require('./authentication');
const { addAuthHeader, handleErrors } = require('./lib/api');
const toolList = require('./triggers/tool_list');
const newMultiTraderEntry = require('./triggers/new_multi_trader_entry');
const tokenSafetyCheck = require('./searches/token_safety_check');
const walletPortfolio = require('./searches/wallet_portfolio');
const traderReport = require('./searches/trader_report');
const runTool = require('./creates/run_tool');
const createPriceAlert = require('./creates/create_price_alert');

module.exports = {
  version,
  platformVersion,
  // Every action parses its own inputs (Number(), trim, JSON), so skip the platform clean-up.
  flags: { cleanInputData: false },
  authentication,
  beforeRequest: [addAuthHeader],
  afterResponse: [handleErrors],
  triggers: {
    [toolList.key]: toolList,
    [newMultiTraderEntry.key]: newMultiTraderEntry,
  },
  searches: {
    [tokenSafetyCheck.key]: tokenSafetyCheck,
    [walletPortfolio.key]: walletPortfolio,
    [traderReport.key]: traderReport,
  },
  creates: {
    [runTool.key]: runTool,
    [createPriceAlert.key]: createPriceAlert,
  },
};
