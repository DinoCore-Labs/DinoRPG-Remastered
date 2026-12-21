import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { trustLocalProxy } from '../../src/config/trustProxy.js';

function createServer() {
	return Fastify({ trustProxy: trustLocalProxy });
}

describe('local reverse proxy', () => {
	let server: ReturnType<typeof createServer>;

	beforeEach(async () => {
		server = createServer();
		await server.register(rateLimit, { max: 1, timeWindow: '1 minute' });
		server.get('/', async request => ({
			ip: request.ip,
			host: request.host,
			protocol: request.protocol
		}));
	});

	afterEach(async () => {
		await server.close();
	});

	function requestFrom(remoteAddress: string, forwardedFor: string) {
		return server.inject({
			method: 'GET',
			url: '/',
			remoteAddress,
			headers: {
				host: 'api.example.test',
				'x-forwarded-for': forwardedFor,
				'x-forwarded-proto': 'https',
				'x-forwarded-host': 'game.example.test'
			}
		});
	}

	it.each(['192.0.2.10', '2001:db8::1', '10.0.0.8', '127.0.0.2'])(
		'ignores forwarded headers and keeps a single quota for direct peer %s',
		async peer => {
			const first = await requestFrom(peer, '198.51.100.1');
			expect(first.json()).toEqual({ ip: peer, host: 'api.example.test', protocol: 'http' });
			expect((await requestFrom(peer, '198.51.100.2')).statusCode).toBe(429);
		}
	);

	it.each(['127.0.0.1', '::1', '::ffff:127.0.0.1'])(
		'keeps separate client quotas behind local proxy %s',
		async peer => {
			const first = await requestFrom(peer, '198.51.100.1');
			expect(first.json()).toEqual({ ip: '198.51.100.1', host: 'game.example.test', protocol: 'https' });
			expect((await requestFrom(peer, '2001:db8::5')).statusCode).toBe(200);
			expect((await requestFrom(peer, '198.51.100.1')).statusCode).toBe(429);
		}
	);

	it('stops after the first hop even when the next address is also local', async () => {
		const response = await requestFrom('127.0.0.1', '198.51.100.1, ::1');
		expect(response.json().ip).toBe('::1');
		expect((await requestFrom('127.0.0.1', '198.51.100.2, ::1')).statusCode).toBe(429);
	});

	it('uses the socket address without forwarding headers', async () => {
		const response = await server.inject({ method: 'GET', url: '/', remoteAddress: '127.0.0.1' });
		expect(response.json().ip).toBe('127.0.0.1');
	});
});
