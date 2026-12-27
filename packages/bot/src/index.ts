import 'dotenv/config';

import { fatal } from './log.js';

// Cover module initialization too (including malformed connection URLs).
process.once('uncaughtException', error => fatal('bot.exception', error));
process.once('unhandledRejection', error => fatal('bot.rejection', error));

try {
	await import('./runtime.js');
} catch (error) {
	fatal('bot.start_failed', error);
}
