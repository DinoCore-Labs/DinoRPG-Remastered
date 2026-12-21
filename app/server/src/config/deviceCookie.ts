import fCookie from '@fastify/cookie';
import { randomUUID } from 'crypto';
import type { FastifyInstance } from 'fastify';

declare module 'fastify' {
	interface FastifyRequest {
		deviceId: string | null;
	}
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export async function registerDeviceCookie(server: FastifyInstance, name: string, secret: string, secure: boolean) {
	await server.register(fCookie, { secret, hook: 'preHandler' });
	server.decorateRequest('deviceId', null);
	server.addHook('preHandler', async (req, reply) => {
		const raw = req.cookies[name];
		if (raw) {
			const cookie = req.unsignCookie(raw);
			if (cookie.valid && UUID_V4.test(cookie.value)) {
				req.deviceId = cookie.value;
				return;
			}
		}

		// Un nouvel identifiant n'est utilisable qu'après son retour signé par le navigateur.
		reply.setCookie(name, randomUUID(), {
			signed: true,
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure,
			maxAge: 60 * 60 * 24 * 400
		});
	});
}
