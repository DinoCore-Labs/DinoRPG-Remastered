import { AVATAR_MAX_UPLOAD_BYTES } from '@dinorpg/core/models/user/userProfile.js';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { processAvatarImage } from '../../src/User/Service/avatarImage.service.js';

const animatedGif = Buffer.from(
	'R0lGODlhEAAMAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAEAAMAAAIGQABCBxIsKDBgwgTKlzIsKHDhxAjSpwoMCAAIfkEARQAAQAsAAAAABAADACBAAD/AAAAAAAAAAAACBkAAQgcSLCgwYMIEypcyLChw4cQI0qcKDAgADs=',
	'base64'
);

describe('profile avatar processing', () => {
	it.each(['jpeg', 'png', 'gif', 'webp'] as const)('accepts and re-encodes %s', async format => {
		const input = await sharp({
			create: { width: 400, height: 350, channels: 3, background: '#ff0000' }
		})
			.toFormat(format)
			.toBuffer();
		const result = await processAvatarImage(input);
		const metadata = await sharp(result).metadata();
		expect(metadata.format).toBe('webp');
		expect(metadata.width).toBe(300);
		expect(metadata.height).toBe(300);
		expect(result.length).toBeLessThanOrEqual(150 * 1024);
	});

	it('preserves animated GIF frames and timing in WebP', async () => {
		const result = await processAvatarImage(animatedGif);
		const metadata = await sharp(result, { animated: true }).metadata();
		expect(metadata.format).toBe('webp');
		expect(metadata.pages).toBe(2);
		expect(metadata.delay).toEqual([100, 200]);
		expect(result.length).toBeLessThanOrEqual(512 * 1024);
	});

	it('preserves animated WebP frames', async () => {
		const input = await sharp(animatedGif, { animated: true }).webp().toBuffer();
		const result = await processAvatarImage(input);
		expect((await sharp(result, { animated: true }).metadata()).pages).toBe(2);
	});

	it('rejects unsupported SVG data', async () => {
		await expect(processAvatarImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toMatchObject({
			code: 'avatar.invalidFormat',
			statusCode: 415
		});
	});

	it('rejects corrupt data with an allowed signature', async () => {
		await expect(processAvatarImage(Buffer.from([0xff, 0xd8, 0xff]))).rejects.toMatchObject({
			code: 'avatar.invalidImage'
		});
	});

	it('rejects uploads exceeding the maximum size before decoding', async () => {
		await expect(processAvatarImage(Buffer.alloc(AVATAR_MAX_UPLOAD_BYTES + 1))).rejects.toMatchObject({
			code: 'avatar.tooLarge',
			statusCode: 413
		});
	});
});
