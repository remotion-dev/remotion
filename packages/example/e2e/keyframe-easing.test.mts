import fs from 'node:fs';
import {expect, test} from '@playwright/test';
import {
	EXPANDED_SIDEBAR_STATE,
	STUDIO_URL,
	effectKeyframeE2eFile,
} from './constants.mts';
import {startStudio, stopStudio} from './studio-server.mts';

test.use({storageState: EXPANDED_SIDEBAR_STATE});

test.beforeEach(async () => {
	await startStudio();
});

test.afterEach(async () => {
	await stopStudio();
});

test('a preset for the easings of two layers, with the playhead inside them', async ({
	page,
}) => {
	test.setTimeout(120_000);
	const original = fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	await page.goto(`${STUDIO_URL}/effect-keyframe-e2e`);
	const timeline = page.getByRole('region', {name: 'Timeline', exact: true});
	const expand = timeline.getByRole('button', {
		name: 'Expand track properties',
		exact: true,
	});
	await expect(expand).toHaveCount(4, {timeout: 30_000});
	for (let i = 0; i < 4; i++) {
		await expand.first().click();
	}

	await page.keyboard.press('g');
	await page.locator('input:focus').fill('15');
	await page.locator('input:focus').press('Enter');

	const lines = timeline.getByRole('button', {
		name: 'Select easing from frame 0 to 30',
		exact: true,
	});
	await expect(lines).toHaveCount(2);
	await lines.first().click();
	await lines.last().click({modifiers: ['ControlOrMeta']});
	await lines.last().click({button: 'right'});
	await page.getByText('Ease in', {exact: true}).click();
	const withEaseIn = (prop: string, value: string) => `style={{
					${prop}: interpolate(frame, [0, 30], ${value}, {
						easing: [Easing.bezier(0.42, 0, 1, 1)]
					})
				}}`;
	await expect
		.poll(() => fs.readFileSync(effectKeyframeE2eFile, 'utf-8'))
		.toBe(
			original
				.replace(
					"\tuseCurrentFrame,\n} from 'remotion';",
					"\tuseCurrentFrame,\n\tEasing,\n} from 'remotion';",
				)
				.replace(
					"style={{rotate: interpolate(frame, [0, 30], ['0deg', '90deg'])}}",
					withEaseIn('rotate', "['0deg', '90deg']"),
				)
				.replace(
					'style={{opacity: interpolate(frame, [0, 30], [0, 1])}}',
					withEaseIn('opacity', '[0, 1]'),
				),
		);
});
