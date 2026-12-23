import {expect, test, type Locator} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const layers = `import React from 'react';
import {AbsoluteFill, Interactive} from 'remotion';

const Card = Interactive.create({
	Component: ({volume = 1, style}: {volume?: number; style?: React.CSSProperties}) => (
		<div style={style}>volume {volume}</div>
	),
	schema: {
		volume: {
			type: 'number',
			default: 1,
			min: 0,
			max: 1,
			step: 0.01,
			description: 'Volume',
			hiddenFromList: false,
		},
	},
	componentName: 'Card',
});

export const Layers: React.FC = () => (
	<AbsoluteFill>
		<Card name="First" />
		<Card name="Second" volume={0.5} />
	</AbsoluteFill>
);
`;

// Each word comes after the one before it, on the same line or on a later line
const expectToReadAsOneSentence = async (note: Locator) => {
	const words = await note.evaluate((element) => {
		const result: {text: string; top: number; bottom: number; left: number}[] =
			[];
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const text = node.textContent ?? '';
			for (const match of text.matchAll(/\S+/g)) {
				const range = document.createRange();
				range.setStart(node, match.index);
				range.setEnd(node, match.index + match[0].length);
				const rect = range.getBoundingClientRect();
				result.push({
					text: match[0],
					top: rect.top,
					bottom: rect.bottom,
					left: rect.left,
				});
			}
		}

		return result;
	});

	expect(words.map((word) => word.text).join(' ')).toBe(
		'This Studio is read-only. To edit, run remotion studio .',
	);
	for (let i = 1; i < words.length; i++) {
		const previous = words[i - 1];
		const word = words[i];
		const sameLine =
			Math.abs(
				(previous.top + previous.bottom) / 2 - (word.top + word.bottom) / 2,
			) < 2 && word.left > previous.left;
		const nextLine = word.top >= previous.bottom - 1;
		expect(
			sameLine || nextLine,
			`"${word.text}" should follow "${previous.text}"`,
		).toBe(true);
	}
};

test('read-only note reads as one sentence for one and several layers', async ({
	page,
}) => {
	await page.addInitScript(
		(files) => {
			(
				window as typeof window & {
					__browserStudioFixtureFiles: Record<string, string>;
				}
			).__browserStudioFixtureFiles = files;
		},
		{
			'/project/src/Root.tsx': `import {Composition} from 'remotion';
import {Layers} from './Layers';

export const RemotionRoot = () => (
	<Composition id="Layers" component={Layers} durationInFrames={60} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Layers.tsx': layers,
		},
	);
	await page.goto('/?readOnly');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	const clip = (name: string) =>
		studio.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);
	const note = studio.getByText('This Studio is read-only.');

	await clip('Second').click();
	await expect(note).toBeVisible();
	await expectToReadAsOneSentence(note);

	await clip('First').click({modifiers: ['Shift']});
	await expect(
		studio.getByText('2 sequences selected', {exact: true}),
	).toBeVisible();
	await expect(note).toBeVisible();
	await expectToReadAsOneSentence(note);
});
