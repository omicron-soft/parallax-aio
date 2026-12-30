// Credentials for the store consoles. Keys come from the environment and stay in memory:
// nothing here writes a key or a token to disk or to the log.
import { createPrivateKey, createSign, sign } from 'node:crypto';

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A token for the App Store Connect API (ES256, valid 20 minutes, Apple's maximum). */
export function ascToken({ issuerId, keyId, privateKey }, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const unsigned = `${b64({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${b64({ iss: issuerId, iat, exp: iat + 1200, aud: 'appstoreconnect-v1' })}`;
  const signature = sign('sha256', Buffer.from(unsigned), { key: createPrivateKey(privateKey), dsaEncoding: 'ieee-p1363' });
  return `${unsigned}.${signature.toString('base64url')}`;
}

/** The App Store Connect settings, or null when the operator has not added a key. */
export function ascFromEnv(env = process.env) {
  const { PARALLAX_ASC_ISSUER_ID: issuerId, PARALLAX_ASC_KEY_ID: keyId, PARALLAX_ASC_PRIVATE_KEY: privateKey } = env;
  return issuerId && keyId && privateKey ? { issuerId, keyId, privateKey } : null;
}

/** The Google Play settings, or null without a service account. The bucket is optional (bulk reports). */
export function playFromEnv(env = process.env) {
  const raw = env.PARALLAX_PLAY_SERVICE_ACCOUNT;
  if (!raw) return null;
  const account = JSON.parse(raw);
  if (account.type !== 'service_account' || !account.client_email || !account.private_key) {
    throw new Error('PARALLAX_PLAY_SERVICE_ACCOUNT is not a service account key');
  }
  const bucket = env.PARALLAX_PLAY_REPORTS_BUCKET?.replace(/^gs:\/\//, '').split('/')[0] || null;
  return { account, bucket };
}

export const PLAY_SCOPES = [
  'https://www.googleapis.com/auth/androidpublisher',
  'https://www.googleapis.com/auth/devstorage.read_only',
];

/** An access token for a Google service account (OAuth 2.0 JWT bearer grant). */
export async function googleToken(account, fetchImpl = fetch, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: account.client_email, scope: PLAY_SCOPES.join(' '), aud: account.token_uri, iat, exp: iat + 3600 })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url');
  const response = await fetchImpl(account.token_uri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) throw new Error(`Google token: HTTP ${response.status} ${body.error ?? ''}`.trim());
  return body.access_token;
}
