import {expect, test, type FrameLocator, type Page} from '@playwright/test';
import type {BrowserStudioOperations} from '@remotion/studio-shared';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;

const makeSource = (content: string) => `import React from 'react';
import {Interactive, Sequence, Solid, Track, useCurrentFrame} from 'remotion';

const ClipInner: React.FC<{
	label: string;
	kind?: 'image' | 'video';
	volume?: number;
	style?: React.CSSProperties;
}> = ({label, volume = 1, style}) => (
	<div style={style}>
		{label}: {volume}
	</div>
);

const Clip = Interactive.create({
	Component: ClipInner,
	schema: {
		kind: {
			type: 'enum',
			default: 'video',
			description: 'Kind',
			variants: {
				image: {},
				video: {
					volume: {
						type: 'number',
						default: 1,
						step: 0.1,
						description: 'Volume',
						hiddenFromList: false,
					},
				},
			},
		},
	},
});

const Note = Interactive.create({Component: ClipInner, schema: {}});

const Swap: React.FC = () => {
	const Layer = useCurrentFrame() < 100 ? Clip : Note;
	return <Layer name="Swapped" label="Swapped" />;
};

export const Layers: React.FC = () => (
	<>
${content}
	</>
);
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

const inspectorField = (studio: FrameLocator, name: string) =>
	studio.getByRole('button', {name, exact: true}).last();

const inspectedLayer = (studio: FrameLocator, name: string) =>
	studio
		.getByRole('group', {name: 'Inspector source location', exact: true})
		.getByRole('group', {name, exact: true});

const seek = async (page: Page, studio: FrameLocator, frame: number) => {
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill(String(frame));
	await studio.locator('input:focus').press('Enter');
	await expect(studio.locator('input:focus')).toHaveCount(0);
};

const openLayers = async (page: Page, source: string, frame: number) => {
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
			'/project/src/Layers.tsx': source,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, 'Last')).toBeVisible();
	await seek(page, studio, frame);
	return studio;
};

const setSharedVolume = async (studio: FrameLocator, volume: number) => {
	await inspectorField(studio, 'Volume').click();
	await studio.locator('input:focus').fill(String(volume));
	await studio.locator('input:focus').press('Enter');
};

test('edits reach the selected one of several rendered instances', async ({
	page,
}) => {
	const getSource = (clipProps: string[], soloLayer: string) =>
		makeSource(`		{React.createElement(Sequence, {name: 'Without source', layout: 'none', children: null})}
		{[0, 1].map((index) => (
			<Sequence key={index} name="Backdrop" from={index * 20} durationInFrames={20} layout="none">
				{null}
			</Sequence>
		))}
		<Track name="Reel">
			{[0, 1].map((index) => (
				<Clip
					key={index}
					name="Clip"
					from={index * 60}
					${clipProps.join('\n\t\t\t\t\t')}
				/>
			))}
		</Track>
		<Swap />
