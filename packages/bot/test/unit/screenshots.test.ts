import { expect, it, vi } from 'vitest';

import { screenshots } from '../../src/tickets/screenshots.js';

const image = {
	url: 'https://cdn.discordapp.com/ephemeral-attachments/123/456/img',
	contentType: 'image/png',
	size: 20
};
it('accepte un rapport sans capture', async () => {
	expect(await screenshots([])).toEqual([]);
});
it('contrôle le domaine, la taille et le format avant de télécharger', async () => {
	const download = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error());
	for (const files of [
		Array(6).fill(image),
		[{ ...image, size: 8 * 1024 * 1024 }, image],
		[{ ...image, contentType: 'image/svg+xml' }],
		[{ ...image, url: 'https://example.net/image' }]
	]) {
		await expect(screenshots(files)).rejects.toThrow();
	}
	expect(download).not.toHaveBeenCalled();
});
it('refuse une signature invalide et les réponses dépassant la taille déclarée', async () => {
	const download = vi.spyOn(globalThis, 'fetch');
	for (const size of [20, 21, 19]) {
		download.mockResolvedValueOnce(new Response(new Uint8Array(size)));
		await expect(screenshots([image])).rejects.toThrow();
	}
	expect(download).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ redirect: 'error' }));
});
