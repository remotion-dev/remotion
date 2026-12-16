import {expect, test, type FrameLocator, type Page} from '@playwright/test';
import type {BrowserStudioOperations} from '@remotion/studio-shared';

test.use({viewport: {width: 1920, height: 1200}});

const compositionFile = '/project/src/Composition.tsx';
const compositionDuration = 200;

const layers = {
	simple: `		<Sequence name="Simple" from={10} durationInFrames={100} layout="none">
			<Clock label="Simple" />
		</Sequence>`,
	trimmed: `		<Sequence name="Trimmed" from={20} durationInFrames={60} trimBefore={5} layout="none">
			<Clock label="Trimmed" />
		</Sequence>`,
	endless: `		<Sequence name="Endless" layout="none">
			<Clock label="Endless" />
		</Sequence>`,
	nested: `			<Sequence name="Nested" from={20} durationInFrames={120} layout="none">
				<Clock label="Nested" />
			</Sequence>`,
	fast: `		<Sequence name="Fast" from={10} durationInFrames={200} playbackRate={2} layout="none">
			<Clock label="Fast" />
		</Sequence>`,
};

const computed = `		<Sequence name="Computed" from={getStart()} durationInFrames={100} layout="none">
			<Clock label="Computed" />
		</Sequence>`;

const repeated = `		{[0, 1].map((index) => (
			<Sequence key={index} name="Repeated" from={10} durationInFrames={100} layout="none">
				<Clock label="Repeated" />
			</Sequence>
		))}`;

const makeSource = (...content: string[]) => `import React from 'react';
import {
	AbsoluteFill,
	Sequence,
	Series,
	Track,
	useCurrentFrame,
} from 'remotion';

const Clock: React.FC<{label: string}> = ({label}) => (
	<div>
		{label}: {useCurrentFrame()}
	</div>
);

const getStart = () => 10;

export const Layers: React.FC = () => (
	<AbsoluteFill>
		<Clock label="Composition" />
${content.join('\n')}
	</AbsoluteFill>
);
`;

const simpleSplitAt40 = `		<Track name="Simple">
			<Sequence name="Simple" from={10} durationInFrames={30} layout="none">
			<Clock label="Simple" />
		</Sequence>
			<Sequence
				name="Simple"
				from={40}
				durationInFrames={70}
				trimBefore={30}
				layout="none"
			>
			<Clock label="Simple" />
		</Sequence>
		</Track>`;

const trimmedSplitAt40 = `		<Track name="Trimmed">
			<Sequence
				name="Trimmed"
				from={20}
				durationInFrames={20}
				trimBefore={5}
				layout="none"
			>
			<Clock label="Trimmed" />
		</Sequence>
			<Sequence
				name="Trimmed"
				from={40}
				durationInFrames={40}
				trimBefore={25}
				layout="none"
			>
			<Clock label="Trimmed" />
		</Sequence>
		</Track>`;

const readSource = (page: Page) =>
	page.evaluate(
		(file) =>
			(
				window as typeof window & {
					__browserStudioProject: {files: Record<string, string>};
				}
			).__browserStudioProject.files[file],
		compositionFile,
	);

const clip = (studio: FrameLocator, name: string) =>
	studio.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);

// The start and the duration of the bars in the timeline, in composition frames.
const readClips = async (studio: FrameLocator, name: string) => {
	const composition = await clip(studio, '<AbsoluteFill>').boundingBox();
	if (!composition) throw new Error('Expected the layer of the composition');
	const pixelsPerFrame = composition.width / compositionDuration;
	const boxes = await clip(studio, name).evaluateAll((elements) =>
		elements.map((element) => {
			const {x, width} = element.getBoundingClientRect();
			return {x, width};
		}),
	);
	const origin = await clip(studio, '<AbsoluteFill>').evaluate(
		(element) => element.getBoundingClientRect().x,
	);
	return boxes.map(({x, width}) => [
		Math.round((x - origin) / pixelsPerFrame),
		Math.round(width / pixelsPerFrame),
	]);
};

const seek = async (page: Page, studio: FrameLocator, frame: number) => {
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill(String(frame));
	await studio.locator('input:focus').press('Enter');
	await expect(studio.locator('input:focus')).toHaveCount(0);
	await expect(
		studio.getByText(`Composition: ${frame}`, {exact: true}),
	).toBeVisible();
};

