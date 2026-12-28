import {expect, test} from 'bun:test';
import {
	getRemoteAssetUrlFromDataTransfer,
	getRemoteAssetUrlFromHtml,
	getRemoteAssetUrlFromUriList,
} from '../helpers/remote-asset-drag';

test('extracts the first HTTP URL from a uri-list', () => {
	expect(
		getRemoteAssetUrlFromUriList(
			'# comment\r\nfile:///tmp/image.png\r\nhttps://example.com/image.png',
		),
	).toBe('https://example.com/image.png');
});

test('extracts image sources from HTML drag data', () => {
	expect(
		getRemoteAssetUrlFromHtml(
			'<a href="https://example.com"><img src="https://img.example.com/photo.jpg?size=large&amp;x=1"></a>',
		),
	).toBe('https://img.example.com/photo.jpg?size=large&x=1');
});

test('falls back to HTTP URLs in HTML drag data', () => {
	expect(
		getRemoteAssetUrlFromHtml('<p>https://example.com/image.webp</p>'),
	).toBe('https://example.com/image.webp');
});

// The data was recorded in Chromium 159 and Firefox 159.
test.each<[string, Record<string, string>, string | null]>([
	[
		'image',
		{
			'text/uri-list': 'https://site.test/photo.png?a=1&b=2',
			'text/html':
				'<img alt="x" src="https://site.test/photo.png?a=1&amp;b=2">',
		},
		'https://site.test/photo.png?a=1&b=2',
	],
	[
		'image inside a link, Chromium',
		{
			'text/uri-list': 'https://site.test/page',
			'text/html':
				'<img alt="x" src="https://site.test/photo.png?a=1&amp;b=2">',
		},
		'https://site.test/photo.png?a=1&b=2',
	],
	[
		'image inside a link with a caption, Firefox',
		{
			'text/uri-list': 'https://site.test/page',
			'text/html':
				'<a href="https://site.test/page"><img src="https://site.test/photo.png"> Caption</a>',
			'text/plain': 'https://site.test/page',
			'application/x-moz-file-promise-url': 'https://site.test/photo.png',
		},
		'https://site.test/photo.png',
	],
	[
		'image with several sizes',
		{
			'text/uri-list': 'https://site.test/big.png',
			'text/html':
				'<img src="https://site.test/small.png" srcset="/small.png 1x, /big.png 2x">',
		},
		'https://site.test/big.png',
	],
	[
		'image with several sizes inside a link',
		{
			'text/uri-list': 'https://site.test/page',
			'text/html':
				'<img src="https://site.test/small.png" srcset="/small.png 1x, /big.png 2x">',
		},
		'https://site.test/small.png',
	],
	[
		'lazy image inside a link',
		{
			'text/uri-list': 'https://site.test/page',
			'text/html':
				'<img src="https://site.test/photo.png" data-src="https://site.test/{width}.png">',
		},
		'https://site.test/photo.png',
	],
	[
		'image without an http address inside a link',
		{
			'text/uri-list': 'https://site.test/page',
			'text/html': '<img src="data:image/png;base64,AAAA">',
		},
		'https://site.test/page',
	],
	[
		'text of a link that contains an icon',
		{
			'text/plain': 'https://site.test/video.mp4',
			'text/uri-list': 'https://site.test/video.mp4',
			'text/html':
				'<a href="https://site.test/video.mp4"><b>Movie</b><img src="https://site.test/icon.png"></a>',
		},
		'https://site.test/video.mp4',
	],
	[
		'selected text with an image',
		{
			'text/plain': 'Read x now',
			'text/html':
				'<span>Read </span><img src="https://site.test/photo.png"><span> now</span>',
		},
		'https://site.test/photo.png',
	],
	[
		'address as text',
		{'text/plain': 'https://site.test/a.png'},
		'https://site.test/a.png',
	],
	['text', {'text/plain': 'Hello', 'text/html': '<b>Hello</b>'}, null],
])('address of a drag: %s', (_, data, expected) => {
	expect(
		getRemoteAssetUrlFromDataTransfer({
			getData: (type: string) => data[type] ?? '',
		} as unknown as DataTransfer),
	).toBe(expected);
});
