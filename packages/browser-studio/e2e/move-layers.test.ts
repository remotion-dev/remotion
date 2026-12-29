import {expect, test, type FrameLocator, type Page} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;
const playhead = 60;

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
import {brightness} from '@remotion/effects/brightness';
import {interpolate, Sequence, Solid, Track, useCurrentFrame} from 'remotion';
import {Level} from './Level';

${content}
`;

// Keyframes start at the value 0 and rise by 1 per frame.
const level = (name: string, from: number, duration: number) => `<Level
				name="${name}"${from === 0 ? '' : `\n\t\t\t\tfrom={${from}}`}
				durationInFrames={${duration}}
				label="${name}"
				level={interpolate(frame, [${from}, ${from + duration}], [0, ${duration}])}
			/>`;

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

const readClips = async (studio: FrameLocator, names: string[]) => {
	const {origin, pixelsPerFrame} = await getScale(studio);
	const boxes = await Promise.all(
		names.map((name) => clip(studio, name).boundingBox()),
	);
	return boxes.map((box) =>
		box === null
			? null
			: [
					Math.round((box.x - origin) / pixelsPerFrame),
					Math.round(box.width / pixelsPerFrame),
				],
	);
};

const startDrag = async (page: Page, studio: FrameLocator, name: string) => {
	const {pixelsPerFrame} = await getScale(studio);
	const box = await clip(studio, name).boundingBox();
	if (!box) throw new Error(`Expected the layer ${name}`);
	const x = box.x + pixelsPerFrame * 4;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	return (frames: number) =>
		page.mouse.move(x + pixelsPerFrame * frames, y, {steps: 5});
};

const openLayers = async (page: Page, source: string) => {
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

// A layer cannot be dragged before Studio has read its props from the code.
const expectEditable = (studio: FrameLocator) =>
	expect(
		studio.getByRole('button', {name: 'Playback rate', exact: true}).last(),
	).toBeVisible();

test('selected layers move together with their keyframes', async ({page}) => {
	const getSource = (delta: number) =>
		makeSource(`export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Level name="Full" label="Full" />
			${level('First', 30 + delta, 40)}
			${level('Second', 50 + delta, 30)}
			${level('Other', 40, 50)}
		</>
	);
};`);
	const source = getSource(0);
	const studio = await openLayers(page, source);
	const expectClips = (first: number, second: number) =>
		expect
			.poll(() => readClips(studio, ['First', 'Second', 'Other']))
			.toEqual([
				[first, 40],
				[second, 30],
				[40, 50],
			]);
	const expectLevels = async (first: number, second: number) => {
		for (const text of [`First: ${first}`, `Second: ${second}`, 'Other: 20']) {
			await expect(studio.getByText(text, {exact: true})).toBeVisible();
		}
	};

	const selection = studio.getByText('2 sequences selected', {exact: true});
	const snapLine = studio.locator('[data-timeline-snap-indicator]');
	// The optimistic preview can already show the new positions while Fast
	// Refresh is still replacing the layers' source subscriptions.
	const editAndWaitForRefresh = async (edit: () => Promise<void>) => {
		const body = studio.locator('body');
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
		await edit();
		await expect(body).toHaveAttribute('data-layers-refreshed', 'true');
	};

	const undo = async () => {
		await editAndWaitForRefresh(() => page.keyboard.press('ControlOrMeta+z'));
		await expect.poll(() => readSource(page)).toBe(source);
		await expectClips(30, 50);
		await expectLevels(30, 10);
		await expectEditable(studio);
	};

	await clip(studio, 'First').click();
	await clip(studio, 'Second').click({modifiers: ['ControlOrMeta']});
	await expect(selection).toBeVisible();
	await expectEditable(studio);

	await test.step('the preview follows the pointer and Escape cancels', async () => {
		const dragBy = await startDrag(page, studio, 'First');
		await dragBy(7);
		await expectClips(37, 57);
		await expectLevels(23, 3);
		await page.keyboard.press('Escape');
		await expectClips(30, 50);
		await expectLevels(30, 10);
		await page.mouse.up();
		await expect(selection).toBeVisible();
		expect(await readSource(page)).toBe(source);
	});

	await test.step('the release is one edit', async () => {
		const dragBy = await startDrag(page, studio, 'Second');
		await dragBy(7);
		await expectLevels(23, 3);
		expect(await readSource(page)).toBe(source);
		await editAndWaitForRefresh(() => page.mouse.up());
		await expect.poll(() => readSource(page)).toBe(getSource(7));
		await expectClips(37, 57);
		await expectLevels(23, 3);
		await expect(selection).toBeVisible();
		await studio.getByRole('button', {name: 'Undo', exact: true}).hover();
		await expect(studio.getByRole('tooltip')).toContainText(
			'Undo Multi-Item Move',
		);
		await undo();
	});

	await test.step('the first layer snaps to the start and the distance stays', async () => {
		const dragBy = await startDrag(page, studio, 'First');
		await dragBy(-29);
		await expectClips(0, 20);
		await expect(snapLine).toHaveCount(1);
		await editAndWaitForRefresh(() => page.mouse.up());
		await expect.poll(() => readSource(page)).toBe(getSource(-30));
		await expectClips(0, 20);
		await expect(snapLine).toHaveCount(0);
		await undo();
	});

	await test.step('the last layer keeps one frame in the composition', async () => {
		const dragBy = await startDrag(page, studio, 'First');
		await dragBy(160);
		await editAndWaitForRefresh(() => page.mouse.up());
		await expect.poll(() => readSource(page)).toBe(getSource(149));
		await expect(selection).toBeVisible();
		await undo();
	});
});

test('a layer moves in the clock of its parent, with effects and nested layers', async ({
	page,
}) => {
	const from = {effect: 20, outer: 40, child: 60, clip: 30};
	const getSource = () =>
		makeSource(`const Scene: React.FC = () => {
	const frame = useCurrentFrame();
	return (
			${level('Child', from.child, 60)}
	);
};

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Level name="Full" label="Full" />
			<Solid
				name="Effect"${from.effect === 0 ? '' : `\n\t\t\t\tfrom={${from.effect}}`}
				durationInFrames={80}
				width={100}
				height={100}
				color="black"
				effects={[brightness({
					amount: interpolate(frame, [${from.effect + 20}, ${from.effect + 60}], [0, 0.8])
				})]}
			/>
			<Sequence name="Outer" from={${from.outer}} durationInFrames={60} layout="none">
				<Level
					name="Inner"
					label="Inner"
					level={interpolate(frame, [${from.outer}, ${from.outer + 60}], [0, 60])}
				/>
				<Solid
					name="Inner effect"
					width={100}
					height={100}
					color="black"
					effects={[brightness({
						amount: interpolate(frame, [${from.outer}, ${from.outer + 40}], [0, 0.8])
					})]}
				/>
			</Sequence>
			<Sequence name="Fast" from={10} durationInFrames={160} playbackRate={2} layout="none">
				<Scene />
			</Sequence>
			<Track name="Reel">
				<Level name="Clip" from={${from.clip}} durationInFrames={30} label="Clip" />
				<Level name="Next" from={100} durationInFrames={30} label="Next" />
			</Track>
		</>
	);
};`);
	const studio = await openLayers(page, getSource());
	const expectSource = () =>
		expect.poll(() => readSource(page)).toBe(getSource());
	const expectClip = (name: string, start: number, duration: number) =>
		expect.poll(() => readClips(studio, [name])).toEqual([[start, duration]]);
	const expectText = (text: string) =>
		expect(studio.getByText(text, {exact: true})).toBeVisible();
	const expectBrightness = (canvasIndex: number, amount: number) =>
		expect
			.poll(() =>
				studio
					.locator('.remotion-studio-composition-container canvas')
					.nth(canvasIndex)
					.evaluate((canvas) => {
						const copy = document.createElement('canvas');
						const context = copy.getContext('2d');
						if (!context) throw new Error('Expected a 2D context');
						context.drawImage(canvas as HTMLCanvasElement, 0, 0);
						return context.getImageData(10, 10, 1, 1).data[0];
					}),
			)
			.toBe(Math.round(amount * 255));

	await clip(studio, 'Clip').click();
	await expectEditable(studio);

	await test.step('keyframes of an effect follow, and the layer becomes the selection', async () => {
		// At frame 0, the clock inside the layer equals the clock of its keyframes.
		const dragBy = await startDrag(page, studio, 'Effect');
		await dragBy(-20);
		await expectClip('Effect', 0, 80);
		await expectBrightness(0, 0.8);
		await page.mouse.up();
		from.effect = 0;
		await expectSource();
		await expectClip('Effect', 0, 80);
		await expectBrightness(0, 0.8);
		await expect(
			studio
				.getByRole('group', {name: 'Inspector source location', exact: true})
				.getByRole('group', {name: 'Effect', exact: true}),
		).toBeVisible();
	});

	await test.step('keyframes of nested layers that use the clock outside follow', async () => {
		await expectText('Inner: 20');
		await expectBrightness(1, 0.4);
		const dragBy = await startDrag(page, studio, 'Outer');
		await dragBy(10);
		await expectClip('Outer', 50, 60);
		await expectText('Inner: 10');
		await expectBrightness(1, 0.2);
		await page.mouse.up();
		from.outer = 50;
		await expectSource();
		await expectClip('Outer', 50, 60);
		await expectText('Inner: 10');
		await expectBrightness(1, 0.2);
	});

	await test.step('a child of a faster parent stops at the end of the parent', async () => {
		await expectClip('Child', 40, 30);
		await expectText('Child: 40');
		const dragBy = await startDrag(page, studio, 'Child');
		await dragBy(10);
		await expectClip('Child', 50, 30);
		await expectText('Child: 20');
		await page.mouse.up();
		from.child = 80;
		await expectSource();
		await expectClip('Child', 50, 30);
		await expectText('Child: 20');

		const dragFurtherBy = await startDrag(page, studio, 'Child');
		await dragFurtherBy(60);
		await page.mouse.up();
		from.child = 100;
		await expectSource();
		await expectClip('Child', 60, 30);
		await expectText('Child: 0');
	});

	await test.step('a clip stops at its neighbour in a Track', async () => {
		const dragBy = await startDrag(page, studio, 'Clip');
		await dragBy(60);
		await page.mouse.up();
		from.clip = 70;
		await expectSource();
		await expectClip('Clip', 70, 30);
	});
});
