import type { Attachment } from 'discord.js';

export const imageLimit = 5;
const byteLimit = 8 * 1024 * 1024;
export type Screenshot = Pick<Attachment, 'url' | 'size' | 'contentType'>;

function extension(data: Buffer, mime: string | null) {
	if (
		mime === 'image/png' &&
		data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
		data.toString('latin1', 12, 16) === 'IHDR'
	)
		return 'png';
	if (mime === 'image/jpeg' && data[0] === 255 && data[1] === 216 && data[2] === 255) return 'jpg';
	if (mime === 'image/webp' && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP')
		return 'webp';
	if (mime === 'image/gif' && ['GIF87a', 'GIF89a'].includes(data.toString('latin1', 0, 6))) return 'gif';
	throw new Error('Unsupported screenshot');
}

// Use the interaction's signed URLs only while preparing the original message.
export async function screenshots(files: readonly Screenshot[]) {
	if (files.length > imageLimit || files.reduce((total, file) => total + file.size, 0) > byteLimit)
		throw new Error('Screenshot limit');
	const urls = files.map(file => {
		const url = new URL(file.url);
		if (
			url.origin !== 'https://cdn.discordapp.com' ||
			url.username ||
			url.password ||
			!/^\/(?:ephemeral-)?attachments\/\d+\/\d+\/[^/]+$/.test(url.pathname) ||
			!Number.isSafeInteger(file.size) ||
			file.size <= 0 ||
			!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.contentType ?? '')
		)
			throw new Error('Invalid screenshot');
		return url;
	});
	const signal = AbortSignal.timeout(20000);
	const result: { name: string; attachment: Buffer }[] = [];
	for (const [index, url] of urls.entries()) {
		const file = files[index];
		const res = await fetch(url, { redirect: 'error', signal });
		if (!res.ok || !res.body) throw new Error('Missing screenshot');
		const attachment = Buffer.alloc(file.size);
		let used = 0;
		const reader = res.body.getReader();
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				if (used + value.byteLength > file.size) throw new Error('Oversized screenshot');
				attachment.set(value, used);
				used += value.byteLength;
			}
		} finally {
			await reader.cancel().catch(() => undefined);
		}
		if (used !== file.size) throw new Error('Incomplete screenshot');
		result.push({ name: 'capture-' + (index + 1) + '.' + extension(attachment, file.contentType), attachment });
	}
	return result;
}