${soloLayer}
		<Solid name="Last" width={100} height={100} color="red" style={{rotate: '20deg', opacity: 0.5}} />`);
	const getClipProps = (duration: number, volume: number | null) => [
		`durationInFrames={${duration}}`,
		"kind={index === 0 ? 'image' : 'video'}",
		"label={index === 0 ? 'Clip 1' : 'Clip 2'}",
		...(volume === null ? [] : [`volume={${volume}}`]),
	];
	const getSolo = (duration: number, volume: number) =>
		`		<Clip name="Solo" from={60} durationInFrames={${duration}} volume={${volume}} label="Solo" />`;
	const source = getSource(getClipProps(40, 0.5), getSolo(40, 0.8));
	const studio = await openLayers(page, source, 70);

	await test.step('shortcut and reset on the second instance', async () => {
		await clip(studio, 'Clip').last().click();
		await expect(inspectorField(studio, 'Volume')).toBeVisible();
		await page.keyboard.press('v');
		await page.keyboard.press('Backspace');
		await expect
			.poll(() => readSource(page))
			.toBe(getSource(getClipProps(40, null), getSolo(40, 0.8)));
		await expect(studio.getByText('Clip 2: 1', {exact: true})).toBeVisible();
	});

	await test.step('inspector for several layers', async () => {
		await clip(studio, 'Clip').last().click();
		await clip(studio, 'Solo').click({modifiers: ['ControlOrMeta']});
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		await setSharedVolume(studio, 0.3);
		await expect
			.poll(() => readSource(page))
			.toBe(getSource(getClipProps(40, 0.3), getSolo(40, 0.3)));
		await expect(studio.getByText('Clip 2: 0.3', {exact: true})).toBeVisible();
		await expect(studio.getByText('Solo: 0.3', {exact: true})).toBeVisible();
	});

	await test.step('trimming several layers', async () => {
		// The first instance could only grow by 20 frames.
		const last = clip(studio, 'Last');
		// The handle is only shown once Studio knows where the layer is in the
		// code again after the previous edit.
		const handle = clip(studio, 'Solo').getByRole('separator', {
			name: 'Drag to change duration',
			exact: true,
		});
		type Box = Awaited<ReturnType<typeof handle.boundingBox>>;
		const measured: {composition: Box; edge: Box} = {
			composition: null,
			edge: null,
		};
		await expect(async () => {
			measured.composition = await last.boundingBox();
			measured.edge = await handle.boundingBox();
			expect(measured.composition).not.toBeNull();
			expect(measured.edge).not.toBeNull();
		}).toPass();
		const {composition, edge} = measured;
		if (!composition || !edge) throw new Error('Expected the trim handle');
		const pixelsPerFrame = composition.width / compositionDuration;
		const x = edge.x + edge.width / 2;
		const y = edge.y + edge.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + pixelsPerFrame * 33, y, {steps: 5});
		await page.mouse.up();
		await expect
			.poll(() => readSource(page))
			.toBe(getSource(getClipProps(73, 0.3), getSolo(73, 0.3)));
		await expect
			.poll(async () => {
				const boxes = await Promise.all([
					clip(studio, 'Clip').last().boundingBox(),
					clip(studio, 'Solo').boundingBox(),
				]);
				return boxes.map((box) =>
					box === null ? null : Math.round(box.width / pixelsPerFrame),
				);
			})
			.toEqual([73, 73]);
	});

	await test.step('another component at the same place in the code is another layer', async () => {
		await clip(studio, 'Swapped').click();
		await clip(studio, 'Solo').click({modifiers: ['ControlOrMeta']});
		await expect(inspectorField(studio, 'Volume')).toHaveText('Mixed');
		await seek(page, studio, 110);
		const bothComponents = studio.getByText('3 sequences selected', {
			exact: true,
		});
		// A click does nothing until Studio knows where the new component is.
		await expect(async () => {
			if ((await bothComponents.count()) === 0) {
				await clip(studio, 'Swapped').click({modifiers: ['ControlOrMeta']});
			}

			await expect(bothComponents).toBeVisible({timeout: 500});
		}).toPass();
		await expect(
			studio.getByText('Sequence controls unavailable', {exact: true}),
		).toBeVisible();

		for (const name of ['Swapped', 'Solo']) {
			await clip(studio, name).click({modifiers: ['ControlOrMeta']});
		}

		await expect(
			studio.getByText('Sequence inspector unavailable', {exact: true}),
		).toBeVisible();
		await page.keyboard.press('r');
		await expect(
			studio.getByText('Render Layers in the browser', {exact: true}),
		).toBeVisible();
		await page.keyboard.press('Escape');
	});

	await test.step('resets after an effect was added to the selected layer', async () => {
		await clip(studio, 'Last').click();
		await studio.getByRole('button', {name: 'Add effect', exact: true}).click();
		await studio.getByPlaceholder('Search effects...').fill('brightness');
		await studio
			.getByRole('button', {name: 'Add brightness() effect', exact: true})
			.click();
		const expectLast = (style: string) =>
			expect
				.poll(() => readSource(page))
				.toBe(
					`import {brightness} from '@remotion/effects/brightness';
