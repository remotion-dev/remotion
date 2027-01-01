import {expect, test} from 'bun:test';
import {getDroppedMediaUrl} from '../dropped-media-url';

// The drags of images and links are shortened recordings of Chromium 159 and Firefox 159.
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
		'image with several sizes, relative to the page',
		{
			'text/uri-list': 'https://site.test/dir/img/a-640.png',
			'text/html':
				'<img src="https://site.test/dir/img/a-320.png" srcset="img/a-320.png 80w, img/a-640.png 160w" sizes="80px">',
		},
		'https://site.test/dir/img/a-640.png',
	],
	[
		'image with several sizes on two hosts',
		{
			'text/uri-list': 'https://site.test/b.png',
			'text/html': '<img src="https://cdn.test/a.png" srcset="/b.png 2x">',
		},
		'https://site.test/b.png',
	],
	[
		'image with several sizes inside a link to the home page',
		{
			'text/uri-list': 'https://site.test/',
			'text/html':
				'<img src="https://site.test/small.png" srcset="small.png 1x, big.png 2x">',
		},
		'https://site.test/small.png',
	],
	[
		'image with a placeholder and several sizes',
		{
			'text/uri-list': 'https://cdn.test/a-400.jpg',
			'text/html':
				'<img src="data:image/gif;base64,AAAA" srcset="https://cdn.test/a-400.jpg 400w, https://cdn.test/a-800.jpg 800w">',
		},
		'https://cdn.test/a-400.jpg',
	],
	[
		'image with a placeholder and several sizes inside a link',
		{
			'text/uri-list': 'https://site.test/page',
			'text/html':
				'<img src="data:image/gif;base64,AAAA" srcset="https://cdn.test/a-400.jpg 400w, //cdn.test/a-800.jpg 800w">',
		},
		'https://cdn.test/a-800.jpg',
	],
	[
		'link that contains two images',
		{
			'text/uri-list': 'https://site.test/page',
			'text/html':
				'<a href="https://site.test/page"><img src="https://site.test/badge.png"><img src="https://site.test/photo.png"></a>',
		},
		'https://site.test/page',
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
				'<img src="https://site.test/photo.png" data-src="https://shop.test/hi.png">',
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
				'<span>Read </span><a href="https://site.test/page">this</a><img src="https://site.test/photo.png?a=1&amp;b=2"><span> now</span>',
		},
		'https://site.test/photo.png?a=1&b=2',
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
		'video in HTML',
		{'text/html': '<video src="https://example.com/clip.mp4"></video>'},
		'https://example.com/clip.mp4',
	],
	[
		'audio source in HTML',
		{
			'text/html':
				'<audio><source src="https://example.com/sound.mp3"></audio>',
		},
		'https://example.com/sound.mp3',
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

test.each<[string, Record<string, string>, string | null]>([
	[
		'a sentence that starts with a URL',
		{
			'text/plain': 'https://example.com/page is great',
			'text/html': '<p>https://example.com/page is great</p>',
		},
		null,
	],
	[
		'selected text with a link',
		{
			'text/plain': 'Read this page now',
			'text/html':
				'<p>Read <a href="https://example.com/page">this page</a> now</p>',
		},
		null,
	],
	[
		'inline SVG',
		{
			'text/html': '<svg xmlns="http://www.w3.org/2000/svg"><rect /></svg>',
		},
		null,
	],
	[
		'selected text mentioning a URL',
		{
			'text/plain': 'See https://example.com/page for details',
			'text/html': '<p>See https://example.com/page for details</p>',
		},
		null,
	],
])('ignores non-media URLs in HTML: %s', (_, data, expected) => {
	expect(
		getDroppedMediaUrl({
			dataTransfer: {
				getData: (type: string) => data[type] ?? '',
			} as unknown as DataTransfer,
		}),
	).toBe(expected);
});
