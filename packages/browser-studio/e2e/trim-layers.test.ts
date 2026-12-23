import {
	expect,
	test,
	type FrameLocator,
	type Locator,
	type Page,
} from '@playwright/test';
import type {BrowserStudioOperations} from '@remotion/studio-shared';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;

const levelSource = `import React from 'react';
import {Interactive} from 'remotion';

const LevelInner: React.FC<{
	label: string;
	level?: number;
	style?: React.CSSProperties;
}> = ({label, level = 0, style}) => (
	<div style={style}>
		{label}: {level}
	</div>
);

export const Level = Interactive.create({
	Component: LevelInner,
	schema: {
		level: {
			type: 'number',
			default: 0,
			description: 'Level',
			hiddenFromList: false,
		},
	},
});
`;

const makeSource = (content: string) => `import React from 'react';
import {
	interpolate,
	Sequence,
	Track,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {Level} from './Level';

${content}
`;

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

const getScale = async (studio: FrameLocator) => {
	const full = await clip(studio, 'Full').boundingBox();
	if (!full) throw new Error('Expected the layer Full');
	return {
		origin: full.x,
		pixelsPerFrame: full.width / compositionDuration,
	};
};

const readClips = async (studio: FrameLocator, layers: Locator[]) => {
	const {origin, pixelsPerFrame} = await getScale(studio);
	const boxes = await Promise.all(layers.map((layer) => layer.boundingBox()));
	return boxes.map((box) =>
		box === null
			? null
			: [
					Math.round((box.x - origin) / pixelsPerFrame),
					Math.round(box.width / pixelsPerFrame),
				],
	);
};

const pressHandle = async (
	page: Page,
	studio: FrameLocator,
	layer: Locator,
	name: string,
) => {
	const {pixelsPerFrame} = await getScale(studio);
	const handle = layer.getByRole('separator', {name, exact: true});
	await expect(handle).toBeVisible();
	const box = await handle.boundingBox();
	if (!box) throw new Error(`Expected the handle "${name}"`);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	return (frames: number) =>
		page.mouse.move(x + pixelsPerFrame * frames, y, {steps: 5});
};

const startTrim = (page: Page, studio: FrameLocator, layer: Locator) =>
	pressHandle(page, studio, layer, 'Drag to change duration');

const startTrimAtStart = (page: Page, studio: FrameLocator, layer: Locator) =>
	pressHandle(page, studio, layer, 'Drag to trim start');

const openLayers = async (page: Page, source: string, playhead: number) => {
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
			'/project/src/Level.tsx': levelSource,
			'/project/src/Layers.tsx': source,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, 'Full')).toBeVisible();
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill(String(playhead));
	await studio.locator('input:focus').press('Enter');
	await expect(studio.locator('input:focus')).toHaveCount(0);
	return studio;
};

const readTooltip = (studio: FrameLocator) =>
	studio.locator('[data-remotion-timeline-trim-tooltip]').innerText();

const green = 'linear-gradient(to left, rgb(0, 229, 0), rgba(0, 0, 0, 0))';
const red = 'linear-gradient(to left, rgb(255, 0, 0), rgba(0, 0, 0, 0))';
const greenAtStart =
	'linear-gradient(to right, rgb(0, 229, 0), rgba(0, 0, 0, 0))';
const redAtStart =
	'linear-gradient(to right, rgb(255, 0, 0), rgba(0, 0, 0, 0))';
const readEdgeColors = (studio: FrameLocator, edge: 'left' | 'right') =>
	studio
		.locator(`[data-timeline-trim-highlight="${edge}"] *`)
		.evaluateAll((elements) =>
			elements
				.map((element) => getComputedStyle(element).backgroundImage)
				.filter((image) => image.includes('gradient')),
		);

