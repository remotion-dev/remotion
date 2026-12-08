import {expect, test} from 'vitest';
import {ellipsizePlainSingleLine} from '../drawing/text/find-line-breaks.text';

test('ellipsizePlainSingleLine truncates overflowing single-line text with an ellipsis', () => {
	const box = document.createElement('div');
	box.style.width = '60px';
	box.style.overflow = 'hidden';
	box.style.whiteSpace = 'nowrap';
	box.style.textOverflow = 'ellipsis';
	box.style.fontFamily = 'sans-serif';
	box.style.fontSize = '16px';

	const span = document.createElement('span');
	const longText = 'A very long single line of text that overflows the box';
	span.textContent = longText;
	box.appendChild(span);
	document.body.appendChild(box);

	try {
		const truncated = ellipsizePlainSingleLine(span, longText);
		expect(truncated.endsWith('\u2026')).toBe(true);
		expect(truncated.length).toBeLessThan(longText.length);
		expect(span.textContent).toBe(longText);

		const shortText = 'Hi';
		span.textContent = shortText;
		expect(ellipsizePlainSingleLine(span, shortText)).toBe(shortText);
	} finally {
		box.remove();
	}
});
