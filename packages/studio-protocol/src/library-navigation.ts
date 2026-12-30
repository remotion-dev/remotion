import {elementLibraryFrameName} from './drag-transport';
import {isAllowedStudioProtocolPageOrigin} from './install-in-studio';

const isLibraryFrame = () =>
	typeof window !== 'undefined' &&
	window.parent !== window &&
	window.name === elementLibraryFrameName &&
	isAllowedStudioProtocolPageOrigin(window.location.origin);

const parseLibraryUrl = (
	value: unknown,
	origin: string,
	base: string | null,
): URL | null => {
	if (typeof value !== 'string') {
		return null;
	}

	try {
		const url = new URL(value, base ?? undefined);
		if (
			url.origin !== origin ||
			(url.protocol !== 'https:' && url.protocol !== 'http:') ||
			url.username ||
			url.password
		) {
			return null;
		}

		return url;
	} catch {
		return null;
	}
};

const protocol = {
	protocol: 'remotion-studio-protocol',
	protocolVersion: 1,
} as const;

export const reportLibraryUrl = (url?: string): void => {
	if (!isLibraryFrame()) {
		return;
	}

	const {href, origin} = window.location;
	const parsed = parseLibraryUrl(url ?? href, origin, href);
	if (parsed) {
		window.parent.postMessage(
			{...protocol, operation: 'report-library-url', url: parsed.href},
			'*',
		);
	}
};

export const registerBackHandler = (
	handler: (url: string) => void,
): (() => void) => {
	if (!isLibraryFrame() || typeof MessageChannel === 'undefined') {
		return () => {};
	}

	let port: MessagePort | null = null;
	const connect = () => {
		const {port1, port2} = new MessageChannel();
		port = port1;
		port1.onmessage = (event) => {
			const url = parseLibraryUrl(event.data, window.location.origin, null);
			if (url) {
				handler(url.href);
			}
		};

		window.parent.postMessage(
			{...protocol, operation: 'register-back-handler'},
			'*',
			[port2],
		);
	};

	const disconnect = () => {
		if (port) {
			port.onmessage = null;
			port.postMessage(null);
			port.close();
			port = null;
		}
	};

	const onPageShow = (event: PageTransitionEvent) => {
		if (event.persisted && !port) {
			connect();
		}
	};

	connect();
	window.addEventListener('pagehide', disconnect);
	window.addEventListener('pageshow', onPageShow);
	return () => {
		window.removeEventListener('pagehide', disconnect);
		window.removeEventListener('pageshow', onPageShow);
		disconnect();
	};
};

export const parseLibraryNavigationMessage = (event: MessageEvent) => {
	const {data, origin, ports} = event;
	if (
		data?.protocol !== protocol.protocol ||
		data.protocolVersion !== protocol.protocolVersion
	) {
		return null;
	}

	if (data.operation === 'register-back-handler' && ports[0]) {
		return {type: 'register-back-handler', port: ports[0]} as const;
	}

	if (data.operation === 'report-library-url') {
		const url = parseLibraryUrl(data.url, origin, null);
		if (url) {
			return {type: 'report-library-url', url} as const;
		}
	}

	return null;
};
