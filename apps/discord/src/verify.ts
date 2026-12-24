// Discord signs every interaction and webhook event with the app's Ed25519 key. It also sends
// deliberately bad signatures from time to time and removes endpoints that accept them.
function fromHex(hex: string, bytes: number): Uint8Array | undefined {
  if (hex.length !== bytes * 2 || !/^[0-9a-f]+$/i.test(hex)) return undefined;
  return Uint8Array.from({ length: bytes }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

/** Returns the raw body when the signature is valid, otherwise undefined. */
export async function verifiedBody(request: Request, publicKeyHex: string): Promise<string | undefined> {
  const signature = fromHex(request.headers.get('x-signature-ed25519') ?? '', 64);
  const timestamp = request.headers.get('x-signature-timestamp');
  if (!signature || !timestamp) return undefined;
  const publicKey = fromHex(publicKeyHex, 32);
  if (!publicKey) throw new Error('DISCORD_PUBLIC_KEY must be the 64-character hex key from the Developer Portal');
  const body = await request.text();
  const key = await crypto.subtle.importKey('raw', publicKey, { name: 'Ed25519' }, false, ['verify']);
  const valid = await crypto.subtle.verify({ name: 'Ed25519' }, key, signature, new TextEncoder().encode(timestamp + body));
  return valid ? body : undefined;
}
