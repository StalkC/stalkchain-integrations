'use strict';

const BASE_URL = 'https://data.stalkchain.com';

const TOOL_NAME = /^[a-z0-9_]+$/i;

/** Adds the bearer key to every request. */
const addAuthHeader = (request, z, bundle) => {
  request.headers = request.headers || {};
  if (bundle.authData && bundle.authData.apiKey) {
    request.headers.Authorization = `Bearer ${bundle.authData.apiKey}`;
  }
  request.headers.Accept = 'application/json';
  return request;
};

/** Turns the API's { error: { code, message, next_steps } } body into a readable Zapier error. */
const handleErrors = (response, z) => {
  if (response.status < 400) return response;
  let err = {};
  try {
    err = (response.json && response.json.error) || {};
  } catch (e) {
    err = {};
  }
  const steps = Array.isArray(err.next_steps) && err.next_steps.length ? ` ${err.next_steps.join(' ')}` : '';
  const message = `${err.message || `StalkChain returned HTTP ${response.status}`}${steps}`;
  if (response.status === 401) {
    throw new z.errors.Error(`Your StalkChain API key was rejected. ${message}`, 'AuthenticationError', 401);
  }
  if (response.status === 429 || err.retryable === true) {
    throw new z.errors.ThrottledError(message, 60);
  }
  throw new z.errors.Error(message, err.code || `http_${response.status}`, response.status);
};

const callTool = async (z, tool, body) => {
  if (!TOOL_NAME.test(tool)) throw new z.errors.Error(`Invalid tool name: ${tool}`, 'InvalidInput', 400);
  const response = await z.request({
    url: `${BASE_URL}/api/v1/tools/${tool}`,
    method: 'POST',
    body: body || {},
  });
  return response.data;
};

/** Flattens a tool response ({ data, notes, credits, meta }) into one Zapier record. */
const toRecord = (payload, id) => {
  const data = payload && payload.data;
  const base = data && typeof data === 'object' && !Array.isArray(data) ? { ...data } : { data };
  const credits = (payload && payload.credits) || {};
  return {
    id,
    ...base,
    credits_charged: credits.charged,
    credits_remaining: credits.remaining,
    notes: payload && payload.notes,
  };
};

/** Drops keys whose value is empty so optional Zapier fields are not sent as "". */
const compact = (obj) => {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
};

module.exports = { BASE_URL, addAuthHeader, handleErrors, callTool, toRecord, compact };
