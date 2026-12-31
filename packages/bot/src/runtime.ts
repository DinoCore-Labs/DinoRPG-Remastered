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

import { startBoard } from './bugs/board.js';
import { bugButton, bugsCommand } from './commands/bugs.js';
import { fixRolesCommand } from './commands/fixroles.js';
import { pingCommand } from './commands/ping.js';
import { progressionCommands } from './commands/progression.js';
import { rulesButton, rulesCommand } from './commands/rules.js';
import { suggestionButton, suggestionsCommand } from './commands/suggestions.js';
import { ticketCommand } from './commands/ticket.js';
import { statsButton, statsPrefix, ticketsCommand } from './commands/tickets.js';
import { prisma } from './database/prisma.js';
import registerGuildMemberAddEvent from './events/guildMemberAdd.js';
import { startSync } from './github/sync.js';
import { messages } from './i18n/index.js';
import { drainXp, handleXp } from './leveling/leveling.js';
import { log } from './log.js';
import { loadRules } from './rules/access.js';
import { startTransition } from './rules/transition.js';
import { startSuggestions, suggestionOpened } from './suggestions/board.js';
import { feedbackPrefix, handleFeedback } from './tickets/feedback.js';
import { startFollowUps } from './tickets/followups.js';
import { formPrefix, openForm, submitForm } from './tickets/forms.js';
import { linkIssue, linkPrefix } from './tickets/link.js';
import { panelId } from './tickets/panel.js';
import { handleStaff, staffPrefix, toolPrefix } from './tickets/staff.js';
import { recordReply } from './tickets/stats.js';
import { handleTool } from './tickets/tools.js';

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
const commands: Command[] = [
	pingCommand,
	fixRolesCommand,
	ticketCommand,
	ticketsCommand,
	bugsCommand,
	suggestionsCommand,
	rulesCommand,
	...progressionCommands
];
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

	log('bot.commands');
}

// --- Événements ---
let stopTransition: ReturnType<typeof startTransition> | undefined;
client.once(Events.ClientReady, () => {
	const guild = client.guilds.cache.get(process.env.GUILD_ID!);
	if (guild) stopTransition = startTransition(guild);
	log('bot.ready');
});

client.on(Events.Error, error => log('discord.error', {}, error));
client.on(Events.ShardError, error => log('discord.shard_error', {}, error));

client.on(Events.InteractionCreate, async interaction => {
	if (stopping || interaction.guildId !== process.env.GUILD_ID) return;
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
		} else if (interaction.isButton() && interaction.customId.startsWith('rules:')) {
			await rulesButton(interaction);
		} else if (interaction.isButton() && interaction.customId.startsWith('bugs:')) {
			await bugButton(interaction);
		} else if (interaction.isButton() && interaction.customId.startsWith('idea:')) {
			await suggestionButton(interaction);
		} else if (interaction.isButton() && interaction.customId.startsWith(statsPrefix)) {
			await statsButton(interaction);
		} else if (
			(interaction.isButton() || interaction.isModalSubmit()) &&
			interaction.customId.startsWith(feedbackPrefix)
		) {
			await handleFeedback(interaction);
		} else if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith(toolPrefix)) {
			await handleTool(interaction);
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
			const result = await submitForm(interaction);
			if (interaction.customId.startsWith(formPrefix + 'SUGGESTION:')) suggestionOpened();
			await interaction.editReply(result);
		}
	} catch (error) {
		log('discord.interaction_failed', {}, error);
		const content = messages(interaction.locale).error;
		if (interaction.deferred || interaction.replied) {
			await interaction.editReply(content).catch(err => log('discord.reply_failed', {}, err));
		} else {
			await interaction
				.reply({ content, flags: MessageFlags.Ephemeral })
				.catch(err => log('discord.reply_failed', {}, err));
		}
	}
});

registerGuildMemberAddEvent(client);

let stopFollowUps: ReturnType<typeof startFollowUps> | undefined;
let stopSuggestions: ReturnType<typeof startSuggestions> | undefined;
let stopBoard: ReturnType<typeof startBoard> | undefined;
let stopSync: Awaited<ReturnType<typeof startSync>>;
let stopping = false;
client.on(Events.MessageCreate, async message => {
	if (stopping) return;
	const reply = recordReply(message).catch(error => log('ticket.reply_tracking_failed', {}, error));
	try {
		await handleXp(message);
	} catch (error) {
		log('xp.processing_failed', {}, error);
	}
	await reply;
});

async function shutdown() {
	if (stopping) return;
	stopping = true;
	log('bot.stopping');
	for (const close of [
		() => stopFollowUps?.(),
		() => stopTransition?.(),
		() => stopSuggestions?.(),
		() => stopBoard?.(),
		() => stopSync?.(),
		drainXp,
		() => client.destroy(),
		() => prisma.$disconnect()
	]) {
		try {
			await close();
		} catch (error) {
			log('bot.shutdown_failed', {}, error);
			process.exitCode = 1;
		}
	}
	log('bot.stopped');
}

// Check the migration before accepting Discord messages.
try {
	await prisma.discordMember.findFirst({ select: { id: true } });
	await loadRules(process.env.GUILD_ID!);
	log('db.ready');
	stopSync = await startSync(client);
	if (stopSync) stopBoard = startBoard(client);
	stopSuggestions = startSuggestions(client);
	stopFollowUps = startFollowUps(client);
	await deployCommands();
	await client.login(process.env.DISCORD_TOKEN);
} catch (error) {
	await shutdown();
	throw error;
}

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.once(signal, () => {
		void shutdown().catch(error => {
			log('bot.shutdown_failed', {}, error);
			process.exitCode = 1;
		});
	});
}
