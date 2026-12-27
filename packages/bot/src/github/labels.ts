import type { TicketPriority, TicketType } from '../generated/prisma/client.js';
import { GitHubError, repository, request } from './app.js';

const colors: Record<string, string> = {
	bug: 'd73a4a',
	feature: 'a2eeef',
	translation: '0075ca',
	discord: '5865f2',
	'priority: low': 'c2e0c6',
	'priority: normal': '1d76db',
	'priority: high': 'fbca04',
	'priority: urgent': 'b60205'
};

export function labelsFor(type: TicketType, priority: TicketPriority) {
	const kind =
		type === 'BUG' ? 'bug' : type === 'SUGGESTION' ? 'feature' : type === 'TRANSLATION' ? 'translation' : null;
	if (!kind) throw new Error('Catégorie privée');
	return [kind, 'discord', 'priority: ' + priority.toLowerCase()];
}

export async function prepareLabels(token: string, names: string[]) {
	const path = '/repos/' + repository + '/labels';
	const existing = new Map<string, string>();
	for (let page = 1; page <= 100; page++) {
		const batch = await request(path + '?per_page=100&page=' + page, token);
		for (const label of batch) existing.set(label.name.toLowerCase(), label.name);
		if (batch.length < 100) break;
	}
	const result: string[] = [];
	for (const preferred of names) {
		const aliases =
			preferred === 'feature'
				? ['feature', 'enhancement']
				: preferred === 'translation'
					? ['translation', 'traduction', 'i18n']
					: preferred.startsWith('priority: ')
						? [preferred, preferred.replace(': ', ':'), preferred.replace(': ', '-')]
						: [preferred];
		const match = aliases.map(key => existing.get(key)).find(Boolean);
		if (match) {
			result.push(match);
			continue;
		}
		if (!Object.hasOwn(colors, preferred)) throw new Error('Label inconnu');
		try {
			await request(path, token, { name: preferred, color: colors[preferred] });
		} catch (error) {
			if (!(error instanceof GitHubError) || error.status !== 422) throw error;
			await request(path + '/' + encodeURIComponent(preferred), token);
		}
		result.push(preferred);
	}
	return result;
}
