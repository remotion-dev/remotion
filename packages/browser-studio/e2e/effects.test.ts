import {expect, test, type FrameLocator, type Page} from '@playwright/test';
import {StudioProtocolInternals} from '@remotion/studio-protocol';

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
		.locator('[draggable]:not(section[aria-label="Effects"] *)')
		.filter({has: studio.getByRole('group', {name, exact: true})});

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

const openLayers = async (page: Page) => {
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
			'/project/src/Layers.tsx': makeSource(initial),
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, 'Single')).toBeVisible();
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

const rowPoint = async (locator: ReturnType<FrameLocator['locator']>) => {
	const box = await locator.boundingBox();
	if (!box) throw new Error('Expected a row');
	return {x: box.x + 40, y: box.y + box.height / 2, top: box.y};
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
	const layerRow = (name: string) =>
		studio
			.locator('[data-remotion-sequence-reorder-row]')
			.getByText(name, {exact: true});
	const drop = (
		target: ReturnType<FrameLocator['locator']>,
		effect: {name: string; config: Record<string, unknown>},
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
				for (const type of ['dragenter', 'dragover', 'drop']) {
					dropTarget.dispatchEvent(
						new DragEvent(type, {
							bubbles: true,
							cancelable: true,
							dataTransfer,
						}),
					);
				}
			},
			{mimeType, payload},
		);
	};

	await test.step('the menu of a layer in the timeline opens the picker', async () => {
		await layerRow('Single').click({button: 'right'});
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
		await drop(layerRow('Single'), {name: 'contrast', config: {amount: 1.6}});
		state.single = [...initial.single, 'contrast({amount: 1.6})'];
		await expectSource();
	});

	await test.step('an effect dropped on the outline of a layer is added', async () => {
		await clip(studio, 'Child').click();
		await drop(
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
			const {sequences} = (await getSequences.execute({})) as {
				sequences: {sequenceId: string; name: string | null}[];
			};
			const single = sequences.find(({name}) => name === 'Single');
			if (!single) throw new Error('Expected the layer Single');
			return deleteEffect.execute({
				sequenceId: single.sequenceId,
				effectIndex: 0,
			});
		});
		expect(result).toMatchObject({status: 'success'});
		state.single = [initial.single[1], 'contrast({amount: 1.6})'];
		await expectSource();
	});

	await test.step('an effect added to an element without effects wraps it in <HtmlInCanvas>', async () => {
		await layerRow('Plain').click();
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

test('an effect added to the last of three layers stays on that layer', async ({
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
	<Composition id="Layers" component={Layers} durationInFrames={100} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Layers.tsx': `import React from 'react';
import {AbsoluteFill, Solid} from 'remotion';

export const Layers: React.FC = () => (
	<AbsoluteFill>
		<Solid name="First" durationInFrames={60} width={200} height={200} color="red" />
		<Solid name="Second" durationInFrames={60} width={200} height={200} color="green" />
		<Solid name="Third" durationInFrames={60} width={200} height={200} color="blue" />
	</AbsoluteFill>
);
`,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await clip(studio, 'Third').click();
	await page.keyboard.press('e');
	await studio
		.getByRole('textbox', {name: 'Search effects'})
		.fill('brightness');
	await page.keyboard.press('Enter');
	await expect
		.poll(() => readSource(page))
		.toMatch(/name="Third"[^>]*effects=\{\[brightness\(/);

	await expect(inspectorEffect(studio, 'brightness()')).toBeVisible();
	for (const name of ['First', 'Second']) {
		await clip(studio, name).click();
		await expect(studio.locator('section[aria-label="Effects"]')).toBeVisible();
		await expect(inspectorEffect(studio, 'brightness()')).toHaveCount(0);
	}

	await expect(studio.getByText(/Maximum update depth/)).toHaveCount(0);
});

test('instances of one layer with different effects open without an error', async ({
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
	<Composition id="Layers" component={Layers} durationInFrames={100} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Layers.tsx': `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {AbsoluteFill, Solid} from 'remotion';

export const Layers: React.FC = () => (
	<AbsoluteFill>
		{[0, 1].map((i) => (
			<Solid key={i} name="Twin" durationInFrames={60} width={200} height={200} color="red" effects={i === 0 ? [brightness({amount: 0.5})] : []} />
		))}
	</AbsoluteFill>
);
`,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, 'Twin').first()).toBeVisible();
	await expect(studio.getByText(/Maximum update depth/)).toHaveCount(0);
});
