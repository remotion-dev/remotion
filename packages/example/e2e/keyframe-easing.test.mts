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

test('a preset for the easings of two layers, and copied keyframes and easings, with the playhead inside them', async ({
	context,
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
	const expectSource = (source: string) =>
		expect
			.poll(() => fs.readFileSync(effectKeyframeE2eFile, 'utf-8'))
			.toBe(source);
	const rotated = original
		.replace(
			"\tuseCurrentFrame,\n} from 'remotion';",
			"\tuseCurrentFrame,\n\tEasing,\n} from 'remotion';",
		)
		.replace(
			"style={{rotate: interpolate(frame, [0, 30], ['0deg', '90deg'])}}",
			withEaseIn('rotate', "['0deg', '90deg']"),
		);
	await expectSource(
		rotated.replace(
			'style={{opacity: interpolate(frame, [0, 30], [0, 1])}}',
			withEaseIn('opacity', '[0, 1]'),
		),
	);

	await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
		origin: STUDIO_URL,
	});
	const copy = async (text: string) => {
		await page.keyboard.press('ControlOrMeta+c');
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toBe(text);
	};

	await lines.last().click();
	await copy(
		'{"type":"easing","version":1,"remotionClipboard":"easing","easing":{"type":"bezier","x1":0.42,"y1":0,"x2":1,"y2":1}}',
	);
	await page.keyboard.press('ControlOrMeta+z');
	await expectSource(original);
	await lines.first().click();
	await page.keyboard.press('ControlOrMeta+v');
	await expectSource(rotated);

	const keyframe = (frame: number) =>
		timeline
			.getByRole('button', {
				name: `Select keyframe at frame ${frame}`,
				exact: true,
			})
			.last();
	await keyframe(0).click();
	await keyframe(30).click({modifiers: ['ControlOrMeta']});
	await copy(
		'{"type":"keyframe","version":1,"remotionClipboard":"keyframe","fieldType":"number","field":{"type":"sequence","fieldKey":"style.opacity"},"keyframes":[{"frameOffset":0,"value":0},{"frameOffset":30,"value":1}],"easing":[{"type":"linear"}]}',
	);
	await timeline
		.locator('[data-timeline-marquee-item][aria-label="Copy rotation target"]')
		.click();
	await page.keyboard.press('ControlOrMeta+v');
	await expectSource(
		rotated.replace(
			'<AbsoluteFill name="Copy rotation target" style={{rotate: \'0deg\'}} />',
			`<AbsoluteFill
				name="Copy rotation target"
				style={{
					rotate: '0deg',
					opacity: interpolate(frame, [15, 45], [0, 1], {
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp'
					})
				}}
			/>`,
		),
	);
	await page.keyboard.press('ControlOrMeta+z');
	await expectSource(rotated);
	await page.keyboard.press('ControlOrMeta+z');
	await expectSource(original);
});
