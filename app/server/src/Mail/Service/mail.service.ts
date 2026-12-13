import nodemailer from 'nodemailer';

import { loadConfig } from '../../config/config.js';

let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;

function getTransporter() {
	if (process.env.NODE_ENV === 'test') {
		throw new Error('Real SMTP connections are forbidden in test environment');
	}
	const config = loadConfig().accountSecurity;
	if (!config.enabled) {
		throw new Error('Transactional email is disabled');
	}
	if (!transporter) {
		transporter = nodemailer.createTransport({
			host: config.smtp.host,
			port: config.smtp.port,
			secure: config.smtp.secure,
			requireTLS: !config.smtp.secure,
			auth: {
				user: config.smtp.user,
				pass: config.smtp.password
			},
			tls: {
				minVersion: 'TLSv1.2',
				rejectUnauthorized: true
			},
			connectionTimeout: 10_000,
			greetingTimeout: 10_000,
			socketTimeout: 15_000,
			logger: false,
			debug: false,
			disableFileAccess: true,
			disableUrlAccess: true
		});
	}
	return transporter;
}

export interface TransactionalEmail {
	to: string;
	subject: string;
	text: string;
}

export async function sendTransactionalEmail(message: TransactionalEmail): Promise<void> {
	const { smtp } = loadConfig().accountSecurity;
	await getTransporter().sendMail({
		from: {
			name: smtp.fromName,
			address: smtp.from
		},
		to: {
			name: '',
			address: message.to
		},
		subject: message.subject,
		text: message.text,
		disableFileAccess: true,
		disableUrlAccess: true
	});
}

export async function verifyMailConnection(): Promise<void> {
	await getTransporter().verify();
}
