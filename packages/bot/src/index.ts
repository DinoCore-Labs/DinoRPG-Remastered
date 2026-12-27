import 'dotenv/config';

import {
	type ChatInputCommandInteraction,
	Client,
	Collection,
	Events,
	GatewayIntentBits,
	MessageFlags,
	REST,
	Routes,
	type SlashCommandBuilder
} from 'discord.js';

import { fixRolesCommand } from './commands/fixroles.js';
import { pingCommand } from './commands/ping.js';
import { progressionCommands } from './commands/progression.js';
import { ticketCommand } from './commands/ticket.js';
import { prisma } from './database/prisma.js';
import registerGuildMemberAddEvent from './events/guildMemberAdd.js';
import { startSync } from './github/sync.js';
import { messages } from './i18n/index.js';
import { drainXp, handleXp } from './leveling/leveling.js';
import { formPrefix, openForm, submitForm } from './tickets/forms.js';
import { linkIssue, linkPrefix } from './tickets/link.js';
import { panelId } from './tickets/panel.js';
import { handleStaff, staffPrefix } from './tickets/staff.js';

// --- Types ---
type Command = {
	data: Pick<SlashCommandBuilder, 'name' | 'toJSON'>;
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
const commands: Command[] = [pingCommand, fixRolesCommand, ticketCommand, ...progressionCommands];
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
	if (interaction.guildId !== process.env.GUILD_ID) return;
	if (
		!interaction.isChatInputCommand() &&
		!interaction.isStringSelectMenu() &&
		!interaction.isButton() &&
		!interaction.isModalSubmit()
	)
		return;
	try {
		if (interaction.isChatInputCommand()) {
			await commandsMap.get(interaction.commandName)?.execute(interaction);
		} else if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith(linkPrefix)) {
			await linkIssue(interaction);
		} else if (
			(interaction.isButton() || interaction.isStringSelectMenu()) &&
			interaction.customId.startsWith(staffPrefix)
		) {
			await handleStaff(interaction);
		} else if (interaction.isStringSelectMenu() && interaction.customId === panelId) {
			await openForm(interaction);
		} else if (interaction.isModalSubmit() && interaction.customId.startsWith(formPrefix)) {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			await interaction.editReply(await submitForm(interaction));
		}
	} catch (error) {
		console.error('[bot] Interaction failed', interaction.id, error instanceof Error ? error.name : 'unknown');
		const content = messages(interaction.locale).error;
		if (interaction.deferred || interaction.replied) {
			await interaction.editReply(content).catch(() => undefined);
		} else {
			await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
		}
	}
});

registerGuildMemberAddEvent(client);

let stopSync: Awaited<ReturnType<typeof startSync>>;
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
		await stopSync?.();
		await drainXp();
		await client.destroy();
	} finally {
		await prisma.$disconnect();
	}
}

// Check the migration before accepting Discord messages.
try {
	await prisma.discordMember.findFirst({ select: { id: true } });
	stopSync = await startSync(client);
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
