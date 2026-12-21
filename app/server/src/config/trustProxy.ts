// Caddy rejoint l'API sur la même machine. Seul le pair TCP immédiat est
// autorisé à transmettre l'adresse du client, même si la chaîne contient d'autres IP locales.
export function trustLocalProxy(address: string, hop: number): boolean {
	return hop === 0 && (address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1');
}
