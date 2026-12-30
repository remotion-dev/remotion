import {expect, test} from 'bun:test';
import {getAssetType, type AssetType} from '../index';

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

const bytes = (parts: Record<number, readonly number[]>, length = 256) => {
	const data = new Uint8Array(length);
	for (const [offset, part] of Object.entries(parts)) {
		data.set(part, Number(offset));
	}

	return data;
};

const pngHeader = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10];

const files: Record<string, {contents: Uint8Array; type: AssetType | null}> = {
	png: {contents: bytes({0: pngHeader}), type: 'image'},
	jpeg: {contents: bytes({0: [0xff, 0xd8, 0xff, 0xe0]}), type: 'image'},
	jxl: {contents: bytes({0: [0xff, 0x0a]}), type: 'image'},
	bmp: {contents: bytes({0: ascii('BM')}), type: 'image'},
	'static WebP': {
		contents: bytes({0: ascii('RIFF'), 8: ascii('WEBPVP8X'), 16: [10]}),
		type: 'image',
	},
	'animated WebP': {
		contents: bytes({
			0: ascii('RIFF'),
			8: ascii('WEBPVP8X'),
			16: [10],
			20: [0x02],
			30: ascii('ANIM'),
		}),
		type: 'animated-image',
	},
	apng: {
		contents: bytes({
			0: pngHeader,
			8: [0, 0, 0, 13, ...ascii('IHDR')],
			33: [0, 0, 0, 8, ...ascii('acTL')],
		}),
		type: 'animated-image',
	},
	gif: {contents: bytes({0: ascii('GIF89a')}), type: 'gif'},
	avi: {
		contents: bytes({0: ascii('RIFF'), 8: ascii('AVI ')}),
		type: 'video',
	},
	webm: {contents: bytes({0: [0x1a, 0x45, 0xdf, 0xa3]}), type: 'video'},
	mp4: {contents: bytes({4: ascii('ftypisom')}), type: 'video'},
	'transport stream': {
		contents: bytes({0: [0x47], 188: [0x47]}),
		type: 'video',
	},
	wav: {
		contents: bytes({0: ascii('RIFF'), 8: ascii('WAVE')}),
		type: 'audio',
	},
	mp3: {contents: bytes({0: [...ascii('ID3'), 3]}), type: 'audio'},
	aac: {contents: bytes({0: [0xff, 0xf1]}), type: 'audio'},
	flac: {contents: bytes({0: ascii('fLaC')}), type: 'audio'},
	'M3U playlist': {contents: bytes({0: ascii('#EXTM3U')}), type: null},
	pdf: {contents: bytes({0: ascii('%PDF')}), type: null},
	text: {contents: bytes({0: ascii('hello')}), type: null},
	'empty file': {contents: new Uint8Array(), type: null},
};

test('recognizes a file by its first bytes and ignores a wrong ending', () => {
	for (const [name, {contents, type}] of Object.entries(files)) {
		for (const src of ['file', 'file.png', 'file.mp3', 'file.json']) {
			expect([name, src, getAssetType({src, contents})]).toEqual([
				name,
				src,
				type,
			]);
		}
	}
});

test('recognizes an SVG by its name, unless the bytes are another file type', () => {
	const svg = new TextEncoder().encode(
		'<svg xmlns="http://www.w3.org/2000/svg">',
	);
	expect(getAssetType({src: 'vector.svg', contents: svg})).toBe('image');
	expect(getAssetType({src: 'nested/vector.SVG', contents: svg})).toBe('image');
	expect(getAssetType({src: 'vector', contents: svg})).toBe(null);
	expect(getAssetType({src: 'vector.txt', contents: svg})).toBe(null);
	expect(getAssetType({src: 'nested\\vector.svg', contents: svg})).toBe(null);
	expect(
		getAssetType({src: 'vector.svg', contents: files['M3U playlist'].contents}),
	).toBe(null);
	expect(getAssetType({src: 'vector.svg', contents: files.webm.contents})).toBe(
		'video',
	);
});

test('decides by the ending if the contents are not known', () => {
	const endings: Record<AssetType, string[]> = {
		image: ['png', 'jpg', 'jpeg', 'jxl', 'avif', 'webp', 'bmp', 'svg'],
		'animated-image': ['apng'],
		gif: ['gif'],
		video: ['mp4', 'm4v', 'mov', 'avi', 'webm', 'm2ts'],
		audio: ['wav', 'mp3', 'm4a', 'aac', 'flac'],
	};
	for (const [type, extensions] of Object.entries(endings)) {
		for (const extension of extensions) {
			for (const src of [
				`file.${extension}`,
				`nested/photo.${extension.toUpperCase()}`,
				`/v1.2/a.b.${extension}`,
			]) {
				expect([src, getAssetType({src, contents: null})]).toEqual([
					src,
					type as AssetType,
				]);
			}
		}
	}
});

test('refuses paths without a known ending', () => {
	for (const src of [
		'',
		'data.json',
		'playlist.m3u',
		'asset-without-extension',
		'png',
		'file.',
		'nested\\photo.png',
	]) {
		expect([src, getAssetType({src, contents: null})]).toEqual([src, null]);
	}
});
