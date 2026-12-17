// WebCrypto helpers: Sentry signature checks, HS256 JWTs for token refresh, AES-GCM for stored API keys.

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function hmacSha256Hex(secret: string, body: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const data = typeof body === 'string' ? enc.encode(body) : body;
  return toHex(await crypto.subtle.sign('HMAC', await hmacKey(secret), data));
}

/** Constant-time comparison of two strings of the same length. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Sentry signs webhooks (`Sentry-Hook-Signature`) and UI component requests (`Sentry-App-Signature`)
 * as the HMAC-SHA256 hex digest of the raw body bytes, keyed with the integration's client secret.
 */
export async function verifySentrySignature(rawBody: string, signature: string | null, clientSecret: string): Promise<boolean> {
  if (!signature || !clientSecret) return false;
  const digest = await hmacSha256Hex(clientSecret, rawBody);
  return timingSafeEqual(digest, signature.trim().toLowerCase());
}

export async function sha256Hex(s: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}

/** 128 bits of randomness, URL-safe. */
export function randomToken(bytes = 16): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** HS256 JWT, used for Sentry's recommended `jwt-bearer` token refresh. */
export async function signJwtHs256(claims: Record<string, unknown>, secret: string): Promise<string> {
  const header = toBase64Url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = toBase64Url(enc.encode(JSON.stringify(claims)));
  const input = `${header}.${payload}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(input));
  return `${input}.${toBase64Url(new Uint8Array(sig))}`;
}

async function aesKey(b64Key: string): Promise<CryptoKey> {
  const raw = fromBase64(b64Key);
  if (raw.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 random bytes, base64-encoded');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** AES-256-GCM; output is base64url(iv).base64url(ciphertext). */
export async function encryptSecret(plain: string, b64Key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(b64Key), enc.encode(plain));
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ct))}`;
}

export async function decryptSecret(sealed: string, b64Key: string): Promise<string> {
  const [iv, ct] = sealed.split('.');
  if (!iv || !ct) throw new Error('Malformed encrypted value');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, await aesKey(b64Key), fromBase64(ct));
  return new TextDecoder().decode(plain);
}
