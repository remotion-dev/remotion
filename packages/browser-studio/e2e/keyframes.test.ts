import {expect, test, type Locator, type Page} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;

// In its own file, so that an edit of the layers does not replace the component.
const levelSource = `import React from 'react';
import {Interactive} from 'remotion';

const LevelInner: React.FC<{
	label: string;
	level?: number;
	size?: number;
	loud?: boolean;
	style?: React.CSSProperties;
}> = ({label, level = 0, size = 0, style}) => (
	<div style={style}>
		{label}: {Math.round(level)}, {Math.round(size)}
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
		size: {
			type: 'number',
			default: 0,
			description: 'Size',
			hiddenFromList: false,
		},
		loud: {type: 'boolean', default: false, description: 'Loud'},
	},
});
`;

type Keyframes = [frame: number, value: number][];

const formatValue = (value: Keyframes | number) =>
	typeof value === 'number'
		? String(value)
		: `interpolate(frame, [${value.map(([frame]) => frame).join(', ')}], [${value.map(([, output]) => output).join(', ')}])`;

const openTimeline = async ({
	page,
	getSource,
	firstLayer,
	playhead,
}: {
	page: Page;
	getSource: () => string;
	// Spans the whole composition.
	firstLayer: string;
	playhead: number;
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
	<Composition id="Layers" component={Layers} durationInFrames={${compositionDuration}} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Level.tsx': levelSource,
			'/project/src/Layers.tsx': getSource(),
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	const timeline = studio.getByRole('region', {name: 'Timeline', exact: true});
	const clip = timeline.locator(
		`[data-timeline-marquee-item][aria-label="${firstLayer}"]`,
	);
	await expect(clip).toBeVisible();
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill(String(playhead));
	await studio.locator('input:focus').press('Enter');
	await expect(studio.locator('input:focus')).toHaveCount(0);

	const getScale = async () => {
		const box = await clip.boundingBox();
		if (!box) throw new Error(`Expected the layer ${firstLayer}`);
		return {origin: box.x, pixelsPerFrame: box.width / compositionDuration};
	};

	// One text per row with keyframes, such as "20 60* 100". The frames are
	// measured, and a star marks what is selected. Easings are only listed
	// while they are selected, such as "20-60*".
	const readRows = async () => {
		const items = await timeline
			.getByRole('button', {name: /^Select (keyframe at|easing from) frame /})
			.evaluateAll((buttons) =>
				buttons.map((button) => {
					const {x, y, width, height} = button.getBoundingClientRect();
					const visual = button.firstElementChild;
					const isKeyframe = visual instanceof SVGElement;
					return {
						isKeyframe,
						x: isKeyframe ? [x + width / 2] : [x, x + width],
						y: Math.round(y + height / 2),
						selected: isKeyframe
							? visual.childElementCount === 2
							: visual !== null &&
								getComputedStyle(visual).outlineStyle !== 'none',
					};
				}),
			);
		const {origin, pixelsPerFrame} = await getScale();
		const rows = new Map<number, string[]>();
		for (const {isKeyframe, selected, x, y} of items.sort(
			(a, b) =>
				a.y - b.y ||
				Number(b.isKeyframe) - Number(a.isKeyframe) ||
				a.x[0] - b.x[0],
		)) {
			if (!isKeyframe && !selected) continue;
			const frames = x.map((position) =>
				Math.round((position - origin) / pixelsPerFrame),
			);
			rows.set(y, [
				...(rows.get(y) ?? []),
				`${frames.join('-')}${selected ? '*' : ''}`,
			]);
		}

		return [...rows.values()].map((row) => row.join(' '));
	};

	return {
		expectRows: (rows: string[]) => expect.poll(readRows).toEqual(rows),
		expectSource: () =>
			expect
				.poll(() =>
					page.evaluate(
						() =>
							(
								window as typeof window & {
									__browserStudioProject: {files: Record<string, string>};
								}
							).__browserStudioProject.files['/project/src/Layers.tsx'],
					),
				)
				.toBe(getSource()),
		expectText: (text: string) =>
			expect(studio.getByText(text, {exact: true})).toBeVisible(),
		keyframe: (frame: number) =>
			timeline.getByRole('button', {
				name: `Select keyframe at frame ${frame}`,
				exact: true,
			}),
		press: async (item: Locator) => {
			const {pixelsPerFrame} = await getScale();
			const box = await item.boundingBox();
			if (!box) throw new Error('Expected something to drag');
			const x = box.x + box.width / 2;
			const y = box.y + box.height / 2;
			await page.mouse.move(x, y);
			await page.mouse.down();
			return (frames: number) =>
				page.mouse.move(x + pixelsPerFrame * frames, y, {steps: 5});
		},
		studio,
		timeline,
		toggles: timeline.getByRole('button', {name: /^(Add|Remove) keyframe$/}),
	};
};

test('keyframes of a layer are added, dragged, deleted and visited', async ({
	page,
}) => {
	const initial = {
		level: [
			[20, 0],
			[60, 40],
			[100, 80],
		],
		size: [
			[20, 0],
			[100, 80],
		],
	} satisfies {level: Keyframes; size: Keyframes};
	let {level, size}: {level: Keyframes; size: Keyframes | number} = initial;
	const {
		expectRows,
		expectSource,
		expectText,
		keyframe,
		press,
		timeline,
		toggles,
	} = await openTimeline({
		page,
		getSource: () => `import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import {Level} from './Level';

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Level
			name="Moved"
			label="Moved"
			level={${formatValue(level)}}
			size={${formatValue(size)}}
		/>
	);
};
`,
		firstLayer: 'Moved',
		playhead: 40,
	});

	await timeline.getByRole('button', {name: 'Expand track properties'}).click();
	await expectRows(['20 60 100', '20 100']);
	await expectText('Moved: 20, 20');

	await test.step('the diamond adds a keyframe at the playhead and removes it', async () => {
		await toggles.first().click();
		level = [
			[20, 0],
			[40, 20],
			[60, 40],
			[100, 80],
		];
		await expectSource();
		await expectRows(['20 40* 60 100', '20 100']);
		await toggles.first().click();
		({level} = initial);
		await expectSource();
		await expectRows(['20 60 100', '20 100']);
	});

	await test.step('selected keyframes of two props are dragged in one edit', async () => {
		await keyframe(60).click();
		await keyframe(100)
			.last()
			.click({modifiers: ['ControlOrMeta']});
		await expectRows(['20 60* 100', '20 100*']);

		const dragBy = await press(keyframe(60));
		await dragBy(20);
		await expectRows(['20 80* 100', '20 120*']);
		await expectText('Moved: 13, 16');
		await expectSource();
		await page.keyboard.press('Escape');
		await expectRows(['20 60* 100', '20 100*']);
		await expectText('Moved: 20, 20');
		await page.mouse.up();
		await expectSource();

		const dragAgainBy = await press(keyframe(100).last());
		await dragAgainBy(20);
		await expectRows(['20 80* 100', '20 120*']);
		await page.mouse.up();
		level = [
			[20, 0],
			[80, 40],
			[100, 80],
		];
		size = [
			[20, 0],
			[120, 80],
		];
		await expectSource();
		await expectRows(['20 80* 100', '20 120*']);
		await expectText('Moved: 13, 16');
		await page.keyboard.press('ControlOrMeta+z');
		({level, size} = initial);
		await expectSource();
		await expectText('Moved: 20, 20');
	});

	await test.step('an easing line takes both of its keyframes along, up to the first frame', async () => {
		const getLine = (from: number, to: number) =>
			timeline.getByRole('button', {
				name: `Select easing from frame ${from} to ${to}`,
				exact: true,
			});
		const line = getLine(20, 60);
		await line.click();
		await expectRows(['20 60 100 20-60*', '20 100']);
		const dragBy = await press(line);
		await dragBy(10);
		await expectRows(['30 70 100 30-70*', '20 100']);
		await expectText('Moved: 10, 20');
		await page.keyboard.press('Escape');
		await expectRows(['20 60 100 20-60*', '20 100']);
		await expectText('Moved: 20, 20');
		await page.mouse.up();
		await expectSource();

		const dragAgainBy = await press(line);
		await dragAgainBy(-30);
		await expectRows(['0 40 100 0-40*', '20 100']);
		await page.mouse.up();
		level = [
			[0, 0],
			[40, 40],
			[100, 80],
		];
		await expectSource();
		await expectRows(['0 40 100 0-40*', '20 100']);
		await expectText('Moved: 40, 20');

		// This only works if the selection has followed the line to its new frames.
		const dragBackBy = await press(getLine(0, 40));
		await dragBackBy(20);
		await page.mouse.up();
		({level} = initial);
		await expectSource();
		await expectRows(['20 60 100 20-60*', '20 100']);
		await expectText('Moved: 20, 20');
	});

	await test.step('a keyframe replaces the one it is dropped on', async () => {
		await keyframe(60).click();
		const dragBy = await press(keyframe(60));
		await dragBy(40);
		await page.mouse.up();
		level = [
			[20, 0],
			[100, 40],
		];
		await expectSource();
		await expectRows(['20 100*', '20 100']);
		await expectText('Moved: 10, 20');
	});

	await test.step('a keyframe stops at the last frame, and the selection stays on the others', async () => {
		const dragBy = await press(keyframe(100).last());
		await dragBy(130);
		await expectRows(['20 100*', '20 199']);
		await expectText('Moved: 10, 9');
		await page.mouse.up();
		size = [
			[20, 0],
			[199, 80],
		];
		await expectSource();
		await expectRows(['20 100*', '20 199']);
		await page.keyboard.press('ControlOrMeta+z');
		({size} = initial);
		await expectSource();
		await expectRows(['20 100*', '20 100']);
	});

	await test.step('without its keyframes, a prop keeps the value at the playhead and is selected', async () => {
		await keyframe(20).last().click();
		await keyframe(100)
			.last()
			.click({modifiers: ['ControlOrMeta']});
		await expectRows(['20 100', '20* 100*']);
		await page.keyboard.press('Delete');
		size = 20;
		await expectSource();
		await expectRows(['20 100']);
		await expectText('Moved: 10, 20');
		// The diamond of a prop without keyframes is only shown while it is selected.
		await expect(toggles).toHaveCount(2);
	});

	await test.step('the arrows move the playhead to the keyframes', async () => {
		await timeline.getByRole('button', {name: 'Next keyframe'}).first().click();
		await expectText('Moved: 40, 20');
		const previous = timeline
			.getByRole('button', {name: 'Previous keyframe'})
			.first();
		await previous.click();
		await expectText('Moved: 0, 20');
		await expect(previous).toBeDisabled();
		await expectSource();
	});
});

test('the diamond of an element outside a component, rows that share a source, and pasted values', async ({
	context,
	page,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	let loud = '';
	let opacity: Keyframes = [
		[20, 0],
		[60, 1],
		[100, 0],
	];
	const {expectRows, expectSource, expectText, keyframe, studio, timeline} =
		await openTimeline({
			page,
			getSource: () => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {AbsoluteFill, interpolate, Sequence, Solid, Track, useCurrentFrame} from 'remotion';
import {Level} from './Level';

const outside = <Solid name="Outside" width={100} height={100} style={{opacity: 0.5}} effects={[brightness({amount: 0.2})]} />;

const Box: React.FC = () => {
	const frame = useCurrentFrame();
	return <AbsoluteFill
		name="Box"
		style={{
			opacity: ${formatValue(opacity)}
		}}
	/>;
};

export const Layers: React.FC = () => (
	<>
		{outside}
		<Track name="Top">
			<Sequence name="First">
				<Box />
			</Sequence>
		</Track>
		<Track name="Bottom">
			<Sequence name="Second">
				<Box />
			</Sequence>
		</Track>
		<Level name="Enabled" label="Enabled" loud />
		<Level name="Disabled" label="Disabled"${loud} />
	</>
);
`,
			firstLayer: 'Outside',
			playhead: 60,
		});

	await test.step('the diamond of an element outside a component is disabled and says why', async () => {
		await timeline.getByText('Outside', {exact: true}).click();
		const toggle = studio
			.locator('div')
			.filter({has: studio.getByRole('group', {name: 'Opacity', exact: true})})
			.filter({has: studio.getByRole('button', {name: 'Add keyframe'})})
			.last()
			.getByRole('button', {name: 'Add keyframe'});
		await expect(toggle).toBeDisabled();
		await toggle.hover();
		await expect(
			studio.getByText(
				'Keyframes need the element inside a component function',
				{exact: true},
			),
		).toBeVisible();
		await expectSource();
	});

	await test.step('the keyframe of two selected rows of the same line is removed once', async () => {
		for (let i = 0; i < 3; i++) {
			await timeline
				.getByRole('button', {name: 'Expand track properties'})
				.first()
				.click();
		}

		await expectRows(['20 60 100', '20 60 100']);
		const opacityRows = timeline.getByText('Opacity', {exact: true});
		await opacityRows.first().click();
		await opacityRows.last().click({modifiers: ['ControlOrMeta']});
		await timeline
			.getByRole('button', {name: 'Remove keyframe', exact: true})
			.first()
			.click();
		opacity = [
			[20, 0],
			[100, 0],
		];
		await expectSource();
		await expectRows(['20 100', '20 100']);
	});

	const inspectorRow = (label: string) =>
		studio.getByText(label, {exact: true}).last();
	const copy = async (text: string) => {
		await page.keyboard.press('ControlOrMeta+c');
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toContain(text);
	};

	await test.step('keyframes are not pasted onto an effect outside a component', async () => {
		await keyframe(20).first().click();
		await keyframe(100)
			.first()
			.click({modifiers: ['ControlOrMeta']});
		await copy('"keyframe"');
		await timeline.getByText('Outside', {exact: true}).click();
		await inspectorRow('Amount').click();
		await page.keyboard.press('ControlOrMeta+v');
		await expectText('Cannot paste onto a property that cannot be updated');
		await expectSource();
	});

	await test.step('a boolean prop is pasted onto another layer', async () => {
		await timeline.getByText('Enabled', {exact: true}).first().click();
		await inspectorRow('Loud').click();
		await copy('"loud"');
		await timeline.getByText('Disabled', {exact: true}).first().click();
		await page.keyboard.press('ControlOrMeta+v');
		loud = ' loud';
		await expectSource();
	});
});

test('keyframes of two effects and of a layer in a faster parent', async ({
	page,
}) => {
	let first: Keyframes | number = [
		[20, 0],
		[100, 0.8],
	];
	let second: Keyframes = [
		[20, 0],
		[100, 0.4],
	];
	let child: Keyframes | number = [
		[40, 0],
		[160, 120],
	];
	const {
		expectRows,
		expectSource,
		expectText,
		keyframe,
		press,
		studio,
		timeline,
		toggles,
	} = await openTimeline({
		page,
		getSource: () => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {interpolate, Sequence, Solid, useCurrentFrame} from 'remotion';
import {Level} from './Level';

const Scene: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Level
			name="Layer in a faster parent"
			label="Layer in a faster parent"
			level={${formatValue(child)}}
		/>
	);
};

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Solid
				name="Effects"
				width={100}
				height={100}
				color="black"
				effects={[brightness({
					amount: ${formatValue(first)}
				}), brightness({
					amount: ${formatValue(second)}
				})]}
			/>
			<Sequence name="Fast" from={10} playbackRate={2} layout="none">
				<Scene />
			</Sequence>
		</>
	);
};
`,
		firstLayer: 'Effects',
		playhead: 70,
	});
	const expectBrightness = (firstAmount: number, secondAmount: number) =>
		expect
			.poll(() =>
				studio
					.locator('.remotion-studio-composition-container canvas')
					.evaluate((canvas) => {
						const copy = document.createElement('canvas');
						const context = copy.getContext('2d');
						if (!context) throw new Error('Expected a 2D context');
						context.drawImage(canvas as HTMLCanvasElement, 0, 0);
						return context.getImageData(10, 10, 1, 1).data[0];
					}),
			)
			.toBe(Math.round(firstAmount * 255) + Math.round(secondAmount * 255));

	for (const name of [
		'Expand track properties',
		'Expand track properties',
		'Expand Effects section',
		'Expand brightness() section',
		'Expand brightness() section',
	]) {
		await timeline.getByRole('button', {name, exact: true}).first().click();
	}

	await expectRows(['20 100', '20 100', '30 90']);
	await expectBrightness(0.5, 0.25);
	await expectText('Layer in a faster parent: 80, 0');

	await test.step('the same param of two effects is dragged in one edit', async () => {
		await keyframe(100).first().click();
		await keyframe(100)
			.last()
			.click({modifiers: ['ControlOrMeta']});
		const dragBy = await press(keyframe(100).first());
		await dragBy(20);
		await expectRows(['20 120*', '20 120*', '30 90']);
		await expectBrightness(0.4, 0.2);
		await expectSource();
		await page.mouse.up();
		first = [
			[20, 0],
			[120, 0.8],
		];
		second = [
			[20, 0],
			[120, 0.4],
		];
		await expectSource();
		await expectRows(['20 120*', '20 120*', '30 90']);
		await expectBrightness(0.4, 0.2);
	});

	await test.step('the diamond adds a keyframe to both selected params', async () => {
		const params = timeline.getByText('Amount', {exact: true});
		await params.first().click();
		await params.last().click({modifiers: ['ControlOrMeta']});
		await toggles.first().click();
		first = [
			[20, 0],
			[70, 0.4],
			[120, 0.8],
		];
		second = [
			[20, 0],
			[70, 0.2],
			[120, 0.4],
		];
		await expectSource();
		await expectRows(['20 70* 120', '20 70* 120', '30 90']);
		await expectBrightness(0.4, 0.2);
	});

	await test.step('keyframes at the same frame of two effects are both deleted', async () => {
		await page.keyboard.press('Delete');
		first = [
			[20, 0],
			[120, 0.8],
		];
		second = [
			[20, 0],
			[120, 0.4],
		];
		await expectSource();
		await expectRows(['20 120', '20 120', '30 90']);
		await keyframe(20).first().click();
		await keyframe(120)
			.first()
			.click({modifiers: ['ControlOrMeta']});
		await page.keyboard.press('Delete');
		first = 0.4;
		await expectSource();
		await expectRows(['20 120', '30 90']);
		await expectBrightness(0.4, 0.2);
	});

	await test.step('a layer in a faster parent is edited in its own frames', async () => {
		const dragBy = await press(keyframe(30));
		await dragBy(10);
		await expectRows(['20 120', '40 90']);
		await expectText('Layer in a faster parent: 72, 0');
		await page.mouse.up();
		child = [
			[60, 0],
			[160, 120],
		];
		await expectSource();
		await expectRows(['20 120', '40 90']);
		await expectText('Layer in a faster parent: 72, 0');
		await toggles.last().click();
		child = [
			[60, 0],
			[120, 72],
			[160, 120],
		];
		await expectSource();
		await expectRows(['20 120', '40 70* 90']);
		await keyframe(40).click({modifiers: ['ControlOrMeta']});
		await keyframe(90).click({modifiers: ['ControlOrMeta']});
		await page.keyboard.press('Delete');
		child = 72;
		await expectSource();
		await expectRows(['20 120']);
		await expectText('Layer in a faster parent: 72, 0');
	});
});

test('props in a parent with a playbackRate callback use the parent clock', async ({
	context,
	page,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	let opacity: Keyframes = [
		[0, 0],
		[10, 0.5],
		[30, 1],
	];
	let amount: Keyframes = [
		[0, 0],
		[10, 0.25],
		[30, 0.5],
	];
	const {expectRows, expectSource, keyframe, studio, timeline, toggles} =
		await openTimeline({
			page,
			getSource: () => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {interpolate, Sequence, Solid, useCurrentFrame} from 'remotion';

const Child: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Solid
			name="Shade"
			width={400}
			height={400}
			color="gray"
			style={{
				opacity: ${formatValue(opacity)}
			}}
			effects={[brightness({
				amount: ${formatValue(amount)}
			})]}
		/>
	);
};

export const Layers: React.FC = () => (
	<Sequence name="Ramp" playbackRate={(f) => (f < 20 ? 1 : 2)}>
		<Child />
	</Sequence>
);
`,
			firstLayer: 'Ramp',
			playhead: 35,
		});

	for (const name of [
		'Expand track properties',
		'Expand Effects section',
		'Expand brightness() section',
	]) {
		await timeline.getByRole('button', {name, exact: true}).first().click();
	}

	// The child's frame 30 plays at frame 25 of the composition.
	await expectRows(['0 10 25', '0 10 25']);

	// Frame 35 of the composition is the child's frame 50.
	await toggles.last().click();
	amount = [
		[0, 0],
		[10, 0.25],
		[30, 0.5],
		[50, 0.75],
	];
	await expectSource();
	await expectRows(['0 10 25', '0 10 25 35*']);

	await page.keyboard.press('Delete');
	amount = [
		[0, 0],
		[10, 0.25],
		[30, 0.5],
	];
	await expectSource();

	// Frame 22 of the composition is the child's frame 24.
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill('22');
	await studio.locator('input:focus').press('Enter');
	const easing = timeline
		.getByRole('button', {
			name: 'Select easing from frame 10 to 25',
			exact: true,
		})
		.last();
	await easing.click();
	await expectRows(['0 10 25', '0 10 25 10-25*']);
	await studio.getByRole('button', {name: /^Add keyframe at /}).click();
	await expectRows(['0 10 25', '0 10 22* 25']);
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as typeof window & {
							__browserStudioProject: {files: Record<string, string>};
						}
					).__browserStudioProject.files['/project/src/Layers.tsx'],
			),
		)
		.toContain('interpolate(frame, [0, 10, 24, 30]');
	await page.keyboard.press('Delete');
	await expectSource();

	// Frame 32 of the composition is the child's frame 44.
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill('32');
	await studio.locator('input:focus').press('Enter');
	await keyframe(0).first().click();
	await keyframe(10)
		.first()
		.click({modifiers: ['ControlOrMeta']});
	await page.keyboard.press('ControlOrMeta+c');
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toContain('"keyframe"');
	await page.keyboard.press('ControlOrMeta+v');
	opacity = [
		[0, 0],
		[10, 0.5],
		[30, 1],
		[44, 0],
		[64, 0.5],
	];
	await expectSource();
	await expectRows(['0* 10* 25 32 42', '0 10 25']);

	// The inspector of the selected easing goes to the keyframe of the row.
	await easing.click();
	await expectRows(['0 10 25 32 42', '0 10 25 10-25*']);
	await studio
		.getByRole('button', {name: 'Next animation item', exact: true})
		.click();
	await expectRows(['0 10 25 32 42', '0 10 25*']);
	await page.keyboard.press('Delete');
	amount = [
		[0, 0],
		[10, 0.25],
	];
	await expectSource();
	await expectRows(['0 10 25 32 42', '0 10']);
});

test('undoing keyframes pasted into a component that did not read the frame restores the preview', async ({
	context,
	page,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const source = `import {Interactive, interpolate, useCurrentFrame} from 'remotion';

const Still: React.FC = () => (
	<Interactive.Div name="Still" style={{opacity: 0.9}}>
		Box
	</Interactive.Div>
);

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Interactive.Div name="Source" style={{opacity: interpolate(frame, [10, 50], [0.2, 0.3])}}>
				Text
			</Interactive.Div>
			<Still />
		</>
	);
};
`;
	const {expectRows, keyframe, studio, timeline} = await openTimeline({
		page,
		getSource: () => source,
		firstLayer: 'Source',
		playhead: 10,
	});
	const readSource = () =>
		page.evaluate(
			() =>
				(
					window as typeof window & {
						__browserStudioProject: {files: Record<string, string>};
					}
				).__browserStudioProject.files['/project/src/Layers.tsx'],
		);
	const boxOpacity = () =>
		studio
			.getByText('Box', {exact: true})
			// The inspector shows the text as well.
			.and(studio.locator('div'))
			.evaluate((element) => getComputedStyle(element).opacity);

	await expect.poll(boxOpacity).toBe('0.9');
	await timeline
		.locator('[data-remotion-sequence-reorder-row]')
		.filter({hasText: /^Source/})
		.getByRole('button', {name: 'Expand track properties'})
		.click();
	await keyframe(10).click();
	await page.keyboard.press('ControlOrMeta+c');
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toContain('"keyframe"');
	await timeline
		.locator('[data-timeline-marquee-item][aria-label="Still"]')
		.click();
	await page.keyboard.press('ControlOrMeta+v');
	await expect
		.poll(readSource)
		.toContain(
			'const Still: React.FC = () => {\n\tconst frame = useCurrentFrame();',
		);
	await expect.poll(boxOpacity).toBe('0.2');

	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(readSource).toBe(source);
	await expect.poll(boxOpacity).toBe('0.9');
	// Only the keyframes of Source are left.
	await expectRows(['10 50']);
});

test('undoing a keyframe added to a component that did not read the frame restores the prop', async ({
	page,
}) => {
	const source = `import {Interactive} from 'remotion';

const Still: React.FC = () => (
	<Interactive.Div name="Still" style={{opacity: 0.9}}>
		Box
	</Interactive.Div>
);

export const Layers: React.FC = () => <Still />;
`;
	const {expectRows, expectSource, studio, timeline} = await openTimeline({
		page,
		getSource: () => source,
		firstLayer: 'Still',
		playhead: 10,
	});
	const readSource = () =>
		page.evaluate(
			() =>
				(
					window as typeof window & {
						__browserStudioProject: {files: Record<string, string>};
					}
				).__browserStudioProject.files['/project/src/Layers.tsx'],
		);
	const opacityToggle = (name: 'Add keyframe' | 'Remove keyframe') =>
		studio
			.locator('div')
			.filter({has: studio.getByRole('group', {name: 'Opacity', exact: true})})
			.filter({has: studio.getByRole('button', {name})})
			.last()
			.getByRole('button', {name});

	await timeline
		.locator('[data-timeline-marquee-item][aria-label="Still"]')
		.click();
	await opacityToggle('Add keyframe').click();
	await expect
		.poll(readSource)
		.toContain(
			'const Still: React.FC = () => {\n\tconst frame = useCurrentFrame();',
		);
	await expect(opacityToggle('Remove keyframe')).toBeVisible();
	await expectRows(['10']);

	await page.keyboard.press('ControlOrMeta+z');
	await expectSource();
	await expect(opacityToggle('Remove keyframe')).toHaveCount(0);
	await expectRows([]);
});
