import { FastifyReply, FastifyRequest } from 'fastify';

import {
	buyDemonFromDemonShop,
	getDemonShopData,
	reviveSacrificedDinoz,
	sacrificeDinozAtDemonShop
} from '../Controller/demonShop.controller.js';

export async function getDemonShopHandler(req: FastifyRequest, reply: FastifyReply) {
	const data = await getDemonShopData(req.user.id);
	return reply.send(data);
}

export async function sacrificeDinozHandler(req: FastifyRequest<{ Params: { dinozId: number } }>, reply: FastifyReply) {
	const result = await sacrificeDinozAtDemonShop(req.user.id, Number(req.params.dinozId));
	return reply.send(result);
}

export async function buyDemonHandler(req: FastifyRequest<{ Params: { offerId: number } }>, reply: FastifyReply) {
	const result = await buyDemonFromDemonShop(req.user.id, Number(req.params.offerId));
	return reply.send({
		dinoz: result.dinozCreated,
		demonTickets: result.demonTickets
	});
}

export async function reviveSacrificedDinozHandler(
	req: FastifyRequest<{ Params: { dinozId: number } }>,
	reply: FastifyReply
) {
	const result = await reviveSacrificedDinoz(req.user.id, Number(req.params.dinozId));
	return reply.send(result);
}
