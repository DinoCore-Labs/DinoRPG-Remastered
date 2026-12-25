import 'dotenv/config';

import { defineConfig } from 'prisma/config';

const url = process.env.BOT_DATABASE_URL;
const shadowDatabaseUrl = process.env.BOT_SHADOW_DATABASE_URL;

if (url && new URL(url).pathname !== '/dinorpg_bot') {
	throw new Error('BOT_DATABASE_URL must target dinorpg_bot');
}
if (shadowDatabaseUrl && new URL(shadowDatabaseUrl).pathname !== '/dinorpg_bot_shadow') {
	throw new Error('BOT_SHADOW_DATABASE_URL must target dinorpg_bot_shadow');
}

export default defineConfig({
	schema: 'prisma/schema.prisma',
	migrations: { path: 'prisma/migrations' },
	datasource: { url, shadowDatabaseUrl }
});
