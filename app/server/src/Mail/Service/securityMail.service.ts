import { loadConfig } from '../../config/config.js';
import { sendTransactionalEmail } from './mail.service.js';

export type SecurityMailKind = 'verifyEmail' | 'resetPassword' | 'passwordChanged' | 'emailChanged';

type MailTemplate = {
	subject: string;
	body: string;
};

type MailLanguage = 'FR' | 'EN' | 'ES' | 'DE';

const templates: Record<MailLanguage, Record<SecurityMailKind, MailTemplate>> = {
	FR: {
		verifyEmail: {
			subject: 'Vérification de votre adresse e-mail',
			body: 'Confirmez votre adresse e-mail avec le lien suivant, valable 24 heures :'
		},
		resetPassword: {
			subject: 'Réinitialisation de votre mot de passe',
			body: 'Utilisez le lien suivant pour modifier votre mot de passe. Il est valable 30 minutes et à usage unique.'
		},
		passwordChanged: {
			subject: 'Votre mot de passe a été modifié',
			body: 'Le mot de passe de votre compte DinoRPG a été modifié. Si vous ne reconnaissez pas cette opération, contactez-nous.'
		},
		emailChanged: {
			subject: 'Modification de votre adresse e-mail',
			body: 'L’adresse e-mail associée à votre compte DinoRPG a été modifiée ou supprimée. Si vous ne reconnaissez pas cette opération, contactez-nous.'
		}
	},
	EN: {
		verifyEmail: {
			subject: 'Verify your email address',
			body: 'Confirm your email address using the following link, valid for 24 hours:'
		},
		resetPassword: {
			subject: 'Reset your password',
			body: 'Use the following single-use link to reset your password. It is valid for 30 minutes.'
		},
		passwordChanged: {
			subject: 'Your password has been changed',
			body: 'Your DinoRPG account password has been changed. Contact us if you do not recognise this action.'
		},
		emailChanged: {
			subject: 'Your email address has changed',
			body: 'The email address associated with your DinoRPG account has been changed or removed. Contact us if you do not recognise this action.'
		}
	},
	ES: {
		verifyEmail: {
			subject: 'Verifica tu correo electrónico',
			body: 'Confirma tu correo electrónico mediante el siguiente enlace, válido durante 24 horas:'
		},
		resetPassword: {
			subject: 'Restablece tu contraseña',
			body: 'Utiliza el siguiente enlace de un solo uso para restablecer tu contraseña. Es válido durante 30 minutos.'
		},
		passwordChanged: {
			subject: 'Tu contraseña ha sido modificada',
			body: 'La contraseña de tu cuenta de DinoRPG ha cambiado. Contacta con nosotros si no reconoces esta acción.'
		},
		emailChanged: {
			subject: 'Tu correo electrónico ha cambiado',
			body: 'El correo electrónico asociado a tu cuenta de DinoRPG ha sido modificado o eliminado. Contacta con nosotros si no reconoces esta acción.'
		}
	},
	DE: {
		verifyEmail: {
			subject: 'Bestätige deine E-Mail-Adresse',
			body: 'Bestätige deine E-Mail-Adresse über den folgenden Link, der 24 Stunden gültig ist:'
		},
		resetPassword: {
			subject: 'Setze dein Passwort zurück',
			body: 'Verwende den folgenden einmalig nutzbaren Link, um dein Passwort zurückzusetzen. Er ist 30 Minuten gültig.'
		},
		passwordChanged: {
			subject: 'Dein Passwort wurde geändert',
			body: 'Das Passwort deines DinoRPG-Kontos wurde geändert. Kontaktiere uns, falls du diese Aktion nicht erkennst.'
		},
		emailChanged: {
			subject: 'Deine E-Mail-Adresse wurde geändert',
			body: 'Die E-Mail-Adresse deines DinoRPG-Kontos wurde geändert oder entfernt. Kontaktiere uns, falls du diese Aktion nicht erkennst.'
		}
	}
};

const ignoreMessages: Record<MailLanguage, string> = {
	FR: 'Si vous n’êtes pas à l’origine de cette demande, ignorez ce lien.',
	EN: 'If you did not request this action, ignore this link.',
	ES: 'Si no has solicitado esta acción, ignora este enlace.',
	DE: 'Falls du diese Aktion nicht angefordert hast, ignoriere diesen Link.'
};

export function getSecurityMailLanguage(language?: string | null): MailLanguage {
	const value = language?.toUpperCase();
	if (value === 'EN' || value === 'ES' || value === 'DE') {
		return value;
	}
	return 'FR';
}

export async function sendSecurityMail(
	to: string,
	kind: SecurityMailKind,
	language?: string | null,
	token?: string
): Promise<void> {
	const locale = getSecurityMailLanguage(language);
	const template = templates[locale][kind];
	const paragraphs = [template.body];
	if (kind === 'verifyEmail' || kind === 'resetPassword') {
		if (!token) {
			throw new Error('Missing security token');
		}
		const path = kind === 'verifyEmail' ? '/verify-email' : '/reset-password';
		const url = new URL(path, loadConfig().publicUrl.origin);
		url.hash = new URLSearchParams({
			token
		}).toString();
		paragraphs.push(url.toString());
		paragraphs.push(ignoreMessages[locale]);
	}
	paragraphs.push('DinoRPG Remastered\ncontact@dinorpg.fr');
	await sendTransactionalEmail({
		to,
		subject: `[DinoRPG] ${template.subject}`,
		text: paragraphs.join('\n\n')
	});
}
