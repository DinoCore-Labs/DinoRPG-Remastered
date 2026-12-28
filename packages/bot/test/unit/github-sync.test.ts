import { createHmac } from 'node:crypto';

import { afterAll, beforeEach, expect, it, vi } from 'vitest';

import { repository } from '../../src/github/app.js';
import { nextStatus, priorityOf } from '../../src/github/sync.js';
import { webhookServer } from '../../src/github/webhook.js';

vi.mock('../../src/database/prisma.js', () => ({ prisma: {} }));
const secret = 'test'.repeat(12);
const enqueue = vi.fn();
const server = webhookServer(secret, '123', enqueue);
const event = {
	action: 'closed',
	installation: { id: 123 },
	repository: { full_name: repository },
	issue: { number: 42 }
};
function send(payload = JSON.stringify(event), name = 'issues', signed = payload) {
	return server.inject({
		method: 'POST',
		url: '/webhooks/github',
		payload,
		headers: {
			'content-type': 'application/json',
			'x-github-delivery': 'abc-123',
			'x-github-event': name,
			'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(signed).digest('hex')
		}
	});
}
beforeEach(() => {
	enqueue.mockReset();
});
afterAll(async () => {
	await server.close();
});
it.each(['closed', 'reopened', 'labeled', 'unlabeled', 'edited'])('enfile %s', async action => {
	expect((await send(JSON.stringify({ ...event, action }))).statusCode).toBe(202);
	expect(enqueue).toHaveBeenCalledWith('abc-123', 42);
});
it('refuse un octet modifié', async () => {
	expect((await send(JSON.stringify(event) + ' ', 'issues', JSON.stringify(event))).statusCode).toBe(401);
	expect(enqueue).not.toHaveBeenCalled();
});
it('accepte le ping signé', async () => {
	expect((await send('{}', 'ping')).statusCode).toBe(200);
});
it.each([
	{ repository: { full_name: 'other' } },
	{ installation: { id: 456 } },
	{ issue: { number: 42, pull_request: {} } }
])('filtre la source', async change => {
	expect((await send(JSON.stringify({ ...event, ...change }))).statusCode).toBe(403);
	expect(enqueue).not.toHaveBeenCalled();
});
it('signale une panne de la file', async () => {
	enqueue.mockRejectedValueOnce(new Error());
	expect((await send()).statusCode).toBe(503);
});
it('ignore les commentaires', async () => {
	expect((await send('{}', 'issue_comment')).statusCode).toBe(204);
});
it('conserve les archives', () => expect(nextStatus('CLOSED', false, 'closed', 'open')).toBe('CLOSED'));
it('conserve une résolution locale', () => expect(nextStatus('RESOLVED', false, 'open', 'open')).toBe('RESOLVED'));
it('réactive une attribution', () => expect(nextStatus('RESOLVED', true, 'closed', 'open')).toBe('IN_PROGRESS'));
it('réouvre un ticket libre', () => expect(nextStatus('RESOLVED', false, 'closed', 'open')).toBe('OPEN'));
it('résout le ticket', () => expect(nextStatus('CLAIMED', true, null, 'closed')).toBe('RESOLVED'));
it.each(['priority-high', 'priority: high', 'Priority:High'])('reconnaît %s', label =>
	expect(priorityOf(label)).toBe('HIGH')
);
it('ignore les autres labels', () => expect(priorityOf('frontend')).toBeUndefined());
