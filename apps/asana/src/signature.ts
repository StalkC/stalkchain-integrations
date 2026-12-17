// Asana app component request verification.
// Docs: https://developers.asana.com/docs/building-app-components (Security) and
// https://developers.asana.com/docs/app-component-approval-checklist
// - GET: HMAC-SHA256 (hex) of the raw query string without the leading "?".
// - POST: HMAC-SHA256 (hex) of the JSON string in the body's `data` field.
// - Key: the app's OAuth client secret. Reject expired requests (`expires_at`).

const encoder = new TextEncoder();

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two strings (length leak only). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isValidSignature(secret: string, signed: string, header: string | null): Promise<boolean> {
  if (!header) return false;
  const expected = await hmacSha256Hex(secret, signed);
  return timingSafeEqual(expected, header.trim().toLowerCase());
}

/**
 * Asana documents `expires_at` as an ISO 8601 date and, in the security guide, as milliseconds.
 * Accept both; anything missing or unparseable counts as expired.
 */
export function isExpired(expiresAt: unknown, now: number = Date.now()): boolean {
  if (typeof expiresAt !== 'string' && typeof expiresAt !== 'number') return true;
  let ms: number;
  if (typeof expiresAt === 'number' || /^\d+$/.test(expiresAt)) {
    const n = Number(expiresAt);
    // Seconds would read as 1970: treat values below 1e11 as seconds.
    ms = n < 1e11 ? n * 1000 : n;
  } else {
    ms = Date.parse(expiresAt);
  }
  if (!Number.isFinite(ms)) return true;
  return now > ms;
}

export type VerifiedRequest =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string };

/** Verify signature + expiry of an app component request and return its parameters. */
export async function verifyAsanaRequest(
  request: Request,
  clientSecret: string,
  now: number = Date.now(),
): Promise<VerifiedRequest> {
  const header = request.headers.get('x-asana-request-signature');
  let signed: string;
  let data: Record<string, unknown>;

  if (request.method === 'GET') {
    const url = new URL(request.url);
    signed = url.search.startsWith('?') ? url.search.slice(1) : url.search;
    data = Object.fromEntries(url.searchParams.entries());
  } else if (request.method === 'POST') {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return { ok: false, status: 400, error: 'Request body is not JSON.' };
    }
    const raw = (body as { data?: unknown } | null)?.data;
    if (typeof raw !== 'string') return { ok: false, status: 400, error: 'Request body has no signed data field.' };
    signed = raw;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      data = parsed as Record<string, unknown>;
    } catch {
      return { ok: false, status: 400, error: 'Signed data is not a JSON object.' };
    }
  } else {
    return { ok: false, status: 405, error: 'Method not allowed.' };
  }

  if (!(await isValidSignature(clientSecret, signed, header))) {
    return { ok: false, status: 400, error: 'Invalid or missing request signature.' };
  }
  if (isExpired(data.expires_at, now)) return { ok: false, status: 400, error: 'Request expired.' };
  return { ok: true, data };
}
