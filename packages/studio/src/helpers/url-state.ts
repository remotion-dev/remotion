import type {CanvasContent} from 'remotion';
import {getOutputRoute} from './output-path';

type UrlHandling = 'query-string' | 'spa';

export const closedAllCanvasTabsStorageKey = 'remotion.closedAllCanvasTabs';
export const settingsRoute = '#settings';
const elementsRoute = '#elements';
const newTabRoute = '#new';

export const getSpecialTabType = (route: string) => {
	if (route === elementsRoute) {
		return 'elements';
	}

	if (route === settingsRoute) {
		return 'settings';
	}

	return route === newTabRoute ? 'new' : null;
};

export const getTabRoute = (content: CanvasContent | null) => {
	switch (content?.type) {
		case 'elements':
			return elementsRoute;
		case 'settings':
			return settingsRoute;
		case 'new':
			return newTabRoute;
		case 'composition':
			return `/${encodeURIComponent(content.compositionId)}`;
		case 'asset':
			return `/assets/${content.asset.split('/').map(encodeURIComponent).join('/')}`;
		case 'output':
			return getOutputRoute(content.path);
		default:
			return '/';
	}
};

const getUrlHandlingType = (): UrlHandling => {
	if (window.remotion_isReadOnlyStudio || window.remotion_browserStudio) {
		return 'query-string';
	}

	return 'spa';
};

export const getNavigationWindow = () => {
	if (window.remotion_browserStudio && window.parent !== window) {
		return window.parent;
	}

	return window;
};

export const getUrlForRoute = (route: string) => {
	if (getSpecialTabType(route)) {
		const base =
			getUrlHandlingType() === 'query-string'
				? getNavigationWindow().location.pathname
				: '/';
		return base + route;
	}

	if (getUrlHandlingType() === 'query-string') {
		return `${getNavigationWindow().location.pathname}?${route}`;
	}

	return route;
};

export const pushUrl = (url: string) => {
	getNavigationWindow().history.pushState({}, 'Studio', getUrlForRoute(url));
};

export const replaceUrl = (url: string) => {
	getNavigationWindow().history.replaceState({}, 'Studio', getUrlForRoute(url));
};

export const clearUrl = () => {
	window.location.href = window.location.pathname;
};

export const reloadUrl = () => {
	if (window.remotion_browserStudioReload) {
		window.remotion_browserStudioReload();
		return;
	}

	window.location.reload();
};

export const getRoute = () => {
	const {hash} = getNavigationWindow().location;
	if (getSpecialTabType(hash)) {
		return hash;
	}

	if (getUrlHandlingType() === 'query-string') {
		const route = getNavigationWindow().location.search.substring(1);
		if (route.startsWith('/')) {
			return route;
		}

		if (route !== '' && !route.includes('=') && !route.includes('&')) {
			return `/${route}`;
		}

		return '';
	}

	return window.location.pathname;
};
