import fs from 'fs';
import {expect, test, type Page} from '@playwright/test';
import {
	EXPANDED_SIDEBAR_STATE,
	STUDIO_URL,
	effectKeyframeE2eFile,
} from './constants.mts';
import {startStudio, stopStudio} from './studio-server.mts';

test.use({
	storageState: EXPANDED_SIDEBAR_STATE,
	viewport: {width: 1920, height: 1200},
});

const timelineEffect = (page: Page, name: string) =>
	page
		.locator('[draggable]:not(section[aria-label="Effects"] *)')
		.filter({has: page.getByRole('group', {name, exact: true})});

test('effects of two layers are deleted in one edit and reordered at the playhead', async ({
	page,
}) => {
	test.setTimeout(120_000);
	const original = fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	const both = `effects={[
					wave({}),
					scale({scale: 1, horizontal: true, vertical: true}),
				]}`;
	const getSource = (scalePrecision: string, timelineExpansion: string) =>
		original.replace(both, scalePrecision).replace(
			'style={{opacity: interpolate(frame, [0, 30], [0, 1])}}',
			`style={{opacity: interpolate(frame, [0, 30], [0, 1])}}
				${timelineExpansion}`,
		);
	const source = getSource(both, 'effects={[wave({}), scale({scale: 0.5})]}');
	const readSource = () => fs.readFileSync(effectKeyframeE2eFile, 'utf-8');

	try {
		// Studio restores the original file when it starts.
		await startStudio();
		fs.writeFileSync(effectKeyframeE2eFile, source);
		await page.goto(`${STUDIO_URL}/effect-keyframe-e2e`);
		await expect(
			page
				.getByRole('group', {name: 'Timeline expansion', exact: true})
				.first(),
		).toBeVisible({timeout: 30_000});
		await page.keyboard.press('g');
		await page.locator('input:focus').fill('30');
		await page.locator('input:focus').press('Enter');

		for (const name of ['Scale precision', 'Timeline expansion']) {
			await expect(async () => {
				await page.getByRole('group', {name, exact: true}).first().click();
				await page.keyboard.press('e');
				await expect(
					page.getByRole('textbox', {name: 'Search effects'}),
				).toBeFocused({timeout: 1_000});
			}).toPass({timeout: 30_000});
			await page.keyboard.press('Escape');
			await page
				.locator('[aria-label="Expand Effects section"]')
				.first()
				.click();
		}

		await timelineEffect(page, 'wave()').first().click();
		await timelineEffect(page, 'scale()')
			.last()
			.click({modifiers: ['ControlOrMeta']});
		await page.keyboard.press('Backspace');
		await expect.poll(readSource).toBe(
			getSource(
				`effects={[scale({
					scale: 1,
					horizontal: true,
					vertical: true
				})]}`,
				'effects={[wave({})]}',
			),
		);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(readSource).toBe(source);

		// A row can be dragged once Studio has read the effects from the code again.
		await expect(timelineEffect(page, 'scale()').last()).toHaveAttribute(
			'draggable',
			'true',
		);
		await timelineEffect(page, 'scale()').last().scrollIntoViewIfNeeded();
		const from = await timelineEffect(page, 'scale()').last().boundingBox();
		const to = await timelineEffect(page, 'wave()').last().boundingBox();
		if (!from || !to)
			throw new Error('Expected the effects of Timeline expansion');
		// Native drag and drop in Chromium needs a real press, moves in steps, then a release.
		await page.mouse.move(from.x + 40, from.y + from.height / 2);
		await page.mouse.down();
		await page.mouse.move(from.x + 40, from.y, {steps: 3});
		await page.mouse.move(to.x + 40, to.y + 3, {steps: 8});
		await page.mouse.move(to.x + 40, to.y + 3);
		await page.mouse.up();
		await expect.poll(readSource).toBe(
			getSource(
				both,
				`effects={[scale({
					scale: 0.5
				}), wave({})]}`,
			),
		);
	} finally {
		await stopStudio();
		fs.writeFileSync(effectKeyframeE2eFile, original);
	}
});
