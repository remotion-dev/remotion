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
const cspDocs =
	'https://remotion.dev/docs/miscellaneous/content-security-policy';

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

	if (
		entry.blocked &&
		logLevel &&
		isEqualOrBelowLogLevel(logLevel, 'warn') &&
		!warned.has(document)
	) {
		warned.add(document);
		Log.warn(
			{logLevel, tag: null},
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

export const getRemotionStyleInjector = () => {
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

	const {sheet, media} = elements[0];
	if (
		!sheet ||
		sheet.disabled ||
		(media && !window.matchMedia(media).matches)
	) {
		throw new Error(
			`The data-remotion-styles stylesheet must be loaded, active and allowed by the Content Security Policy before mounting a Player or rendering. See ${cspDocs}`,
		);
	}

	return (css: string) => inject(css, sheet, null);
};

export const injectCSS = (css: string) => inject(css, null, null);

export const injectPreviewCSS = (css: string, logLevel: LogLevel) =>
	getRemotionStyleInjector()?.(css) ?? inject(css, null, logLevel);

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