test('selected layers are trimmed at the end together', async ({page}) => {
	type Durations = {
		plain: number;
		rate: number;
		fast: number;
		child: number;
		twin: number;
	};
	const getSource = (d: Durations) =>
		makeSource(`export const Layers: React.FC = () => {
	return (
		<>
			<Level name="Full" label="Full" />
			<Level name="Plain" from={20} durationInFrames={${d.plain}} label="Plain" />
			<Level
				name="Rate"
				from={20}
				durationInFrames={${d.rate}}
				playbackRate={2}
				label="Rate"
			/>
			<Sequence
				name="Fast"
				from={40}
				durationInFrames={${d.fast}}
				playbackRate={2}
				layout="none"
			>
				<Level name="Child" durationInFrames={${d.child}} label="Child" />
			</Sequence>
			<Track name="Pair">
				{[0, 1].map((index) => (
					<Level
						key={index}
						name="Twin"
						from={140 + index * 30}
						durationInFrames={${d.twin}}
						label="Twin"
					/>
				))}
			</Track>
		</>
	);
};`);
	const initial: Durations = {
		plain: 40,
		rate: 40,
		fast: 100,
		child: 40,
		twin: 10,
	};
	const trimmedBy = (frames: number): Durations => ({
		plain: initial.plain + frames,
		rate: initial.rate + frames * 2,
		fast: initial.fast + frames * 2,
		child: initial.child + frames * 2,
		twin: initial.twin + frames,
	});
	const source = getSource(initial);
	const studio = await openLayers(page, source, 65);
	const layers = [
		clip(studio, 'Plain'),
		clip(studio, 'Rate'),
		clip(studio, 'Fast'),
		clip(studio, 'Child'),
		clip(studio, 'Twin').first(),
		clip(studio, 'Twin').last(),
	];
	const expectClips = (frames: number) =>
		expect
			.poll(() => readClips(studio, layers))
			.toEqual([
				[20, 40 + frames],
				[20, 20 + frames],
				[40, 50 + frames],
				[40, 20 + frames],
				[140, 10 + frames],
				[170, 10 + frames],
			]);
	const expectGrownInPreview = async (grown: boolean) => {
		for (const text of ['Plain: 0', 'Child: 0']) {
			const level = studio.getByText(text, {exact: true});
			await (grown ? expect(level).toBeVisible() : expect(level).toBeHidden());
		}
	};

	await layers[0].click();
	for (const layer of layers.slice(1)) {
		await layer.click({modifiers: ['ControlOrMeta']});
	}

	const selection = studio.getByText('6 sequences selected', {exact: true});
	await expect(selection).toBeVisible();
	await expectClips(0);
	await expectGrownInPreview(false);

	await test.step('the edges follow the pointer in the clock of each layer', async () => {
		const dragBy = await startTrim(page, studio, clip(studio, 'Child'));
		await dragBy(4);
		await expectClips(4);
		await expect.poll(() => readTooltip(studio)).toBe('+00:00.04\n00:02.04');
		await dragBy(10);
		await expectClips(10);
		await expect.poll(() => readTooltip(studio)).toBe('+00:00.10\n00:02.10');
		await expectGrownInPreview(true);
		expect(await readSource(page)).toBe(source);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(trimmedBy(10)));
		await expectClips(10);
		await expectGrownInPreview(true);
		await expect(selection).toBeVisible();
	});

	await test.step('one undo restores every layer', async () => {
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readSource(page)).toBe(source);
		await expectClips(0);
		await expectGrownInPreview(false);
	});

	await test.step('Escape cancels the trim', async () => {
		const dragBy = await startTrim(page, studio, layers[0]);
		await dragBy(10);
		await expectClips(10);
		await page.keyboard.press('Escape');
		await expectClips(0);
		await page.mouse.up();
		await expect(selection).toBeVisible();
		await expectClips(0);
		expect(await readSource(page)).toBe(source);
	});

	await test.step('two quick trims in a row are both written', async () => {
		const dragBy = await startTrim(page, studio, layers[0]);
		await dragBy(10);
		await page.mouse.up();
		const dragFurtherBy = await startTrim(page, studio, layers[0]);
		await dragFurtherBy(5);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(trimmedBy(15)));
		await expectClips(15);
		await expect(selection).toBeVisible();
	});
});

