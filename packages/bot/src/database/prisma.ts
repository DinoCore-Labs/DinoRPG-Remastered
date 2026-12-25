import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../generated/prisma/client.js';

const connectionString = process.env.BOT_DATABASE_URL;
if (!connectionString || new URL(connectionString).pathname !== '/dinorpg_bot') {
	throw new Error('BOT_DATABASE_URL must target dinorpg_bot');
}

export const prisma = new PrismaClient({
	adapter: new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 5000 })
});
