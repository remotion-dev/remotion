import {expect, test} from 'bun:test';
import {
	getAssetElement,
	getAssetElementForDroppedFile,
	getAssetElementFromPath,
} from '../asset-type';

test('maps audio file types to Audio assets', () => {
	for (const type of ['wav', 'mp3', 'aac', 'flac'] as const) {
		expect(
			getAssetElement({
				fileType: {type},
				src: `sound.${type}`,
			}),
		).toEqual({
			type: 'asset',
			assetType: 'audio',
			src: `sound.${type}`,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		});
	}
});

test('does not map M3U playlists to Audio assets', () => {
	expect(
		getAssetElement({
			fileType: {type: 'm3u'},
			src: 'playlist.m3u',
		}),
	).toBe(null);
});

test('maps animated PNG file types to AnimatedImage assets', () => {
	expect(
		getAssetElement({
			fileType: {
				type: 'apng',
				dimensions: {width: 320, height: 180},
			},
			src: 'animated-png.png',
		}),
	).toEqual({
		type: 'asset',
		assetType: 'animated-image',
		src: 'animated-png.png',
		srcType: 'static',
		dimensions: {width: 320, height: 180},
		durationInFrames: null,
		position: null,
	});
});

test('maps animated WebP file types to AnimatedImage assets', () => {
	expect(
		getAssetElement({
			fileType: {
				type: 'webp',
				animated: true,
				dimensions: {width: 480, height: 290},
			},
			src: 'animated.webp',
		}),
	).toEqual({
		type: 'asset',
		assetType: 'animated-image',
		src: 'animated.webp',
		srcType: 'static',
		dimensions: {width: 480, height: 290},
		durationInFrames: null,
		position: null,
	});
});

test('maps static WebP file types to static image assets', () => {
	expect(
		getAssetElement({
			fileType: {
				type: 'webp',
				animated: false,
				dimensions: {width: 480, height: 290},
			},
			src: 'static.webp',
		}),
	).toEqual({
		type: 'asset',
		assetType: 'image',
		src: 'static.webp',
		srcType: 'static',
		dimensions: {width: 480, height: 290},
		durationInFrames: null,
		position: null,
	});
});

test('maps existing static file paths to insertable assets', () => {
	expect(getAssetElementFromPath('nested/photo.JPG')).toEqual({
		type: 'asset',
		assetType: 'image',
		src: 'nested/photo.JPG',
		srcType: 'static',
		dimensions: null,
		durationInFrames: null,
		position: null,
	});
	expect(getAssetElementFromPath('movie.webm')).toEqual({
		type: 'asset',
		assetType: 'video',
		src: 'movie.webm',
		srcType: 'static',
		dimensions: null,
		durationInFrames: null,
		position: null,
	});
	expect(getAssetElementFromPath('audio.flac')).toEqual({
		type: 'asset',
		assetType: 'audio',
		src: 'audio.flac',
		srcType: 'static',
		dimensions: null,
		durationInFrames: null,
		position: null,
	});
	expect(getAssetElementFromPath('animation.apng')).toEqual({
		type: 'asset',
		assetType: 'animated-image',
		src: 'animation.apng',
		srcType: 'static',
		dimensions: null,
		durationInFrames: null,
		position: null,
	});
	expect(getAssetElementFromPath('animation.gif')).toEqual({
		type: 'asset',
		assetType: 'gif',
		src: 'animation.gif',
		srcType: 'static',
		dimensions: null,
		durationInFrames: null,
		position: null,
	});
	expect(getAssetElementFromPath('vector.SVG')).toEqual({
		type: 'asset',
		assetType: 'image',
		src: 'vector.SVG',
		srcType: 'static',
		dimensions: null,
		durationInFrames: null,
		position: null,
	});
});

test('maps dropped SVG files to image assets', () => {
	expect(
		getAssetElementForDroppedFile({
			fileType: {type: 'unknown'},
			src: 'vector.svg',
		}),
	).toEqual({
		type: 'asset',
		assetType: 'image',
		src: 'vector.svg',
		srcType: 'static',
		dimensions: null,
		durationInFrames: null,
		position: null,
	});
});

test('does not map unsupported existing static file paths', () => {
	expect(getAssetElementFromPath('data.json')).toBe(null);
	expect(getAssetElementFromPath('asset-without-extension')).toBe(null);
	expect(getAssetElementFromPath('nested\\photo.png')).toBe(null);
});
