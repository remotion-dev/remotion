import {
	expect,
	test,
	type FrameLocator,
	type Locator,
	type Page,
} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;

// In its own file, so that an edit of the layers does not replace the component.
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

// Start and duration in frames of the composition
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

// The handle is only shown once Studio knows where the layer is in the code.
const startTrim = async (page: Page, studio: FrameLocator, layer: Locator) => {
	const {pixelsPerFrame} = await getScale(studio);
	const handle = layer.getByRole('separator', {
		name: 'Drag to change duration',
		exact: true,
	});
	await expect(handle).toBeVisible();
	const box = await handle.boundingBox();
	if (!box) throw new Error('Expected the end handle');
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	return (frames: number) =>
		page.mouse.move(x + pixelsPerFrame * frames, y, {steps: 5});
};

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

// Delta and frame of the edge, with the reason above them at a visible limit.
const readTooltip = (studio: FrameLocator) =>
	studio.locator('[data-remotion-timeline-trim-tooltip]').innerText();

// The highlight of the dragged edge is green, and red at a visible limit.
const green = 'linear-gradient(to left, rgb(0, 229, 0), rgba(0, 0, 0, 0))';
const red = 'linear-gradient(to left, rgb(255, 0, 0), rgba(0, 0, 0, 0))';
const readEdgeColors = (studio: FrameLocator) =>
	studio
		.locator('[data-timeline-trim-highlight="right"] *')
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
	// A frame of the composition is two frames in the clock of Rate, Fast and
	// Child.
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
	// The playhead at 65 is after the end of Plain and Child until they grow.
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
		</>
	);
};`);
	const source = getSource(40, 20);
	const studio = await openLayers(page, source, 50);
	const keyed = clip(studio, 'Keyed');
	const tail = clip(studio, 'Tail');
	const expectClips = (keyedDuration: number, tailDuration: number) =>
		expect
			.poll(() => readClips(studio, [keyed, tail]))
			.toEqual([
				[40, keyedDuration],
				[170, tailDuration],
			]);
	// Frame 10 of Keyed. Its keyframes end 20 frames before its end.
	const expectLevel = (level: number) =>
		expect(
			studio.getByText(`Keyed child: ${level}`, {exact: true}),
		).toBeVisible();

	await expectClips(40, 20);
	await expectLevel(10);

	await test.step('a keyframe that depends on the duration is a minimum', async () => {
		await keyed.click();
		await keyed.hover();
		// Studio reads the keyframes of a layer when the pointer enters it.
		await expect(async () => {
			const dragBy = await startTrim(page, studio, keyed);
			try {
				await dragBy(-10);
				await expectClips(30, 20);
				await expectLevel(20);
				await expect.poll(() => readEdgeColors(studio)).toEqual([green]);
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
		await expect.poll(() => readEdgeColors(studio)).toEqual([red]);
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
		// A limit without a visible reason is not shown in red.
		await expect.poll(() => readEdgeColors(studio)).toEqual([green]);
		await page.mouse.up();
		await expect.poll(() => readSource(page)).toBe(getSource(21, 30));
		await expectClips(21, 30);
	});
});

test('the start of a layer with a computed from cannot be trimmed', async ({
	page,
}) => {
	const source = makeSource(`export const Layers: React.FC = () => {
	return (
		<>
			<Level name="Full" label="Full" />
			<Level
				name="Offset"
				from={Math.max(20, 40)}
				durationInFrames={40}
				trimBefore={0}
				label="Offset"
			/>
		</>
	);
};`);
	const studio = await openLayers(page, source, 50);
	const offset = clip(studio, 'Offset');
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
		.toBe('Computed value\n00:00.00\n00:01.10');
	await expect.poll(() => readClips(studio, [offset])).toEqual([[40, 40]]);
	await page.mouse.up();
	await expect.poll(() => readSource(page)).toBe(source);
});