test('the end of a layer stops at its limits', async ({page}) => {
	const getSource = (keyedDuration: number, tailDuration: number) =>
		makeSource(`const Keyed: React.FC = () => {
	const frame = useCurrentFrame();
	const {durationInFrames} = useVideoConfig();
	return (
		<Level
			name="Keyed child"
			label="Keyed child"
			level={interpolate(frame, [0, durationInFrames - 20], [0, 20])}
		/>
	);
};

export const Layers: React.FC = () => {
	return (
		<>
			<Level name="Full" label="Full" />
			<Sequence name="Keyed" from={40} durationInFrames={${keyedDuration}} layout="none">
				<Keyed />
			</Sequence>
			<Level name="Tail" from={170} durationInFrames={${tailDuration}} label="Tail" />
			<Level
				name="Offset"
				from={Math.max(100, 120)}
				durationInFrames={40}
				trimBefore={0}
				label="Offset"
			/>
		</>
	);
};`);
	const source = getSource(40, 20);
	const studio = await openLayers(page, source, 50);
	const keyed = clip(studio, 'Keyed');
	const tail = clip(studio, 'Tail');
	const offset = clip(studio, 'Offset');
	const expectClips = (keyedDuration: number, tailDuration: number) =>
		expect
			.poll(() => readClips(studio, [keyed, tail]))
			.toEqual([
				[40, keyedDuration],
				[170, tailDuration],
			]);
	const expectLevel = (level: number) =>
		expect(
			studio.getByText(`Keyed child: ${level}`, {exact: true}),
		).toBeVisible();

	await expectClips(40, 20);
	await expectLevel(10);

	await test.step('a keyframe that depends on the duration is a minimum', async () => {
		await keyed.click();
		await keyed.hover();
		await expect(async () => {
			const dragBy = await startTrim(page, studio, keyed);
			try {
				await dragBy(-10);
				await expectClips(30, 20);
				await expectLevel(20);
				await expect
					.poll(() => readEdgeColors(studio, 'right'))
					.toEqual([green]);
				await dragBy(-30);
				await expect
					.poll(() => readTooltip(studio), {timeout: 2000})
					.toBe('Keyframe constraint\n−00:00.19\n00:02.01');
			} catch (error) {
				await page.keyboard.press('Escape');
				await page.mouse.up();
				throw error;
			}
		}).toPass({timeout: 10_000});
		await expect.poll(() => readEdgeColors(studio, 'right')).toEqual([red]);
		await expectClips(21, 20);
		await expectLevel(200);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(21, 20));
		await expectClips(21, 20);
		await expectLevel(200);
	});

	await test.step('the end of the composition is a maximum', async () => {
		const dragBy = await startTrim(page, studio, tail);
		await dragBy(30);
		await expectClips(21, 30);
		await expect.poll(() => readTooltip(studio)).toBe('+00:00.10\n00:06.20');
		await expect.poll(() => readEdgeColors(studio, 'right')).toEqual([green]);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(21, 30));
		await expectClips(21, 30);
	});

	await test.step('the start of a layer with a computed from cannot be trimmed', async () => {
		const {pixelsPerFrame} = await getScale(studio);
		const handle = offset.getByRole('separator', {
			name: 'Drag to trim start',
			exact: true,
		});
		await expect(handle).toBeVisible();
		const box = await handle.boundingBox();
		if (!box) throw new Error('Expected the start handle');
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + pixelsPerFrame * 10, y, {steps: 5});
		await expect
			.poll(() => readTooltip(studio))
			.toBe('Computed value\n00:00.00\n00:04.00');
		await expect.poll(() => readClips(studio, [offset])).toEqual([[120, 40]]);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(21, 30));
	});
});

