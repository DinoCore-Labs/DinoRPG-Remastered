import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';

const validInt = n => Number.isInteger(n) && n >= 0 && n <= 2147483647;
const select = { id: true, xp: true, level: true };

function decode(bytes) {
	const data = JSON.parse(bytes.toString('utf8'));
	if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.keys(data).length) {
		throw new Error('Fichier XP vide ou format incorrect.');
	}
	return Object.entries(data).map(([id, value], i) => {
		if (!/^[1-9]\d{16,19}$/.test(id) || BigInt(id) > 18446744073709551615n ||
			!validInt(value?.xp) || !validInt(value?.level)) {
			throw new Error(`Entrée ${i + 1} invalide (identifiant, XP ou niveau).`);
		}
		return { id, xp: value.xp, level: value.level };
	});
}

async function compare(tx, rows) {
	const missing = [];
	let conflicts = 0;
	for (let i = 0; i < rows.length; i += 1000) {
		const batch = rows.slice(i, i + 1000);
		const where = { id: { in: batch.map(row => row.id) } };
		const existing = await tx.discordMember.findMany({ where, select });
		const byId = new Map(existing.map(row => [row.id, row]));
		for (const row of batch) {
			const prior = byId.get(row.id);
			if (!prior) missing.push(row);
			else if (prior.xp !== row.xp || prior.level !== row.level) conflicts++;
		}
	}
	return { missing, conflicts };
}

async function run() {
	const { values: { file, apply } } = parseArgs({
		options: { file: { type: 'string' }, apply: { type: 'boolean', default: false } }
	});
	if (!file || !isAbsolute(file)) throw new Error('Utilise --file /chemin/absolu/xp.json [--apply]');
	const bytes = await readFile(file);
	const rows = decode(bytes);
	const { prisma } = await import('../dist/database/prisma.js');
	try {
		await prisma.$transaction(async tx => {
			const [target] = await tx.$queryRaw`SELECT current_database() AS db, current_user AS username`;
			if (target.db !== 'dinorpg_bot' || target.username !== 'dinorpg_bot') {
				throw new Error('Base ou utilisateur inattendu.');
			}
			const { missing, conflicts } = await compare(tx, rows);
			console.log(apply ? 'Import' : 'Simulation', {
				membres: rows.length, àCréer: missing.length, identiques: rows.length - missing.length - conflicts, conflits: conflicts
			});
			if (conflicts) throw new Error('Progressions différentes en base. Import intégralement annulé.');
			if (!apply || !missing.length) return;
			const backup = file + '.' + Date.now() + '.bak';
			await writeFile(backup, bytes, { flag: 'wx', mode: 0o600, flush: true });
			if (!(await readFile(backup)).equals(bytes)) throw new Error('Sauvegarde non conforme.');
			console.log('Sauvegarde vérifiée', backup);
			for (let i = 0; i < missing.length; i += 1000) {
				await tx.discordMember.createMany({ data: missing.slice(i, i + 1000) });
			}
			const check = await compare(tx, rows);
			if (check.missing.length || check.conflicts || !(await readFile(file)).equals(bytes)) {
				throw new Error('Vérification finale en échec, import annulé.');
			}
		}, { isolationLevel: 'Serializable', timeout: 60000 });
		console.log(apply ? 'Import vérifié.' : 'Simulation terminée sans écriture.');
	} finally {
		await prisma.$disconnect();
	}
}

run().catch(error => {
	console.error(error.message);
	process.exitCode = 1;
});