${getSource(getClipProps(73, 0.3), getSolo(73, 0.3)).replace(
	/\t\t<Solid name="Last".*/,
	`		<Solid
			name="Last"
			width={100}
			height={100}
			color="red"${style}
			effects={[brightness({
				amount: 0.25
			})]}
		/>`,
)}`,
				);
		await expectLast("\n\t\t\tstyle={{rotate: '20deg', opacity: 0.5}}");
		await page.keyboard.press('r');
		await page.keyboard.press('Backspace');
		await expectLast('\n\t\t\tstyle={{\n\t\t\t\topacity: 0.5\n\t\t\t}}');
		await page.keyboard.press('t');
		await page.keyboard.press('Backspace');
		await expectLast('');
	});
});

test('the selection stays on its layers when edits move them in the code', async ({
	page,
}) => {
	const getLayer = (name: string, volume: number | null) =>
		`		<Clip name="${name}" durationInFrames={100}${volume === null ? '' : ` volume={${volume}}`} label="${name}" />`;
	const layers = {
		First: getLayer('First', 0.1),
		Second: getLayer('Second', 0.2),
		Third: getLayer('Third', 0.3),
		Fourth: getLayer('Fourth', 0.4),
		Last: getLayer('Last', 0.5),
	};
	const getSource = () => makeSource(Object.values(layers).join('\n'));
	const studio = await openLayers(page, getSource(), 40);
	const undo = () => page.keyboard.press('ControlOrMeta+z');
	const expectSource = () =>
		expect.poll(() => readSource(page)).toBe(getSource());
	const expectVolume = (name: string, volume: number) =>
		expect(studio.getByText(`${name}: ${volume}`, {exact: true})).toBeVisible();

	await test.step('several edits above two selected layers are undone', async () => {
		for (const name of ['First', 'Second', 'Third']) {
			await clip(studio, name).click();
			await page.keyboard.press('Backspace');
			await expect(clip(studio, name)).toHaveCount(0);
		}

		await expect
			.poll(() => readSource(page))
			.toBe(makeSource([layers.Fourth, layers.Last].join('\n')));

		await clip(studio, 'Fourth').click();
		await clip(studio, 'Last').click({modifiers: ['ControlOrMeta']});
		// The preview applies at least two of these edits together, because they
		// arrive while it is still compiling.
		await undo();
		await undo();
		await undo();
		await expectSource();
		await expectVolume('First', 0.1);
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		await setSharedVolume(studio, 0.6);
		layers.Fourth = getLayer('Fourth', 0.6);
		layers.Last = getLayer('Last', 0.6);
		await expectSource();
		await expectVolume('Fourth', 0.6);
		await expectVolume('Last', 0.6);
	});

	await test.step('a range starts at the layer that was clicked before the edits', async () => {
		await clip(studio, 'Third').click({modifiers: ['Shift']});
		await expect(
			studio.getByText('3 sequences selected', {exact: true}),
		).toBeVisible();
		await setSharedVolume(studio, 0.7);
		layers.Third = getLayer('Third', 0.7);
		layers.Fourth = getLayer('Fourth', 0.7);
		layers.Last = getLayer('Last', 0.7);
		await expectSource();
		await expectVolume('Third', 0.7);
	});

	await test.step('one of two selected layers is removed', async () => {
		await clip(studio, 'Second').click();
		await page.keyboard.press('ControlOrMeta+d');
		await expect(inspectedLayer(studio, 'Second-copy')).toBeVisible();
		await clip(studio, 'Last').click({modifiers: ['ControlOrMeta']});
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		await undo();
		await expect(inspectedLayer(studio, 'Last')).toBeVisible();
		await page.keyboard.press('v');
		await page.keyboard.press('Backspace');
		layers.Last = getLayer('Last', null);
		await expectSource();
		await expectVolume('Last', 1);
	});

	await test.step('a selected property moves with its layer', async () => {
		await clip(studio, 'Second').click();
		await page.keyboard.press('ControlOrMeta+d');
		await expect(inspectedLayer(studio, 'Second-copy')).toBeVisible();
		await clip(studio, 'Third').click();
		await page.keyboard.press('v');
		await undo();
		await expect(clip(studio, 'Second-copy')).toHaveCount(0);
		await page.keyboard.press('Backspace');
		layers.Third = getLayer('Third', null);
		await expectSource();
		await expectVolume('Third', 1);
	});

	await test.step('a selected layer is wrapped by its own edit', async () => {
		await clip(studio, 'Fourth').click();
		await page.keyboard.press('ControlOrMeta+Shift+d');
		await expect(clip(studio, 'Fourth')).toHaveCount(3);
		await expect(inspectorField(studio, 'Volume')).toHaveText('0.7');
		await page.keyboard.press('v');
		await page.keyboard.press('Backspace');
		layers.Fourth = `		<Track name="Fourth">
			<Clip name="Fourth" durationInFrames={40} label="Fourth" />
			<Clip
				name="Fourth"
				from={40}
				durationInFrames={60}
				trimBefore={40}
				volume={0.7}
				label="Fourth"
			/>
		</Track>`;
		await expectSource();
		await expect(inspectorField(studio, 'Volume')).toHaveText('1.0');
	});
});

test('speed and loop edits treat several layers like a single one', async ({
	page,
}) => {
	const gif =
		'data:image/gif;base64,R0lGODlhAQABAPAAAP8AAAAAACH5BAAKAAAALAAAAAABAAEAAAICRAEAIfkEAAoAAAAsAAAAAAEAAQAAAgJMAQA7';
	const source = `import React from 'react';
