import {useContext, useEffect, useState} from 'react';
import {callApi} from '../components/call-api';
import {getBrowserStudioOperations} from './browser-studio-operations';
import {StudioServerConnectionCtx} from './client-id';

type LibraryImages = {
	readonly favicons: string[];
	readonly ogImage: string | null;
};

const requests = new Map<string, Promise<LibraryImages>>();

const resolveHttpUrl = (value: string | null, baseUrl: string) => {
	if (!value?.trim()) return null;
	try {
		const resolved = new URL(value, baseUrl);
		return resolved.protocol === 'http:' || resolved.protocol === 'https:'
			? resolved
			: null;
	} catch {
		return null;
	}
};

const getElementLibraryImages = ({
	url,
	canFetchHead,
}: {
	url: string;
	canFetchHead: boolean;
}): Promise<LibraryImages> => {
	const parsedUrl = new URL(url);
	parsedUrl.hash = '';
	const key = `${canFetchHead}:${parsedUrl.href}`;
	const cached = requests.get(key);
	if (cached) return cached;

	const {hostname} = parsedUrl;
	const isLocal =
		!hostname.includes('.') ||
		['.localhost', '.local', '.internal', '.test'].some((suffix) =>
			hostname.endsWith(suffix),
		) ||
		/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) ||
		hostname.startsWith('[');

	const request = (async () => {
		const page =
			canFetchHead && !isLocal
				? await callApi('/api/element-library-favicon', {url}).catch(() => null)
				: null;
		const icons: {url: string; priority: number}[] = [];
		let ogImage: string | null = null;
		if (page) {
			const doc = new DOMParser().parseFromString(page.head, 'text/html');
			const baseHref = doc.querySelector('base[href]')?.getAttribute('href');
			const baseUrl =
				resolveHttpUrl(baseHref ?? null, page.url)?.href ?? page.url;
			for (const meta of doc.querySelectorAll(
				'meta[property="og:image" i], meta[name="og:image" i]',
			)) {
				const image = resolveHttpUrl(meta.getAttribute('content'), baseUrl);
				if (image) {
					ogImage = image.href;
					break;
				}
			}

			for (const link of doc.querySelectorAll('link[rel][href]')) {
				const rel = link.getAttribute('rel')?.toLowerCase().split(/\s+/) ?? [];
				if (!rel.includes('icon') && !rel.includes('apple-touch-icon'))
					continue;
				const icon = resolveHttpUrl(link.getAttribute('href'), baseUrl);
				if (!icon) continue;
				const isSvg =
					link.getAttribute('type') === 'image/svg+xml' ||
					icon.pathname.endsWith('.svg');
				icons.push({
					url: icon.href,
					priority: rel.includes('icon') ? (isSvg ? 0 : 1) : 2,
				});
			}
		}

		return {
			ogImage,
			favicons: [
				...new Set([
					...icons
						.sort((a, b) => a.priority - b.priority)
						.map((icon) => icon.url),
					new URL('/favicon.ico', page?.url ?? parsedUrl).href,
				]),
			],
		};
	})();
	requests.set(key, request);
	return request;
};

export const useElementLibraryImages = (url: string) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const canFetchHead =
		previewServerState.type === 'connected' &&
		getBrowserStudioOperations() === null;
	const [loaded, setLoaded] = useState<{
		url: string;
		images: LibraryImages;
	} | null>(null);

	useEffect(() => {
		let cancelled = false;
		getElementLibraryImages({url, canFetchHead}).then((images) => {
			if (!cancelled) setLoaded({url, images});
		});
		return () => {
			cancelled = true;
		};
	}, [canFetchHead, url]);

	return loaded?.url === url ? loaded.images : null;
};
