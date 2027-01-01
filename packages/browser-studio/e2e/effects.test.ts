import {expect, test, type FrameLocator, type Page} from '@playwright/test';
import {StudioProtocolInternals} from '@remotion/studio-protocol';
import type {BrowserStudioOperations} from '@remotion/studio-shared';

test.use({viewport: {width: 1920, height: 1200}});

const call = (effect: string, indent: string) => {
	const match = /^(\w+)\(\{(.+)\}\)$/.exec(effect);
	if (!match) return effect;
	return `${match[1]}({\n${indent}\t${match[2]}\n${indent}})`;
};

const element = (
	tag: string,
	props: string[],
	list: string[],
	indent: string,
) => {
	const end = tag === 'HtmlInCanvas' ? '>' : '/>';
	return list.length === 0
		? `${indent}<${tag} ${props.join(' ')}${end === '>' ? '' : ' '}${end}`
		: [
				`${indent}<${tag}`,
				...props.map((prop) => `${indent}\t${prop}`),
				`${indent}\teffects={[${list.map((effect) => call(effect, `${indent}\t`)).join(', ')}]}`,
				`${indent}${end}`,
			].join('\n');
};

type Effects = {
	single: string[];
	parent: string[];
	child: string[];
	twin: string[];
};

const solid = (name: string) => [
	`name="${name}"`,
	'width={100}',
	'height={100}',
	'color="black"',
];

const makeSource = ({single, parent, child, twin}: Effects) =>
	`import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {contrast} from '@remotion/effects/contrast';
import {invert} from '@remotion/effects/invert';
import {HtmlInCanvas, Interactive, Solid} from 'remotion';
export const Layers: React.FC = () => (
	<>
${element('Solid', solid('Single'), single, '\t\t')}
${element('HtmlInCanvas', ['name="Parent"', 'width={300}', 'height={300}'], parent, '\t\t')}
${element('Solid', solid('Child'), child, '\t\t\t')}
		</HtmlInCanvas>
		{[0, 1].map((i) => (
${element('Solid', ['key={i}', ...solid('Twin')], twin, '\t\t\t')}
		))}
		<Interactive.Div name="Plain">Text</Interactive.Div>
	</>
);
`;

const initial: Effects = {
	single: ['brightness({amount: 0.25})', 'invert({})'],
	parent: ['brightness({amount: 0.5})'],
	child: ['invert({})', 'brightness({amount: -0.25})'],
	twin: ['brightness({amount: 0.25})'],
};

const readSource = (page: Page) =>
	page.evaluate(
		() =>
			(
				window as typeof window & {
					__browserStudioProject: {files: Record<string, string>};
				}
			).__browserStudioProject.files['/project/src/Layers.tsx'],
	);

const clip = (studio: FrameLocator, name: string) =>
	studio.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);

const timelineEffect = (studio: FrameLocator, name: string) =>
	studio
		.getByRole('region', {name: 'Timeline', exact: true})
		.getByRole('group', {name, exact: true});

const inspectorEffect = (studio: FrameLocator, name: string) =>
	studio
		.locator('section[aria-label="Effects"]')
		.getByRole('group', {name, exact: true});

const readPixels = (studio: FrameLocator) =>
	studio
		.locator('.remotion-studio-composition-container canvas')
		.evaluateAll((canvases) =>
			canvases.map((canvas) => {
				const copy = document.createElement('canvas');
				const context = copy.getContext('2d');
				if (!context) throw new Error('Expected a 2D context');
				context.drawImage(canvas as HTMLCanvasElement, 0, 0);
				return (
					Math.round((context.getImageData(10, 10, 1, 1).data[0] / 255) * 20) /
					20
				);
			}),
		);

const openLayers = async (
	page: Page,
	layersSource = makeSource(initial),
	firstLayer = 'Single',
) => {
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
	<Composition id="Layers" component={Layers} durationInFrames={100} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Layers.tsx': layersSource,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, firstLayer).first()).toBeVisible();
	return studio;
};

// Native drag and drop in Chromium needs a real press, moves in steps, then a release.
const pressAndMove = async (
	page: Page,
	from: {x: number; y: number},
	to: {x: number; y: number},
) => {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x, from.y - 5, {steps: 3});
	await page.mouse.move(to.x, to.y, {steps: 8});
	await page.mouse.move(to.x, to.y);
};

const layerRow = (studio: FrameLocator, name: string) =>
	studio
		.locator('[data-remotion-sequence-reorder-row]')
		.getByText(name, {exact: true});

const dropEffect = (
	target: ReturnType<FrameLocator['locator']>,
	effect: {name: string; config: Record<string, unknown>},
	link: string | null = null,
) => {
	const {mimeType, payload} = StudioProtocolInternals.makeDragData({
		type: 'effect',
		importPath: `@remotion/effects/${effect.name}`,
		...effect,
	});
	return target.evaluate(
		(dropTarget, data) => {
			const dataTransfer = new DataTransfer();
			dataTransfer.setData(data.mimeType, data.payload);
			if (data.link !== null) {
				dataTransfer.setData('text/uri-list', data.link);
			}

			const {left, top, width, height} = dropTarget.getBoundingClientRect();
			for (const type of ['dragenter', 'dragover', 'drop']) {
				dropTarget.dispatchEvent(
					new DragEvent(type, {
						bubbles: true,
						cancelable: true,
						clientX: left + width / 2,
						clientY: top + height / 2,
						dataTransfer,
					}),
				);
			}
		},
		{mimeType, payload, link},
	);
};

