import { prisma } from '../dist/database/prisma.js';

try {
	const [row] = await prisma.$queryRaw`SELECT current_database() AS db, current_user AS username`;
	if (row.db !== 'dinorpg_bot' || row.username !== 'dinorpg_bot') {
		throw new Error('Unexpected bot database or user');
	}
	console.log('PostgreSQL OK', row);
} finally {
	await prisma.$disconnect();
}
