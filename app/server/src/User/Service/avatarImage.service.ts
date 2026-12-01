import { AVATAR_MAX_UPLOAD_BYTES } from '@dinorpg/core/models/user/userProfile.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import sharp from 'sharp';

const MAX_INPUT_PIXELS = 24_000_000;
const MAX_FRAMES = 120;
const MAX_STATIC_BYTES = 150 * 1024;
const MAX_ANIMATED_BYTES = 512 * 1024;
const AVATAR_DIMENSION = 300;

function detectFormat(input: Buffer): 'jpeg' | 'png' | 'gif' | 'webp' | undefined {
	if (input.length >= 3 && input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff) return 'jpeg';
	if (input.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
	const signature = input.toString('ascii', 0, 6);
	if (signature === 'GIF87a' || signature === 'GIF89a') return 'gif';
	if (input.toString('ascii', 0, 4) === 'RIFF' && input.toString('ascii', 8, 12) === 'WEBP') return 'webp';
	return undefined;
}

/** Decode untrusted uploads and store only a bounded, re-encoded WebP. */
export async function processAvatarImage(input: Buffer): Promise<Buffer> {
	if (input.length > AVATAR_MAX_UPLOAD_BYTES) {
		throw new ExpectedError('avatar.tooLarge', { statusCode: 413 });
	}
	const format = detectFormat(input);
	if (!format) {
		throw new ExpectedError('avatar.invalidFormat', { statusCode: 415 });
	}

	try {
		const metadata = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'warning' }).metadata();
		if (metadata.format !== format || !metadata.width || !metadata.height) {
			throw new ExpectedError('avatar.invalidImage');
		}
		const frames = metadata.pages ?? 1;
		const frameHeight = metadata.pageHeight ?? metadata.height;
		if (frames > MAX_FRAMES || metadata.width * frameHeight * frames > MAX_INPUT_PIXELS) {
			throw new ExpectedError('avatar.tooComplex');
		}

		const animated = frames > 1 && (format === 'gif' || format === 'webp');
		const maxBytes = animated ? MAX_ANIMATED_BYTES : MAX_STATIC_BYTES;
		for (const quality of [75, 55, 35, 20]) {
			const image = sharp(input, {
				animated,
				limitInputPixels: MAX_INPUT_PIXELS,
				failOn: 'warning'
			});
			if (!animated) image.rotate();
			const output = await image
				.resize(AVATAR_DIMENSION, AVATAR_DIMENSION, {
					fit: animated ? 'inside' : 'cover',
					withoutEnlargement: animated
				})
				.webp({ quality, effort: 3 })
				.timeout({ seconds: 5 })
				.toBuffer();
			if (output.length <= maxBytes) return output;
		}
		throw new ExpectedError('avatar.outputTooLarge');
	} catch (error) {
		if (error instanceof ExpectedError) throw error;
		throw new ExpectedError('avatar.invalidImage');
	}
}