test('adds an effect from a link to an existing layer in a conditional composition', async ({
	page,
}) => {
	const studio = await openLayers(
		page,
		`import {AbsoluteFill, Solid} from 'remotion';

export const Layers = ({hidden = false}: {hidden?: boolean}) =>
	hidden ? null : (
		<AbsoluteFill>
			<Solid name="Single" width={200} height={100} color="black" />
		</AbsoluteFill>
	);
`,
	);
	await clip(studio, 'Single').click();
	await dropEffect(
		studio.locator('polygon[data-remotion-lut-effect-drop-target="true"]'),
		{name: 'brightness', config: {amount: 0.5}},
		'https://www.remotion.dev/docs/effects/brightness',
	);
	await expect
		.poll(() => readSource(page))
		.toMatch(/effects=\{\[\s*brightness\(/);
});

const rowPoint = async (locator: ReturnType<FrameLocator['locator']>) => {
	const box = await locator.boundingBox();
	if (!box) throw new Error('Expected a row');
	return {x: box.x + box.width / 2, y: box.y + box.height / 2, top: box.y};
};

test('effects of one layer are added, reordered and deleted', async ({
	page,
}) => {
	const studio = await openLayers(page);
	const expectSource = (single: string[]) =>
		expect.poll(() => readSource(page)).toBe(makeSource({...initial, single}));
	const expectSingle = (value: number) =>
		expect.poll(async () => (await readPixels(studio))[0]).toBe(value);
	const added = [...initial.single, 'contrast({amount: 1.6})'];
	const indicator = studio.locator('[data-remotion-effect-drop-indicator]');

	await expectSingle(0.75);

	await test.step('e opens the picker, and the picked effect is added with its default', async () => {
		await clip(studio, 'Single').click();
		await page.keyboard.press('e');
		const search = studio.getByRole('textbox', {name: 'Search effects'});
		await expect(search).toBeFocused();
		await expect(
			studio.getByRole('button', {
				name: 'Expand Effects section',
				exact: true,
			}),
		).toBeVisible();
		await search.fill('contrast');
		await page.keyboard.press('Enter');
		await expectSource(added);
		await expectSingle(0.9);
	});

	await test.step('the last effect is dragged before the first', async () => {
		const from = await rowPoint(timelineEffect(studio, 'contrast()'));
		const to = await rowPoint(timelineEffect(studio, 'brightness()').first());
		await pressAndMove(page, from, {x: to.x, y: to.top + 3});
		await expect(indicator).toHaveCount(1);
		expect((await indicator.boundingBox())?.y).toBe(to.top);
		expect(await readSource(page)).toBe(
			makeSource({...initial, single: added}),
		);
		await page.mouse.up();
		await expectSource([added[2], added[0], added[1]]);
		await expect(indicator).toHaveCount(0);
		await expectSingle(0.75);
	});

	await test.step('two selected effects are dragged together', async () => {
		await inspectorEffect(studio, 'brightness()').click();
		await inspectorEffect(studio, 'invert()').click({
			modifiers: ['ControlOrMeta'],
		});
		const from = await rowPoint(inspectorEffect(studio, 'brightness()'));
		const to = await rowPoint(inspectorEffect(studio, 'contrast()'));
		await pressAndMove(page, from, {x: to.x, y: to.top + 2});
		await page.mouse.up();
		await expectSource(added);
		await expectSingle(0.9);
	});

	await test.step('the menu deletes two selected effects in one edit', async () => {
		await timelineEffect(studio, 'brightness()').first().click();
		await timelineEffect(studio, 'contrast()').click({
			modifiers: ['ControlOrMeta'],
		});
		await timelineEffect(studio, 'contrast()').click({button: 'right'});
		await studio.getByRole('button', {name: /^Delete 2 effects/}).click();
		await expectSource(['invert({})']);
		await expectSingle(1);
		await page.keyboard.press('ControlOrMeta+z');
		await expectSource(added);
		await expectSingle(0.9);
	});

	await test.step('Backspace deletes the selected effect and selects its neighbor', async () => {
		await timelineEffect(studio, 'invert()').click();
		await page.keyboard.press('Backspace');
		await expectSource([added[0], added[2]]);
		await page.keyboard.press('Backspace');
		await expectSource([added[0]]);
		await expectSingle(0.25);
		await page.keyboard.press('ControlOrMeta+z');
		await expectSource([added[0], added[2]]);
	});

	await test.step('the menu of one effect deletes it and selects its neighbor', async () => {
		await timelineEffect(studio, 'brightness()').first().click({
			button: 'right',
		});
		await studio
			.getByRole('button', {name: 'Delete', exact: true})
			.last()
			.click();
		await expectSource([added[2]]);
		await page.keyboard.press('Backspace');
		await expectSource([]);
		await expectSingle(0);
	});

	await test.step('the canvas menu opens the picker', async () => {
		await clip(studio, 'Single').click();
		const box = await studio
			.locator('.remotion-studio-composition-container canvas')
			.first()
			.boundingBox();
		if (!box) throw new Error('Expected the layer Single on the canvas');
		await page.mouse.click(box.x + 20, box.y + 20, {button: 'right'});
		await studio
			.getByRole('button', {name: 'Add effect', exact: true})
			.last()
			.click();
		await expect(
			studio.getByRole('textbox', {name: 'Search effects'}),
		).toBeVisible();
	});
});

test('effects of several layers are deleted and reordered', async ({page}) => {
	const studio = await openLayers(page);
	const state = {...initial};
	const expectSource = () =>
		expect.poll(() => readSource(page)).toBe(makeSource(state));
	const expectPixels = (pixels: number[]) =>
		expect.poll(() => readPixels(studio)).toEqual(pixels);

	const showEffects = async (name: string) => {
		await clip(studio, name).click();
		await page.keyboard.press('e');
		await page.keyboard.press('Escape');
		await studio
			.locator('[aria-label="Expand Effects section"]')
			.first()
			.click();
	};

	await expectPixels([0.75, 1, 0.75, 0.25, 0.25]);
	await showEffects('Parent');
	await showEffects('Child');

	await test.step('Backspace deletes effects of a parent and its child in one edit', async () => {
		await timelineEffect(studio, 'brightness()').nth(0).click();
		await timelineEffect(studio, 'brightness()')
			.nth(1)
			.click({
				modifiers: ['ControlOrMeta'],
			});
		await page.keyboard.press('Backspace');
		state.parent = [];
		state.child = ['invert({})'];
		await expectSource();
		await expectPixels([0.75, 1, 1, 0.25, 0.25]);
		await page.keyboard.press('ControlOrMeta+z');
		state.parent = initial.parent;
		state.child = initial.child;
		await expectSource();
		await expectPixels([0.75, 1, 0.75, 0.25, 0.25]);
	});

	await test.step('an effect that is not selected is reordered in the child while the parent shows its effects', async () => {
		await clip(studio, 'Child').click();
		const from = await rowPoint(timelineEffect(studio, 'brightness()').nth(1));
		const to = await rowPoint(timelineEffect(studio, 'invert()').nth(0));
		await pressAndMove(page, from, {x: to.x, y: to.top + 3});
		await page.mouse.up();
		state.child = [initial.child[1], initial.child[0]];
		await expectSource();
		await expectPixels([0.75, 1, 1, 0.25, 0.25]);
	});

	await test.step('all effects of a layer that is rendered twice are deleted', async () => {
		await showEffects('Twin');
		const effectsRow = studio.getByText('Effects', {exact: true}).last();
		await effectsRow.click();
		const search = studio.getByRole('textbox', {name: 'Search effects'});
		await expect(search).toBeFocused();
		await page.waitForTimeout(600);
		await effectsRow.click();
		await expect(search).not.toBeFocused();
		await page.keyboard.press('Backspace');
		state.twin = [];
		await expectSource();
		await expectPixels([0.75, 1, 1, 0, 0]);
	});
});

test('effects that the source does not let change are not offered for editing', async ({
	page,
}) => {
	const source = `import React from 'react';
import {blur} from '@remotion/effects/blur';
import {brightness} from '@remotion/effects/brightness';
import {invert} from '@remotion/effects/invert';
import {Solid} from 'remotion';

const shared = [brightness({amount: 0.5})];
const rest = {};

export const Layers: React.FC = () => (
	<>
		<Solid name="Spread" width={100} height={100} color="black" effects={[invert({}), ...shared, blur({radius: 2})]} />
		<Solid name="SpreadAfter" width={100} height={100} color="black" effects={[invert({})]} {...rest} />
		<Solid name="SharedArray" width={100} height={100} color="black" effects={shared} />
	</>
);
`;
	const studio = await openLayers(page, source, 'Spread');
	const addEffect = studio.getByRole('button', {
		name: 'Add effect',
		exact: true,
	});

	await test.step('Add effect is disabled for effects after a spread and for a shared array', async () => {
		await clip(studio, 'Spread').click();
		await expect(addEffect).toBeEnabled();
		const expectAddEffectTooltip = (text: string) =>
			expect(async () => {
				const box = await addEffect.boundingBox();
				if (!box) throw new Error('Expected the Add effect button');
				await page.mouse.move(0, 0);
				await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
				await expect(studio.getByRole('tooltip')).toHaveText(text, {
					timeout: 2000,
				});
			}).toPass();

		await clip(studio, 'SpreadAfter').click();
		await expect(addEffect).toBeDisabled();
		await expectAddEffectTooltip(
			'Effects cannot be added because a spread after them may override them',
		);
		await clip(studio, 'SharedArray').click();
		await expect(addEffect).toBeDisabled();
		await expectAddEffectTooltip(
			'Effects can only be added to an inline array in the code',
		);
		await page.mouse.move(0, 0);
	});

	await test.step('a selection that includes an effect from a spread is not dragged, a movable effect is', async () => {
		await clip(studio, 'Spread').click();
		await page.keyboard.press('e');
		await page.keyboard.press('Escape');
		await studio
			.locator('[aria-label="Expand Effects section"]')
			.first()
			.click();
		await timelineEffect(studio, 'brightness()').click();
		await timelineEffect(studio, 'blur()').click({
			modifiers: ['ControlOrMeta'],
		});
		const from = await rowPoint(timelineEffect(studio, 'blur()'));
		const to = await rowPoint(timelineEffect(studio, 'invert()'));
		await pressAndMove(page, from, {x: to.x, y: to.top + 3});
		await expect(
			studio.locator('[data-remotion-effect-drop-indicator]'),
		).toHaveCount(0);
		await page.mouse.up();

		await timelineEffect(studio, 'blur()').click();
		await pressAndMove(page, from, {x: to.x, y: to.top + 3});
		await page.mouse.up();
		await expect
			.poll(async () => (await readSource(page)).replace(/\s+/g, ''))
			.toContain('effects={[blur({radius:2}),invert({}),...shared]}');
	});

	await test.step('menus, the e key and drops do not add an effect to a shared array', async () => {
		const menuItem = studio.locator(
			'.__remotion-studio-menu-item[aria-label="Add effect"]',
		);
		const canvasDropTarget = studio.locator(
			'polygon[data-remotion-lut-effect-drop-target="true"]',
		);
		const contrast = {name: 'contrast', config: {amount: 1.6}};

		await layerRow(studio, 'SharedArray').click({button: 'right'});
		await expect(menuItem).toHaveAttribute('aria-disabled', 'true');
		await page.keyboard.press('Escape');

		await clip(studio, 'Spread').click();
		await expect(canvasDropTarget).toHaveCount(1);
		await clip(studio, 'SharedArray').click();
		await expect(canvasDropTarget).toHaveCount(0);

		const box = await studio
			.locator('.remotion-studio-composition-container canvas')
			.last()
			.boundingBox();
		if (!box) throw new Error('Expected the layer SharedArray on the canvas');
		await page.mouse.click(box.x + 20, box.y + 20, {button: 'right'});
		await expect(menuItem).toHaveAttribute('aria-disabled', 'true');
		await page.keyboard.press('Escape');

		await clip(studio, 'SharedArray').click();
		await page.keyboard.press('e');
		await expect(studio.getByText('00:03.09', {exact: true})).toBeVisible();

		await dropEffect(layerRow(studio, 'Spread'), contrast);
		await expect
			.poll(async () => (await readSource(page)).replace(/\s+/g, ''))
			.toContain('...shared,contrast({amount:1.6})]}');
		const sourceBeforeRefusedDrop = await readSource(page);
		await dropEffect(layerRow(studio, 'SharedArray'), contrast);
		await page.waitForTimeout(1000);
		expect(
			await studio.getByText('Effects must be an inline array').count(),
		).toBe(0);
		expect(await readSource(page)).toBe(sourceBeforeRefusedDrop);

		await studio
			.locator('[data-remotion-sequence-reorder-row]')
			.filter({hasText: 'SharedArray'})
			.getByRole('button', {name: 'Expand track properties'})
			.click();
		await studio.getByText('Effects', {exact: true}).last().click();
		await expect(
			studio.getByText(
				'Effects can only be added to an inline array in the code',
			),
		).toBeVisible();
		expect(
			await studio.getByRole('textbox', {name: 'Search effects'}).count(),
		).toBe(0);
	});
});

test('effects are added from menus, drops and agents', async ({page}) => {
	await page.addInitScript(() => {
		const tools = new Map<string, unknown>();
		Object.defineProperty(window, '__webMcpTools', {value: tools});
		Object.defineProperty(document, 'modelContext', {
			value: {
				registerTool: (tool: {name: string}) => {
					tools.set(tool.name, tool);
					return Promise.resolve();
				},
			},
		});
	});
	const studio = await openLayers(page);
	const state = {...initial};
	const expectSource = () =>
		expect.poll(() => readSource(page)).toBe(makeSource(state));
	const search = studio.getByRole('textbox', {name: 'Search effects'});
	const menuItem = studio.locator(
		'.__remotion-studio-menu-item[aria-label="Add effect"]',
	);

	await test.step('the menu of a layer in the timeline opens the picker', async () => {
		await layerRow(studio, 'Single').click({button: 'right'});
		await expect(menuItem).not.toHaveAttribute('aria-disabled', 'true');
		await menuItem.click();
		await expect(search).toBeFocused();
		await page.keyboard.press('Escape');
	});

	await test.step('the canvas menu opens the picker', async () => {
		await clip(studio, 'Single').click();
		const box = await studio
			.locator('.remotion-studio-composition-container canvas')
			.first()
			.boundingBox();
		if (!box) throw new Error('Expected the layer Single on the canvas');
		await page.mouse.click(box.x + 20, box.y + 20, {button: 'right'});
		await expect(menuItem).not.toHaveAttribute('aria-disabled', 'true');
		await menuItem.click();
		await expect(search).toBeFocused();
		await page.keyboard.press('Escape');
	});

	await test.step('an effect dropped on a layer in the timeline is added', async () => {
		await dropEffect(layerRow(studio, 'Single'), {
			name: 'contrast',
			config: {amount: 1.6},
		});
		state.single = [...initial.single, 'contrast({amount: 1.6})'];
		await expectSource();
	});

	await test.step('an effect dropped on the outline of a layer is added', async () => {
		await clip(studio, 'Child').click();
		await dropEffect(
			studio.locator('polygon[data-remotion-lut-effect-drop-target="true"]'),
			{name: 'contrast', config: {amount: 1.6}},
		);
		state.child = [...initial.child, 'contrast({amount: 1.6})'];
		await expectSource();
	});

	await test.step('an agent deletes an effect through WebMCP', async () => {
		const result = await studio.locator('body').evaluate(async () => {
			const tools = (
				window as typeof window & {
					__webMcpTools: Map<
						string,
						{execute: (input: Record<string, unknown>) => Promise<unknown>}
					>;
				}
			).__webMcpTools;
			const getSequences = tools.get('get_sequences');
			const deleteEffect = tools.get('delete_effect');
			if (!getSequences || !deleteEffect) throw new Error('Expected tools');
			const {sequences, tabId} = (await getSequences.execute({})) as {
				tabId: string;
				sequences: {
					sequenceId: string;
					name: string | null;
					effects: {effectId: string}[];
				}[];
			};
			const single = sequences.find(({name}) => name === 'Single');
			if (!single) throw new Error('Expected the layer Single');
			return deleteEffect.execute({
				tabId,
				sequenceId: single.sequenceId,
				effectId: single.effects[0].effectId,
			});
		});
		expect(result).toMatchObject({status: 'success'});
		state.single = [initial.single[1], 'contrast({amount: 1.6})'];
		await expectSource();
	});

	await test.step('an effect added to an element without effects wraps it in <HtmlInCanvas>', async () => {
		await layerRow(studio, 'Plain').click();
		await page.keyboard.press('e');
		await search.fill('contrast');
		await page.keyboard.press('Enter');
		await studio.getByRole('button', {name: 'Wrap and add effect'}).click();
		await expect
			.poll(() => readSource(page))
			.toMatch(
				/<HtmlInCanvas[^>]*>\s*<Interactive\.Div name="Plain">Text<\/Interactive\.Div>\s*<\/HtmlInCanvas>/,
			);
		expect(await readSource(page)).toMatch(/effects=\{\[contrast\(/);
	});
});

test('a layer before layers with other effects is deleted, and their effects stay editable', async ({
	page,
}) => {
	const first = '<Solid name="First" width={100} height={100} color="black" />';
	const target =
		'<Solid name="Target" width={100} height={100} color="black" effects={[invert({}), brightness({amount: 0.5})]} />';
	const single =
		'<Solid name="Single" width={100} height={100} color="black" />';
	const layers = (elements: string[]) => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {invert} from '@remotion/effects/invert';
import {Solid} from 'remotion';

export const Layers: React.FC = () => (
	<>
		${elements.join('\n\t\t')}
	</>
);
`;
	const studio = await openLayers(
		page,
		layers([first, target, single]),
		'First',
	);
	const body = studio.locator('body');
	await body.evaluate((studioBody) => {
		window.addEventListener(
			'remotion-react-refresh-finished',
			() => studioBody.setAttribute('data-layers-refreshed', 'true'),
			{once: true},
		);
	});
	await clip(studio, 'First').click();
	await page.keyboard.press('Delete');
	await expect.poll(() => readSource(page)).toBe(layers([target, single]));
	await expect(body).toHaveAttribute('data-layers-refreshed', 'true');
	await expect(clip(studio, 'First')).toHaveCount(0);
	// Target: black, inverted and brightened. Single: black.
	await expect.poll(() => readPixels(studio)).toEqual([1, 0]);

	await clip(studio, 'Target').click();
	await studio
		.getByRole('button', {name: 'Amount', exact: true})
		.last()
		.click();
	await studio.locator('input:focus').fill('-0.25');
	await studio.locator('input:focus').press('Enter');
	const editedTarget = `<Solid
			name="Target"
			width={100}
			height={100}
			color="black"
			effects={[invert({}), brightness({
				amount: -0.25
			})]}
		/>`;
	await expect
		.poll(() => readSource(page))
		.toBe(layers([editedTarget, single]));
	await expect.poll(() => readPixels(studio)).toEqual([0.75, 0]);
});

test('instances of one layer with different effects open without an error', async ({
	page,
}) => {
	const studio = await openLayers(
		page,
		`import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {Solid} from 'remotion';

export const Layers: React.FC = () => (
	<>
		{[0, 1].map((i) => (
			<Solid key={i} name="Twin" width={100} height={100} color="black" effects={i === 0 ? [brightness({amount: 0.5})] : []} />
		))}
	</>
);
`,
		'Twin',
	);
	// The first copy is brightened, the second one stays black.
	await expect.poll(() => readPixels(studio)).toEqual([0.5, 0]);
	await expect(studio.getByText(/Maximum update depth/)).toHaveCount(0);
	// The conditional effects prop is not an inline array.
	await clip(studio, 'Twin').click();
	await expect(
		studio
			.locator('section[aria-label="Effects"]')
			.getByText('not inline', {exact: true}),
	).toBeVisible();
});

for (const [layout, copies] of [
	[
		'overlapping',
		`{[0, 1].map((i) => (
			<Solid key={i} name="Twin" width={100} height={100} color="gray" durationInFrames={i === 0 ? 30 : 100} effects={i === 0 ? [brightness({amount: 0.5})] : []} />
		))}`,
	],
	[
		'series',
		`<Series>
			{[0, 1].map((i) => (
				<Series.Sequence key={i} durationInFrames={i === 0 ? 30 : 100} layout="none">
					<Solid name="Twin" width={100} height={100} color="gray" effects={i === 0 ? [brightness({amount: 0.5})] : []} />
				</Series.Sequence>
			))}
		</Series>`,
	],
] as const) {
	test(`the effects of the first of several ${layout} copies of a layer come back after seeking past it and back`, async ({
		page,
	}) => {
		const studio = await openLayers(
			page,
			`import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {Series, Solid, useCurrentFrame} from 'remotion';

// Every copy rerenders on each frame, with new effects arrays.
export const Layers: React.FC = () => {
	useCurrentFrame();
	return (
		<>
		${copies}
		</>
	);
};
`,
			'Twin',
		);
		const seek = async (frame: number) => {
			await page.keyboard.press('g');
			await studio.locator('input:focus').fill(String(frame));
			await studio.locator('input:focus').press('Enter');
			await expect(studio.locator('input:focus')).toHaveCount(0);
		};

		await seek(5);
		await clip(studio, 'Twin').first().click();
		await expect(inspectorEffect(studio, 'brightness()')).toBeVisible();
		await seek(50);
		await seek(5);
		await expect(inspectorEffect(studio, 'brightness()')).toBeVisible();
		await clip(studio, 'Twin').first().click();
		await expect(inspectorEffect(studio, 'brightness()')).toBeVisible();
	});
}

test('effects are copied, cut and pasted', async ({context, page}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const file = "/project/src/Editor's cut/Clipboard.tsx";
	const effects: Record<string, string[]> = {
		Shared: ['invert({})', 'brightness({amount: 0.5})'],
		Source: ['brightness({amount: 0.25})'],
		Target: [],
		RootImport: ['zigzag({})'],
		Spread: ['brightness({...shared})'],
		BlueDots: ["halftone({dotColor: 'blue'})"],
		RedDots: ["halftone({dotColor: 'red'})"],
	};
	const getSource = () => `import React from 'react';
import {zigzag} from '@remotion/effects';
import {blur} from '@remotion/effects/blur';
import {brightness} from '@remotion/effects/brightness';
import {halftone} from '@remotion/effects/halftone';
import {invert} from '@remotion/effects/invert';
import {Sequence, Solid, Track} from 'remotion';

const Shared: React.FC = () => (
${element('Solid', solid('Shared'), effects.Shared, '\t')}
);

const shared = {amount: 0.75};

export const Clipboard: React.FC = () => (
	<>
		<Track name="Top">
			<Sequence name="First">
				<Shared />
			</Sequence>
		</Track>
		<Track name="Bottom">
			<Sequence name="Second">
				<Shared />
			</Sequence>
		</Track>
${['Source', 'Target', 'RootImport', 'Spread', 'BlueDots', 'RedDots'].map((name) => element('Solid', solid(name), effects[name], '\t\t')).join('\n')}
	</>
);
`;
	const expectSource = () =>
		expect
			.poll(() =>
				page.evaluate(
					(path) =>
						(
							window as typeof window & {
								__browserStudioProject: {files: Record<string, string>};
							}
						).__browserStudioProject.files[path],
					file,
				),
			)
			.toBe(getSource());
	const copy = async (text: string) => {
		await page.keyboard.press('ControlOrMeta+c');
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toContain(text);
	};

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
import {Clipboard} from "./Editor's cut/Clipboard";

export const RemotionRoot = () => (
	<Composition id="Clipboard" component={Clipboard} durationInFrames={100} fps={30} width={1280} height={720} />
);
`,
			[file]: getSource(),
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Clipboard"]').click();

	await test.step('an effect is moved in a file with an apostrophe in its path', async () => {
		await clip(studio, 'Source').click();
		await inspectorEffect(studio, 'brightness()').click();
		await page.keyboard.press('ControlOrMeta+x');
		effects.Source = [];
		await expectSource();
		await clip(studio, 'Target').click();
		await page.keyboard.press('ControlOrMeta+v');
		effects.Target = ['brightness({amount: 0.25})'];
		await expectSource();
	});

	await test.step('an effect that cannot be pasted is not cut', async () => {
		await clip(studio, 'RootImport').click();
		await inspectorEffect(studio, 'zigzag()').click();
		await page.keyboard.press('ControlOrMeta+x');
		await expect(
			studio.getByText(
				'Cannot cut effects because the import of one of them is not supported',
			),
		).toBeVisible();
		await page.keyboard.press('ControlOrMeta+c');
		await expect(
			studio.getByText(
				'Cannot copy effects because the import of one of them is not supported',
			),
		).toBeVisible();
		await clip(studio, 'Spread').click();
		await inspectorEffect(studio, 'brightness()').click();
		await page.keyboard.press('ControlOrMeta+x');
		await expect(
			studio.getByText(
				'Cannot cut effects because one of them contains values that cannot be copied',
			),
		).toBeVisible();
		await expectSource();
	});

	await test.step('a param that depends on another param is pasted', async () => {
		const color = studio
			.locator('section[aria-label="Effects"]')
			.getByText('Dot color', {exact: true});
		await clip(studio, 'BlueDots').click();
		await color.click();
		await copy('"dotColor"');
		await clip(studio, 'RedDots').click();
		await color.click();
		await page.keyboard.press('ControlOrMeta+v');
		effects.RedDots = ["halftone({dotColor: 'blue'})"];
		await expectSource();
	});

	await test.step('an effect that is selected in two rows of the same line is moved once', async () => {
		for (const name of ['Expand track properties', 'Expand Effects section']) {
			for (let i = 0; i < 3; i++) {
				await studio
					.getByRole('region', {name: 'Timeline', exact: true})
					.getByRole('button', {name, exact: true})
					.first()
					.click();
			}
		}

		const rows = timelineEffect(studio, 'invert()');
		await expect(rows).toHaveCount(2);
		await rows.first().click();
		await rows.last().click({modifiers: ['ControlOrMeta']});
		await page.keyboard.press('ControlOrMeta+x');
		effects.Shared = ['brightness({amount: 0.5})'];
		await expectSource();
		await clip(studio, 'Target').click();
		await page.keyboard.press('ControlOrMeta+v');
		effects.Target = ['brightness({amount: 0.25})', 'invert({})'];
		await expectSource();
	});

	await test.step('a selection stays usable after the effects of its layer changed', async () => {
		await inspectorEffect(studio, 'brightness()').click();
		await copy('"value":0.25');
		await page.keyboard.press('ControlOrMeta+v');
		const [brightness, invert] = effects.Target;
		effects.Target = [brightness, invert, brightness];
		await expectSource();
		await page.keyboard.press('ControlOrMeta+x');
		effects.Target = [invert, brightness];
		await expectSource();
		await clip(studio, 'Shared').first().click();
		await inspectorEffect(studio, 'brightness()').click();
		await copy('"value":0.5');
		await clip(studio, 'Target').click();
		await page.keyboard.press('ControlOrMeta+v');
		effects.Target = [invert, brightness, 'brightness({amount: 0.5})'];
		await expectSource();

		const amount = studio
			.locator('section[aria-label="Effects"]')
			.getByText('Amount', {exact: true});
		await clip(studio, 'Shared').first().click();
		await amount.click();
		await copy('"effect-prop"');
		await clip(studio, 'Target').click();
		await amount.nth(1).click();
		await page.keyboard.press('ControlOrMeta+v');
		effects.Target = [
			invert,
			'brightness({amount: 0.5})',
			'brightness({amount: 0.5})',
		];
		await expectSource();
		for (const list of [
			[invert, brightness, 'brightness({amount: 0.5})'],
			[invert, brightness],
		]) {
			await page.keyboard.press('ControlOrMeta+z');
			effects.Target = list;
			await expectSource();
		}

		await expect(inspectorEffect(studio, 'brightness()')).toHaveCount(1);
		await page.keyboard.press('ControlOrMeta+v');
		effects.Target = [invert, 'brightness({amount: 0.5})'];
		await expectSource();
	});

	await test.step('a second cut or delete acts on the next selected effect', async () => {
		const [invert, brightness] = effects.Target;
		for (const key of ['ControlOrMeta+x', 'Backspace']) {
			await inspectorEffect(studio, 'invert()').click();
			await page.keyboard.press('ControlOrMeta+x');
			await page.keyboard.press(key);
			effects.Target = [];
			await expectSource();

			const html = await page.evaluate(async () => {
				const [item] = await navigator.clipboard.read();
				return (await item.getType('text/html')).text();
			});
			const callee = key === 'Backspace' ? 'invert' : 'brightness';
			expect(html).toContain(encodeURIComponent(`"callee":"${callee}"`));

			for (const list of [[brightness], [invert, brightness]]) {
				await page.keyboard.press('ControlOrMeta+z');
				effects.Target = list;
				await expectSource();
			}
		}
	});

	await test.step('pasting immediately after a cut uses the new effect', async () => {
		const [invert, brightness] = effects.Target;
		for (const previous of ['invert', 'svg']) {
			if (previous === 'svg') {
				await page.evaluate(() =>
					navigator.clipboard.writeText(
						'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
					),
				);
			}

			await inspectorEffect(studio, 'brightness()').click();
			await page.keyboard.press('ControlOrMeta+x');
			await page.keyboard.press('ControlOrMeta+v');

			// Undo just the paste to verify the cut happened first.
			await page.keyboard.press('ControlOrMeta+z');
			effects.Target = [invert];
			await expectSource();
			await page.keyboard.press('ControlOrMeta+Shift+z');
			effects.Target = [invert, brightness];
			await expectSource();
		}
	});

	await test.step('pasting immediately after a copy uses the copied effect', async () => {
		await page.evaluate(() => navigator.clipboard.writeText(''));
		// The copy is complete when the key press is, without the Clipboard API.
		await studio.locator('body').evaluate(() => {
			const {clipboard} = navigator;
			clipboard.writeText = () => new Promise(() => {});
			clipboard.write = () => new Promise(() => {});
		});
		const [invert, brightness] = effects.Target;
		await inspectorEffect(studio, 'invert()').click();
		await page.keyboard.press('ControlOrMeta+c');
		await page.keyboard.press('ControlOrMeta+v');
		effects.Target = [invert, brightness, invert];
		await expectSource();
		await expect(studio.getByText('Copied effect to clipboard')).toBeVisible();
		await page.keyboard.press('ControlOrMeta+z');
		effects.Target = [invert, brightness];
		await expectSource();
		await studio.locator('body').evaluate(() => {
			const clipboard = navigator.clipboard as Partial<Clipboard>;
			delete clipboard.writeText;
			delete clipboard.write;
		});
	});

	await test.step('a selected effect enables copy without a text selection, highlighted text is copied instead', async () => {
		// Safari fires the copy event without a text selection only when
		// `beforecopy` is canceled.
		const cancelBeforeCopy = (target: 'none' | 'input' | 'text') =>
			studio.locator('body').evaluate((body, kind) => {
				const node = document.createElement(kind === 'input' ? 'input' : 'p');
				node.textContent = 'Highlighted text';
				body.append(node);
				if (kind === 'input') {
					node.focus();
				} else if (kind === 'text') {
					getSelection()?.selectAllChildren(node);
				}

				const event = new Event('beforecopy', {cancelable: true});
				document.dispatchEvent(event);
				if (kind !== 'text') {
					node.remove();
				}

				return event.defaultPrevented;
			}, target);
		await inspectorEffect(studio, 'invert()').click();
		expect(await cancelBeforeCopy('none')).toBe(true);
		expect(await cancelBeforeCopy('input')).toBe(false);
		expect(await cancelBeforeCopy('text')).toBe(false);
		await copy('Highlighted text');

		// A selection of only whitespace is not visible, so the effect is copied.
		const highlight = (text: string) =>
			studio.locator('body').evaluate((body, textContent) => {
				const node = document.createElement('p');
				node.textContent = textContent;
				body.append(node);
				getSelection()?.selectAllChildren(node);
			}, text);
		await highlight(' \n ');
		await copy('"invert"');

		// Selecting a layer and an effect ends the highlight.
		await highlight('Highlighted again');
		await copy('Highlighted again');
		await clip(studio, 'Target').click();
		await inspectorEffect(studio, 'invert()').click();
		await copy('"invert"');
		await studio.locator('body > p').evaluateAll((nodes) => {
			for (const node of nodes) {
				node.remove();
			}
		});

		// Shift-clicking layers leaves no text selection behind that would be
		// copied instead of the selected effect.
		await clip(studio, 'Source').click();
		await clip(studio, 'Spread').click({modifiers: ['Shift']});
		await clip(studio, 'RootImport').click({modifiers: ['Shift']});
		expect(
			await studio
				.locator('body')
				.evaluate(() => getSelection()?.toString().trim() ?? ''),
		).toBe('');
		await clip(studio, 'Target').click();
	});

	await test.step('an effect is cut where the browser has no clipboard API', async () => {
		// `navigator.clipboard` is missing when the Studio is opened over plain
		// HTTP on a LAN address.
		await studio.locator('body').evaluate(() => {
			Object.defineProperty(navigator, 'clipboard', {
				value: undefined,
				configurable: true,
			});
		});
		const [invert, brightness] = effects.Target;
		await inspectorEffect(studio, 'brightness()').click();
		await page.keyboard.press('ControlOrMeta+x');
		effects.Target = [invert];
		await expectSource();
		await clip(studio, 'Target').click();
		await page.keyboard.press('ControlOrMeta+v');
		effects.Target = [invert, brightness];
		await expectSource();
		await studio.locator('body').evaluate(() => {
			delete (navigator as {clipboard?: Clipboard}).clipboard;
		});
	});

	await test.step('an effect is copied and cut while the edit that added it is still being saved', async () => {
		await studio.locator('body').evaluate(() => {
			const studioWindow = window as typeof window & {
				remotion_browserStudio: BrowserStudioOperations;
				__releaseSaves: () => void;
			};
			const operations = studioWindow.remotion_browserStudio;
			const {withHistoryId} = operations;
			const gate = new Promise<void>((resolve) => {
				studioWindow.__releaseSaves = resolve;
			});
			operations.withHistoryId = (id) => {
				const scoped = withHistoryId(id);
				if (!scoped.effects) throw new Error('Expected effect operations');
				const {addEffect, deleteEffects, pasteEffects} = scoped.effects;
				scoped.effects.addEffect = (request) =>
					gate.then(() => addEffect(request));
				scoped.effects.deleteEffects = (request) =>
					gate.then(() => deleteEffects(request));
				scoped.effects.pasteEffects = (request) =>
					gate.then(() => pasteEffects(request));
				return scoped;
			};
		});
		const readClipboard = () =>
			page.evaluate(() => navigator.clipboard.readText());
		await clip(studio, 'Source').click();
		await page.keyboard.press('e');
		await studio.getByRole('textbox', {name: 'Search effects'}).fill('blur');
		await page.keyboard.press('Enter');
		await inspectorEffect(studio, 'blur()').click();
		await copy('"blur"');
		const added = await readClipboard();

		await clip(studio, 'Target').click();
		await page.keyboard.press('ControlOrMeta+v');
		await inspectorEffect(studio, 'blur()').click();
		await copy('"blur"');
		expect(await readClipboard()).toBe(added);
		await page.keyboard.press('ControlOrMeta+x');
		await expect(inspectorEffect(studio, 'blur()')).toHaveCount(0);
		await clip(studio, 'RedDots').click();
		await page.keyboard.press('ControlOrMeta+v');
		await expect(inspectorEffect(studio, 'blur()')).toHaveCount(1);
		await expectSource();

		await studio.locator('body').evaluate(() => {
			(window as unknown as {__releaseSaves: () => void}).__releaseSaves();
		});
		effects.Source = ['blur({radius: 40})'];
		effects.RedDots.push('blur({radius: 40})');
		await expectSource();
		await clip(studio, 'Source').click();
		await inspectorEffect(studio, 'blur()').click();
		await page.evaluate(() => navigator.clipboard.writeText(''));
		await copy('"blur"');
		expect(await readClipboard()).toBe(added);
	});
});

test('the clipboard content of effects, and what a paste onto a selection does', async ({
	context,
	page,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.addInitScript(() => {
		const tools = new Map<string, unknown>();
		Object.defineProperty(window, '__webMcpTools', {value: tools});
		Object.defineProperty(document, 'modelContext', {
			value: {
				registerTool: (tool: {name: string}) => {
					tools.set(tool.name, tool);
					return Promise.resolve();
				},
			},
		});
	});
	const file = '/project/src/Layers.tsx';
	const contrast = 'contrast({amount: 1.6})';
	const brightness = 'brightness({amount: 0.25})';
	const invert = 'invert({})';
	const animated =
		'brightness({amount: interpolate(frame, [0, 50], [0.25, 0.75])})';
	const second = 'brightness({amount: 0.5})';
	const effects: Record<string, string[]> = {
		First: [contrast, brightness, invert],
		Animated: [animated],
		Second: [second, 'blur({radius: 0})'],
		Empty: [],
		Computed: ['brightness({amount: Math.sin(frame)})'],
		Last: [contrast, brightness],
	};
	const getSource = () => `import React from 'react';
import {blur} from '@remotion/effects/blur';
import {brightness} from '@remotion/effects/brightness';
import {contrast} from '@remotion/effects/contrast';
import {invert} from '@remotion/effects/invert';
import {Interactive, interpolate, Solid, useCurrentFrame} from 'remotion';

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Interactive.Div name="Plain">Text</Interactive.Div>
${Object.keys(effects)
	.map((name) => element('Solid', solid(name), effects[name], '\t\t\t'))
	.join('\n')}
		</>
	);
};
`;
	const studio = await openLayers(page, getSource(), 'First');
	const body = studio.locator('body');
	const timeline = studio.getByRole('region', {name: 'Timeline', exact: true});
	const expectSource = () =>
		expect.poll(() => readSource(page)).toBe(getSource());
	const expectText = (text: string) =>
		expect(studio.getByText(text, {exact: true})).toBeVisible();
	const expectSelection = (expected: string[]) =>
		expect
			.poll(() =>
				body.evaluate(async () => {
					const tools = (
						window as typeof window & {
							__webMcpTools: Map<
								string,
								{execute: (input: Record<string, never>) => Promise<unknown>}
							>;
						}
					).__webMcpTools;
					const {sequences} = (await tools
						.get('get_sequences')
						?.execute({})) as {
						sequences: {sequenceId: string; name: string}[];
					};
					const {selectedItems} = (await tools
						.get('get_selection')
						?.execute({})) as {
						selectedItems: {
							type: string;
							sequenceId: string;
							effectIndex?: number;
						}[];
					};
					return selectedItems.map(({type, sequenceId, effectIndex}) =>
						[
							type,
							sequences.find((item) => item.sequenceId === sequenceId)?.name,
							...(effectIndex === undefined ? [] : [effectIndex]),
						].join(' '),
					);
				}),
			)
			.toEqual(expected);
	const press = (key: 'c' | 'v' | 'x' | 'z') =>
		page.keyboard.press(`ControlOrMeta+${key}`);
	const readClipboard = () =>
		page.evaluate(async () => {
			const content: Record<string, string> = {};
			for (const item of await navigator.clipboard.read()) {
				for (const type of item.types) {
					content[type] = await (await item.getType(type)).text();
				}
			}

			return content;
		});
	const pick = async (layer: string, ...names: string[]) => {
		await clip(studio, layer).click();
		for (const [index, name] of names.entries()) {
			await inspectorEffect(studio, name).click({
				modifiers: index === 0 ? [] : ['ControlOrMeta'],
			});
		}
	};

	const amount = studio
		.locator('section[aria-label="Effects"]')
		.getByText('Amount', {exact: true});
	const pickEffectsRow = async (index: number) => {
		const row = timeline.getByText('Effects', {exact: true}).nth(index);
		const search = studio.getByRole('textbox', {name: 'Search effects'});
		await row.click();
		await expect(search).toBeFocused();
		await page.waitForTimeout(600);
		await row.click();
		await expect(search).not.toBeFocused();
	};

	const snapshot = (name: string, value: number | null) =>
		`{"callee":"${name}","importPath":"@remotion/effects/${name}","params":{${value === null ? '' : `"${name === 'blur' ? 'radius' : 'amount'}":{"type":"static","value":${value}}`}}}`;
	const payload = (type: 'additive' | 'replacing', ...snapshots: string[]) =>
		`{"type":"effects-${type}","version":3,"remotionClipboard":"effects","effects":[${snapshots.join(',')}]}`;
	const envelope = (
		effectsPayload: string,
		sourceIdentity: string | null,
		indices: number[],
	) =>
		encodeURIComponent(
			`{"envelopeVersion":1,"payload":${effectsPayload},"sourceIdentity":${JSON.stringify(sourceIdentity)},"originalEffectIndices":${JSON.stringify(indices)}}`,
		);
	const html = (content: string, label: string) =>
		`<span data-remotion-effects-clipboard="${content}">${label}</span>`;
	const expectClipboard = (content: Record<string, string>) =>
		expect.poll(readClipboard).toEqual(content);

	await test.step('a copied effect is JSON, a layer is neither copied nor cut, and a paste appends to it', async () => {
		await pick('First', 'brightness()');
		await press('c');
		await expectText('Copied effect to clipboard');
		await expectClipboard({
			'text/plain': payload('additive', snapshot('brightness', 0.25)),
		});
		await expectSelection(['sequence-effect First 1']);
		await pick('Second');
		await press('c');
		await press('x');
		await press('v');
		effects.Second = [second, 'blur({radius: 0})', brightness];
		await expectSource();
		await expect
			.poll(() => readPixels(studio))
			.toEqual([0.75, 0.25, 0.75, 0, 0, 0.25]);
		await expectSelection(['sequence Second']);
		await press('z');
		effects.Second = [second, 'blur({radius: 0})'];
		await expectSource();
	});

	await test.step('two cut effects are HTML that knows their place, and return to it', async () => {
		await pick('First', 'invert()', 'contrast()');
		await press('x');
		effects.First = [brightness];
		await expectSource();
		await expectSelection(['sequence-effect First 0']);
		const content = await readClipboard();
		const encoded = /clipboard="([^"]+)"/.exec(content['text/html'])?.[1] ?? '';
		const identity = JSON.parse(decodeURIComponent(encoded)).sourceIdentity;
		const {sequenceKeys, ...source} = JSON.parse(identity);
		expect(source).toEqual({
			absolutePath: file,
			nodePath: [
				...['program', 'body', 0, 'declaration', 'declarations', 0, 'init'],
				...['body', 'body', 0, 'argument', 'children', 3, 'openingElement'],
			],
		});
		expect(JSON.stringify({...source, sequenceKeys})).toBe(identity);
		expect(sequenceKeys).toContain('name');
		expect(content).toEqual({
			'text/plain': '2 Remotion effects',
			'text/html': html(
				envelope(
					payload(
						'additive',
						snapshot('contrast', 1.6),
						snapshot('invert', null),
					),
					identity,
					[0, 2],
				),
				'2 Remotion effects',
			),
		});
		await press('v');
		effects.First = [contrast, brightness, invert];
		await expectSource();
		await expectSelection(['sequence-effect First 1']);
		await press('z');
		effects.First = [brightness];
		await expectSource();
		await press('z');
		effects.First = [contrast, brightness, invert];
		await expectSource();
		await expectSelection([
			'sequence-effect First 0',
			'sequence-effect First 2',
		]);
	});

	await test.step('effects of two layers are cut in one edit and have no place to return to', async () => {
		await pick('Second', 'blur()');
		await timelineEffect(studio, 'contrast()')
			.first()
			.click({modifiers: ['ControlOrMeta']});
		const twoLayers = payload(
			'additive',
			snapshot('contrast', 1.6),
			snapshot('blur', 0),
		);
		await press('c');
		await expectText('Copied effects to clipboard');
		await expectClipboard({'text/plain': twoLayers});
		await press('x');
		effects.First = [brightness, invert];
		effects.Second = [second];
		await expectSource();
		await expectClipboard({
			'text/plain': '2 Remotion effects',
			'text/html': html(envelope(twoLayers, null, []), '2 Remotion effects'),
		});
		await pick('Empty');
		await press('v');
		effects.Empty = [contrast, 'blur({radius: 0})'];
		await expectSource();
		await press('z');
		effects.Empty = [];
		await expectSource();
		await press('z');
		effects.First = [contrast, brightness, invert];
		effects.Second = [second, 'blur({radius: 0})'];
		await expectSource();
	});

	await test.step('the Effects row replaces all effects of the target', async () => {
		const all = payload(
			'replacing',
			snapshot('contrast', 1.6),
			snapshot('brightness', 0.25),
			snapshot('invert', null),
		);
		await pickEffectsRow(0);
		await press('c');
		await expectClipboard({'text/plain': all});
		await pick('Second', 'blur()');
		await press('v');
		effects.Second = effects.First;
		await expectSource();
		await expectSelection(['sequence Second']);
		await press('z');
		effects.Second = [second, 'blur({radius: 0})'];
		await expectSource();
		await expectSelection(['sequence-effect Second 1']);
		await pickEffectsRow(0);
		await press('x');
		effects.First = [];
		await expectSource();
		await expectClipboard({
			'text/plain': '3 Remotion effects',
			'text/html': html(envelope(all, null, []), '3 Remotion effects'),
		});
		await pick('First');
		await press('v');
		effects.First = [contrast, brightness, invert];
		await expectSource();
	});

	await test.step('one effect prop is pasted onto effects of two layers in one edit', async () => {
		await clip(studio, 'Animated').click();
		await amount.click();
		await press('c');
		await expectText('Copied effect prop to clipboard');
		await expectClipboard({
			'text/plain':
				'{"type":"effect-prop","version":1,"remotionClipboard":"effect-prop","effect":{"callee":"brightness","importPath":"@remotion/effects/brightness"},"key":"amount","param":{"type":"keyframed","interpolationFunction":"interpolate","keyframes":[{"frame":0,"value":0.25},{"frame":50,"value":0.75}],"easing":[{"type":"linear"}],"clamping":{"left":"extend","right":"extend"}}}',
		});
		await pick('Second', 'brightness()');
		await timelineEffect(studio, 'brightness()')
			.first()
			.click({modifiers: ['ControlOrMeta']});
		await press('v');
		effects.First = [contrast, animated, invert];
		effects.Second = [animated, 'blur({radius: 0})'];
		await expectSource();
		await expectText('Pasted effect prop onto selected effects');
		await expectSelection([
			'sequence-effect First 1',
			'sequence-effect Second 0',
		]);
		await press('z');
		effects.First = [contrast, brightness, invert];
		effects.Second = [second, 'blur({radius: 0})'];
		await expectSource();
		await pick('Second');
		await amount.click();
		await press('c');
		await expectClipboard({
			'text/plain':
				'{"type":"effect-prop","version":1,"remotionClipboard":"effect-prop","effect":{"callee":"brightness","importPath":"@remotion/effects/brightness"},"key":"amount","param":{"type":"static","value":0.5}}',
		});
		await clip(studio, 'Animated').click();
		await amount.click();
		await press('v');
		effects.Animated = [second];
		await expectSource();
		await expect.poll(async () => (await readPixels(studio))[1]).toBe(0.5);
	});

	await test.step('a selection that cannot be copied or pasted onto says why', async () => {
		const expectRefusal = async (content: string, text: string) => {
			await page.evaluate(
				(value) => navigator.clipboard.writeText(value),
				content,
			);
			await press('v');
			await expectText(text);
		};

		await pick('Plain');
		await expectRefusal(
			payload('additive', snapshot('brightness', 0.25)),
			'This sequence does not support effects',
		);
		await clip(studio, 'Computed').click();
		await amount.click();
		await expectRefusal(
			'{"type":"effect-prop","version":1,"remotionClipboard":"effect-prop","effect":{"callee":"brightness","importPath":"@remotion/effects/brightness"},"key":"amount","param":{"type":"static","value":1}}',
			'Cannot paste onto an effect prop that cannot be updated',
		);
		await press('c');
		await expectText(
			'Cannot copy effect prop because its value cannot be copied',
		);
		await expectSource();
	});

	await test.step('an effect is cut and pasted back while the cut is still being saved', async () => {
		await body.evaluate(() => {
			const studioWindow = window as typeof window & {
				remotion_browserStudio: BrowserStudioOperations;
				__releaseSaves: () => void;
			};
			const operations = studioWindow.remotion_browserStudio;
			const {withHistoryId} = operations;
			const gate = new Promise<void>((resolve) => {
				studioWindow.__releaseSaves = resolve;
			});
			operations.withHistoryId = (id) => {
				const scoped = withHistoryId(id);
				if (!scoped.effects) throw new Error('Expected effect operations');
				const {deleteEffects, pasteEffects} = scoped.effects;
				scoped.effects.deleteEffects = (request) =>
					gate.then(() => deleteEffects(request));
				scoped.effects.pasteEffects = (request) =>
					gate.then(() => pasteEffects(request));
				return scoped;
			};
		});
		const lastPixel = () =>
			expect.poll(async () => (await readPixels(studio)).at(-1));
		await pick('Last', 'contrast()');
		await inspectorEffect(studio, 'brightness()').click();
		await press('x');
		await lastPixel().toBe(0);
		await expectSelection(['sequence-effect Last 0']);
		await press('v');
		await lastPixel().toBe(0.25);
		await expectSource();
		await body.evaluate(() => {
			(window as unknown as {__releaseSaves: () => void}).__releaseSaves();
		});
		await press('z');
		effects.Last = [contrast];
		await expectSource();
		await press('z');
		effects.Last = [contrast, brightness];
		await expectSource();
	});
});
