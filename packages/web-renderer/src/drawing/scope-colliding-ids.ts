import {selectorFor} from '../get-element-selector';
import {splitAtTopLevel} from './background-image-rect';
import {rewriteSvgStyleHeaders} from './has-excluded-svg-style-at-rule';
import {getLocalSvgFragmentId} from './local-svg-fragment';
import {parseUrlFunction} from './mask-image';
import {setSvgStyle} from './set-svg-style';

const activeIdMaps = new Map<Element, ReadonlyMap<string, string>>();
const rootScopes = new WeakMap<
	Element,
	{prefix: string; nextIndex: number; ids: Map<string, string>}
>();
let nextScopePrefix = 1;

// Match comments and quoted strings first so url() tokens inside them are skipped.
const cssUrlTokenPattern =
	/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)\\])*)\s*\)/gi;

// Match comments and strings before #id selectors inside CSS rule headers.
const cssIdSelectorPattern =
	/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|#((?:[\w\u0080-\uFFFF-]|\\(?:[0-9a-fA-F]{1,6}(?:\r\n|[\t\n\f\r ])?|[^\n\r\f]))+)/g;

const decodeCssIdent = (raw: string) => {
	if (!raw.includes('\\')) return raw;
	return raw.replace(
		/\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[\t\n\f\r ])?|([^\n\r\f]))/g,
		(_match, hex: string | undefined, escaped: string | undefined) => {
			if (!hex) return escaped!;
			const codePoint = Number.parseInt(hex, 16);
			return String.fromCodePoint(
				codePoint === 0 ||
					codePoint > 0x10ffff ||
					(codePoint >= 0xd800 && codePoint <= 0xdfff)
					? 0xfffd
					: codePoint,
			);
		},
	);
};

const rewriteCssUrls = (
	value: string,
	element: Element,
	resolveId: (id: string) => string | null,
): string | null => {
	let changed = false;
	const rewritten = value.replace(cssUrlTokenPattern, (token) => {
		if (
			token.startsWith('/*') ||
			token.startsWith('"') ||
			token.startsWith("'")
		) {
			return token;
		}

		const url = parseUrlFunction(token);
		if (url === null) return token;
		const id = getLocalSvgFragmentId(url, element);
		if (id === null) return token;
		const replacement = resolveId(id);
		if (replacement === null) return token;
		changed = true;
		return `url(#${replacement})`;
	});
	return changed ? rewritten : null;
};

const rewriteIdSelectorsInList = (
	selectorText: string,
	idMap: ReadonlyMap<string, string>,
): string | null => {
	if (!selectorText.includes('#')) return null;
	const matched: string[] = [];
	for (const selector of splitAtTopLevel(selectorText, ',')) {
		if (!selector.includes('#')) continue;
		let changed = false;
		const rewritten = selector.replace(
			cssIdSelectorPattern,
			(token, rawId: string | undefined) => {
				if (rawId === undefined) return token;
				const scopedId = idMap.get(decodeCssIdent(rawId));
				if (!scopedId) return token;
				changed = true;
				return `#${scopedId}`;
			},
		);
		if (changed) {
			matched.push(rewritten);
		}
	}

	return matched.length > 0 ? matched.join(', ') : null;
};

/**
 * Returns the active colliding-ID rename map for an element inside a currently
 * scoped capture root, or `null` if no IDs are currently scoped for it.
 */
export const getActiveScopedIdMap = (
	element: Element,
): ReadonlyMap<string, string> | null => {
	for (const [root, idMap] of activeIdMaps) {
		if (root === element || root.contains(element)) {
			return idMap;
		}
	}

	return null;
};

/**
 * Rewrites `url(#...)` references and `#id` selector headers in detached CSS
 * text (for example inside a cloned SVG's `<style>` before serialization)
 * without mutating any live `<style>` element in the document.
 */
export const rewriteScopedCssText = (
	text: string,
	element: Element,
	idMap: ReadonlyMap<string, string>,
): string => {
	const resolveId = (id: string) => idMap.get(id) ?? null;
	const urlsRewritten = rewriteCssUrls(text, element, resolveId) ?? text;
	if (!urlsRewritten.includes('#')) {
		return urlsRewritten;
	}

	return rewriteSvgStyleHeaders(urlsRewritten, (header) =>
		header.replace(cssIdSelectorPattern, (token, rawId: string | undefined) => {
			if (rawId === undefined) return token;
			const scopedId = idMap.get(decodeCssIdent(rawId));
			return scopedId ? `#${scopedId}` : token;
		}),
	);
};

