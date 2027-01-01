export const cjk =
	/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}\p{Script=Hangul}]/u;

// Positioning CJK glyphs splits a word into multiple draw calls. Filter
// them together, excluding the identity used while painting the group.
export const needsCjkFilterGroup = (element: Element, filter: string) =>
	filter !== 'opacity(1)' &&
	(filter.includes('blur(') || filter.includes('opacity(')) &&
	cjk.test(element.textContent ?? '');