test('selected layers are trimmed at the start together', async ({page}) => {
	const getSource = (frames: number) =>
		makeSource(`const Clock: React.FC<{label: string}> = ({label}) => {
	const frame = useCurrentFrame();
	return (
		<div>
			{label} at {frame}
		</div>
	);
};

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Level name="Full" label="Full" />
			<Sequence
				name="Plain"
				from={${20 + frames}}
				durationInFrames={${40 - frames}}
				layout="none"
				trimBefore={${frames}}
			>
				<Clock label="Plain" />
			</Sequence>
			<Sequence
				name="Rate"
				from={${20 + frames}}
				durationInFrames={${80 - frames * 2}}
				playbackRate={2}
				layout="none"
				trimBefore={${frames * 2}}
			>
				<Clock label="Rate" />
			</Sequence>
			<Sequence
				name="Fast"
				from={40}
				durationInFrames={100}
				playbackRate={2}
				layout="none"
			>
				<Sequence
					name="Child"
					from={${frames * 2}}
					durationInFrames={${60 - frames * 2}}
					layout="none"
					trimBefore={${frames * 2}}
				>
					<Clock label="Child" />
				</Sequence>
			</Sequence>
			{[0, 1].map((index) => (
				<Sequence
					key={index}
					name="Twin"
					from={${70 + frames}}
					durationInFrames={${20 - frames}}
					layout="none"
					trimBefore={${frames}}
				>
					<Clock label="Twin" />
				</Sequence>
			))}
			<Level
				name="Keyed"
				from={${20 + frames}}
				durationInFrames={${40 - frames}}
				label="Keyed"
				level={interpolate(frame, [20, 60], [0, 40])}
				trimBefore={${frames}}
			/>
		</>
	);
};`);

	const source = getSource(0);
	const studio = await openLayers(page, source, 55);
	const layers = [
		clip(studio, 'Plain'),
		clip(studio, 'Rate'),
		clip(studio, 'Child'),
		clip(studio, 'Twin'),
		clip(studio, 'Keyed'),
	];
	const expectClips = (frames: number) =>
		expect
			.poll(() => readClips(studio, layers))
			.toEqual([
				[20 + frames, 40 - frames],
				[20 + frames, 40 - frames],
				[40 + frames, 30 - frames],
				[70 + frames, 20 - frames],
				[20 + frames, 40 - frames],
			]);
	const expectPreview = async () => {
		for (const text of [
			'Plain at 35',
			'Rate at 70',
			'Child at 30',
			'Keyed: 35',
		]) {
			await expect(studio.getByText(text, {exact: true})).toBeVisible();
		}
	};

	await layers[0].click();
	for (const layer of layers.slice(1)) {
		await layer.click({modifiers: ['ControlOrMeta']});
	}

	const selection = studio.getByText('5 sequences selected', {exact: true});
	await expect(selection).toBeVisible();
	await expectClips(0);
	await expectPreview();

	await test.step('the starts follow the pointer in the clock of each layer', async () => {
		const dragBy = await startTrimAtStart(page, studio, clip(studio, 'Child'));
		await dragBy(4);
		await expectClips(4);
		await expect.poll(() => readTooltip(studio)).toBe('+00:00.04\n00:01.14');
		await dragBy(10);
		await expectClips(10);
		await expect.poll(() => readTooltip(studio)).toBe('+00:00.10\n00:01.20');
		await expectPreview();
		expect(await readSource(page)).toBe(source);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(10));
		await expectClips(10);
		await expectPreview();
		await expect(selection).toBeVisible();
	});

	await test.step('one undo restores every layer', async () => {
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readSource(page)).toBe(source);
		await expectClips(0);
		await expectPreview();
	});

	await test.step('Escape cancels the trim', async () => {
		const dragBy = await startTrimAtStart(page, studio, layers[0]);
		await dragBy(10);
		await expectClips(10);
		await page.keyboard.press('Escape');
		await expectClips(0);
		await page.mouse.up();
		await expect(selection).toBeVisible();
		await expectClips(0);
		expect(await readSource(page)).toBe(source);
	});

	await test.step('two quick trims in a row are both written', async () => {
		const dragBy = await startTrimAtStart(page, studio, layers[0]);
		await dragBy(10);
		await page.mouse.up();
		const dragFurtherBy = await startTrimAtStart(page, studio, layers[0]);
		await dragFurtherBy(5);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(15));
		await expectClips(15);
		await expectPreview();
		await expect(selection).toBeVisible();
	});
});

