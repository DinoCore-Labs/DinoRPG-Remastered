import { createPrivateKey, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

export const repository = 'DinoCore-Labs/DinoRPG-Remastered';
const [owner, name] = repository.split('/');
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function appJwt(clientId: string, pem: string) {
	const key = createPrivateKey(pem);
	if (key.asymmetricKeyType !== 'rsa') throw new Error('Clé RSA requise.');
	const now = Math.floor(Date.now() / 1000);
	const data = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss: clientId, iat: now - 60, exp: now + 540 });
	return data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url');
}

export class GitHubError extends Error {
	constructor(
		readonly status: number,
		path: string
	) {
		super('GitHub HTTP ' + status + ' sur ' + path);
	}
}

export async function request(path: string, token: string, body?: object, method?: 'DELETE') {
	const response = await fetch('https://api.github.com' + path, {
		method: method ?? (body ? 'POST' : 'GET'),
		redirect: 'error',
		signal: AbortSignal.timeout(15000),
		headers: {
			Authorization: 'Bearer ' + token,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2026-03-10',
			'User-Agent': 'DinoRPG-Discord-Bot',
			'Content-Type': 'application/json'
		},
		body: body ? JSON.stringify(body) : undefined
	});
	if (!response.ok) throw new GitHubError(response.status, path);
	return response.status === 204 ? null : response.json();
}

export async function connectGitHub() {
	const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim();
	const path = process.env.GITHUB_APP_PRIVATE_KEY_PATH;
	if (!clientId || !path || !isAbsolute(path))
		throw new Error('Renseigne GITHUB_APP_CLIENT_ID et GITHUB_APP_PRIVATE_KEY_PATH (chemin absolu).');
	let jwt: string;
	try {
		jwt = appJwt(clientId, await readFile(path, 'utf8'));
	} catch {
		throw new Error('Clé privée GitHub App illisible ou invalide.');
	}
	const install = await request('/repos/' + repository + '/installation', jwt);
	if (
		!Number.isSafeInteger(install.id) ||
		install.account?.login?.toLowerCase() !== owner.toLowerCase() ||
		install.suspended_at
	)
		throw new Error('Installation absente, suspendue ou incorrecte.');
	if (install.permissions?.issues !== 'write') throw new Error('Permission Issues en lecture et écriture requise.');
	let pending: Promise<string> | undefined;
	let expires = 0;
	async function issueToken() {
		const auth = appJwt(clientId!, await readFile(path!, 'utf8'));
		const result = await request('/app/installations/' + install.id + '/access_tokens', auth, {
			repositories: [name],
			permissions: { issues: 'write' }
		});
		expires = Date.parse(result.expires_at);
		if (!result.token || result.permissions?.issues !== 'write' || !(expires > Date.now() + 60000))
			throw new Error('Jeton GitHub invalide ou expiré.');
		return result.token as string;
	}
	async function getToken() {
		if (!pending || (expires && Date.now() >= expires - 60000)) {
			expires = 0;
			pending = issueToken().catch(error => {
				pending = undefined;
				throw error;
			});
		}
		return pending;
	}
	return {
		installationId: install.id as number,
		async check() {
			const repo = await request('/repos/' + repository, await getToken());
			if (repo.full_name?.toLowerCase() !== repository.toLowerCase() || !repo.has_issues || repo.archived)
				throw new Error('Dépôt incorrect, archivé ou issues désactivées.');
		},
		getToken
	};
}

let connection: ReturnType<typeof connectGitHub> | undefined;
export async function issueToken() {
	connection ??= connectGitHub().catch(error => {
		connection = undefined;
		throw error;
	});
	return (await connection).getToken();
}

export async function createIssue(token: string, payload: { title: string; body: string; labels: string[] }) {
	const result = await request('/repos/' + repository + '/issues', token, {
		title: payload.title,
		body: payload.body,
		labels: payload.labels
	});
	if (!Number.isSafeInteger(result.number) || result.number < 1) throw new Error('Réponse GitHub inattendue');
	return result.number as number;
}
