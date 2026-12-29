import type {LogLevel} from './log.js';
import {isEqualOrBelowLogLevel, Log} from './log.js';

type InjectedStyle = {
	users: number;
	blocked: boolean;
	remove: () => void;
};

const injected = new WeakMap<
	Document | CSSStyleSheet,
	Map<string, InjectedStyle>
>();
const warned = new WeakSet<Document>();
const cspDocs = 'https://remotion.dev/docs/miscellaneous/csp';

const warnOnce = (logLevel: LogLevel, message: string) => {
	if (warned.has(document) || !isEqualOrBelowLogLevel(logLevel, 'warn')) {
		return;
	}

	warned.add(document);
	Log.warn({logLevel, tag: null}, message);
};

const insertRules = (sheet: CSSStyleSheet, css: string) => {
	const parsed = new CSSStyleSheet();
	parsed.replaceSync(css);
	const owned = new Set<CSSRule>();
	const remove = () => {
		for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
			if (owned.has(sheet.cssRules[i])) {
				sheet.deleteRule(i);
			}
		}
	};

	try {
		for (const rule of Array.from(parsed.cssRules).reverse()) {
			sheet.insertRule(rule.cssText, 0);
			owned.add(sheet.cssRules[0]);
		}
	} catch (err) {
		if (owned.size > 0) {
			remove();
		}

		throw new Error(
			`Could not insert rules into the data-remotion-styles stylesheet. Use an empty, same-origin stylesheet. See ${cspDocs}`,
			{cause: err},
		);
	}

	return remove;
};

const inject = (
	css: string,
	sheet: CSSStyleSheet | null,
	logLevel: LogLevel | null,
): (() => void) => {
	if (typeof document === 'undefined') {
		return () => {};
	}

	const target = sheet ?? document;
	const styles = injected.get(target) ?? new Map<string, InjectedStyle>();
	let entry = styles.get(css);
	if (!entry) {
		if (sheet) {
			entry = {users: 0, blocked: false, remove: insertRules(sheet, css)};
		} else {
			const style = document.createElement('style');
			style.textContent = css;
			document.head.prepend(style);
			entry = {
				users: 0,
				blocked: style.sheet === null,
				remove: () => style.remove(),
			};
		}

		styles.set(css, entry);
		injected.set(target, styles);
	}

	if (entry.blocked && logLevel) {
		warnOnce(
			logLevel,
			`Remotion could not apply its default styles. Your Content Security Policy (CSP) may be blocking inline styles. You can provide a stylesheet using the data-remotion-styles attribute. See ${cspDocs}`,
		);
	}

	entry.users++;
	let disposed = false;
	return () => {
		if (disposed) {
			return;
		}

		disposed = true;
		entry.users--;
		if (entry.users === 0) {
			entry.remove();
			styles.delete(css);
		}
	};
};

export const hasRemotionStyles = () =>
	typeof document !== 'undefined' &&
	document.head.querySelector('[data-remotion-styles]') !== null;

const getRemotionStyleElement = () => {
	if (typeof document === 'undefined') {
		return null;
	}

	const elements = document.head.querySelectorAll<
		HTMLStyleElement | HTMLLinkElement
	>('[data-remotion-styles]');
	if (elements.length === 0) {
		return null;
	}

	if (elements.length > 1) {
		throw new Error(
			`Found multiple elements with data-remotion-styles. Use only one per document. See ${cspDocs}`,
		);
	}

	return elements[0];
};

const getSheet = (element: HTMLStyleElement | HTMLLinkElement) => {
	const {sheet, media} = element;
	if (
		!sheet ||
		sheet.disabled ||
		(media && !window.matchMedia(media).matches)
	) {
		throw new Error(
			`The data-remotion-styles stylesheet must be loaded, active and allowed by the Content Security Policy. See ${cspDocs}`,
		);
	}

	return sheet;
};

const isPending = (
	element: HTMLStyleElement | HTMLLinkElement,
): element is HTMLLinkElement =>
	element instanceof HTMLLinkElement &&
	element.matches('[rel~="stylesheet" i]') &&
	!element.disabled &&
	!element.sheet;

const waitForStylesheet = (
	link: HTMLLinkElement,
	signal: AbortSignal | null,
	timeoutInMilliseconds: number,
	previewLogLevel: LogLevel | null,
) => {
	let cleanup: () => void;
	return new Promise<void>((resolve, reject) => {
		const stylesheet = `the data-remotion-styles stylesheet at ${link.href}. See ${cspDocs}`;
		const complete = () => resolve();
		const onError = () => reject(new Error(`Failed to load ${stylesheet}`));
		const timer = setTimeout(() => {
			if (previewLogLevel) {
				warnOnce(previewLogLevel, `Still waiting for ${stylesheet}`);
			} else {
				reject(
					new Error(
						`Timed out after ${timeoutInMilliseconds}ms loading ${stylesheet}`,
					),
				);
			}
		}, timeoutInMilliseconds);

		cleanup = () => {
			clearTimeout(timer);
			link.removeEventListener('load', complete);
			link.removeEventListener('error', onError);
			signal?.removeEventListener('abort', complete);
		};

		link.addEventListener('load', complete);
		link.addEventListener('error', onError);
		signal?.addEventListener('abort', complete);
		if (signal?.aborted) complete();
	}).finally(() => cleanup());
};

export const injectCSS = (css: string) => inject(css, null, null);

export const injectPreviewCSS = (css: string, logLevel: LogLevel) => {
	const warn = (error: unknown) =>
		warnOnce(logLevel, error instanceof Error ? error.message : String(error));

	try {
		const element = getRemotionStyleElement();
		if (!element) {
			return inject(css, null, logLevel);
		}

		if (!isPending(element)) {
			return inject(css, getSheet(element), null);
		}

		const controller = new AbortController();
		let remove: (() => void) | null = null;
		waitForStylesheet(element, controller.signal, 10_000, logLevel)
			.then(() => {
				if (!controller.signal.aborted) {
					remove = inject(css, getSheet(element), null);
				}
			})
			.catch(warn);

		return () => {
			controller.abort();
			remove?.();
		};
	} catch (error) {
		warn(error);
		return () => {};
	}
};

export const waitForRenderStyles = (
	timeoutInMilliseconds: number,
	signal: AbortSignal | null,
) => {
	const element = getRemotionStyleElement();
	if (element && isPending(element)) {
		return waitForStylesheet(element, signal, timeoutInMilliseconds, null);
	}

	return null;
};

export const injectRenderCSS = (css: string, logLevel: LogLevel) => {
	const element = getRemotionStyleElement();
	return inject(css, element ? getSheet(element) : null, logLevel);
};

// make object-fit: contain low priority, so it can be overridden by another class name
export const OBJECTFIT_CONTAIN_CLASS_NAME = '__remotion_objectfitcontain';

export const makeDefaultPreviewCSS = (
	scope: string | null,
	backgroundColor: string,
) => {
	if (!scope) {
		return `
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
	    background-color: ${backgroundColor};
    }
    .${OBJECTFIT_CONTAIN_CLASS_NAME} {
      object-fit: contain;
    }
    `;
	}

	return `
    ${scope} * {
      box-sizing: border-box;
    }
    ${scope} *:-webkit-full-screen {
      width: 100%;
      height: 100%;
    }
    ${scope} .${OBJECTFIT_CONTAIN_CLASS_NAME} {
      object-fit: contain;
    }
  `;
};