import {AnimatedImage, interpolate, Sequence, Solid, useCurrentFrame} from 'remotion';

const Clock: React.FC = () => <div id="clock">{useCurrentFrame()}</div>;

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Sequence name="First" from={10} playbackRate={2} style={{opacity: interpolate(frame, [10, 50], [0, 1])}}>
				<Clock />
			</Sequence>
			<Sequence name="Outer" from={20} playbackRate={2} style={{opacity: interpolate(frame, [20, 60], [0, 1])}}>
				<Sequence name="Inner" from={10} playbackRate={2} style={{opacity: interpolate(frame, [25, 45], [0, 1])}}>
					<div id="inner" />
					<Sequence name="Leaf" style={{opacity: interpolate(frame, [25, 45], [0, 1])}}>
						<div id="leaf" />
					</Sequence>
				</Sequence>
			</Sequence>
			<AnimatedImage name="Without end" src="${gif}" from={50} width={10} height={10} />
			<AnimatedImage name="With end" src="${gif}" durationInFrames={40} width={10} height={10} />
			<AnimatedImage name="Looping" loop src="${gif}" width={10} height={10} />
			<Solid name="Last" width={100} height={100} color="red" />
		</>
	);
};
`;
	const studio = await openLayers(page, source, 40);
	const getKeyframes = async () =>
		[
			...(await readSource(page)).matchAll(
				/interpolate\(\s*frame,\s*\[([^\]]+)\]/g,
			),
		].map((match) => match[1]);
	const undo = async () => {
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readSource(page)).toBe(source);
	};

	const expectTimelineKeyframes = (frames: number[]) =>
		expect
			.poll(() =>
				studio
					.getByRole('button', {name: /^Select keyframe at frame/})
					.evaluateAll((buttons) =>
						buttons.map((button) =>
							Number(button.getAttribute('aria-label')?.match(/[\d.]+$/)?.[0]),
						),
					),
			)
			.toEqual(frames);
	const expand = studio.getByRole('button', {
		name: 'Expand track properties',
		exact: true,
	});
	for (const name of ['First', 'Outer', 'Inner', 'Leaf']) {
		await expect(clip(studio, name)).toBeVisible();
		await expand.first().click();
	}

	const initialKeyframes = [10, 50, 20, 60, 25, 45, 25, 45];
	await expectTimelineKeyframes(initialKeyframes);

	const clock = studio.locator('#clock');
	await expect(clock).toHaveText('60');
	await clock.evaluate(() => {
		const samples: string[] = [];
		let last = '';
		(window as typeof window & {__speedSamples: string[]}).__speedSamples =
			samples;
		const sample = () => {
			const layers = ['#clock', '#inner', '#leaf'].map(
				(id) => document.querySelector(id)?.parentElement,
			);
			if (layers.every(Boolean)) {
				const value = [
					layers[0]!.textContent,
					...layers.map((layer) => getComputedStyle(layer!).opacity),
				].join(' ');
				if (last !== value) samples.push(value);
				last = value;
			}
		};

		sample();
		new MutationObserver(sample).observe(document.body, {
			attributes: true,
			attributeFilter: ['style'],
			characterData: true,
			childList: true,
			subtree: true,
		});
	});
	const expectSamples = async (samples: string[]) => {
		await expect
			.poll(() =>
				clock.evaluate(() => [
					...(window as typeof window & {__speedSamples: string[]})
						.__speedSamples,
				]),
			)
			.toEqual(samples);
		await clock.evaluate(() => {
			(
				window as typeof window & {__speedSamples: string[]}
			).__speedSamples.length = 0;
		});
	};

	await expectSamples(['60 0.75 0.75 0.75']);
	await test.step('a new speed retimes the keyframes of all layers', async () => {
		await clip(studio, 'First').click();
		for (const name of ['Outer', 'Inner']) {
			await clip(studio, name).click({modifiers: ['ControlOrMeta']});
		}

		await studio
			.getByRole('button', {name: 'Playback rate', exact: true})
			.first()
			.click();
		await studio.locator('input:focus').fill('1');
		await studio.locator('input:focus').press('Enter');
		await expect
			.poll(getKeyframes)
			.toEqual(['10, 90', '20, 100', '30, 110', '30, 110']);
		await expectTimelineKeyframes([10, 90, 20, 100, 30, 110, 30, 110]);
		await undo();
		await expectTimelineKeyframes(initialKeyframes);
		await expect(clock).toHaveText('60');
		await expectSamples(['30 0.375 0.125 0.125', '60 0.75 0.75 0.75']);
	});

	await test.step('deleting the speed retimes the layer and its children', async () => {
		await clip(studio, 'Outer').click();
		await studio.getByText('Playback rate', {exact: true}).click();
		await page.keyboard.press('Backspace');
		await expect
			.poll(getKeyframes)
			.toEqual(['10, 50', '20, 100', '30, 70', '30, 70']);
		await expectTimelineKeyframes([10, 50, 20, 100, 30, 70, 30, 70]);
		await undo();
		await expectTimelineKeyframes(initialKeyframes);
		await expectSamples(['60 0.75 0.25 0.25', '60 0.75 0.75 0.75']);
	});

	await test.step('a new speed or a reset in the menu retimes a single layer and its children', async () => {
		await clip(studio, 'Outer').click();
		for (const action of ['type', 'reset']) {
			if (action === 'type') {
				await studio
					.getByRole('button', {name: 'Playback rate', exact: true})
					.first()
					.click();
				await studio.locator('input:focus').fill('1');
				await studio.locator('input:focus').press('Enter');
			} else {
				await studio
					.getByText('Playback rate', {exact: true})
					.click({button: 'right'});
				await studio.getByRole('button', {name: 'Reset', exact: true}).click();
			}

			await expect
				.poll(getKeyframes)
				.toEqual(['10, 50', '20, 100', '30, 70', '30, 70']);
			await expectTimelineKeyframes([10, 50, 20, 100, 30, 70, 30, 70]);
			await undo();
			await expectTimelineKeyframes(initialKeyframes);
			await expectSamples(['60 0.75 0.25 0.25', '60 0.75 0.75 0.75']);
		}
	});

	await test.step('looping writes the duration where it is missing', async () => {
		await clip(studio, 'Without end').click();
		for (const name of ['With end', 'Looping']) {
			await clip(studio, name).click({modifiers: ['ControlOrMeta']});
		}

		await studio
			.getByRole('button', {
				name: 'Set a value for all selected sequences',
				exact: true,
			})
			.first()
			.click();
		await studio.getByLabel('loop', {exact: true}).click();
		await expect
			.poll(async () =>
				[
					...(await readSource(page)).matchAll(/<AnimatedImage[\s\S]*?\/>/g),
				].map(([image]) => [
					/\bloop\b/.test(image),
					image.match(/durationInFrames=\{(\d+)\}/)?.[1] ?? null,
				]),
			)
			.toEqual([
				[true, '150'],
				[true, '40'],
				[true, null],
			]);
		await clip(studio, 'Last').click();
		await undo();
	});
});

test('pasted timing props follow the rules of the inspector', async ({
	context,
	page,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const gif =
		'data:image/gif;base64,R0lGODlhAQABAPAAAP8AAAAAACH5BAAKAAAALAAAAAABAAEAAAICRAEAIfkEAAoAAAAsAAAAAAEAAQAAAgJMAQA7';
	const source = `import React from 'react';