const split = (page: Page) => page.keyboard.press('ControlOrMeta+Shift+d');

const openStudio = async ({
	page,
	source,
	select,
}: {
	page: Page;
	source: string;
	select: string;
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
import {Layers} from './Composition';

export const RemotionRoot = () => (
	<Composition id="Layers" component={Layers} durationInFrames={${compositionDuration}} fps={30} width={1280} height={720} />
);
`,
			[compositionFile]: source,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, '<AbsoluteFill>')).toBeVisible();
	await seek(page, studio, 40);
	await studio.getByText(select, {exact: true}).first().click();
	return studio;
};

// Enabled once Studio has read the source of the selected layer.
const splitAction = (studio: FrameLocator) =>
	studio.getByRole('button', {name: 'Split', exact: true});

test('the shortcut splits the selected layer, keeps its left half selected and can be undone', async ({
	page,
}) => {
	const source = makeSource(layers.simple);
	const studio = await openStudio({page, source, select: 'Simple'});
	await expect(splitAction(studio)).toBeEnabled();
	await split(page);
	await expect
		.poll(() => readSource(page))
		.toBe(source.replace(layers.simple, simpleSplitAt40));
	await expect
		.poll(() => readClips(studio, 'Simple'))
		.toEqual([
			[0, 200],
			[10, 30],
			[40, 70],
		]);

	// The clock of the content continues across the split.
	await expect(studio.getByText('Simple: 30', {exact: true})).toBeVisible();
	await seek(page, studio, 39);
	await expect(studio.getByText('Simple: 29', {exact: true})).toBeVisible();
	await seek(page, studio, 109);
	await expect(studio.getByText('Simple: 99', {exact: true})).toBeVisible();

	// The left half can be split again at a frame that the right half does not have.
	await expect(
		studio.getByRole('button', {name: 'Cannot split at the sequence end'}),
	).toBeDisabled();
	await seek(page, studio, 20);
	await expect(splitAction(studio)).toBeEnabled();

	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => readSource(page)).toBe(source);
	await expect.poll(() => readClips(studio, 'Simple')).toEqual([[10, 100]]);
	await page.keyboard.press('ControlOrMeta+Shift+z');
	await expect
		.poll(() => readSource(page))
		.toBe(source.replace(layers.simple, simpleSplitAt40));
	await expect
		.poll(() => readClips(studio, 'Simple'))
		.toEqual([
			[0, 200],
			[10, 30],
			[40, 70],
		]);
});

test('the context menu splits the layer at the frame at which it was opened', async ({
	page,
}) => {
	const source = makeSource(layers.simple);
	const studio = await openStudio({page, source, select: 'Simple'});
	await expect(splitAction(studio)).toBeEnabled();
	await page.keyboard.press('Space');
	const readFrame = async () =>
		Number(
			(await studio.getByText(/^Composition: \d+$/).innerText()).split(': ')[1],
		);
	await expect.poll(readFrame).toBeGreaterThanOrEqual(45);
	await clip(studio, 'Simple').click({button: 'right'});
	const item = studio.getByRole('group', {name: 'Split at the playhead'});
	await expect(item).toBeVisible();
	const frameAfterOpening = await readFrame();
	await expect.poll(readFrame).toBeGreaterThan(frameAfterOpening + 10);
	await item.click();
	await expect
		.poll(async () => (await readClips(studio, 'Simple')).length)
		.toBe(3);
	const [, left, right] = await readClips(studio, 'Simple');
	expect(left[0]).toBe(10);
	expect(left[0] + left[1]).toBe(right[0]);
	expect(right[0] + right[1]).toBe(110);
	expect(right[0]).toBeGreaterThanOrEqual(45);
	expect(right[0]).toBeLessThanOrEqual(frameAfterOpening);
});

test('the inspector splits a trimmed layer', async ({page}) => {
	const source = makeSource(layers.trimmed);
	const studio = await openStudio({page, source, select: 'Trimmed'});
	await expect(splitAction(studio)).toBeEnabled();
	await splitAction(studio).click();
	await expect
		.poll(() => readSource(page))
		.toBe(source.replace(layers.trimmed, trimmedSplitAt40));
	await expect
		.poll(() => readClips(studio, 'Trimmed'))
		.toEqual([
			[0, 200],
			[20, 20],
			[40, 40],
		]);
	await expect(studio.getByText('Trimmed: 25', {exact: true})).toBeVisible();
});

for (const {name, around, layer, splitLayer, clips, clock} of [
	{
		name: 'Endless',
		around: (child: string) => child,
		layer: layers.endless,
		splitLayer: `		<Track name="Endless">
			<Sequence name="Endless" layout="none" durationInFrames={40}>
			<Clock label="Endless" />
		</Sequence>
			<Sequence name="Endless" layout="none" from={40} trimBefore={40}>
			<Clock label="Endless" />
		</Sequence>
		</Track>`,
		clips: [
			[0, 200],
			[0, 40],
			[40, 160],
		],
		clock: 'Endless: 40',
	},
	{
		name: 'Nested',
		around: (
			child: string,
		) => `		<Sequence name="Parent" from={10} durationInFrames={200} playbackRate={2} layout="none">
${child}
		</Sequence>`,
		layer: layers.nested,
		splitLayer: `			<Track name="Nested">
				<Sequence name="Nested" from={20} durationInFrames={40} layout="none">
				<Clock label="Nested" />
			</Sequence>
				<Sequence
					name="Nested"
					from={60}
					durationInFrames={80}
					trimBefore={40}
					layout="none"
				>
				<Clock label="Nested" />
			</Sequence>
			</Track>`,
		clips: [
			[10, 100],
			[20, 20],
			[40, 40],
		],
		clock: 'Nested: 40',
	},
	{
		name: 'Fast',
		around: (child: string) => child,
		layer: layers.fast,
		splitLayer: `		<Track name="Fast">
			<Sequence
				name="Fast"
				from={10}
				durationInFrames={60}
				playbackRate={2}
				layout="none"
			>
			<Clock label="Fast" />
		</Sequence>
			<Sequence
				name="Fast"
				from={40}
				durationInFrames={140}
				trimBefore={60}
				playbackRate={2}
				layout="none"
			>
			<Clock label="Fast" />
		</Sequence>
		</Track>`,
		clips: [
			[0, 200],
			[10, 30],
			[40, 70],
		],
		clock: 'Fast: 60',
	},
	{
		name: 'Early',
		around: (child: string) => child,
		layer: `		<Sequence name="Early" from={-20} durationInFrames={100} layout="none">
			<Clock label="Early" />
		</Sequence>`,
		splitLayer: `		<Track name="Early">
			<Sequence name="Early" from={-20} durationInFrames={60} layout="none">
			<Clock label="Early" />
		</Sequence>
			<Sequence
				name="Early"
				from={40}
				durationInFrames={40}
				trimBefore={60}
				layout="none"
			>
			<Clock label="Early" />
		</Sequence>
		</Track>`,
		clips: [
			[0, 200],
			// The bar of a clip that starts before the composition sticks out.
			[-2, 42],
			[40, 40],
		],
		clock: 'Early: 60',
	},
	{
		name: 'Fractional',
		around: (child: string) =>
			`		<Sequence name="Parent" from={9} durationInFrames={300} trimBefore={6} playbackRate={1.5} layout="none">
${child}
		</Sequence>`,
		layer: `			<Sequence name="Fractional" from={12} durationInFrames={120} layout="none">
				<Clock label="Fractional" />
			</Sequence>`,
		splitLayer: `			<Track name="Fractional">
				<Sequence name="Fractional" from={12} durationInFrames={40.5} layout="none">
				<Clock label="Fractional" />
			</Sequence>
				<Sequence
					name="Fractional"
					from={52.5}
					durationInFrames={79.5}
					trimBefore={40.5}
					layout="none"
				>
				<Clock label="Fractional" />
			</Sequence>
			</Track>`,
		clips: [
			[9, 191],
			[13, 27],
			[40, 53],
		],
		clock: 'Fractional: 40.5',
	},
]) {
	test(`splits the layer "${name}" in its own source timing`, async ({
		page,
	}) => {
		const source = makeSource(around(layer));
		const studio = await openStudio({page, source, select: name});
		await expect(splitAction(studio)).toBeEnabled();
		await split(page);
		await expect
			.poll(() => readSource(page))
			.toBe(source.replace(layer, splitLayer));
		await expect.poll(() => readClips(studio, name)).toEqual(clips);
		await expect(studio.getByText(clock, {exact: true})).toBeVisible();
	});
}

test('a half can be split again', async ({page}) => {
	const source = makeSource(layers.simple);
	const studio = await openStudio({page, source, select: 'Simple'});
	await expect(splitAction(studio)).toBeEnabled();
	await split(page);
	await expect
		.poll(async () => (await readClips(studio, 'Simple')).length)
		.toBe(3);
	await seek(page, studio, 60);
	await clip(studio, 'Simple').last().click();
	await expect(splitAction(studio)).toBeEnabled();
	await split(page);
	await expect
		.poll(() => readClips(studio, 'Simple'))
		.toEqual([
			[0, 200],
			[10, 30],
			[40, 20],
			[60, 50],
		]);
	await expect(studio.getByText('Simple: 50', {exact: true})).toBeVisible();
});

test('a layer can only be split between its first and its last frame', async ({
	page,
}) => {
	const source = makeSource(layers.simple);
	const studio = await openStudio({page, source, select: 'Simple'});
	await expect(splitAction(studio)).toBeEnabled();
	for (const {frame, reason} of [
		{frame: 5, reason: 'Cannot split at the sequence start'},
		{frame: 150, reason: 'Cannot split at the sequence end'},
		{frame: 10, reason: 'Cannot split at the sequence start'},
		{frame: 110, reason: 'Cannot split at the sequence end'},
	]) {
		await seek(page, studio, frame);
		await expect(studio.getByRole('button', {name: reason})).toBeDisabled();
		await clip(studio, 'Simple').click({button: 'right'});
		await expect(studio.getByRole('group', {name: reason})).toBeVisible();
		await page.keyboard.press('Escape');
		if (frame === 10 || frame === 110) {
			await split(page);
			await expect(studio.getByText(reason, {exact: true})).toBeVisible();
		}
	}

	expect(await readSource(page)).toBe(source);
	for (const frame of [11, 109]) {
		await seek(page, studio, frame);
		await expect(splitAction(studio)).toBeEnabled();
	}

	await split(page);
	await expect
		.poll(() => readClips(studio, 'Simple'))
		.toEqual([
			[0, 200],
			[10, 99],
			[109, 1],
		]);
});

for (const {name, layer, reason} of [
	{
		name: 'Computed',
		layer: computed,
		reason: 'Sequence timing props must be static numbers',
	},
	{
		name: 'Repeated',
		layer: repeated,
		reason: 'Programmatically duplicated sequences cannot be split',
	},
	{
		name: 'In series',
		layer: `		<Series>
			<Series.Sequence name="In series" durationInFrames={100} layout="none">
				<Clock label="In series" />
			</Series.Sequence>
		</Series>`,
		reason: 'Series.Sequence clips cannot be split from source',
	},
	{
		name: 'Looped',
		layer: `		<Sequence name="Looped" durationInFrames={50} loop layout="none">
			<Clock label="Looped" />
		</Sequence>`,
		reason: 'Looping sequences cannot be split',
	},
	{
		name: 'Packed',
		layer: `		<Track name="Packed">
			<Sequence name="In track" durationInFrames={100} layout="none">
				<Clock label="In track" />
			</Sequence>
		</Track>`,
		reason: 'Track containers cannot be split from the Studio',
	},
]) {
	test(`the layer "${name}" cannot be split and reports why`, async ({
		page,
	}) => {
		const source = makeSource(layer);
		const studio = await openStudio({page, source, select: name});
		await expect(studio.getByRole('button', {name: reason})).toBeDisabled();
		await split(page);
		await expect(studio.getByText(reason, {exact: true})).toBeVisible();
		expect(await readSource(page)).toBe(source);
	});
}

for (const entry of ['shortcut', 'inspector', 'context menu'] as const) {
	test(`the ${entry} splits several layers in one edit and skips the others`, async ({
		page,
	}) => {
		const source = makeSource(layers.simple, layers.trimmed, computed);
		const studio = await openStudio({page, source, select: 'Simple'});
		await expect(splitAction(studio)).toBeEnabled();
		for (const name of ['Trimmed', 'Computed']) {
			await clip(studio, name).click({modifiers: ['ControlOrMeta']});
		}

		await expect(
			studio.getByText('3 sequences selected', {exact: true}),
		).toBeVisible();
		if (entry === 'shortcut') {
			await split(page);
		} else if (entry === 'inspector') {
			await studio.getByRole('button', {name: /split/i}).click();
		} else {
			await clip(studio, 'Trimmed').click({button: 'right'});
			await studio.getByText(/split/i).last().click();
		}

		await expect(
			studio.getByText(
				'Split 2 clips. Skipped 1 clip that could not be split.',
				{exact: true},
			),
		).toBeVisible();
		await expect
			.poll(() => readSource(page))
			.toBe(
				source
					.replace(layers.simple, simpleSplitAt40)
					.replace(layers.trimmed, trimmedSplitAt40),
			);
		await expect
			.poll(async () => [
				await readClips(studio, 'Simple'),
				await readClips(studio, 'Trimmed'),
				await readClips(studio, 'Computed'),
			])
			.toEqual([
				[
					[0, 200],
					[10, 30],
					[40, 70],
				],
				[
					[0, 200],
					[20, 20],
					[40, 40],
				],
				[[10, 100]],
			]);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readSource(page)).toBe(source);
	});
}

test('reports when none of the selected layers can be split', async ({
	page,
}) => {
	const source = makeSource(computed, repeated);
	const studio = await openStudio({page, source, select: 'Computed'});
	await clip(studio, 'Repeated').click({modifiers: ['ControlOrMeta']});
	await split(page);
	await expect(
		studio.getByText(
			'None of the 2 selected clips can be split at the playhead',
			{exact: true},
		),
	).toBeVisible();
	expect(await readSource(page)).toBe(source);
});

test('a layer is blocked while it is being split, and usable again after a failure', async ({
	page,
}) => {
	const source = makeSource(layers.simple);
	const studio = await openStudio({page, source, select: 'Simple'});
	await expect(splitAction(studio)).toBeEnabled();
	// Hold the write of the source code back without replacing the implementation.
	await studio.locator('body').evaluate(() => {
		const studioWindow = window as typeof window & {
			remotion_browserStudio: BrowserStudioOperations;
			splitRequests: number;
			settleSplit: (outcome: 'write' | 'fail') => void;
		};
		const operations = studioWindow.remotion_browserStudio;
		const {withHistoryId} = operations;
		studioWindow.splitRequests = 0;
		operations.withHistoryId = (id) => {
			const scoped = withHistoryId(id);
			const {splitSequences} = scoped;
			scoped.splitSequences = async (request) => {
				studioWindow.splitRequests++;
				const outcome = await new Promise<'write' | 'fail'>((resolve) => {
					studioWindow.settleSplit = resolve;
				});
				return outcome === 'write'
					? splitSequences(request)
					: {success: false, reason: 'The disk is full', stack: ''};
			};

			return scoped;
		};
	});
	const readRequests = () =>
		studio
			.locator('body')
			.evaluate(
				() => (window as typeof window & {splitRequests: number}).splitRequests,
			);
	const settle = (outcome: 'write' | 'fail') =>
		studio.locator('body').evaluate((_body, value) => {
			(
				window as typeof window & {
					settleSplit: (outcome: 'write' | 'fail') => void;
				}
			).settleSplit(value);
		}, outcome);

	for (const outcome of ['fail', 'write'] as const) {
		const requestsBefore = await readRequests();
		await split(page);
		await expect.poll(readRequests).toBe(requestsBefore + 1);
		const button = studio.getByRole('button', {name: 'Splitting…'});
		await expect(button).toBeDisabled();
		await clip(studio, 'Simple').click({button: 'right'});
		await expect(studio.getByRole('group', {name: 'Splitting…'})).toBeVisible();
		await page.keyboard.press('Escape');
		await split(page);
		await expect.poll(() => readClips(studio, 'Simple')).toEqual([[10, 100]]);
		expect(await readRequests()).toBe(requestsBefore + 1);
		expect(await readSource(page)).toBe(source);
		await settle(outcome);
		await expect(button).toHaveCount(0);
		if (outcome === 'fail') {
			await expect(
				studio.getByText('Could not split clip: The disk is full', {
					exact: true,
				}),
			).toBeVisible();
			expect(await readSource(page)).toBe(source);
		}
	}

	await expect
		.poll(() => readSource(page))
		.toBe(source.replace(layers.simple, simpleSplitAt40));
	await expect
		.poll(() => readClips(studio, 'Simple'))
		.toEqual([
			[0, 200],
			[10, 30],
			[40, 70],
		]);
	await expect(studio.getByText('Splitting…', {exact: true})).toHaveCount(0);
	expect(await readRequests()).toBe(2);
});
