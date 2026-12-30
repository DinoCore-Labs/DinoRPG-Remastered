import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import buildServer from '../../src/server.js';

let server: FastifyInstance;

beforeAll(async () => {
	server = await buildServer({ startBackgroundJobs: false });
	await server.ready();
});

afterAll(async () => {
	await server?.close();
});

describe('development routes outside development', () => {
	it.each(['/debug-device', '/docs', '/docs/', '/docs/json', '/docs/yaml', '/docs/static/swagger-ui.css'])(
		'does not expose GET %s',
		async url => {
			const response = await server.inject({ method: 'GET', url });
			expect(response.statusCode).toBe(404);
		}
	);

	it('does not register the test upload endpoint', async () => {
		expect(server.hasRoute({ method: 'POST', url: '/test-upload' })).toBe(false);
	});

	it('keeps the health check available', async () => {
		const response = await server.inject({ method: 'GET', url: '/healthcheck' });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toMatchObject({ status: 'OK' });
	});
});
