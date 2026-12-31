import * as z from 'zod/mini';
import {elementLibraryFrameName} from './drag-transport';
import {isAllowedStudioProtocolPageOrigin} from './install-in-studio';

const messageSchema = z.object({
	protocol: z.literal('remotion-studio-protocol'),
	protocolVersion: z.literal(1),
	operation: z.literal('report-library-url'),
	navigationType: z.enum(['initial', 'push', 'replace', 'traverse']),
	key: z.nullable(z.string()),
	url: z.string(),
});

type LibraryNavigationMessage = z.infer<typeof messageSchema>;

const parseLibraryUrl = (value: string, origin: string): URL | null => {
	try {
		const url = new URL(value);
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

let subscription: {users: number; controller: AbortController} | null = null;

export const enableLibraryNavigation = (): (() => void) => {
	if (
		typeof window === 'undefined' ||
		window.parent === window ||
		window.name !== elementLibraryFrameName ||
		!isAllowedStudioProtocolPageOrigin(window.location.origin)
	) {
		return () => {};
	}

	if (subscription === null) {
		const controller = new AbortController();
		const {signal} = controller;
		subscription = {users: 0, controller};
		let lastUrl: string | null = null;

		const report = (
			navigationType: LibraryNavigationMessage['navigationType'],
		) => {
			if (signal.aborted || document.readyState !== 'complete') {
				return;
			}

			const {href, origin} = window.location;
			if (!parseLibraryUrl(href, origin)) {
				return;
			}

			lastUrl = href;
			window.parent.postMessage(
				{
					protocol: 'remotion-studio-protocol',
					protocolVersion: 1,
					operation: 'report-library-url',
					navigationType,
					key: window.navigation?.currentEntry?.key ?? null,
					url: href,
				} satisfies LibraryNavigationMessage,
				'*',
			);
		};

		if (window.navigation) {
			window.navigation.addEventListener(
				'currententrychange',
				({navigationType}) => {
					if (
						navigationType === 'push' ||
						navigationType === 'replace' ||
						navigationType === 'traverse'
					) {
						report(navigationType);
					}
				},
				{signal},
			);
		} else {
			const {history} = window;
			for (const method of ['pushState', 'replaceState'] as const) {
				const original = history[method];
				const observe: History[typeof method] = function (
					this: History,
					...args
				) {
					original.apply(this, args);
					report(method === 'pushState' ? 'push' : 'replace');
				};

				history[method] = observe;
				signal.addEventListener('abort', () => {
					if (history[method] === observe) {
						history[method] = original;
					}
				});
			}

			window.addEventListener('popstate', () => report('traverse'), {signal});
			window.addEventListener(
				'hashchange',
				() => {
					if (window.location.href !== lastUrl) {
						report('push');
					}
				},
				{signal},
			);
		}

		window.addEventListener(
			'pageshow',
			({persisted}) => {
				if (persisted) {
					report('traverse');
				}
			},
			{signal},
		);

		if (document.readyState === 'complete') {
			report('initial');
		} else {
			window.addEventListener('load', () => report('initial'), {
				once: true,
				signal,
			});
		}
	}

	const current = subscription;
	current.users++;
	let active = true;
	return () => {
		if (!active) {
			return;
		}

		active = false;
		current.users--;
		if (current.users === 0) {
			current.controller.abort();
			subscription = null;
		}
	};
};

export const parseLibraryNavigationMessage = (event: MessageEvent) => {
	const message = z.safeParse(messageSchema, event.data);
	if (!message.success || !isAllowedStudioProtocolPageOrigin(event.origin)) {
		return null;
	}

	const {navigationType, key} = message.data;
	const url = parseLibraryUrl(message.data.url, event.origin);
	if (!url) {
		return null;
	}

	return {type: 'report-library-url', url, navigationType, key} as const;
};
