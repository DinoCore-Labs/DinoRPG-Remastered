import 'dotenv/config';

import { connectGitHub, repository } from '../dist/github/app.js';

try {
	const app = await connectGitHub();
	await app.check();
	console.log('GitHub OK', repository, '· installation', app.installationId, '· Issues en lecture et écriture');
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