test('the start of a layer stops at its limits', async ({page}) => {
	const tags = {
		keyed:
			'<Sequence name="Keyed" from={40} durationInFrames={40} layout="none">',
		inner: '<Sequence name="Inner" durationInFrames={50} layout="none">',
		two: '<Series.Sequence name="Two" durationInFrames={30} layout="none">',
		second: '<TransitionSeries.Sequence name="Second" durationInFrames={40}>',
	};
	const trimmed = {
		keyed: `<Sequence
				name="Keyed"
				from={59}
				durationInFrames={21}
				layout="none"
				trimBefore={19}
			>`,
		inner: `<Sequence
					name="Inner"
					durationInFrames={20}
					layout="none"
					from={30}
					trimBefore={30}
				>`,
		two: `<Series.Sequence
					name="Two"
					durationInFrames={20}
					layout="none"
					trimBefore={10}
				>`,
		second: `<TransitionSeries.Sequence
					name="Second"
					durationInFrames={10}
					trimBefore={30}
				>`,
	};
	const getSource = (elements: typeof tags) => `import React from 'react';
import {Sequence, Series, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {TransitionSeries, linearTiming} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {Level} from './Level';

const Keyed: React.FC = () => {
	const frame = useCurrentFrame();
	const {durationInFrames} = useVideoConfig();
	return (
		<Level
			name="Keyed child"
			label="Keyed child"
			level={interpolate(frame, [0, durationInFrames - 20], [0, 20])}
		/>
	);
};

export const Layers: React.FC = () => {
	return (
		<>
			<Level name="Full" label="Full" />
			${elements.keyed}
				<Keyed />
			</Sequence>
			<Sequence name="Clipped" from={-20} durationInFrames={80} layout="none">
				${elements.inner}
					<div>Inner</div>
				</Sequence>
			</Sequence>
			<Series>
				<Series.Sequence name="One" durationInFrames={30} layout="none">
					<div>One</div>
				</Series.Sequence>
				${elements.two}
					<div>Two</div>
				</Series.Sequence>
			</Series>
			<TransitionSeries>
				<TransitionSeries.Sequence name="First" durationInFrames={40}>
					<div>First</div>
				</TransitionSeries.Sequence>
				<TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: 10})} />
				${elements.second}
					<div>Second</div>
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</>
	);
};
`;
	const source = getSource(tags);
	const studio = await openLayers(page, source, 70);
	const keyed = clip(studio, 'Keyed');
	const inner = clip(studio, 'Inner');
	const two = clip(studio, 'Two');
	const second = clip(studio, 'Second');
	const layers = [keyed, inner, clip(studio, 'One'), two, second];
	const expectClips = (expected: [number, number][]) =>
		expect.poll(() => readClips(studio, layers)).toEqual(expected);
	const expectLevel = (level: number) =>
		expect(
			studio.getByText(`Keyed child: ${level}`, {exact: true}),
		).toBeVisible();
	const keyedSelected = studio.getByText('<Sequence>', {exact: true});

	await expectClips([
		[40, 40],
		[-2, 32],
		[0, 30],
		[30, 30],
		[30, 40],
	]);
	await expectLevel(30);

	await test.step('a keyframe that depends on the duration is a minimum', async () => {
		await keyed.click();
		await keyed.hover();
		await expect(keyedSelected).toBeVisible();
		await expect(async () => {
			const dragBy = await startTrimAtStart(page, studio, keyed);
			try {
				await dragBy(10);
				await expect.poll(() => readClips(studio, [keyed])).toEqual([[50, 30]]);
				await expectLevel(60);
				await expect
					.poll(() => readEdgeColors(studio, 'left'))
					.toEqual([greenAtStart]);
				await dragBy(30);
				await expect
					.poll(() => readTooltip(studio), {timeout: 2000})
					.toBe('Keyframe constraint\n+00:00.19\n00:01.29');
			} catch (error) {
				await page.keyboard.press('Escape');
				await page.mouse.up();
				throw error;
			}
		}).toPass({timeout: 10_000});
		await expect
			.poll(() => readEdgeColors(studio, 'left'))
			.toEqual([redAtStart]);
		await expect.poll(() => readClips(studio, [keyed])).toEqual([[59, 21]]);
		await expectLevel(600);
		expect(await readSource(page)).toBe(source);
		await page.mouse.up();
		await expect
			.poll(() => readSource(page))
			.toBe(getSource({...tags, keyed: trimmed.keyed}));
		await expect.poll(() => readClips(studio, [keyed])).toEqual([[59, 21]]);
		await expectLevel(600);
	});

	await test.step('the start of the source is a minimum', async () => {
		const dragBy = await startTrimAtStart(page, studio, keyed);
		await dragBy(-30);
		await expect.poll(() => readClips(studio, [keyed])).toEqual([[40, 40]]);
		await expect.poll(() => readTooltip(studio)).toBe('−00:00.19\n00:01.10');
		await expectLevel(30);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(source);
		await expectLevel(30);
	});

	await test.step('the visible start of the parent is a minimum', async () => {
		const dragBy = await startTrimAtStart(page, studio, inner);
		await dragBy(-10);
		await expect.poll(() => readTooltip(studio)).toBe('00:00.00\n00:00.00');
		await expect.poll(() => readClips(studio, [inner])).toEqual([[-2, 32]]);
		await dragBy(10);
		await expect.poll(() => readTooltip(studio)).toBe('+00:00.10\n00:00.10');
		await expect.poll(() => readClips(studio, [inner])).toEqual([[10, 20]]);
		await page.mouse.up();
		await expect
			.poll(() => readSource(page))
			.toBe(getSource({...tags, inner: trimmed.inner}));
		await expect(keyedSelected).toBeVisible();
	});

	await test.step('a selected clip in a Series is trimmed alone and keeps its start', async () => {
		await two.click({modifiers: ['ControlOrMeta']});
		const bothSelected = studio.getByText('2 sequences selected', {
			exact: true,
		});
		await expect(bothSelected).toBeVisible();
		const dragTwoBy = await startTrimAtStart(page, studio, two);
		await dragTwoBy(10);
		await expect.poll(() => readTooltip(studio)).toBe('+00:00.10\n00:01.00');
		await expectClips([
			[40, 40],
			[10, 20],
			[0, 30],
			[30, 20],
			[30, 40],
		]);
		await page.mouse.up();
		await expect
			.poll(() => readSource(page))
			.toBe(getSource({...tags, inner: trimmed.inner, two: trimmed.two}));
		await expect(bothSelected).toBeVisible();
	});

	await test.step('a TransitionSeries clip stops at its transition and is selected', async () => {
		const dragSecondBy = await startTrimAtStart(page, studio, second);
		await dragSecondBy(40);
		await expect
			.poll(() => readTooltip(studio))
			.toBe('Transition limit\n+00:01.00\n00:01.10');
		await expect.poll(() => readClips(studio, [second])).toEqual([[30, 10]]);
		await page.mouse.up();
		await expect
			.poll(() => readSource(page))
			.toBe(getSource({...trimmed, keyed: tags.keyed}));
		await expectClips([
			[40, 40],
			[10, 20],
			[0, 30],
			[30, 20],
			[30, 10],
		]);
		await expect(
			studio.getByText('<TransitionSeries.Sequence>', {exact: true}),
		).toBeVisible();
	});
});

