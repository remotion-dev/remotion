import type {ApiRoutes} from '@remotion/studio-shared';
import {httpGetStream} from '../../helpers/http-get';
import type {ApiHandler} from '../api-types';
import {ensureRemoteUrlIsAllowed} from './download-remote-asset';

const maxHeadSize = 1024 * 1024;

export const elementLibraryFaviconHandler: ApiHandler<
	ApiRoutes['/api/element-library-favicon']['Request'],
	ApiRoutes['/api/element-library-favicon']['Response']
> = async ({input}) => {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 5000);
	try {
		const response = await httpGetStream({
			url: new URL(input.url),
			headers: {accept: 'text/html'},
			signal: controller.signal,
			maxRedirects: 5,
			validateUrl: ensureRemoteUrlIsAllowed,
		});
		if (response.statusCode < 200 || response.statusCode >= 300) {
			response.stream.destroy();
			return null;
		}

		const decoder = new TextDecoder();
		let remaining = maxHeadSize;
		let html = '';
		let headEnd = -1;
		for await (const chunk of response.stream) {
			html += decoder.decode(chunk.subarray(0, remaining), {stream: true});
			headEnd = html.search(/<\/head\s*>/i);
			if (headEnd !== -1) break;
			remaining -= chunk.byteLength;
			if (remaining <= 0) return null;
		}

		if (headEnd === -1) return null;
		const head =
			html
				.slice(0, headEnd)
				.match(/<(?:link|base|meta)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)
				?.filter((tag) => !/^<meta\b/i.test(tag) || /og:image/i.test(tag))
				.join('') ?? '';
		return {head, url: response.url.href};
	} catch {
		return null;
	} finally {
		clearTimeout(timeout);
	}
};
