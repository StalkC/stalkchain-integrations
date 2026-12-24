// AES-256-GCM for stored StalkChain API keys and connect links. The context (the record's owner,
// or "connect-link") is bound as additional data, so a ciphertext moved elsewhere fails to decrypt.
const VERSION = 'v1';

function b64encode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function importKey(secret: string): Promise<CryptoKey> {
  const raw = b64decode(secret);
  if (raw.length !== 32) throw new Error('SETTINGS_ENCRYPTION_KEY must be 32 bytes, base64 encoded');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(secret: string, plaintext: string, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(context) },
    await importKey(secret),
    new TextEncoder().encode(plaintext),
  );
  return `${VERSION}:${b64encode(iv)}:${b64encode(new Uint8Array(ct))}`;
}

export async function decryptSecret(secret: string, sealed: string, context: string): Promise<string> {
  const [version, iv, ct] = sealed.split(':');
  if (version !== VERSION || !iv || !ct) throw new Error('Unrecognised encrypted value');
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64decode(iv), additionalData: new TextEncoder().encode(context) },
    await importKey(secret),
    b64decode(ct),
  );
  return new TextDecoder().decode(pt);
}
