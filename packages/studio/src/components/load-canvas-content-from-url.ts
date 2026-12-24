import type {CanvasContent} from 'remotion';
import {getRoute, settingsRoute} from '../helpers/url-state';

export const deriveCanvasContentFromRoute = (
	route: string,
): CanvasContent | null => {
	if (route === settingsRoute) {
		return {type: 'settings'};
	}

	const substrings = route.split('/').filter(Boolean);

	// CJK-named composition IDs are not automatically reselected after page refresh
	const lastPart = substrings[substrings.length - 1];

	if (substrings[0] === 'assets') {
		if (!lastPart || substrings.length === 1) {
			return null;
		}

		return {
			type: 'asset',
			asset: decodeURIComponent(route.substring('/assets/'.length)),
		};
	}

	if (substrings[0] === 'outputs') {
		if (!lastPart || substrings.length === 1) {
			return null;
		}

		return {
			type: 'output',
			path: decodeURIComponent(route.substring('/outputs/'.length)),
		};
	}

	if (lastPart) {
		return {
			type: 'composition',
			compositionId: decodeURIComponent(lastPart),
		};
	}

	return null;
};

export const deriveCanvasContentFromUrl = (): CanvasContent | null => {
	return deriveCanvasContentFromRoute(getRoute());
};