import {AnimatedImage, interpolate, Sequence, Series, Track, useCurrentFrame} from 'remotion';

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Sequence name="Outer" from={20} playbackRate={2} style={{opacity: interpolate(frame, [20, 60], [0, 1])}}>
				<Sequence name="Inner" from={10} playbackRate={2} style={{opacity: interpolate(frame, [25, 45], [0, 1])}}>
					<div id="inner" />
				</Sequence>
			</Sequence>
			<Track name="Row">
				<AnimatedImage name="Before" src="${gif}" durationInFrames={20} width={10} height={10} />
				<Sequence name="After" from={30} durationInFrames={30}>After</Sequence>
			</Track>
			<AnimatedImage name="Without end" src="${gif}" from={50} width={10} height={10} />
			<AnimatedImage name="Looping" loop src="${gif}" width={10} height={10} />
			<Series name="Long" durationInFrames={70}>
				<Series.Sequence durationInFrames={70}>Long</Series.Sequence>
			</Series>
			<Sequence name="Last" playbackRate={1}>Last</Sequence>
		</>
	);
};
`;
	const studio = await openLayers(page, source, 40);
	const copyProp = async (name: string, prop: string, key: string) => {
		await studio
			.getByRole('region', {name: 'Timeline', exact: true})
			.getByText(name, {exact: true})
			.first()
			.click();
		await studio
			.locator('div:not([aria-label="Timeline"] *)')
			.getByText(prop, {exact: true})
			.last()
			.click();
		await page.keyboard.press('ControlOrMeta+c');
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toContain(`"key":"${key}"`);
	};

	const paste = async (...names: string[]) => {
		for (const [index, name] of names.entries()) {
			await clip(studio, name).click({
				modifiers: index === 0 ? [] : ['ControlOrMeta'],
			});
		}

		await page.keyboard.press('ControlOrMeta+v');
	};

	const readImage = async (name: string) =>
		(await readSource(page))
			.match(/<AnimatedImage[^>]*>/g)
			?.find((image) => image.includes(`name="${name}"`));

	const undo = async () => {
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readSource(page)).toBe(source);
	};

	await test.step('a speed retimes the keyframes of a layer and its selected child', async () => {
		await copyProp('Last', 'Playback rate', 'playbackRate');
		const inner = studio.locator('#inner');
		await inner.evaluate((element) => {
			const samples: string[] = [];
			(window as typeof window & {__samples: string[]}).__samples = samples;
			const sample = () => {
				const layer = document.querySelector('#inner')?.parentElement;
				const outer = layer?.parentElement;
				if (!layer || !outer) return;
				const value = `${getComputedStyle(outer).opacity} ${getComputedStyle(layer).opacity}`;
				if (samples.at(-1) !== value) samples.push(value);
			};

			sample();
			new MutationObserver(sample).observe(element.ownerDocument.body, {
				attributes: true,
				attributeFilter: ['style'],
				childList: true,
				subtree: true,
			});
		});
		await paste('Outer', 'Inner');
		await expect
			.poll(async () =>
				[
					...(await readSource(page)).matchAll(
						/playbackRate|interpolate\(\s*frame,\s*\[([^\]]+)\]/g,
					),
				].map((match) => match[1] ?? match[0]),
			)
			.toEqual(['20, 100', '30, 110', 'playbackRate']);
		expect(
			await inner.evaluate(
				() => (window as typeof window & {__samples: string[]}).__samples,
			),
		).toEqual(['0.5 0.75', '0.25 0.125']);
		await undo();
	});

	await test.step('a duration ends at the next item of the track', async () => {
		await copyProp('Long', 'Duration', 'durationInFrames');
		await paste('Before');
		await expect
			.poll(() => readImage('Before'))
			.toContain('durationInFrames={30}');
		await undo();
	});

	await test.step('a loop needs space and gets a duration', async () => {
		await copyProp('Looping', 'Loop', 'loop');
		await paste('Before');
		await expect(
			studio.getByText(
				'Looping this clip would overlap another item on this track.',
			),
		).toBeVisible();
		expect(await readSource(page)).toBe(source);
		await paste('Without end');
		await expect
			.poll(() => readImage('Without end'))
			.toMatch(/\bloop\b[^>]*durationInFrames=\{150\}/);
		await undo();
	});
});

// Undos pressed with no gap between them rarely hit the race.
for (const gap of [10, 20]) {
	test(`two undos ${gap} ms apart keep the selected layers editable`, async ({
		page,
	}) => {
		const getSource = (names: string[]) =>
			makeSource(
				names
					.map(
						(name) =>
							`		<Solid name="${name}" durationInFrames={60} width={200} height={200} color="red" />`,
					)
					.join('\n'),
			);
		const allLayers = ['First', 'Second', 'Third', 'Last'];
		const studio = await openLayers(page, getSource(allLayers), 20);
		const select = (name: string) =>
			expect(async () => {
				await clip(studio, name).click();
				await expect(inspectedLayer(studio, name)).toBeVisible({timeout: 500});
			}).toPass();

		for (const name of ['First', 'Second']) {
			await select(name);
			await page.keyboard.press('Delete');
			await expect(clip(studio, name)).toHaveCount(0);
		}

		await expect
			.poll(() => readSource(page))
			.toBe(getSource(['Third', 'Last']));
		await select('Third');
		await clip(studio, 'Last').click({modifiers: ['ControlOrMeta']});
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
		await page.keyboard.press('ControlOrMeta+z');
		await page.waitForTimeout(gap);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(() => readSource(page)).toBe(getSource(allLayers));
		await expect(clip(studio, 'First')).toBeVisible();

		await inspectorField(studio, 'Width').click();
		await studio.locator('input:focus').fill('300');
		await studio.locator('input:focus').press('Enter');
		await expect
			.poll(async () =>
				[
					...(await readSource(page)).matchAll(
						/name="(\w+)"\s+durationInFrames=\{60\}\s+width=\{(\d+)\}/g,
					),
				].map(([, name, width]) => `${name} ${width}`),
			)
			.toEqual(['First 200', 'Second 200', 'Third 300', 'Last 300']);
	});
}

test('the clipboard content of a layer prop, and what a paste onto a selection does', async ({
	context,
	page,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const styles: Record<string, string[]> = {
		Moved: ["translate: '10px 20px'"],
		Fade: ['opacity: interpolate(frame, [10, 40], [0, 1])'],
		Half: ['opacity: 0.5'],
		Computed: ['opacity: Math.abs(Math.sin(frame))'],
		First: [],
		Last: [],
	};
	const getSource = () => `import React from 'react';
