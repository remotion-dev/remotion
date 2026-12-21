import {expect, test, type FrameLocator, type Page} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;

const solid = (name: string, color: string) =>
	`<Solid name="${name}" width={100} height={100} color="${color}" />`;

const layer = {
	Fx: `<Solid
			name="Fx"
			width={100}
			height={100}
			color="orange"
			effects={[...shared, invert({})]}
		/>`,
	A: solid('A', 'red'),
	B: solid('B', 'lime'),
	C: solid('C', 'blue'),
	Parent: `<Sequence name="Parent" durationInFrames={60}>
			${solid('Child', 'yellow')}
		</Sequence>`,
	Twin: `{[0, 1].map((i) => (
			<Solid key={i} name="Twin" from={i * 30} durationInFrames={30} width={100} height={100} color="cyan" />
		))}`,
};

const clipOfSeries = {
	S1: `<Series.Sequence name="S1" durationInFrames={30}>
				${solid('One', 'maroon')}
			</Series.Sequence>`,
	S2: `<Series.Sequence name="S2" durationInFrames={40}>
				${solid('Two', 'green')}
			</Series.Sequence>`,
	S3: `<Series.Sequence name="S3" durationInFrames={Infinity}>
				${solid('Three', 'navy')}
			</Series.Sequence>`,
};

// The effects of Fx start with a spread, which Studio cannot edit.
const makeSource = (
	layers: string[],
	series: (keyof typeof clipOfSeries)[],
) => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {invert} from '@remotion/effects/invert';
import {AbsoluteFill, Sequence, Series, Solid} from 'remotion';

const shared = [brightness({amount: -0.5})];

