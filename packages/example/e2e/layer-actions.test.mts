import fs from 'fs';
import {expect, test, type Page} from '@playwright/test';
import {REACT_REFRESH_FINISHED_EVENT} from '@remotion/studio-shared';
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

const solid = (name: string, color: string) =>
	`<Solid name="${name}" from={10} durationInFrames={60} width={100} height={100} color="${color}" />`;

const layer = {
	Red: solid('Red', 'red'),
	Green: solid('Green', 'green'),
	Blue: solid('Blue', 'blue'),
	Outer: `<Sequence name="Outer" from={10} durationInFrames={60}>
				${solid('Inner', 'yellow')}
			</Sequence>`,
	Pair: `{[0, 1].map((i) => (
				<Solid key={i} name="Pair" from={10 + i * 10} durationInFrames={40} width={100} height={100} color="cyan" />
			))}`,
};

const makeSource = (layers: string[]) => `import React from 'react';
import {AbsoluteFill, Sequence, Solid} from 'remotion';

export const EffectKeyframeE2e: React.FC = () => {
	return (
		<AbsoluteFill>
			${layers.join('\n\t\t\t')}
		</AbsoluteFill>
	);
};
`;

const allLayers = Object.values(layer);
const initialSource = makeSource(allLayers);
const without = (...removed: string[]) =>
	makeSource(allLayers.filter((item) => !removed.includes(item)));

const readSource = () => fs.readFileSync(effectKeyframeE2eFile, 'utf-8');

const clip = (page: Page, name: string) =>
	page.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);

const inspectedLayer = (page: Page, name: string) =>
	page
		.getByRole('group', {name: 'Inspector source location', exact: true})
		.getByRole('group', {name, exact: true});

test('layers are duplicated, deleted and reordered with the playhead inside them', async ({
	page,
}) => {
	test.setTimeout(120_000);
	const original = fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	const body = page.locator('body');
	// Waits for the file and for Fast Refresh, so that the next action
	// targets the new layers.
	const edit = async (action: () => Promise<void>, source: string) => {
		await body.evaluate((element, event) => {
			element.removeAttribute('data-layers-refreshed');
			window.addEventListener(
				event,
				() => {
					element.setAttribute('data-layers-refreshed', 'true');
				},
				{once: true},
			);
		}, REACT_REFRESH_FINISHED_EVENT);
		await action();
		await expect.poll(readSource).toBe(source);
		await expect(body).toHaveAttribute('data-layers-refreshed', 'true');
	};

	const undo = () =>
		edit(() => page.keyboard.press('ControlOrMeta+z'), initialSource);

	try {
		await startStudio();
		fs.writeFileSync(effectKeyframeE2eFile, initialSource);
		await page.goto(`${STUDIO_URL}/effect-keyframe-e2e`);
		await expect(clip(page, 'Green')).toBeVisible({timeout: 30_000});
		await page.keyboard.press('g');
		await page.locator('input:focus').fill('30');
		await page.locator('input:focus').press('Enter');
		await expect(page.locator('input:focus')).toHaveCount(0);

		await test.step('the copy is selected after Fast Refresh', async () => {
			await clip(page, 'Green').click();
			await expect(inspectedLayer(page, 'Green')).toBeVisible();
			await edit(
				() => page.keyboard.press('ControlOrMeta+d'),
				makeSource([
					layer.Red,
					layer.Green,
					solid('Green-copy', 'green'),
					layer.Blue,
					layer.Outer,
					layer.Pair,
				]),
			);
			await expect(inspectedLayer(page, 'Green-copy')).toBeVisible();
			await undo();
		});

		await test.step('two layers are deleted in one edit and one undo restores them', async () => {
			await clip(page, 'Red').click();
			await clip(page, 'Blue').click({modifiers: ['ControlOrMeta']});
			await expect(
				page.getByText('2 sequences selected', {exact: true}),
			).toBeVisible();
			await edit(
				() => page.keyboard.press('Backspace'),
				without(layer.Red, layer.Blue),
			);
			await undo();
		});

		await test.step('a parent and its nested child are deleted together', async () => {
			await clip(page, 'Outer').click();
			await clip(page, 'Inner').click({modifiers: ['ControlOrMeta']});
			await expect(
				page.getByText('2 sequences selected', {exact: true}),
			).toBeVisible();
			await edit(() => page.keyboard.press('Backspace'), without(layer.Outer));
			await undo();
		});

		await test.step('two layers from one source line are deleted after a confirmation', async () => {
			await clip(page, 'Pair').first().click();
			await expect(inspectedLayer(page, 'Pair')).toBeVisible();
			await page.keyboard.press('Backspace');
			await edit(
				() =>
					page
						.getByRole('dialog')
						.getByRole('button', {name: /^Delete/})
						.click(),
				makeSource([...allLayers.slice(0, -1), '{[0, 1].map((i) => null)}']),
			);
			await undo();
		});

		await test.step('a row is dragged above another', async () => {
			const rows = page.locator('[data-remotion-sequence-reorder-row]');
			const from = await rows.filter({hasText: /^Blue$/}).boundingBox();
			const to = await rows.filter({hasText: /^Red$/}).boundingBox();
			if (!from || !to) throw new Error('Expected the rows Blue and Red');
			const x = from.x + 40;
			await page.mouse.move(x, from.y + from.height / 2);
			await page.mouse.down();
			await page.mouse.move(x, from.y + from.height / 2 - 6, {steps: 3});
			await page.mouse.move(x, to.y + to.height * 0.25, {steps: 8});
			await page.mouse.move(x, to.y + to.height * 0.25);
			await edit(
				() => page.mouse.up(),
				makeSource([
					layer.Blue,
					layer.Red,
					layer.Green,
					layer.Outer,
					layer.Pair,
				]),
			);
			await expect(inspectedLayer(page, 'Blue')).toBeVisible();
		});
	} finally {
		await stopStudio();
		fs.writeFileSync(effectKeyframeE2eFile, original);
	}
});
