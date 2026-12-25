import 'dotenv/config';

import {
	type ChatInputCommandInteraction,
	Client,
	Collection,
	Events,
	GatewayIntentBits,
	REST,
	Routes,
	type SlashCommandBuilder
} from 'discord.js';

import { fixRolesCommand } from './commands/fixroles.js';
import { pingCommand } from './commands/ping.js';
import { prisma } from './database/prisma.js';
import registerGuildMemberAddEvent from './events/guildMemberAdd.js';
import { drainXp, handleXp } from './leveling/leveling.js';

// --- Types ---
type Command = {
	data: SlashCommandBuilder;
	execute: (interaction: ChatInputCommandInteraction) => Promise<any>;
};

// --- Client ---
const client = new Client({
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMembers,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.MessageContent
	]
});

// --- Commandes ---
const commands: Command[] = [pingCommand, fixRolesCommand];
const commandsMap = new Collection<string, Command>();

for (const cmd of commands) {
	commandsMap.set(cmd.data.name, cmd);
}

// --- Déploiement ---
async function deployCommands() {
	const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN!);

	await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID!, process.env.GUILD_ID!), {
		body: commands.map(c => c.data.toJSON())
	});

	console.log('✨ Commandes déployées');
}

// --- Événements ---
client.once(Events.ClientReady, () => {
	console.log(`🟢 Bot connecté en tant que ${client.user?.tag}`);
});

client.on(Events.InteractionCreate, async interaction => {
	if (!interaction.isChatInputCommand()) return;

	const cmd = commandsMap.get(interaction.commandName);
	if (!cmd) return;

	await cmd.execute(interaction);
});

registerGuildMemberAddEvent(client);

let stopping = false;
client.on(Events.MessageCreate, async message => {
	if (stopping) return;
	try {
		await handleXp(message);
	} catch (error) {
		console.error('[bot] XP processing failed', message.id, error);
	}
});

async function shutdown() {
	if (stopping) return;
	stopping = true;
	try {
		await drainXp();
		await client.destroy();
	} finally {
		await prisma.$disconnect();
	}
}

// Check the migration before accepting Discord messages.
try {
	await prisma.discordMember.findFirst({ select: { id: true } });
	await deployCommands();
	await client.login(process.env.DISCORD_TOKEN);
} catch (error) {
	await shutdown();
	throw error;
}

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.once(signal, () => {
		void shutdown().catch(error => {
			console.error('[bot] Shutdown failed', error);
			process.exitCode = 1;
		});
	});
}