test('the source of a video is adjusted at its start', async ({page}) => {
	const source = makeSource(`import {Video} from '@remotion/media';

const src =
	'/__remotion_browser_studio_workspace__/commits/e2e/packages/example/public/framer.webm';

export const Layers: React.FC = () => {
	return (
		<>
			<Level name="Full" label="Full" />
			<Video name="Clip" src={src} from={20} durationInFrames={40} trimBefore={30} muted />
			<Video name="Other" src={src} from={100} durationInFrames={40} trimBefore={30} muted />
			<Level name="First" from={20} durationInFrames={40} label="First" />
			<Level name="Second" from={100} durationInFrames={40} label="Second" />
		</>
	);
};`);
	const studio = await openLayers(page, source, 50);
	const labels: string[] = [];
	await page.exposeFunction('__recordActionLabel', (label: string) => {
		labels.push(label);
	});
	await studio.locator('body').evaluate(() => {
		const studioWindow = window as typeof window & {
			remotion_browserStudio: BrowserStudioOperations;
			__recordActionLabel: (label: string) => void;
		};
		const operations = studioWindow.remotion_browserStudio;
		const {withHistoryId} = operations;
		operations.withHistoryId = (id) => {
			const scoped = withHistoryId(id);
			const {saveSequenceProps} = scoped;
			scoped.saveSequenceProps = (request) => {
				studioWindow.__recordActionLabel(request.actionLabel);
				return saveSequenceProps(request);
			};

			return scoped;
		};
	});
	// How the codemod prints a layer once one of its props changed.
	const writtenVideo = (name: string, from: number, trimBefore: number) =>
		`<Video
				name="${name}"
				src={src}
				from={${from}}
				durationInFrames={40}
				trimBefore={${trimBefore}}
				muted
			/>`;
	const writtenLevel = (
		name: string,
		from: number,
		durationInFrames: number,
		trimBefore: number,
	) => `<Level
				name="${name}"
				from={${from}}
				durationInFrames={${durationInFrames}}
				label="${name}"
				trimBefore={${trimBefore}}
			/>`;
	const clipLayer = clip(studio, 'Clip');
	const other = clip(studio, 'Other');
	const first = clip(studio, 'First');
	const second = clip(studio, 'Second');
	const adjustSourceStart = (layer: Locator) =>
		pressHandle(page, studio, layer, 'Drag to adjust source start');

	await test.step('the source of one video moves, and the tooltip shows by how much', async () => {
		await clipLayer.click();
		await clipLayer.hover();
		const dragBy = await adjustSourceStart(clipLayer);
		await dragBy(10);
		await expect.poll(() => readTooltip(studio)).toBe('−00:00.10\n00:00.20');
		await page.mouse.up();
		await expect
			.poll(() => readSource(page))
			.toBe(
				source.replace(
					'<Video name="Clip" src={src} from={20} durationInFrames={40} trimBefore={30} muted />',
					writtenVideo('Clip', 20, 20),
				),
			);
		expect(labels).toEqual(['Adjust source start']);
	});

	await test.step('the sources of two selected videos move together', async () => {
		await other.click({modifiers: ['ControlOrMeta']});
		await other.hover();
		const dragBy = await adjustSourceStart(other);
		await dragBy(5);
		await expect.poll(() => readTooltip(studio)).toBe('−00:00.05\n00:03.10');
		await page.mouse.up();
		await expect
			.poll(() => readSource(page))
			.toBe(
				source
					.replace(
						'<Video name="Clip" src={src} from={20} durationInFrames={40} trimBefore={30} muted />',
						writtenVideo('Clip', 20, 15),
					)
					.replace(
						'<Video name="Other" src={src} from={100} durationInFrames={40} trimBefore={30} muted />',
						writtenVideo('Other', 100, 25),
					),
			);
		expect(labels.at(-1)).toBe('Adjust source start of selected sequences');
	});

	await test.step('a trim of the start is undone as one or several layers', async () => {
		await first.click();
		await second.click({modifiers: ['ControlOrMeta']});
		const dragBy = await startTrimAtStart(page, studio, first);
		await dragBy(5);
		await page.mouse.up();
		await expect.poll(() => labels.length).toBe(3);
		expect(labels.at(-1)).toBe('Resize selected sequences');
		await expect
			.poll(() => readSource(page))
			.toContain(writtenLevel('First', 25, 35, 5));
		await second.click();
		const dragSecondBy = await startTrimAtStart(page, studio, second);
		await dragSecondBy(5);
		await page.mouse.up();
		await expect.poll(() => labels.length).toBe(4);
		expect(labels.at(-1)).toBe('Resize sequence');
		await expect
			.poll(() => readSource(page))
			.toContain(writtenLevel('Second', 110, 30, 10));
	});
});
