const isHttpUrl = (value: string): boolean => {
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
};

// A sentence that only starts with an address would also parse as one.
const isOnlyHttpUrl = (value: string): boolean => {
	return !/\s/.test(value) && isHttpUrl(value);
};

const getUrlFromUriList = (uriList: string): string | null => {
	const lines = uriList.split(/\r?\n/g);
	for (const line of lines) {
		const trimmed = line.trim();
		if (trimmed === '' || trimmed.startsWith('#')) {
			continue;
		}

		if (isHttpUrl(trimmed)) {
			return trimmed;
		}
	}

	return null;
};

const getUrlFromHtml = (html: string): string | null => {
	if (html === '') {
		return null;
	}

	const {body} = new DOMParser().parseFromString(html, 'text/html');
	for (const media of body.querySelectorAll('img, video, audio, source')) {
		const src = media.getAttribute('src')?.trim() ?? '';
		if (isHttpUrl(src)) {
			return src;
		}
	}

	const text = body.textContent?.trim() ?? '';
	return isOnlyHttpUrl(text) ? text : null;
};

const isInSrcset = (candidates: string[], url: URL): boolean => {
	return candidates.some((candidate) => {
		try {
			// Chromium leaves the addresses relative to a page that is not known here.
			const {origin, pathname, search} = new URL(candidate, url.origin);
			return (
				origin === url.origin &&
				(url.pathname + url.search).endsWith(pathname + search)
			);
		} catch {
			return false;
		}
	});
};

// If an image inside a link is dragged, the uri-list contains the link.
const getDraggedImageUrl = (
	dataTransfer: DataTransfer,
	uriListUrl: string | null,
): string | null => {
	// Only Firefox sets it, to the image under the pointer.
	const firefoxUrl = dataTransfer.getData('application/x-moz-file-promise-url');
	if (isHttpUrl(firefoxUrl)) {
		return firefoxUrl;
	}

	const html = dataTransfer.getData('text/html');
	if (html === '' || dataTransfer.getData('text/uri-list') === '') {
		return null;
	}

	const {body} = new DOMParser().parseFromString(html, 'text/html');
	const images = body.querySelectorAll('img');
	// With text, it is a link that also contains an icon.
	if (images.length !== 1 || body.textContent?.trim()) {
		return null;
	}

	const candidates = (images[0].getAttribute('srcset') ?? '')
		.split(/\s+[\d.]+[wx]\s*,?\s*|,\s+/)
		.map((candidate) => candidate.trim())
		.filter((candidate) => candidate !== '');
	if (uriListUrl !== null && isInSrcset(candidates, new URL(uriListUrl))) {
		return uriListUrl;
	}

	// The src of a lazy image can be a placeholder. The last candidate is usually the largest.
	const url = [
		images[0].getAttribute('src')?.trim() ?? '',
		...candidates.reverse(),
	]
		.map((candidate) =>
			candidate.startsWith('//') ? `https:${candidate}` : candidate,
		)
		.find(isHttpUrl);
	return url ? new URL(url).href : null;
};

/**
 * @description Returns the address of the media in a drop, or null if there is none.
 * @see [Documentation](https://www.remotion.dev/docs/sdk/get-dropped-media-url)
 */
export const getDroppedMediaUrl = ({
	dataTransfer,
}: {
	dataTransfer: DataTransfer;
}): string | null => {
	const uriListUrl = getUrlFromUriList(dataTransfer.getData('text/uri-list'));
	const url =
		getDraggedImageUrl(dataTransfer, uriListUrl) ??
		uriListUrl ??
		getUrlFromHtml(dataTransfer.getData('text/html'));
	if (url !== null) {
		return url;
	}

	const plainText = dataTransfer.getData('text/plain').trim();
	return isOnlyHttpUrl(plainText) ? plainText : null;
};