const collectCssUrlIds = (
	value: string,
	element: Element,
	collidingNodes: ReadonlyMap<string, Element[]>,
	referencedIds: Set<string>,
): boolean => {
	let matched = false;
	for (const match of value.matchAll(cssUrlTokenPattern)) {
		const token = match[0];
		if (
			token.startsWith('/*') ||
			token.startsWith('"') ||
			token.startsWith("'")
		) {
			continue;
		}

		const url = parseUrlFunction(token);
		if (url === null) continue;
		const id = getLocalSvgFragmentId(url, element);
		if (id !== null && collidingNodes.has(id)) {
			referencedIds.add(id);
			matched = true;
		}
	}

	return matched;
};

const getComputedUrlProperties = (
	element: Element,
	computed: CSSStyleDeclaration,
): [string, string][] => {
	const entries: [string, string][] = [];
	const push = (property: string) => {
		const value = computed.getPropertyValue(property);
		if (value && /[uU][rR][lL]\(/.test(value)) {
			entries.push([property, value]);
			return true;
		}

		return false;
	};

	if (!push('mask-image') && !push('-webkit-mask-image')) {
		push('mask');
	}

	push('clip-path');
	push('filter');
	if (!push('backdrop-filter')) {
		push('-webkit-backdrop-filter');
	}

	if (element instanceof SVGElement) {
		push('fill');
		push('stroke');
		push('marker-start');
		push('marker-mid');
		push('marker-end');
	}

	return entries;
};

const setAttributePreservingNamespace = (
	element: Element,
	name: string,
	namespaceURI: string | null,
	value: string,
) => {
	if (namespaceURI !== null) {
		element.setAttributeNS(namespaceURI, name, value);
	} else {
		element.setAttribute(name, value);
	}
};

const collectScopedIdRules = ({
	source,
	ownerWindow,
	root,
	idMap,
	resolveId,
	output,
}: {
	source: CSSStyleSheet | CSSRuleList;
	ownerWindow: Window & typeof globalThis;
	root: Element;
	idMap: ReadonlyMap<string, string>;
	resolveId: (id: string) => string | null;
	output: string[];
}) => {
	let rules: CSSRuleList;
	if (source instanceof ownerWindow.CSSStyleSheet) {
		if (
			source.disabled ||
			(source.media.mediaText &&
				!ownerWindow.matchMedia(source.media.mediaText).matches)
		) {
			return;
		}

		try {
			rules = source.cssRules;
		} catch {
			// Cross-origin stylesheets throw SecurityError on cssRules access.
			return;
		}
	} else {
		rules = source;
	}

	for (const rule of rules) {
		if (
			ownerWindow.CSSStartingStyleRule &&
			rule instanceof ownerWindow.CSSStartingStyleRule
		) {
			continue;
		}

		if (rule instanceof ownerWindow.CSSImportRule) {
			if (
				rule.supportsText &&
				!ownerWindow.CSS.supports(`(${rule.supportsText})`)
			) {
				continue;
			}

			if (rule.styleSheet) {
				collectScopedIdRules({
					source: rule.styleSheet,
					ownerWindow,
					root,
					idMap,
					resolveId,
					output,
				});
			}

			continue;
		}

		if (rule instanceof ownerWindow.CSSMediaRule) {
			if (!ownerWindow.matchMedia(rule.conditionText).matches) continue;
			collectScopedIdRules({
				source: rule.cssRules,
				ownerWindow,
				root,
				idMap,
				resolveId,
				output,
			});
			continue;
		}

		if (
			ownerWindow.CSSSupportsRule &&
			rule instanceof ownerWindow.CSSSupportsRule
		) {
			if (!ownerWindow.CSS.supports(rule.conditionText)) continue;
			collectScopedIdRules({
				source: rule.cssRules,
				ownerWindow,
				root,
				idMap,
				resolveId,
				output,
			});
			continue;
		}

		if (
			ownerWindow.CSSContainerRule &&
			rule instanceof ownerWindow.CSSContainerRule
		) {
			const nested: string[] = [];
			collectScopedIdRules({
				source: rule.cssRules,
				ownerWindow,
				root,
				idMap,
				resolveId,
				output: nested,
			});
			if (nested.length > 0) {
				output.push(
					`@container ${rule.conditionText} { ${nested.join('\n')} }`,
				);
			}

			continue;
		}

		if (ownerWindow.CSSScopeRule && rule instanceof ownerWindow.CSSScopeRule) {
			const nested: string[] = [];
			collectScopedIdRules({
				source: rule.cssRules,
				ownerWindow,
				root,
				idMap,
				resolveId,
				output: nested,
			});
			if (nested.length > 0) {
				const start = rule.start ? ` (${rule.start})` : '';
				const end = rule.end ? ` to (${rule.end})` : '';
				output.push(`@scope${start}${end} { ${nested.join('\n')} }`);
			}

			continue;
		}

		if (
			ownerWindow.CSSLayerBlockRule &&
			rule instanceof ownerWindow.CSSLayerBlockRule
		) {
			collectScopedIdRules({
				source: rule.cssRules,
				ownerWindow,
				root,
				idMap,
				resolveId,
				output,
			});
			continue;
		}

		if (rule instanceof ownerWindow.CSSStyleRule) {
			const rewrittenSelector = rewriteIdSelectorsInList(
				rule.selectorText,
				idMap,
			);
			const nestedRules: string[] = [];
			if (rule.cssRules?.length) {
				collectScopedIdRules({
					source: rule.cssRules,
					ownerWindow,
					root,
					idMap,
					resolveId,
					output: nestedRules,
				});
			}

			if (rewrittenSelector !== null) {
				const rawCssText = rule.style.cssText;
				const declarations =
					rawCssText && /[uU][rR][lL]\(/.test(rawCssText)
						? (rewriteCssUrls(rawCssText, root, resolveId) ?? rawCssText)
						: rawCssText;
				const childText = rule.cssRules?.length
					? Array.from(rule.cssRules, (child) => {
							const text = child.cssText;
							return rewriteScopedCssText(text, root, idMap);
						}).join('\n')
					: '';
				if (declarations || childText) {
					output.push(`${rewrittenSelector} { ${declarations} ${childText} }`);
				}
			} else if (nestedRules.length > 0) {
				output.push(`${rule.selectorText} { ${nestedRules.join('\n')} }`);
			}
		}
	}
};

/**
 * Temporarily scopes colliding SVG/CSS fragment IDs inside `root` during frame
 * capture so both HTML-in-Canvas and the built-in DOM composer resolve `#id`
 * references to elements inside the export scaffold instead of an earlier
 * `<Player>` or host-page node.
 *
 * Fast-path no-op when no `[id]` inside `root` collides with an earlier element
 * outside `root`, or when no colliding ID is referenced inside `root`.
 *
 * Never mutates live `<style>` elements (which apply document-wide and would
 * flicker a visible `<Player>`). Instead, stylesheet `url(#...)` references and
 * `#id` selector rules are routed through a temporary `adoptedStyleSheets`
 * sheet targeting only elements inside `root` or the renamed IDs, while
 * detached SVG serialization rewrites cloned `<style>` text via
 * `rewriteScopedCssText()`.
 */
export const scopeCollidingIds = (root: Element): Disposable | null => {
	for (const active of activeIdMaps.keys()) {
		if (active === root || active.contains(root)) {
			return null;
		}
	}

	const treeRoot = root.getRootNode();
	if (!(treeRoot instanceof Document || treeRoot instanceof ShadowRoot)) {
		return null;
	}

	const ownerWindow = root.ownerDocument.defaultView;
	if (!ownerWindow) {
		return null;
	}

	// Phase 1: fast-path collision detection.
	const checked = new Set<string>();
	const collidingNodes = new Map<string, Element[]>();
	const recordIdNode = (element: Element) => {
		const {id} = element;
		if (!id) return;
		if (!checked.has(id)) {
			checked.add(id);
			const first = treeRoot.getElementById(id);
			if (first !== null && !root.contains(first)) {
				collidingNodes.set(id, [element]);
			}
		} else {
			collidingNodes.get(id)?.push(element);
		}
	};

	if (root.hasAttribute('id')) {
		recordIdNode(root);
	}

	for (const node of root.querySelectorAll('[id]')) {
		recordIdNode(node);
	}

	if (collidingNodes.size === 0) {
		return null;
	}

	// Phase 2: discover which colliding IDs are actually referenced inside root.
	const referencedIds = new Set<string>();
	const hrefAttributes: {
		element: Element;
		name: string;
		namespaceURI: string | null;
		originalValue: string;
		targetId: string;
	}[] = [];
	const urlAttributes: {
		element: Element;
		name: string;
		namespaceURI: string | null;
		originalValue: string;
	}[] = [];
	const inlineStyles: {
		element: HTMLElement | SVGElement;
		originalStyle: string;
	}[] = [];
	const stylesheetUrlCandidates: {
		element: Element;
		properties: string[];
	}[] = [];

	const allElements: Element[] = [root, ...root.querySelectorAll('*')];
	for (const element of allElements) {
		if (
			element instanceof HTMLStyleElement ||
			element instanceof SVGStyleElement
		) {
			continue;
		}

		if (element instanceof SVGElement) {
			const skipHref = element.localName === 'a';
			for (const attr of Array.from(element.attributes)) {
				if (attr.localName === 'href' && !skipHref) {
					const targetId = getLocalSvgFragmentId(attr.value, element);
					if (targetId !== null && collidingNodes.has(targetId)) {
						referencedIds.add(targetId);
						hrefAttributes.push({
							element,
							name: attr.name,
							namespaceURI: attr.namespaceURI,
							originalValue: attr.value,
							targetId,
						});
					}
				} else if (
					attr.name !== 'id' &&
					attr.name !== 'style' &&
					attr.name !== 'class' &&
					/[uU][rR][lL]\(/.test(attr.value) &&
					collectCssUrlIds(attr.value, element, collidingNodes, referencedIds)
				) {
					urlAttributes.push({
						element,
						name: attr.name,
						namespaceURI: attr.namespaceURI,
						originalValue: attr.value,
					});
				}
			}
		}

		const inlineStyle = element.getAttribute('style');
		if (
			inlineStyle &&
			(element instanceof ownerWindow.HTMLElement ||
				element instanceof ownerWindow.SVGElement) &&
			/[uU][rR][lL]\(/.test(inlineStyle) &&
			collectCssUrlIds(inlineStyle, element, collidingNodes, referencedIds)
		) {
			inlineStyles.push({element, originalStyle: inlineStyle});
		}

		const computed = ownerWindow.getComputedStyle(element);
		const matchedProperties: string[] = [];
		for (const [property, value] of getComputedUrlProperties(
			element,
			computed,
		)) {
			if (collectCssUrlIds(value, element, collidingNodes, referencedIds)) {
				matchedProperties.push(property);
			}
		}

		if (matchedProperties.length > 0) {
			stylesheetUrlCandidates.push({element, properties: matchedProperties});
		}
	}

	if (referencedIds.size === 0) {
		return null;
	}

	// Allocate stable, URL/CSS-safe replacement IDs per capture root so static
	// SVGs keep identical serialization across frames (preserving drawableBySvg).
	let scope = rootScopes.get(root);
	if (!scope) {
		scope = {
			prefix: `remotion-id-${nextScopePrefix++}-`,
			nextIndex: 0,
			ids: new Map<string, string>(),
		};
		rootScopes.set(root, scope);
	}

	const idMap = new Map<string, string>();
	for (const originalId of referencedIds) {
		let candidate = scope.ids.get(originalId);
		if (!candidate || treeRoot.getElementById(candidate) !== null) {
			do {
				candidate = `${scope.prefix}${scope.nextIndex++}`;
			} while (treeRoot.getElementById(candidate) !== null);

			scope.ids.set(originalId, candidate);
		}

		idMap.set(originalId, candidate);
	}

	const resolveId = (id: string) => idMap.get(id) ?? null;

	const authoredAnimations = new Set(root.getAnimations({subtree: true}));
	const cancelSpuriousTransitions = () => {
		for (const animation of root.getAnimations({subtree: true})) {
			if (
				animation instanceof ownerWindow.CSSTransition &&
				!authoredAnimations.has(animation)
			) {
				animation.cancel();
			}
		}
	};

	const mutatedIds: {element: Element; originalId: string}[] = [];
	const mutatedAttrs: {
		element: Element;
		name: string;
		namespaceURI: string | null;
		originalValue: string;
	}[] = [];
	const mutatedStyles: typeof inlineStyles = [];
	let overrideSheet: CSSStyleSheet | null = null;
	let restored = false;

	const restore = () => {
		if (restored) return;
		restored = true;
		activeIdMaps.delete(root);

		if (overrideSheet !== null) {
			treeRoot.adoptedStyleSheets = treeRoot.adoptedStyleSheets.filter(
				(sheet) => sheet !== overrideSheet,
			);
			overrideSheet = null;
		}

		for (const entry of mutatedStyles) {
			setSvgStyle(entry.element, entry.originalStyle);
		}

		for (const entry of mutatedAttrs) {
			setAttributePreservingNamespace(
				entry.element,
				entry.name,
				entry.namespaceURI,
				entry.originalValue,
			);
		}

		for (const entry of mutatedIds) {
			entry.element.setAttribute('id', entry.originalId);
		}

		cancelSpuriousTransitions();
	};

	try {
		for (const [originalId, scopedId] of idMap) {
			for (const element of collidingNodes.get(originalId)!) {
				element.setAttribute('id', scopedId);
				mutatedIds.push({element, originalId});
			}
		}

		for (const entry of hrefAttributes) {
			const scopedId = idMap.get(entry.targetId);
			if (!scopedId) continue;
			setAttributePreservingNamespace(
				entry.element,
				entry.name,
				entry.namespaceURI,
				`#${scopedId}`,
			);
			mutatedAttrs.push(entry);
		}

		for (const entry of urlAttributes) {
			const rewritten = rewriteCssUrls(
				entry.originalValue,
				entry.element,
				resolveId,
			);
			if (rewritten !== null) {
				setAttributePreservingNamespace(
					entry.element,
					entry.name,
					entry.namespaceURI,
					rewritten,
				);
				mutatedAttrs.push(entry);
			}
		}

		for (const entry of inlineStyles) {
			const rewritten = rewriteCssUrls(
				entry.originalStyle,
				entry.element,
				resolveId,
			);
			if (rewritten !== null) {
				setSvgStyle(entry.element, rewritten);
				mutatedStyles.push(entry);
			}
		}

		if (
			typeof ownerWindow.CSSStyleSheet?.prototype?.replaceSync === 'function'
		) {
			const rules: string[] = [];

			// Copy stylesheet rules targeting any renamed #id into the temporary sheet
			// (using the scoped #id so host/Player elements are unaffected).
			for (const sheet of [
				...treeRoot.styleSheets,
				...treeRoot.adoptedStyleSheets,
			]) {
				collectScopedIdRules({
					source: sheet,
					ownerWindow,
					root,
					idMap,
					resolveId,
					output: rules,
				});
			}

			// Any remaining computed url(#...) pointing to a rewritten ID comes from
			// a stylesheet (external or embedded <style>). Override per element via
			// adoptedStyleSheets so live <style> tags and [style] selectors stay untouched.
			for (const {element, properties} of stylesheetUrlCandidates) {
				const computed = ownerWindow.getComputedStyle(element);
				const declarations: string[] = [];
				for (const property of properties) {
					const value = computed.getPropertyValue(property);
					if (!value || !/[uU][rR][lL]\(/.test(value)) continue;
					const rewritten = rewriteCssUrls(value, element, resolveId);
					if (rewritten !== null) {
						declarations.push(`${property}: ${rewritten} !important`);
					}
				}

				if (declarations.length > 0) {
					rules.push(
						`${selectorFor(element, treeRoot)} { ${declarations.join('; ')}; }`,
					);
				}
			}

			if (rules.length > 0) {
				const sheet = new ownerWindow.CSSStyleSheet();
				sheet.replaceSync(rules.join('\n'));
				treeRoot.adoptedStyleSheets = [...treeRoot.adoptedStyleSheets, sheet];
				overrideSheet = sheet;
			}
		}

		cancelSpuriousTransitions();
		activeIdMaps.set(root, idMap);
		return {[Symbol.dispose]: restore};
	} catch (error) {
		restore();
		throw error;
	}
};
