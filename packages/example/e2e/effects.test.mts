import fs from 'fs';
import {expect, test, type Page} from '@playwright/test';
import {
	EXPANDED_SIDEBAR_STATE,
	STUDIO_URL,
	effectKeyframeE2eFile,
} from './constants.mts';
import {readStudioLogs} from './helpers.mts';
import {startStudio, stopStudio} from './studio-server.mts';

test.use({
	storageState: EXPANDED_SIDEBAR_STATE,
	viewport: {width: 1920, height: 1200},
});

const timelineEffect = (page: Page, name: string) =>
	page
		.locator('[draggable]:not(section[aria-label="Effects"] *)')
		.filter({has: page.getByRole('group', {name, exact: true})});

test('effects of two layers are deleted in one edit and reordered at the playhead, and a new layer is copied, cut and pasted once it is saved', async ({
	context,
	page,
}) => {
	test.setTimeout(120_000);
	const original = fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	const both = `effects={[
					wave({}),
					scale({scale: 1, horizontal: true, vertical: true}),
				]}`;
	const getSource = (scalePrecision: string, timelineExpansion: string) =>
		original
			.replace(both, scalePrecision)
			.replace(
				'style={{opacity: interpolate(frame, [0, 30], [0, 1])}}',
				`style={{opacity: interpolate(frame, [0, 30], [0, 1])}}
				${timelineExpansion}`,
			)
			.replace(
				'\n\t\t</AbsoluteFill>',
				`
			<Solid
				name="Wide"
				width={1080}
				height={540}
				color="#1f2429"
				effects={[scale({scale: 0.75})]}
			/>
		</AbsoluteFill>`,
			);
	const source = getSource(both, 'effects={[wave({}), scale({scale: 0.5})]}');
	const readSource = () => fs.readFileSync(effectKeyframeE2eFile, 'utf-8');

	let release = () => {};

	try {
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

		await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
			origin: STUDIO_URL,
		});
		const inspector = page.getByRole('region', {name: 'Effects', exact: true});
		const effectProp = inspector.getByText('Factor', {exact: true});
		const clip = (name: string) =>
			page.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);
		const copied: Record<string, string> = {};
		const copy = async (type: string) => {
			await page.keyboard.press('ControlOrMeta+c');
			await expect
				.poll(() => page.evaluate(() => navigator.clipboard.readText()))
				.toContain(`"${type}"`);
			copied[type] = await page.evaluate(() => navigator.clipboard.readText());
		};
		await page
			.getByRole('button', {name: 'Select keyframe at frame 30', exact: true})
			.last()
			.click();
		await copy('keyframe');
		await clip('Wide').click();
		await page.getByText('Width', {exact: true}).last().click();
		await copy('sequence-prop');
		await effectProp.click();
		await copy('effect-prop');

		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route(
			/subscribe-to-sequence-props|update-sequence-props-subscription/,
			async (route) => {
				await gate;
				await route.continue();
			},
		);
		await clip('Timeline expansion').click();
		await page.keyboard.press('ControlOrMeta+d');
		await expect(clip('Timeline expansion-copy')).toBeVisible();
		const duplicated = readSource();
		const paste = async (type: string) => {
			await page.evaluate(
				(text) => navigator.clipboard.writeText(text),
				copied[type],
			);
			await page.keyboard.press('ControlOrMeta+v');
		};
		const saving = page.getByText(
			'This layer is still being saved. Try again in a moment.',
			{exact: true},
		);
		for (const [index, type] of [
			'sequence-prop',
			'keyframe',
			'effect-prop',
			'keyframe',
		].entries()) {
			if (index === 2) await effectProp.click();
			await paste(type);
			await expect(saving).toHaveCount(index + 1);
		}

		await page.keyboard.press('ControlOrMeta+c');
		await expect(saving).toHaveCount(5);
		const scale = inspector.getByRole('group', {name: 'scale()', exact: true});
		await expect(saving).toHaveCount(0);
		await page.getByText('Width', {exact: true}).last().click();
		await page.keyboard.press('ControlOrMeta+c');
		await expect(saving).toHaveCount(1);
		await scale.click();
		await page.keyboard.press('ControlOrMeta+c');
		await expect(saving).toHaveCount(2);
		await page.keyboard.press('ControlOrMeta+x');
		await expect(saving).toHaveCount(3);
		expect(readSource()).toBe(duplicated);

		release();
		await expect(async () => {
			await paste('effect-prop');
			expect(readSource()).toBe(
				duplicated.replace(/(scale: )0\.5(?![^]*scale: 0\.5)/, '$10.75'),
			);
		}).toPass();

		const saved = readSource();
		const scaleCall = 'scale({\n\t\t\t\t\tscale: 0.75\n\t\t\t\t})';
		const getSaved = (effects: string[]) =>
			saved.replace(
				`effects={[${scaleCall}, wave({})]}`,
				`effects={[${effects.join(', ')}]}`,
			);
		const pasted = getSaved([scaleCall, 'wave({})', scaleCall]);
		const cut = getSaved(['wave({})', scaleCall]);
		await scale.click();
		await copy('effects');
		expect(copied.effects).toBe(
			'{"type":"effects-additive","version":3,"remotionClipboard":"effects","effects":[{"callee":"scale","importPath":"@remotion/effects/scale","params":{"scale":{"type":"static","value":0.75}}}]}',
		);
		for (const [key, expected] of [
			['v', pasted],
			['x', cut],
			['v', pasted],
			['z', cut],
			['z', pasted],
			['z', saved],
		]) {
			await page.keyboard.press(`ControlOrMeta+${key}`);
			await expect.poll(readSource).toBe(expected);
		}
	} finally {
		release();
		await stopStudio();
		fs.writeFileSync(effectKeyframeE2eFile, original);
	}
});

test('cutting all effects with the Effects row before any edit selects the layer', async ({
	context,
	page,
}) => {
	const original = fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	const readSource = () => fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	const withoutEffects = original.replace(
		`
				effects={[
					wave({}),
					scale({scale: 1, horizontal: true, vertical: true}),
				]}`,
		'',
	);

	try {
		await startStudio();
		await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
			origin: STUDIO_URL,
		});
		await page.goto(`${STUDIO_URL}/effect-keyframe-e2e`);
		await page
			.locator('[data-remotion-sequence-reorder-row]')
			.filter({hasText: /^Scale precision/})
			.getByRole('button', {name: 'Expand track properties'})
			.click({timeout: 30_000});
		const effectsRow = page
			.getByRole('region', {name: 'Timeline', exact: true})
			.getByText('Effects', {exact: true});
		const search = page.getByRole('textbox', {name: 'Search effects'});
		await effectsRow.click();
		await expect(search).toBeFocused();
		// Wait out the double click interval, so that the second click is a single click
		await page.waitForTimeout(600);
		await effectsRow.click();
		await expect(search).not.toBeFocused();
		const logCount = readStudioLogs().length;
		await page.keyboard.press('ControlOrMeta+x');
		await expect.poll(readSource).toBe(withoutEffects);
		// The selection must stay on the layer once the Studio shows the saved file
		await expect
			.poll(() =>
				readStudioLogs()
					.slice(logCount)
					.some((log) => log.includes('Built in')),
			)
			.toBe(true);
		await expect(search).toBeHidden();
		await page.keyboard.press('Backspace');
		await expect
			.poll(readSource)
			.toBe(
				withoutEffects.replace(
					/\n\t\t\t<Solid\n\t\t\t\tname="Scale precision"[^]*?\/>/,
					'',
				),
			);
	} finally {
		await stopStudio();
		fs.writeFileSync(effectKeyframeE2eFile, original);
	}
});
