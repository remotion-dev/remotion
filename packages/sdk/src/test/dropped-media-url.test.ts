import {expect, test} from 'bun:test';
import {getDroppedMediaUrl} from '../dropped-media-url';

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
	[
		'uri-list with a comment and a file',
		{
			'text/uri-list':
				'# comment\r\nfile:///tmp/image.png\r\nhttps://example.com/image.png',
		},
		'https://example.com/image.png',
	],
	[
		'HTML of an image inside a link',
		{
			'text/html':
				'<a href="https://example.com"><img src="https://img.example.com/photo.jpg?size=large&amp;x=1"></a>',
		},
		'https://img.example.com/photo.jpg?size=large&x=1',
	],
	[
		'address in HTML',
		{'text/html': '<p>https://example.com/image.webp</p>'},
		'https://example.com/image.webp',
	],
])('address of a drag: %s', (_, data, expected) => {
	expect(
		getDroppedMediaUrl({
			dataTransfer: {
				getData: (type: string) => data[type] ?? '',
			} as unknown as DataTransfer,
		}),
	).toBe(expected);
});