export const Layers: React.FC = () => (
	<AbsoluteFill>
		${layers.join('\n\t\t')}
		<Series>
			${series.map((name) => clipOfSeries[name]).join('\n\t\t\t')}
		</Series>
	</AbsoluteFill>
);
`;

const allLayers = Object.values(layer);
const initialSource = makeSource(allLayers, ['S1', 'S2', 'S3']);
const withLayers = (layers: string[]) => makeSource(layers, ['S1', 'S2', 'S3']);
const without = (...removed: string[]) =>
	withLayers(allLayers.filter((item) => !removed.includes(item)));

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

const row = (studio: FrameLocator, name: string) =>
	studio
		.locator('[data-remotion-sequence-reorder-row]')
		.filter({hasText: new RegExp(`^${name}$`)});

const inspectedLayer = (studio: FrameLocator, name: string) =>
	studio
		.getByRole('group', {name: 'Inspector source location', exact: true})
		.getByRole('group', {name, exact: true});

const timelineEffect = (studio: FrameLocator, name: string) =>
	studio
		.locator('[draggable]:not(section[aria-label="Effects"] *)')
		.filter({has: studio.getByRole('group', {name, exact: true})});

const colors = {
	A: 'ff0000',
	B: '00ff00',
	C: '0000ff',
};

// The canvases in document order are the paint order of the preview.
const readColors = (studio: FrameLocator) =>
	studio
		.locator('.remotion-studio-composition-container canvas')
		.evaluateAll((canvases) =>
			canvases.map((canvas) => {
				const copy = document.createElement('canvas');
				const context = copy.getContext('2d');
				if (!context) throw new Error('Expected a 2D context');
				context.drawImage(canvas as HTMLCanvasElement, 0, 0);
				return Array.from(context.getImageData(10, 10, 1, 1).data.slice(0, 3))
					.map((value) => value.toString(16).padStart(2, '0'))
					.join('');
			}),
		);

const countColor = async (studio: FrameLocator, color: string) =>
	(await readColors(studio)).filter((item) => item === color).length;

const readRows = (studio: FrameLocator) =>
	studio
		.locator('[data-remotion-sequence-reorder-row]')
		.evaluateAll((rows) => rows.map((element) => element.textContent));

type Operations = {
	calls: number;
	release: Record<string, () => void>;
	gates: Record<string, Promise<void>>;
};

// Counts the edits that reach the project files, and can hold the next one.
const instrument = async (studio: FrameLocator) => {
	const body = studio.locator('body');
	await expect
		.poll(() => body.evaluate(() => 'remotion_browserStudio' in window))
		.toBe(true);
	await body.evaluate(() => {
		const studioWindow = window as typeof window & {
			remotion_browserStudio: Record<string, unknown>;
			__operations: Operations;
		};
		const state: Operations = {calls: 0, release: {}, gates: {}};
		studioWindow.__operations = state;
		const wrap = (target: Record<string, unknown>, name: string) => {
			const original = target[name];
			if (typeof original !== 'function') return;
			target[name] = async (...args: unknown[]) => {
				state.calls++;
				const gate = state.gates[name];
				delete state.gates[name];
				await gate;
				return original.apply(target, args);
			};
		};

		const wrapAll = (target: Record<string, unknown>) => {
			for (const name of ['duplicateNodes', 'deleteNodes', 'reorderSequence']) {
				wrap(target, name);
			}

			if (target.effects) {
				wrap(target.effects as Record<string, unknown>, 'duplicateEffects');
			}
		};

		const operations = studioWindow.remotion_browserStudio;
		wrapAll(operations);
		const withHistoryId = operations.withHistoryId as (
			id: string,
		) => Record<string, unknown>;
		operations.withHistoryId = (id: string) => {
			const scoped = withHistoryId(id);
			wrapAll(scoped);
			return scoped;
		};
	});
	return {
		calls: () =>
			body.evaluate(
				() =>
					(window as typeof window & {__operations: Operations}).__operations
						.calls,
			),
		hold: (name: string) =>
			body.evaluate((element, operation) => {
				const state = (window as typeof window & {__operations: Operations})
					.__operations;
				state.gates[operation] = new Promise<void>((resolve) => {
					state.release[operation] = resolve;
				});
			}, name),
		release: (name: string) =>
			body.evaluate((element, operation) => {
				(
					window as typeof window & {__operations: Operations}
				).__operations.release[operation]();
			}, name),
	};
};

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
	<Composition id="Layers" component={Layers} durationInFrames={${compositionDuration}} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Layers.tsx': initialSource,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, 'S3')).toBeVisible();
	const operations = await instrument(studio);
	const body = studio.locator('body');
	// Waits for the code and for Fast Refresh: a menu that opens while the
	// layers are replaced closes again.
	const edit = async (action: () => Promise<void>, source: string) => {
		await body.evaluate((element) => {
			element.removeAttribute('data-layers-refreshed');
			window.addEventListener(
				'remotion-react-refresh-finished',
				() => {
					element.setAttribute('data-layers-refreshed', 'true');
				},
				{once: true},
			);
		});
		await action();
		await expect.poll(() => readSource(page)).toBe(source);
		await expect(body).toHaveAttribute('data-layers-refreshed', 'true');
	};

	const undo = () =>
		edit(() => page.keyboard.press('ControlOrMeta+z'), initialSource);
	return {studio, operations, edit, undo};
};

test('layers and effects are duplicated', async ({page}) => {
	const {studio, operations, edit, undo} = await openLayers(page);

	await test.step('Cmd+D copies a layer after it and selects the copy', async () => {
		await clip(studio, 'B').click();
		await expect(inspectedLayer(studio, 'B')).toBeVisible();
		await edit(
			() => page.keyboard.press('ControlOrMeta+d'),
			withLayers([
				layer.Fx,
				layer.A,
				layer.B,
				solid('B-copy', 'lime'),
				layer.C,
				layer.Parent,
				layer.Twin,
			]),
		);
		await expect(inspectedLayer(studio, 'B-copy')).toBeVisible();
		await expect.poll(() => countColor(studio, colors.B)).toBe(2);
		await undo();
	});

	await test.step('the menu copies two selected layers and selects both copies', async () => {
		await clip(studio, 'A').click();
		await clip(studio, 'C').click({modifiers: ['ControlOrMeta']});
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		await clip(studio, 'C').click({button: 'right'});
		await edit(
			() =>
				studio
					.getByRole('button', {name: 'Duplicate selected', exact: true})
					.click(),
			withLayers([
				layer.Fx,
				layer.A,
				solid('A-copy', 'red'),
				layer.B,
				layer.C,
				solid('C-copy', 'blue'),
				layer.Parent,
				layer.Twin,
			]),
		);
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		// Deleting the selection removes the copies, not the originals.
		await edit(() => page.keyboard.press('Backspace'), initialSource);
	});

	await test.step('a layer that the code renders twice is only copied after a confirmation', async () => {
		await clip(studio, 'Twin').click({button: 'right'});
		await expect(
			studio.getByRole('button', {name: 'Duplicate', exact: true}).last(),
		).toHaveAttribute('aria-disabled', 'true');
		await page.keyboard.press('Escape');
		await expect(inspectedLayer(studio, 'Twin')).toBeVisible();
		await page.keyboard.press('ControlOrMeta+d');
		await expect(
			studio.getByText(
				'This sequence is programmatically duplicated 2 times in the code. Duplicating inserts another copy. Continue?',
			),
		).toBeVisible();
		await studio.getByRole('button', {name: 'Cancel', exact: true}).click();
		await expect(studio.getByRole('dialog')).toHaveCount(0);
		expect(await readSource(page)).toBe(initialSource);
	});

	await test.step('a pending copy shows in the inspector and is not sent twice', async () => {
		const callsBefore = await operations.calls();
		await clip(studio, 'C').click();
		await expect(inspectedLayer(studio, 'C')).toBeVisible();
		await operations.hold('duplicateNodes');
		await page.keyboard.press('ControlOrMeta+d');
		await expect(
			studio.getByRole('button', {name: 'Duplicating...', exact: true}),
		).toBeDisabled();
		await page.keyboard.press('ControlOrMeta+d');
		expect(await readSource(page)).toBe(initialSource);
		await edit(
			() => operations.release('duplicateNodes'),
			withLayers([
				layer.Fx,
				layer.A,
				layer.B,
				layer.C,
				solid('C-copy', 'blue'),
				layer.Parent,
				layer.Twin,
			]),
		);
		await expect(inspectedLayer(studio, 'C-copy')).toBeVisible();
		expect(await operations.calls()).toBe(callsBefore + 1);
		await undo();
	});

	await test.step('only the effect that can be edited is copied, and the preview shows it before the save', async () => {
		await clip(studio, 'Fx').click();
		await page.keyboard.press('e');
		await page.keyboard.press('Escape');
		await studio
			.locator('[aria-label="Expand Effects section"]')
			.first()
			.click();
		const inverts = timelineEffect(studio, 'invert()');
		await expect(inverts).toHaveCount(1);
		const callsBefore = await operations.calls();
		const [inverted] = await readColors(studio);
		await timelineEffect(studio, 'brightness()').click();
		await page.keyboard.press('ControlOrMeta+d');
		await inverts.click({modifiers: ['ControlOrMeta']});
		await operations.hold('duplicateEffects');
		await inverts.click({button: 'right'});
		await studio
			.getByRole('button', {name: 'Duplicate selected', exact: true})
			.click();
		await expect(inverts).toHaveCount(2);
		await expect
			.poll(async () => (await readColors(studio))[0])
			.not.toBe(inverted);
		const [twiceInverted] = await readColors(studio);
		expect(await readSource(page)).toBe(initialSource);
		await edit(
			() => operations.release('duplicateEffects'),
			withLayers([
				layer.Fx.replace('invert({})]', 'invert({}), invert({})]'),
				...allLayers.slice(1),
			]),
		);
		expect(await operations.calls()).toBe(callsBefore + 1);
		await expect(inverts).toHaveCount(2);
		expect((await readColors(studio))[0]).toBe(twiceInverted);
	});
});

test('layers are deleted', async ({page}) => {
	const {studio, operations, edit, undo} = await openLayers(page);
	const nothingSelected = inspectedLayer(studio, 'Layers');

	await test.step('Backspace hides a layer before the save and clears the selection', async () => {
		await clip(studio, 'A').click();
		await expect(inspectedLayer(studio, 'A')).toBeVisible();
		await operations.hold('deleteNodes');
		await page.keyboard.press('Backspace');
		await expect(clip(studio, 'A')).toHaveCount(0);
		await expect.poll(() => countColor(studio, colors.A)).toBe(0);
		expect(await readSource(page)).toBe(initialSource);
		await edit(() => operations.release('deleteNodes'), without(layer.A));
		await expect(nothingSelected).toBeVisible();
		await undo();
		await expect(clip(studio, 'A')).toBeVisible();
	});

	await test.step('the menu deletes two selected layers in one edit', async () => {
		const callsBefore = await operations.calls();
		await clip(studio, 'B').click();
		await clip(studio, 'C').click({modifiers: ['ControlOrMeta']});
		await clip(studio, 'C').click({button: 'right'});
		await edit(
			() =>
				studio
					.getByRole('button', {name: 'Delete 2 items', exact: true})
					.click(),
			without(layer.B, layer.C),
		);
		expect(await operations.calls()).toBe(callsBefore + 1);
		await expect(nothingSelected).toBeVisible();
		await expect.poll(() => countColor(studio, colors.C)).toBe(0);
		await undo();
		await expect(clip(studio, 'C')).toBeVisible();
	});

	await test.step('a parent and its nested child are deleted together', async () => {
		await clip(studio, 'Parent').click();
		await clip(studio, 'Child').click({modifiers: ['ControlOrMeta']});
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		await edit(() => page.keyboard.press('Backspace'), without(layer.Parent));
		await undo();
		await expect(clip(studio, 'Child')).toBeVisible();
	});

	await test.step('a layer that the code renders twice is only deleted after a confirmation', async () => {
		await clip(studio, 'Twin').click();
		await expect(inspectedLayer(studio, 'Twin')).toBeVisible();
		const message = studio.getByText(
			'This sequence is programmatically duplicated 2 times in the code. Deleting removes all instances. Continue?',
		);
		await page.keyboard.press('Backspace');
		await expect(message).toBeVisible();
		await studio.getByRole('button', {name: 'Cancel', exact: true}).click();
		await expect(message).toHaveCount(0);
		expect(await readSource(page)).toBe(initialSource);
		await page.keyboard.press('Backspace');
		await expect(message).toBeVisible();
		await edit(
			() =>
				studio
					.getByRole('dialog')
					.getByRole('button', {name: /^Delete/})
					.click(),
			withLayers([...allLayers.slice(0, -1), '{[0, 1].map((i) => null)}']),
		);
		await undo();
	});

	await test.step('the canvas menu and the inspector delete a layer', async () => {
		await clip(studio, 'A').click();
		await expect(inspectedLayer(studio, 'A')).toBeVisible();
		const box = await studio
			.locator('.remotion-studio-composition-container canvas')
			.nth(1)
			.boundingBox();
		if (!box) throw new Error('Expected the canvas of A');
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, {
			button: 'right',
		});
		await edit(
			() =>
				studio
					.getByRole('button', {name: 'Delete', exact: true})
					.last()
					.click(),
			without(layer.A),
		);
		await clip(studio, 'B').click();
		await expect(inspectedLayer(studio, 'B')).toBeVisible();
		await edit(
			() => studio.getByRole('button', {name: 'Delete', exact: true}).click(),
			without(layer.A, layer.B),
		);
	});
});

const dragRow = async (
	page: Page,
	studio: FrameLocator,
	name: string,
	target: {name: string; half: 'upper' | 'lower'},
) => {
	const from = await row(studio, name).boundingBox();
	const to = await row(studio, target.name).boundingBox();
	if (!from || !to)
		throw new Error(`Expected the rows ${name}, ${target.name}`);
	const x = from.x + 40;
	const y =
		to.y + (target.half === 'upper' ? to.height * 0.25 : to.height * 0.75);
	await page.mouse.move(x, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(x, from.y + from.height / 2 - 6, {steps: 3});
	await page.mouse.move(x, y, {steps: 8});
	await page.mouse.move(x, y);
};

// The lines that show where the dragged rows would be inserted.
const readDropLines = (studio: FrameLocator) =>
	studio
		.locator('[data-remotion-sequence-reorder-row]')
		.evaluateAll((rows) =>
			rows.flatMap((element) =>
				[...element.querySelectorAll<HTMLElement>('div')]
					.filter(
						(line) =>
							line.closest('[data-remotion-sequence-reorder-row]') ===
								element &&
							getComputedStyle(line).position === 'absolute' &&
							line.getBoundingClientRect().height === 2,
					)
					.map(
						(line) =>
							`${
								line.getBoundingClientRect().top <
								element.getBoundingClientRect().top + 4
									? 'before'
									: 'after'
							} ${element.textContent}`,
					),
			),
		);

test('layers are reordered', async ({page}) => {
	const {studio, operations, edit} = await openLayers(page);
	const rest = [layer.Parent, layer.Twin];
	const clone = studio.locator('[data-remotion-sequence-reorder-preview]');
	const expectRows = (names: string[]) =>
		expect
			.poll(async () =>
				(await readRows(studio)).filter((name) => names.includes(name ?? '')),
			)
			.toEqual(names);
	const expectColors = (names: (keyof typeof colors)[]) =>
		expect
			.poll(async () =>
				(await readColors(studio)).filter((color) =>
					names.some((name) => colors[name] === color),
				),
			)
			.toEqual(names.map((name) => colors[name]));

	await test.step('a row is dragged above another', async () => {
		await dragRow(page, studio, 'C', {name: 'A', half: 'upper'});
		await expect(clone).toBeVisible();
		await expect.poll(() => readDropLines(studio)).toEqual(['before A']);
		expect(await readSource(page)).toBe(initialSource);
		await edit(
			() => page.mouse.up(),
			withLayers([layer.Fx, layer.C, layer.A, layer.B, ...rest]),
		);
		await expectRows(['C', 'A', 'B']);
		await expect(inspectedLayer(studio, 'C')).toBeVisible();
		await expectColors(['C', 'A', 'B']);
	});

	await test.step('two selected rows move together in their order', async () => {
		await clip(studio, 'C').click();
		await clip(studio, 'B').click({modifiers: ['ControlOrMeta']});
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		await dragRow(page, studio, 'B', {name: 'A', half: 'lower'});
		await expect.poll(() => readDropLines(studio)).toEqual(['after A']);
		await edit(
			() => page.mouse.up(),
			withLayers([layer.Fx, layer.A, layer.C, layer.B, ...rest]),
		);
		await expectRows(['A', 'C', 'B']);
		await expectColors(['A', 'C', 'B']);
	});

	const reordered = withLayers([layer.Fx, layer.A, layer.C, layer.B, ...rest]);

	await test.step('a drop that changes nothing, a nested row and Escape do not write', async () => {
		const callsBefore = await operations.calls();
		await dragRow(page, studio, 'C', {name: 'A', half: 'lower'});
		await expect(clone).toBeVisible();
		expect(await readDropLines(studio)).toEqual([]);
		await page.mouse.up();
		await dragRow(page, studio, 'Child', {name: 'B', half: 'lower'});
		await expect(clone).toBeVisible();
		expect(await readDropLines(studio)).toEqual([]);
		await page.mouse.up();
		await dragRow(page, studio, 'A', {name: 'B', half: 'lower'});
		await expect.poll(() => readDropLines(studio)).toEqual(['after B']);
		await page.keyboard.press('Escape');
		await expect(clone).toHaveCount(0);
		await page.mouse.up();
		await expectRows(['A', 'C', 'B']);
		expect(await readSource(page)).toBe(reordered);
		expect(await operations.calls()).toBe(callsBefore);
	});

	const indicator = studio.locator('[data-series-reorder-indicator]');
	// Start and duration in frames, sorted by start.
	const readSeries = async () => {
		const full = await clip(studio, 'Fx').boundingBox();
		if (!full) throw new Error('Expected the layer Fx');
		const pixelsPerFrame = full.width / compositionDuration;
		const clips = await Promise.all(
			['S1', 'S2'].map(async (name) => {
				const box = await clip(studio, name).boundingBox();
				if (!box) throw new Error(`Expected the clip ${name}`);
				return [
					name,
					Math.round((box.x - full.x) / pixelsPerFrame),
					Math.round(box.width / pixelsPerFrame),
				] as const;
			}),
		);
		return clips.sort((a, b) => a[1] - b[1]);
	};

	const startOf = async (name: string) => {
		const box = await clip(studio, name).boundingBox();
		if (!box) throw new Error(`Expected the clip ${name}`);
		return box.x;
	};

	const dragSeries = async (name: string, x: number) => {
		const box = await clip(studio, name).boundingBox();
		if (!box) throw new Error(`Expected the clip ${name}`);
		const y = box.y + box.height / 2;
		await page.mouse.move(box.x + 20, y);
		await page.mouse.down();
		await page.mouse.move(box.x + 30, y, {steps: 3});
		const moveTo = async (to: number) => {
			await page.mouse.move(to, y, {steps: 8});
			await page.mouse.move(to, y);
		};

		await moveTo(x);
		return moveTo;
	};

	await test.step('a Series clip is dragged to the seam of two others', async () => {
		const callsBefore = await operations.calls();
		const seam = await startOf('S3');
		await dragSeries('S1', seam);
		await expect(indicator).toBeVisible();
		const line = await indicator.boundingBox();
		if (!line) throw new Error('Expected the indicator');
		expect(Math.abs(line.x + line.width / 2 - seam)).toBeLessThan(2);
		expect(await readSource(page)).toBe(reordered);
		await edit(
			() => page.mouse.up(),
			makeSource(
				[layer.Fx, layer.A, layer.C, layer.B, ...rest],
				['S2', 'S1', 'S3'],
			),
		);
		expect(await operations.calls()).toBe(callsBefore + 1);
		await expect
			.poll(() => readSeries())
			.toEqual([
				['S2', 0, 40],
				['S1', 40, 30],
			]);
	});

	await test.step('the Series clip without an end cannot move before others', async () => {
		const callsBefore = await operations.calls();
		const start = await startOf('S3');
		const moveTo = await dragSeries('S3', start + 4);
		await expect(indicator).toBeVisible();
		await moveTo(await startOf('S2'));
		await expect(indicator).toHaveCount(0);
		await page.mouse.up();
		expect(await readSource(page)).toBe(
			makeSource(
				[layer.Fx, layer.A, layer.C, layer.B, ...rest],
				['S2', 'S1', 'S3'],
			),
		);
		expect(await operations.calls()).toBe(callsBefore);
	});
});