import {Interactive, interpolate, useCurrentFrame} from 'remotion';

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
${Object.entries(styles)
	.map(([name, style]) =>
		style.length === 0
			? `			<Interactive.Div name="${name}">${name}</Interactive.Div>`
			: `			<Interactive.Div
				name="${name}"
				style={{
					${style.join(',\n\t\t\t\t\t')}
				}}
			>${name}</Interactive.Div>`,
	)
	.join('\n')}
		</>
	);
};
`;
	const studio = await openLayers(page, getSource(), 25);
	const canvas = studio.locator('.remotion-studio-composition-container');
	const press = (key: 'c' | 'v' | 'z') =>
		page.keyboard.press(`ControlOrMeta+${key}`);
	const expectSource = () =>
		expect.poll(() => readSource(page)).toBe(getSource());
	const expectText = (text: string) =>
		expect(studio.getByText(text, {exact: true})).toBeVisible();
	const inspectorRow = (label: string) =>
		studio
			.getByText(label, {exact: true})
			.and(studio.locator(':not([aria-label="Timeline"] *)'))
			.last();
	const pickProp = async (layer: string, prop: string) => {
		await clip(studio, layer).click();
		await inspectorRow(prop).click();
	};

	const expectCopied = async (
		key: string,
		fieldType: string,
		param: string,
	) => {
		await press('c');
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toBe(
				`{"type":"sequence-prop","version":1,"remotionClipboard":"sequence-prop","key":"${key}","fieldType":"${fieldType}","param":${param}}`,
			);
	};

	await test.step('a value is pasted onto two layers in one edit, and shown before it is saved', async () => {
		await pickProp('Moved', 'Offset');
		await expectCopied(
			'style.translate',
			'translate',
			'{"type":"static","value":"10px 20px"}',
		);
		await expectText('Copied property value');
		await clip(studio, 'First').click();
		await clip(studio, 'Last').click({modifiers: ['ControlOrMeta']});
		await studio.locator('body').evaluate(() => {
			const studioWindow = window as typeof window & {
				remotion_browserStudio: BrowserStudioOperations;
				__releaseSave: () => void;
			};
			const operations = studioWindow.remotion_browserStudio;
			const {withHistoryId} = operations;
			const gate = new Promise<void>((resolve) => {
				studioWindow.__releaseSave = resolve;
			});
			operations.withHistoryId = (id) => {
				const scoped = withHistoryId(id);
				const {saveSequenceProps} = scoped;
				scoped.saveSequenceProps = (request) =>
					gate.then(() => saveSequenceProps(request));
				return scoped;
			};
		});
		await press('v');
		const translate = (name: string) =>
			canvas
				.getByText(name, {exact: true})
				.evaluate((node) => getComputedStyle(node).translate);
		await expect.poll(() => translate('First')).toBe('10px 20px');
		await expect.poll(() => translate('Last')).toBe('10px 20px');
		await expectSource();
		await studio.locator('body').evaluate(() => {
			(window as unknown as {__releaseSave: () => void}).__releaseSave();
		});
		styles.First = styles.Moved;
		styles.Last = styles.Moved;
		await expectSource();
		await press('z');
		styles.First = [];
		styles.Last = [];
		await expectSource();
	});

	await test.step('the two layers stay selected, and a keyframed value keeps its frames', async () => {
		await page.evaluate(() =>
			navigator.clipboard.writeText(
				'{"type":"sequence-prop","version":1,"remotionClipboard":"sequence-prop","key":"style.opacity","fieldType":"number","param":{"type":"keyframed","interpolationFunction":"interpolate","keyframes":[{"frame":10,"value":0},{"frame":40,"value":1}],"easing":[{"type":"linear"}],"clamping":{"left":"extend","right":"extend"}}}',
			),
		);
		await press('v');
		styles.First = styles.Fade;
		styles.Last = styles.Fade;
		await expectSource();
		await expect(canvas.getByText('First', {exact: true})).toHaveCSS(
			'opacity',
			'0.5',
		);
		await press('z');
		styles.First = [];
		styles.Last = [];
		await expectSource();
		await pickProp('Fade', 'Opacity');
		await expectCopied(
			'style.opacity',
			'number',
			'{"type":"keyframed","interpolationFunction":"interpolate","keyframes":[{"frame":10,"value":0},{"frame":40,"value":1}],"easing":[{"type":"linear"}],"clamping":{"left":"extend","right":"extend"}}',
		);
		await pickProp('Last', 'Opacity');
		await press('v');
		styles.Last = styles.Fade;
		await expectSource();
	});

	await test.step('a value replaces the keyframes of the same prop', async () => {
		await pickProp('Half', 'Opacity');
		await expectCopied(
			'style.opacity',
			'number',
			'{"type":"static","value":0.5}',
		);
		await pickProp('Last', 'Opacity');
		await press('v');
		styles.Last = styles.Half;
		await expectSource();
		await press('z');
		styles.Last = styles.Fade;
		await expectSource();
	});

	await test.step('a prop that cannot be copied or pasted onto says why', async () => {
		await pickProp('First', 'Offset');
		await press('v');
		await expectText('Select the same property to paste this value');
		await inspectorRow('Opacity').click({modifiers: ['ControlOrMeta']});
		await press('c');
		await expectText('Select one property to copy its value');
		await pickProp('Computed', 'Opacity');
		await press('v');
		await expectText('Cannot paste onto a property that cannot be updated');
		await press('c');
		await expectText('Cannot copy property because its value cannot be copied');
		await clip(studio, 'First').click();
		for (const [from, to, text] of [
			[
				'"value":0.5',
				'"value":"red"',
				'The copied value is not compatible with this property',
			],
			[
				'"version":1',
				'"version":2',
				'Cannot paste property copied from a different Remotion Studio version',
			],
		]) {
			await page.evaluate(
				(content) => navigator.clipboard.writeText(content),
				'{"type":"sequence-prop","version":1,"remotionClipboard":"sequence-prop","key":"style.opacity","fieldType":"number","param":{"type":"static","value":0.5}}'.replace(
					from,
					to,
				),
			);
			await press('v');
			await expectText(text);
		}

		await expectSource();
	});
});
