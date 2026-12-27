import { createHmac } from 'node:crypto';

import { afterEach, expect, it, vi } from 'vitest';

import { repository } from '../../src/github/app.js';
import { webhookServer } from '../../src/github/webhook.js';
import { log } from '../../src/log.js';

afterEach(() => vi.unstubAllEnvs());

it.each([
	['debug', 2, 2],
	['info', 1, 2],
	['warn', 0, 2],
	['error', 0, 1],
	['unknown', 1, 2]
] as const)('filtre les niveaux avec BOT_LOG_LEVEL=%s', (level, infoCount, errorCount) => {
	vi.stubEnv('BOT_LOG_LEVEL', level);
	const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
	const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	log('github.sync_done');
	log('bot.ready');
	log('github.notice_retry');
	log('github.queue_failed');
	expect(out).toHaveBeenCalledTimes(infoCount);
	expect(err).toHaveBeenCalledTimes(errorCount);
});

it.each([50013, 'P2002', 'ECONNREFUSED'])('conserve le code %s sans texte privé', code => {
	vi.stubEnv('BOT_LOG_LEVEL', 'debug');
	const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const secret = 'secret\n{"level":"info"}';
	const context = { ticketId: 42, issueNumber: 89, authorId: '1234', description: secret, token: secret };
	const error = Object.assign(new Error(secret), {
		code,
		status: 403,
		name: secret,
		body: context,
		request: { headers: { Authorization: secret } },
		toJSON() {
			throw Error('unexpected serialization');
		}
	});
	log('github.publish_failed', context, error);
	const [line] = err.mock.calls[0];
	expect(err.mock.calls[0]).toHaveLength(1);
	expect(line).not.toContain('\n');
	expect(JSON.parse(line)).toEqual({
		service: 'dinorpg-bot',
		event: 'github.publish_failed',
		level: 'error',
		time: expect.any(String),
		ticketId: 42,
		issueNumber: 89,
		status: 403,
		code
	});
});

it('ignore les codes libres, les identifiants Discord et les accesseurs qui lèvent une erreur', () => {
	const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	log('discord.error', { ticketId: 123456789012345678 }, { code: 'TOKEN_PRIVATE', status: 'private' });
	log(
		'discord.error',
		{},
		{
			get code() {
				throw Error('secret');
			}
		}
	);
	expect(err).toHaveBeenCalledTimes(2);
	for (const [line] of err.mock.calls)
		expect(Object.keys(JSON.parse(line)).sort()).toEqual(['event', 'level', 'service', 'time']);
});

it('ne journalise ni signature, ni livraison, ni contenu du webhook en cas de panne', async () => {
	vi.stubEnv('BOT_LOG_LEVEL', 'debug');
	const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
	const secret = 'private-key'.repeat(4);
	const app = webhookServer(secret, '123', async () => {
		throw Object.assign(new Error('private-error'), { code: 'P1001' });
	});
	const payload = JSON.stringify({
		repository: { full_name: repository },
		installation: { id: 123 },
		action: 'closed',
		issue: { number: 16, body: 'private-body' }
	});
	const signature = 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex');
	const send = (sig: string) =>
		app.inject({
			method: 'POST',
			url: '/webhooks/github',
			payload,
			headers: {
				'content-type': 'application/json',
				'x-github-delivery': 'private-id',
				'x-github-event': 'issues',
				'x-hub-signature-256': sig
			}
		});
	try {
		expect((await send('invalid')).statusCode).toBe(401);
		expect((await send(signature)).statusCode).toBe(503);
		expect(JSON.parse(out.mock.calls[0][0])).toMatchObject({ event: 'github.webhook_rejected', status: 401 });
		expect(JSON.parse(err.mock.calls[0][0])).toMatchObject({
			event: 'github.enqueue_failed',
			code: 'P1001',
			issueNumber: 16
		});
		const output = JSON.stringify([out.mock.calls, err.mock.calls]);
		expect(output).not.toContain('private');
		expect(output).not.toContain(signature);
	} finally {
		await app.close();
	}
});
