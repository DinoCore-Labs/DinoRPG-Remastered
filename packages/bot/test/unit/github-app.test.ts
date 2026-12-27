import { generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';

import { appJwt, connectGitHub, repository } from '../../src/github/app.js';

const dir = mkdtempSync(join(tmpdir(), 'dinorpg-test-'));
const path = join(dir, 'key.pem');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
writeFileSync(path, pem, { mode: 0o600 });
const api = vi.fn();
const installation = { id: 123, account: { login: 'DinoCore-Labs' }, permissions: { issues: 'write' } };
const response = (body: object) => api.mockResolvedValueOnce(Response.json(body));
const token = () =>
	response({
		permissions: { issues: 'write' },
		token: 'fake',
		expires_at: new Date(Date.now() + 3600000).toISOString()
	});
beforeEach(() => {
	api.mockReset();
	vi.stubGlobal('fetch', api);
	vi.stubEnv('GITHUB_APP_CLIENT_ID', 'test');
	vi.stubEnv('GITHUB_APP_PRIVATE_KEY_PATH', path);
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
it('signe le JWT et limite sa durée', () => {
	const [header, data, sig] = appJwt('test', pem).split('.');
	expect(verify('RSA-SHA256', Buffer.from(header + '.' + data), publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
	const claims = JSON.parse(Buffer.from(data, 'base64url').toString());
	expect(claims.iss).toBe('test');
	expect(claims.exp - claims.iat).toBe(600);
});
it('refuse la configuration absente', async () => {
	vi.stubEnv('GITHUB_APP_CLIENT_ID', '');
	await expect(connectGitHub()).rejects.toThrow('GITHUB_APP_CLIENT_ID');
	expect(api).not.toHaveBeenCalled();
});
it.each([{ suspended_at: '2026' }, { account: { login: 'other' } }, { permissions: { issues: 'read' } }])(
	'refuse une installation non autorisée',
	async change => {
		response({ ...installation, ...change });
		await expect(connectGitHub()).rejects.toThrow();
		expect(api).toHaveBeenCalledOnce();
	}
);
it('restreint le jeton et vérifie le dépôt sans publier', async () => {
	response(installation);
	token();
	response({ full_name: repository, has_issues: true });
	await (await connectGitHub()).check();
	expect(api.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
		['https://api.github.com/repos/' + repository + '/installation', 'GET'],
		['https://api.github.com/app/installations/123/access_tokens', 'POST'],
		['https://api.github.com/repos/' + repository, 'GET']
	]);
	expect(JSON.parse(api.mock.calls[1][1].body)).toEqual({
		repositories: ['DinoRPG-Remastered'],
		permissions: { issues: 'write' }
	});
});
it('partage le jeton et le renouvelle avant expiration', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	response(installation);
	token();
	const app = await connectGitHub();
	await Promise.all([app.getToken(), app.getToken()]);
	expect(api).toHaveBeenCalledTimes(2);
	vi.setSystemTime(Date.now() + 3550000);
	token();
	await app.getToken();
	expect(api).toHaveBeenCalledTimes(3);
});
it('refuse les issues désactivées', async () => {
	response(installation);
	token();
	response({ full_name: repository, has_issues: false });
	await expect((await connectGitHub()).check()).rejects.toThrow('désactivées');
});
it('ne divulgue pas la réponse en erreur', async () => {
	api.mockResolvedValueOnce(new Response('secret', { status: 401 }));
	await expect(connectGitHub()).rejects.toThrow(/^GitHub HTTP 401 sur [^ ]+$/);
});
