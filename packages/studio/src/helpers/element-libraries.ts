import {StudioProtocolInternals} from '@remotion/studio-protocol';
import {
	elementLibraries,
	type StudioElementLibrary,
} from '@remotion/studio-shared';

export const curatedElementLibraries = elementLibraries.map(
	({libraryUrl, displayName, captionStylesUrl, bannerUrl}) => ({
		url: new URL(libraryUrl).href,
		displayName,
		captionStylesUrl,
		bannerUrl: bannerUrl
			? new URL(bannerUrl, 'https://www.remotion.dev').href
			: null,
	}),
);

export const getElementLibrary = (
	libraryUrl: string,
	libraries: readonly StudioElementLibrary[],
): StudioElementLibrary | null => {
	return (
		libraries.find((library) => library.url === libraryUrl) ??
		curatedElementLibraries.find((library) => library.url === libraryUrl) ??
		null
	);
};

export const isElementLibraryUpdateApplied = (
	previousUrl: string,
	library: StudioElementLibrary,
	libraries: readonly StudioElementLibrary[],
): boolean => {
	return (
		libraries.some(
			(current) =>
				current.url === library.url &&
				current.displayName === library.displayName,
		) &&
		(previousUrl === library.url ||
			!libraries.some((current) => current.url === previousUrl))
	);
};

export const isElementLibraryOrderApplied = (
	order: readonly string[],
	libraries: readonly StudioElementLibrary[],
): boolean => {
	const urls = libraries.map((library) => library.url);
	const expected = order.filter((url) => urls.includes(url));
	const actual = urls.filter((url) => order.includes(url));
	return (
		actual.length === expected.length &&
		actual.every((url, index) => url === expected[index])
	);
};

export const isElementLibraryMessage = (
	event: MessageEvent,
	context: 'elements' | 'captions',
) => {
	if (
		!event.source ||
		!StudioProtocolInternals.isAllowedStudioProtocolPageOrigin(event.origin)
	) {
		return false;
	}

	return Array.from(
		document.querySelectorAll<HTMLIFrameElement>(
			`iframe[data-remotion-element-library="${context}"]`,
		),
	).some((iframe) => iframe.contentWindow === event.source);
};
