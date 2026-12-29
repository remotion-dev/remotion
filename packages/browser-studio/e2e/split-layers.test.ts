import {expect, test, type FrameLocator, type Page} from '@playwright/test';
import type {BrowserStudioOperations} from '@remotion/studio-shared';

test.use({viewport: {width: 1920, height: 1200}});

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

const readSource = (page: Page, name = 'Layers') =>
	page.evaluate(
		(file) =>
			(
				window as typeof window & {
					__browserStudioProject: {files: Record<string, string>};
				}
			).__browserStudioProject.files[file],
		`/project/src/${name}.tsx`,
	);

const clip = (studio: FrameLocator, name: string) =>
	studio.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);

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
	return boxes.map(({x, width}) => {
		const left = x - origin;
		const visibleWidth = width + Math.min(0, left);
		return [
			left < 0 ? `${left}px` : Math.round(left / pixelsPerFrame),
			Math.round(visibleWidth / pixelsPerFrame),
		];
	});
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

const openStudio = async (page: Page, sources: Record<string, string>) => {
	const names = Object.keys(sources);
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
${names.map((name) => `import {Layers as ${name}} from './${name}';`).join('\n')}

export const RemotionRoot = () => (
	<>
${names.map((name) => `		<Composition id="${name}" component={${name}} durationInFrames={${compositionDuration}} fps={30} width={1280} height={720} />`).join('\n')}
	</>
);
`,
			...Object.fromEntries(
				names.map((name) => [`/project/src/${name}.tsx`, sources[name]]),
			),
		},
	);
	await page.goto('/');
	return page.frameLocator('iframe');
};

const openLayer = async ({
	page,
	studio,
	select,
	composition = 'Layers',
}: {
	page: Page;
	studio: FrameLocator;
	select: string;
	composition?: string;
}) => {
	await studio.locator(`[data-compname="${composition}"]`).click();
	await expect(clip(studio, '<AbsoluteFill>')).toBeVisible();
	await seek(page, studio, 40);
	await clip(studio, select).first().click();
};

const splitAction = (studio: FrameLocator) =>
	studio.getByRole('button', {name: 'Split', exact: true});

test('a layer is split, restored and split again with every entry point', async ({
	page,
}) => {
	const source = makeSource(layers.simple);
	const splitSource = source.replace(layers.simple, simpleSplitAt40);
	const splitClips = [
		[0, 200],
		[10, 30],
		[40, 70],
	];
	const studio = await openStudio(page, {Layers: source});
	await openLayer({page, studio, select: 'Simple'});

	await test.step('not at its first frame', async () => {
		const reason = 'Cannot split at the sequence start';
		await expect(splitAction(studio)).toBeEnabled();
		await seek(page, studio, 10);
		await expect(studio.getByRole('button', {name: reason})).toBeDisabled();
		await clip(studio, 'Simple').click({button: 'right'});
		await expect(studio.getByRole('group', {name: reason})).toBeVisible();
		await page.keyboard.press('Escape');
		await split(page);
		await expect(studio.getByText(reason, {exact: true})).toBeVisible();
		expect(await readSource(page)).toBe(source);
	});

	await test.step('shortcut, the content continues and the left half stays selected', async () => {
		await seek(page, studio, 40);
		await expect(splitAction(studio)).toBeEnabled();
		await split(page);
		await expect.poll(() => readSource(page)).toBe(splitSource);
		await expect.poll(() => readClips(studio, 'Simple')).toEqual(splitClips);

		await expect(studio.getByText('Simple: 30', {exact: true})).toBeVisible();
		await seek(page, studio, 39);
		await expect(studio.getByText('Simple: 29', {exact: true})).toBeVisible();
		await seek(page, studio, 109);
		await expect(studio.getByText('Simple: 99', {exact: true})).toBeVisible();

		await expect(
			studio.getByRole('button', {name: 'Cannot split at the sequence end'}),
		).toBeDisabled();
		await seek(page, studio, 20);
		await expect(splitAction(studio)).toBeEnabled();
	});

	await test.step('undo and redo', async () => {
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readSource(page)).toBe(source);
		await expect.poll(() => readClips(studio, 'Simple')).toEqual([[10, 100]]);
		await page.keyboard.press('ControlOrMeta+Shift+z');
		await expect.poll(() => readSource(page)).toBe(splitSource);
		await expect.poll(() => readClips(studio, 'Simple')).toEqual(splitClips);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readClips(studio, 'Simple')).toEqual([[10, 100]]);
	});

	await test.step('context menu, at the frame at which it was opened', async () => {
		await seek(page, studio, 40);
		await clip(studio, 'Simple').click({button: 'right'});
		const item = studio.getByRole('group', {name: 'Split at the playhead'});
		await expect(item).toBeVisible();
		await studio
			.getByRole('button', {name: 'Play', exact: true})
			.evaluate((button) => {
				(button as HTMLButtonElement).click();
			});
		await expect
			.poll(async () =>
				Number(
					(await studio.getByText(/^Composition: \d+$/).innerText()).split(
						': ',
					)[1],
				),
			)
			.toBeGreaterThan(45);
		await item.click();
		await expect.poll(() => readSource(page)).toBe(splitSource);
		await expect.poll(() => readClips(studio, 'Simple')).toEqual(splitClips);
		await page.keyboard.press('Space');
	});

	await test.step('inspector, on the right half', async () => {
		await seek(page, studio, 60);
		await clip(studio, 'Simple').last().click();
		await expect(splitAction(studio)).toBeEnabled();
		await splitAction(studio).click();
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
});

const timingCases = [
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
			['-16px', 40],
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
];

const refusals = [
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
		name: 'Scene',
		layer: `		<Series>
			<Series.Sequence name="Scene" durationInFrames={100} layout="none">
				<Clock label="Scene" />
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
];

