export const getLocalSvgFragmentId = (
	source: string,
	element: Element,
): string | null => {
	let url: URL;
	let id: string;
	try {
		url = new URL(source, element.ownerDocument.baseURI);
		id = decodeURIComponent(url.hash.slice(1));
	} catch {
		// Malformed resource URLs do not resolve a fragment in the browser.
		return null;
	}

	const documentUrl = new URL(element.ownerDocument.URL);
	if (
		url.origin !== documentUrl.origin ||
		url.pathname !== documentUrl.pathname ||
		url.search !== documentUrl.search ||
		!url.hash
	)
		return null;
	return id;
};

export const getFragmentTarget = (element: Element, id: string) => {
	const root = element.getRootNode();
	return (
		root instanceof ShadowRoot ? root : element.ownerDocument
	).getElementById(id);
};
