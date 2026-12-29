import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';

export const copy = {
	fr: {
		flag: '🇫🇷',
		name: 'Français',
		title: 'Règlement du serveur',
		prompt: 'Choisis ta langue pour lire et accepter le règlement.',
		accept: 'J’ai lu et j’accepte le règlement',
		done: 'Règlement accepté. Bienvenue sur DinoRPG Remastered !',
		retry: 'Acceptation enregistrée. Réessaie pour recevoir ton rang ou contacte le staff.',
		expired: 'Rouvre le règlement depuis le panneau actuel.',
		rules: [
			'Respecte les autres. Insultes, harcèlement et discrimination sont interdits.',
			'Ne publie aucun contenu sexuel, choquant ou illégal.',
			'Évite le spam, les mentions abusives et la publicité sans autorisation.',
			'Utilise le bon salon et sa langue. Masque les révélations sur le jeu avec ||les balises spoiler||.',
			'Respecte la vie privée de chacun. Ne publie pas de données personnelles et ne te fais pas passer pour quelqu’un d’autre.',
			'Pas de triche, d’exploitation de bugs ni de scripts non autorisés. Signale les bugs par ticket. Pour une faille ou des données sensibles, choisis un ticket privé.',
			'Respecte les décisions de la modération. En cas de désaccord, contacte le staff en privé.'
		],
		warning: 'Une infraction peut entraîner un avertissement, une exclusion temporaire ou un bannissement.'
	},
	en: {
		flag: '🇬🇧',
		name: 'English',
		title: 'Server rules',
		prompt: 'Choose your language to read and accept the rules.',
		accept: 'I have read and accept the rules',
		done: 'Rules accepted. Welcome to DinoRPG Remastered!',
		retry: 'Acceptance saved. Try again to receive your rank or contact staff.',
		expired: 'Reopen the rules from the current panel.',
		rules: [
			'Treat others with respect. No insults, harassment or discrimination.',
			'Keep sexual, disturbing and illegal content off the server.',
			'No spam, excessive mentions or unauthorized advertising.',
			'Use the appropriate channel and language. Hide game spoilers with ||spoiler tags||.',
			'Respect everyone’s privacy. Do not share personal information or impersonate others.',
			'No cheating, bug abuse or unauthorized scripts. Report bugs via tickets. Use a private ticket for security issues or sensitive details.',
			'Respect moderation decisions. Contact staff privately if you disagree.'
		],
		warning: 'Violations may result in a warning, timeout or ban.'
	},
	es: {
		flag: '🇪🇸',
		name: 'Español',
		title: 'Normas del servidor',
		prompt: 'Elige tu idioma para leer y aceptar las normas.',
		accept: 'He leído y acepto las normas',
		done: 'Normas aceptadas. ¡Te damos la bienvenida a DinoRPG Remastered!',
		retry: 'Aceptación registrada. Vuelve a intentarlo para recibir tu rango o contacta con el equipo.',
		expired: 'Vuelve a abrir las normas desde el panel actual.',
		rules: [
			'Respeta a los demás. No se permiten insultos, acoso ni discriminación.',
			'No publiques contenido sexual, perturbador o ilegal.',
			'Evita el spam, las menciones excesivas y la publicidad sin autorización.',
			'Usa el canal y el idioma adecuados. Oculta los detalles de la historia con ||etiquetas de spoiler||.',
			'Respeta la privacidad de todos. No publiques datos personales ni suplantes a nadie.',
			'No hagas trampas, no aproveches errores ni uses scripts no autorizados. Informa de los errores mediante tickets. Usa un ticket privado para problemas de seguridad o datos sensibles.',
			'Respeta las decisiones de moderación. Si no estás de acuerdo, contacta con el equipo en privado.'
		],
		warning: 'Las infracciones pueden conllevar una advertencia, una suspensión temporal o una expulsión definitiva.'
	},
	de: {
		flag: '🇩🇪',
		name: 'Deutsch',
		title: 'Serverregeln',
		prompt: 'Wähle deine Sprache, um die Regeln zu lesen und zu akzeptieren.',
		accept: 'Ich habe die Regeln gelesen und akzeptiere sie',
		done: 'Regeln akzeptiert. Willkommen bei DinoRPG Remastered!',
		retry: 'Zustimmung gespeichert. Versuche es erneut, um deinen Rang zu erhalten, oder kontaktiere das Team.',
		expired: 'Öffne die Regeln erneut über die aktuelle Nachricht.',
		rules: [
			'Respektiere andere. Beleidigungen, Belästigung und Diskriminierung sind verboten.',
			'Veröffentliche keine sexuellen, verstörenden oder illegalen Inhalte.',
			'Kein Spam, keine übermäßigen Erwähnungen und keine unerlaubte Werbung.',
			'Nutze den passenden Kanal und die richtige Sprache. Verberge Spoiler mit ||Spoiler-Tags||.',
			'Achte auf die Privatsphäre aller. Teile keine persönlichen Daten und gib dich nicht als jemand anderes aus.',
			'Cheats, das Ausnutzen von Fehlern und unerlaubte Skripte sind verboten. Melde Fehler per Ticket. Nutze für Sicherheitsprobleme oder sensible Daten ein privates Ticket.',
			'Respektiere Moderationsentscheidungen. Wende dich bei Unstimmigkeiten privat an das Team.'
		],
		warning: 'Verstöße können zu einer Verwarnung, einer vorübergehenden Sperre oder einem Bann führen.'
	}
};

export type Locale = keyof typeof copy;
export const languages = Object.keys(copy) as Locale[];
export const snapshot = JSON.stringify(copy);

export function panel(version: number, icon: string | null, active = true) {
	const embed = new EmbedBuilder()
		.setColor(0xff9933)
		.setTitle('📜 DinoRPG Remastered')
		.setFooter({ text: 'DinoCore Labs • v' + version })
		.setDescription(languages.map(l => copy[l].flag + ' ' + copy[l].prompt).join('\n\n'));
	if (icon) embed.setThumbnail(icon);
	return {
		embeds: [embed],
		components: [
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				...languages.map(l =>
					new ButtonBuilder()
						.setLabel(copy[l].name)
						.setEmoji(copy[l].flag)
						.setStyle(ButtonStyle.Secondary)
						.setDisabled(!active)
						.setCustomId('rules:read:' + version + ':' + l)
				)
			)
		]
	};
}

export function reading(version: number, l: Locale, content: string) {
	const ui = (JSON.parse(content) as typeof copy)[l];
	return {
		embeds: [
			new EmbedBuilder()
				.setColor(0xff9933)
				.setTitle(ui.flag + ' ' + ui.title + ' • v' + version)
				.setDescription(ui.rules.map((r, n) => '**' + (n + 1) + '.** ' + r).join('\n\n') + '\n\n⚠️ ' + ui.warning)
		],
		components: [
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId('rules:accept:' + version + ':' + l)
					.setStyle(ButtonStyle.Success)
					.setLabel(ui.accept)
			)
		]
	};
}
