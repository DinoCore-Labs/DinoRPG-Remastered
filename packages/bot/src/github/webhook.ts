import { createHmac, timingSafeEqual } from 'node:crypto';

import Fastify from 'fastify';

import { log } from '../log.js';
import { repository } from './app.js';

export function webhookServer(
	secret: string,
	installation: string,
	enqueue: (delivery: string, number: number) => Promise<void>
) {
	if (secret.length < 32 || !/^\d+$/.test(installation)) throw new Error('Invalid GitHub webhook configuration');
	const app = Fastify({ bodyLimit: 2 * 1024 * 1024, logger: false });
	app.addHook('onResponse', async (req, reply) => {
		if (req.routeOptions.url === '/webhooks/github' && reply.statusCode >= 400 && reply.statusCode < 500)
			log('github.webhook_rejected', { status: reply.statusCode });
	});
	app.removeAllContentTypeParsers();
	app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
	app.post<{ Body: Buffer }>('/webhooks/github', async (req, reply) => {
		const sig = req.headers['x-hub-signature-256'];
		if (typeof sig !== 'string' || !/^sha256=[a-f0-9]{64}$/.test(sig)) return reply.code(401).send();
		const expected = createHmac('sha256', secret).update(req.body).digest();
		if (!timingSafeEqual(expected, Buffer.from(sig.slice(7), 'hex'))) return reply.code(401).send();
		const event = req.headers['x-github-event'];
		if (event === 'ping') return reply.code(200).send({ ok: true });
		if (event !== 'issues') return reply.code(204).send();
		const delivery = req.headers['x-github-delivery'];
		if (typeof delivery !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(delivery)) return reply.code(400).send();
		let data;
		try {
			data = JSON.parse(req.body.toString('utf8'));
		} catch {
			return reply.code(400).send();
		}
		if (
			data?.repository?.full_name !== repository ||
			String(data.installation?.id) !== installation ||
			data.issue?.pull_request
		)
			return reply.code(403).send();
		if (!['closed', 'reopened', 'labeled', 'unlabeled', 'edited'].includes(data.action)) return reply.code(204).send();
		const n = data.issue?.number;
		if (!Number.isInteger(n) || n < 1 || n > 2147483647) return reply.code(400).send();
		try {
			await enqueue(delivery, n);
			log('github.webhook_accepted', { issueNumber: n });
		} catch (error) {
			log('github.enqueue_failed', { issueNumber: n }, error);
			return reply.code(503).send();
		}
		return reply.code(202).send();
	});
	return app;
}