test('every kind of layer is split in its own source timing or reports why not', async ({
	page,
}) => {
	const sources = Object.fromEntries([
		...timingCases.map(({name, around, layer}) => [
			name,
			makeSource(around(layer)),
		]),
		...refusals.map(({name, layer}) => [name, makeSource(layer)]),
	]) as Record<string, string>;
	const studio = await openStudio(page, sources);

	for (const {name, layer, splitLayer, clips, clock} of timingCases) {
		await test.step(name, async () => {
			await openLayer({page, studio, select: name, composition: name});
			await expect(splitAction(studio)).toBeEnabled();
			await split(page);
			await expect
				.poll(() => readSource(page, name))
				.toBe(sources[name].replace(layer, splitLayer));
			await expect.poll(() => readClips(studio, name)).toEqual(clips);
			await expect(studio.getByText(clock, {exact: true})).toBeVisible();
		});
	}

	for (const {name, reason} of refusals) {
		await test.step(name, async () => {
			await openLayer({page, studio, select: name, composition: name});
			await expect(studio.getByRole('button', {name: reason})).toBeDisabled();
			await split(page);
			await expect(studio.getByText(reason, {exact: true})).toBeVisible();
			expect(await readSource(page, name)).toBe(sources[name]);
		});
	}
});

test('several layers are split in one edit with every entry point, and the others are skipped', async ({
	page,
}) => {
	const source = makeSource(layers.simple, layers.trimmed, computed);
	const studio = await openStudio(page, {Layers: source});
	const readAllClips = async () => [
		await readClips(studio, 'Simple'),
		await readClips(studio, 'Trimmed'),
		await readClips(studio, 'Computed'),
	];
	await openLayer({page, studio, select: 'Simple'});
	await expect(splitAction(studio)).toBeEnabled();
	for (const name of ['Trimmed', 'Computed']) {
		await clip(studio, name).click({modifiers: ['ControlOrMeta']});
	}

	for (const entry of ['shortcut', 'inspector', 'context menu'] as const) {
		await test.step(entry, async () => {
			await expect(
				studio.getByText('3 sequences selected', {exact: true}),
			).toBeVisible();
			if (entry === 'shortcut') {
				await split(page);
				await expect(
					studio.getByText(
						'Split 2 clips. Skipped 1 clip that could not be split.',
						{exact: true},
					),
				).toBeVisible();
			} else if (entry === 'inspector') {
				await studio
					.getByRole('button', {name: 'Split selected', exact: true})
					.click();
			} else {
				await clip(studio, 'Trimmed').click({button: 'right'});
				await splitAction(studio).last().click();
			}

			await expect
				.poll(() => readSource(page))
				.toBe(
					source
						.replace(layers.simple, simpleSplitAt40)
						.replace(layers.trimmed, trimmedSplitAt40),
				);
			await expect.poll(readAllClips).toEqual([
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
			await expect
				.poll(readAllClips)
				.toEqual([[[10, 100]], [[20, 60]], [[10, 100]]]);
		});
	}

	await test.step('none of them', async () => {
		await seek(page, studio, 150);
		await split(page);
		await expect(
			studio.getByText(
				'None of the 3 selected clips can be split at the playhead',
				{exact: true},
			),
		).toBeVisible();
		expect(await readSource(page)).toBe(source);
	});
});

test('a layer is blocked while it is being split, and usable again after a failure', async ({
	page,
}) => {
	const source = makeSource(layers.simple);
	const studio = await openStudio(page, {Layers: source});
	await openLayer({page, studio, select: 'Simple'});
	await expect(splitAction(studio)).toBeEnabled();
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
