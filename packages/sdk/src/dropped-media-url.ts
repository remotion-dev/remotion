const isHttpUrl = (value: string): boolean => {
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
};

const decodeHtmlAttribute = (value: string): string => {
	return value
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>');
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
	const imgSrc = html.match(
		/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i,
	);
	const match = imgSrc?.[1] ?? imgSrc?.[2] ?? imgSrc?.[3] ?? null;
	if (match) {
		const decoded = decodeHtmlAttribute(match.trim());
		if (isHttpUrl(decoded)) {
			return decoded;
		}
	}

	const fallback = html.match(/https?:\/\/[^\s"'<>]+/i)?.[0] ?? null;
	return fallback && isHttpUrl(fallback) ? decodeHtmlAttribute(fallback) : null;
};

const isInSrcset = (image: HTMLImageElement, url: URL): boolean => {
	return (image.getAttribute('srcset') ?? '')
		.split(/\s+[\d.]+[wx]\s*,?\s*|,\s+/)
		.some((candidate) => {
			if (candidate.trim() === '') {
				return false;
			}

			try {
				// Chromium leaves the addresses relative to a page that is not known here.
				const {origin, pathname, search} = new URL(
					candidate.trim(),
					url.origin,
				);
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

	const src = images[0].getAttribute('src')?.trim() ?? '';
	if (!isHttpUrl(src)) {
		return null;
	}

	return uriListUrl !== null && isInSrcset(images[0], new URL(uriListUrl))
		? uriListUrl
		: new URL(src).href;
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
	return isHttpUrl(plainText) ? plainText : null;
};
