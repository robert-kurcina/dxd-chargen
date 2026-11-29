// Compatibility spike only: standalone disposable SQLite, no app routes or migrations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import Database from 'better-sqlite3';
import { betterAuth } from 'better-auth';
import { twoFactor } from 'better-auth/plugins';
import { createOTP } from '@better-auth/utils/otp';
import { getMigrations } from 'better-auth/db/migration';
import { oauthProvider } from '@better-auth/oauth-provider';

const issuerOrigin = 'https://identity.example.test';
const callback = 'https://admin.example.test/auth/callback';
const resource = 'https://domain.example.test/internal/admin/v1';
const scope = 'dxd:security-review:read';
const cookies = response => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');

test('official OAuth provider binds admin-client tokens to resource, user session, PKCE and confidential client', async () => {
  const database = new Database(':memory:');
  let provisionerId;
  const options = {
    database,
    baseURL: issuerOrigin,
    secret: randomUUID() + randomUUID(),
    emailAndPassword: { enabled: true },
    rateLimit: { enabled: false },
    session: { cookieCache: { enabled: false } },
    logger: { disabled: true },
    plugins: [twoFactor(), oauthProvider({
      disableJwtPlugin: true,
      loginPage: '/login', consentPage: '/consent',
      scopes: [scope], resources: [resource],
      grantTypes: ['authorization_code'],
      allowDynamicClientRegistration: false,
      // Only this in-process test provisions the confidential client below.
      clientPrivileges: ({ user, action }) => action === 'create' && user?.id === provisionerId,
      resourcePrivileges: ({ user, action }) => action === 'link' && user?.id === provisionerId,
    })],
  };
  try {
    await (await getMigrations(options)).runMigrations();
    const auth = betterAuth(options);
    const signedUp = await auth.api.signUpEmail({ body: { email: 'administrator@example.test', password: 'Only-a-test-password-123!', name: 'Administrator' }, asResponse: true });
    assert.equal(signedUp.status, 200);
    let cookie = cookies(signedUp);
    const enrollmentResponse = await auth.api.enableTwoFactor({ headers: new Headers({ cookie }), body: { password: 'Only-a-test-password-123!' }, asResponse: true });
    assert.equal(enrollmentResponse.status, 200);
    const enrollment = await enrollmentResponse.json();
    cookie = cookies(enrollmentResponse) || cookie;
    const code = await createOTP(new URL(enrollment.totpURI).searchParams.get('secret')).totp();
    const confirmed = await auth.api.verifyTOTP({ headers: new Headers({ cookie }), body: { code }, asResponse: true });
    assert.equal(confirmed.status, 200);
    cookie = cookies(confirmed) || cookie;
    await auth.api.signOut({ headers: new Headers({ cookie }) });
    const login = await auth.api.signInEmail({ body: { email: 'administrator@example.test', password: 'Only-a-test-password-123!' }, asResponse: true });
    assert.equal((await login.json()).twoFactorRedirect, true);
    const challenge = cookies(login);
    assert.equal(await auth.api.getSession({ headers: new Headers({ cookie: challenge }) }), null, 'password alone does not establish an MFA session');
    const factor = await auth.api.verifyBackupCode({ headers: new Headers({ cookie: challenge }), body: { code: enrollment.backupCodes[0] }, asResponse: true });
    assert.equal(factor.status, 200);
    cookie = cookies(factor);
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    assert.ok(session?.user.id);
    provisionerId = session.user.id;
    const client = await auth.api.adminCreateOAuthClient({ headers: new Headers({ cookie }), body: {
      client_name: 'DXD admin spike', redirect_uris: [callback],
      token_endpoint_auth_method: 'client_secret_basic', grant_types: ['authorization_code'],
      scope, skip_consent: true, require_pkce: true,
    } });
    assert.ok(client.client_id && client.client_secret);
    await auth.api.adminLinkClientResource({ headers: new Headers({ cookie }), params: { identifier: encodeURIComponent(resource), client_id: client.client_id } });
    const basic = `Basic ${Buffer.from(`${client.client_id}:${client.client_secret}`).toString('base64')}`;
    const post = (route, data, authorization = basic) => auth.handler(new Request(`${issuerOrigin}/api/auth/${route}`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization }, body: new URLSearchParams(data),
    }));
    const authorize = async (extra = {}) => {
      const verifier = randomBytes(32).toString('base64url');
      const query = new URLSearchParams({ client_id: client.client_id, redirect_uri: callback, response_type: 'code', scope,
        resource, state: randomUUID(), code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...extra });
      const response = await auth.handler(new Request(`${issuerOrigin}/api/auth/oauth2/authorize?${query}`, { headers: { cookie } }));
      const location = response.headers.get('location');
      assert.ok(location, `Authorization did not redirect: ${response.status} ${await response.text()}`);
      const redirect = new URL(location);
      assert.equal(redirect.origin, new URL(callback).origin);
      assert.equal(redirect.searchParams.get('state'), query.get('state'));
      assert.equal(redirect.searchParams.get('iss'), `${issuerOrigin}/api/auth`);
      assert.ok(redirect.searchParams.get('code'), `Missing authorization code: ${redirect.searchParams.get('error')} ${redirect.searchParams.get('error_description')}`);
      return { verifier, code: redirect.searchParams.get('code') };
    };
    const grant = await authorize();
    const exchangeBody = { grant_type: 'authorization_code', code: grant.code, code_verifier: grant.verifier, redirect_uri: callback, resource };
    const wrongClient = await post('oauth2/token', exchangeBody, `Basic ${Buffer.from(`${client.client_id}:wrong-secret`).toString('base64')}`);
    assert.equal(wrongClient.status, 401);
    const freshGrant = await authorize();
    exchangeBody.code = freshGrant.code;
    exchangeBody.code_verifier = freshGrant.verifier;
    const exchanged = await post('oauth2/token', exchangeBody);
    assert.equal(exchanged.status, 200, await exchanged.clone().text());
    const token = await exchanged.json();
    assert.ok(token.access_token);
    assert.equal(token.scope, scope);
    assert.equal(token.refresh_token, undefined, 'no offline access or refresh grant');
    const introspect = async accessToken => {
      const response = await post('oauth2/introspect', { token: accessToken });
      assert.equal(response.status, 200);
      return response.json();
    };
    const active = await introspect(token.access_token);
    assert.equal(active.active, true);
    assert.equal(active.sub, session.user.id);
    assert.equal(active.client_id, client.client_id);
    assert.equal(active.scope, scope);
    assert.ok([active.aud].flat().includes(resource));
    const otherClient = await auth.api.adminCreateOAuthClient({ headers: new Headers({ cookie }), body: {
      client_name: 'Unrelated client', redirect_uris: ['https://other.example.test/callback'],
      token_endpoint_auth_method: 'client_secret_basic', grant_types: ['authorization_code'], scope,
    } });
    const otherBasic = `Basic ${Buffer.from(`${otherClient.client_id}:${otherClient.client_secret}`).toString('base64')}`;
    const unrelated = await post('oauth2/introspect', { token: token.access_token }, otherBasic);
    assert.equal((await unrelated.json()).active, false, 'unrelated clients cannot introspect administrator tokens');
    const wrongResourceQuery = new URLSearchParams({ client_id: client.client_id, redirect_uri: callback, response_type: 'code', scope,
      resource: 'https://wrong.example.test', state: randomUUID(), code_challenge: createHash('sha256').update(randomBytes(32)).digest('base64url'), code_challenge_method: 'S256' });
    const wrongResource = await auth.handler(new Request(`${issuerOrigin}/api/auth/oauth2/authorize?${wrongResourceQuery}`, { headers: { cookie } }));
    assert.equal(new URL(wrongResource.headers.get('location')).searchParams.get('error'), 'invalid_target');
    assert.equal((await introspect('invalid-token')).active, false);
    assert.ok((await post('oauth2/token', exchangeBody)).status >= 400, 'authorization code cannot be replayed');
    const pkce = await authorize();
    const wrongPkce = await post('oauth2/token', { ...exchangeBody, code: pkce.code, code_verifier: randomBytes(32).toString('base64url') });
    assert.ok(wrongPkce.status >= 400);
    const forbiddenGrant = await post('oauth2/token', { grant_type: 'client_credentials', scope, resource });
    assert.ok(forbiddenGrant.status >= 400, 'workload credentials alone cannot mint user authority');
    const signedOut = await auth.api.signOut({ headers: new Headers({ cookie }), asResponse: true });
    assert.equal(signedOut.status, 200);
    assert.equal((await introspect(token.access_token)).active, false, 'session revocation invalidates its delegated token immediately');
  } finally { database.close(); }
});
