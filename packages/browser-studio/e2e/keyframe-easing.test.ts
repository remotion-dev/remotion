import {expect, test, type Page} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;

// In its own file, so that an edit of the layers does not replace the component.
const levelSource = `import React from 'react';
import {Interactive} from 'remotion';

const LevelInner: React.FC<{
	label: string;
	level?: number;
	size?: number;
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
	},
});
`;

type Keyframes = [frame: number, value: number][];
type Interpolation = {
	keyframes: Keyframes;
	// Written as they appear in the options, such as `easing: [Easing.linear]`.
	options: string[];
};

// The options start on their own line, indented by `depth` tabs.
const formatInterpolation = (
	{keyframes, options}: Interpolation,
	depth: number,
) => {
	const call = `interpolate(frame, [${keyframes.map(([frame]) => frame).join(', ')}], [${keyframes.map(([, value]) => value).join(', ')}]`;
	if (options.length === 0) {
		return `${call})`;
	}

	const indent = '\t'.repeat(depth);
	return `${call}, {\n${options.map((option) => `${indent}\t${option.replaceAll('\n', `\n${indent}\t`)}`).join(',\n')}\n${indent}})`;
};

const spring = (lines: string[]) =>
	`Easing.spring({\n${lines.map((line) => `\t${line}`).join(',\n')}\n})`;

const openTimeline = async ({
	page,
	getSource,
	firstLayer,
	playhead,
	files,
}: {
	page: Page;
	getSource: () => string;
	// Spans the whole composition.
	firstLayer: string;
	playhead: number;
	files: Record<string, string>;
}) => {
	await page.addInitScript(
		(fixtureFiles) => {
			(
				window as typeof window & {
					__browserStudioFixtureFiles: Record<string, string>;
				}
			).__browserStudioFixtureFiles = fixtureFiles;
		},
		{
			'/project/src/Root.tsx': `import {Composition} from 'remotion';
import {Layers} from './Layers';

export const RemotionRoot = () => (
	<Composition id="Layers" component={Layers} durationInFrames={${compositionDuration}} fps={30} width={1280} height={720} />
);
`,
			...files,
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
	const seek = async (frame: number) => {
		await page.keyboard.press('g');
		await studio.locator('input:focus').fill(String(frame));
		await studio.locator('input:focus').press('Enter');
		await expect(studio.locator('input:focus')).toHaveCount(0);
	};

	await seek(playhead);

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
		const box = await clip.boundingBox();
		if (!box) throw new Error(`Expected the layer ${firstLayer}`);
		const pixelsPerFrame = box.width / compositionDuration;
		const rows = new Map<number, string[]>();
		for (const {isKeyframe, selected, x, y} of items.sort(
			(a, b) =>
				a.y - b.y ||
				Number(b.isKeyframe) - Number(a.isKeyframe) ||
				a.x[0] - b.x[0],
		)) {
			if (!isKeyframe && !selected) continue;
			const frames = x.map((position) =>
				Math.round((position - box.x) / pixelsPerFrame),
			);
			rows.set(y, [
				...(rows.get(y) ?? []),
				`${frames.join('-')}${selected ? '*' : ''}`,
			]);
		}

		return [...rows.values()].map((row) => row.join(' '));
	};

	return {
		// The red channel of a black layer with brightness() is the amount.
		expectBrightness: (amount: number) =>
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
				.toBe(Math.round(amount * 255)),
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
		// Texts of the preview start with the label of their layer, such as "Moved: ".
		expectText: (text: string) =>
			expect
				.poll(() =>
					studio
						.getByText(new RegExp(`^${text.slice(0, text.indexOf(':') + 1)}`))
						.allTextContents(),
				)
				.toContain(text),
		line: (from: number, to: number) =>
			timeline.getByRole('button', {
				name: `Select easing from frame ${from} to ${to}`,
				exact: true,
			}),
		// Number fields of the inspector are named after their label and value.
		typeNumber: async (label: string, value: number) => {
			await studio
				.getByRole('button', {name: new RegExp(`^${label}: `)})
				.click();
			await studio.locator('input:focus').fill(String(value));
			await studio.locator('input:focus').press('Enter');
			await expect(studio.locator('input:focus')).toHaveCount(0);
		},
		seek,
		studio,
		timeline,
	};
};

test('the easing of a prop is edited with presets, the curve, spring, hold, settings and Delete', async ({
	page,
}) => {
	const initialLevel: Interpolation = {
		keyframes: [
			[20, 0],
			[60, 40],
			[100, 80],
		],
		options: [],
	};
	let level = initialLevel;
	const size: Interpolation = {
		keyframes: [
			[20, 0],
			[100, 80],
		],
		options: [],
	};
	const {
		expectRows,
		expectSource,
		expectText,
		line,
		seek,
		studio,
		timeline,
		typeNumber,
	} = await openTimeline({
		page,
		files: {'/project/src/Level.tsx': levelSource},
		getSource: () => `import React from 'react';
import {interpolate, useCurrentFrame${level.options.length > 0 ? ', Easing' : ''}} from 'remotion';
import {Level} from './Level';

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Level
			name="Moved"
			label="Moved"
			level={${formatInterpolation(level, 3)}}
			size={${formatInterpolation(size, 3)}}
		/>
	);
};
`,
		firstLayer: 'Moved',
		playhead: 40,
	});
	const rowValue = timeline.getByRole('button', {name: 'Level', exact: true});

	await timeline.getByRole('button', {name: 'Expand track properties'}).click();
	await expectRows(['20 60 100', '20 100']);
	await expectText('Moved: 20, 20');

	await test.step('a preset from the menu of a line that is not selected', async () => {
		await line(20, 60).click({button: 'right'});
		await studio.getByText('Ease in', {exact: true}).click();
		level = {
			...level,
			options: ['easing: [Easing.bezier(0.42, 0, 1, 1), Easing.linear]'],
		};
		await expectSource();
		await expectText('Moved: 13, 20');
		await expect(rowValue).toHaveText('12.61');
		// The menu selects the line.
		await expectRows(['20 60 100 20-60*', '20 100']);
	});

	await test.step('a handle of the curve follows the pointer and stops at the edges', async () => {
		const handle = studio.getByLabel('Bézier control point 1', {exact: true});
		const curve = await studio
			.getByLabel('Bézier curve editor', {exact: true})
			.boundingBox();
		const start = await handle.boundingBox();
		if (!curve || !start) throw new Error('Expected the curve editor');
		// The plot is 536 of 560 units wide and starts at 12. Y goes from 3 to -2.
		const toPoint = (x: number, y: number) => ({
			x: curve.x + ((12 + x * 536) / 560) * curve.width,
			y: curve.y + ((3 - y) / 5) * curve.height,
		});
		// The distance of the handle from the point, in pixels.
		const expectHandleAt = ({x, y}: {x: number; y: number}) =>
			expect
				.poll(async () => {
					const box = await handle.boundingBox();
					if (!box) throw new Error('Expected the handle');
					return Math.hypot(
						box.x + box.width / 2 - x,
						box.y + box.height / 2 - y,
					);
				})
				.toBeLessThan(0.5);

		await page.mouse.move(
			start.x + start.width / 2,
			start.y + start.height / 2,
		);
		await page.mouse.down();
		const inside = toPoint(0.5, 2);
		await page.mouse.move(inside.x, inside.y, {steps: 4});
		await expectHandleAt(inside);
		await expectText('Moved: 47, 20');
		await expectSource();
		const outside = toPoint(1.2, -2.5);
		await page.mouse.move(outside.x, outside.y, {steps: 4});
		await expectHandleAt(toPoint(1, -2));
		await expectText('Moved: -27, 20');
		await page.mouse.up();
		level = {
			...level,
			options: ['easing: [Easing.bezier(1, -2, 1, 1), Easing.linear]'],
		};
		await expectSource();
		await expectText('Moved: -27, 20');
		await expect(rowValue).toHaveText('-26.79');
		await expectRows(['20 60 100 20-60*', '20 100']);

		// Released on a whole pixel, the point is written with 4 decimals.
		const second = await studio
			.getByLabel('Bézier control point 2', {exact: true})
			.boundingBox();
		if (!second) throw new Error('Expected the second handle');
		await page.mouse.move(
			second.x + second.width / 2,
			second.y + second.height / 2,
		);
		await page.mouse.down();
		const release = toPoint(0.3, 0.7);
		release.x = Math.round(release.x);
		release.y = Math.round(release.y);
		await page.mouse.move(release.x, release.y, {steps: 4});
		await page.mouse.up();
		const round = (value: number) => Math.round(value * 10_000) / 10_000;
		const x2 = round((((release.x - curve.x) / curve.width) * 560 - 12) / 536);
		const y2 = round(3 - ((release.y - curve.y) / curve.height) * 5);
		expect([x2, y2]).not.toEqual([0.3, 0.7]);
		level = {
			...level,
			options: [`easing: [Easing.bezier(1, -2, ${x2}, ${y2}), Easing.linear]`],
		};
		await expectSource();
		await expectText('Moved: -29, 20');
		await expect(rowValue).toHaveText('-29.24');

		await studio.getByRole('button', {name: 'X1: 1', exact: true}).click();
		await studio.locator('input:focus').fill('0.2');
		await studio.locator('input:focus').press('Escape');
		await expect(
			studio.getByRole('button', {name: 'X1: 1', exact: true}),
		).toBeVisible();
		await expectText('Moved: -29, 20');

		await typeNumber('X2', 0.5);
		level = {
			...level,
			options: [`easing: [Easing.bezier(1, -2, 0.5, ${y2}), Easing.linear]`],
		};
		await expectSource();
		await expectText('Moved: -29, 20');
		await expect(rowValue).toHaveText('-29.08');
		await expectRows(['20 60 100 20-60*', '20 100']);
	});

	let springLevel = level;
	await test.step('spring and hold', async () => {
		await studio.getByRole('button', {name: 'Spring', exact: true}).click();
		level = {
			...level,
			options: [
				`easing: [${spring([
					'damping: 10',
					'mass: 1',
					'stiffness: 100',
					'allowTail: true',
					'durationRestThreshold: 0.02',
					'overshootClamping: false',
				])}, Easing.linear]`,
			],
		};
		await expectSource();
		await expectText('Moved: 46, 20');
		springLevel = level;
		await studio.getByRole('button', {name: 'Hold', exact: true}).click();
		level = {...level, options: ['easing: [Easing.step1, Easing.linear]']};
		await expectSource();
		await expectText('Moved: 0, 20');
		await expect(rowValue).toHaveText('0');
		await expectRows(['20 60 100 20-60*', '20 100']);
	});

	await test.step('extrapolation, posterize and output', async () => {
		await seek(120);
		await expectText('Moved: 100, 100');

		await studio
			.getByRole('button', {name: 'Posterize: 0', exact: true})
			.click();
		await studio.locator('input:focus').blur();
		await studio
			.getByRole('button', {name: 'Posterize: 0', exact: true})
			.click();
		await studio.locator('input:focus').fill('5');
		await studio.locator('input:focus').press('Escape');
		await expect(
			studio.getByRole('button', {name: 'Posterize: 0', exact: true}),
		).toBeVisible();
		await studio.getByRole('button', {name: 'Extrapolate left'}).click();
		await studio.getByRole('button', {name: 'Extend', exact: true}).click();
		await studio.getByRole('button', {name: 'Output'}).click();
		await studio.getByRole('button', {name: 'Linear', exact: true}).click();
		const holdLevel = level;
		await studio.getByRole('button', {name: 'Undo', exact: true}).click();
		level = springLevel;
		await expectSource();
		await studio.getByRole('button', {name: 'Redo', exact: true}).click();
		level = holdLevel;
		await expectSource();

		await studio.getByRole('button', {name: 'Extrapolate right'}).click();
		await studio.getByText('Clamp', {exact: true}).click();
		level = {
			...level,
			options: [
				...level.options,
				"extrapolateLeft: 'extend'",
				"extrapolateRight: 'clamp'",
			],
		};
		await expectSource();
		await expectText('Moved: 80, 100');
		await typeNumber('Posterize', 3);
		level = {...level, options: [...level.options, 'posterize: 3']};
		await expectSource();
		await studio.getByRole('button', {name: 'Output'}).click();
		await studio.getByText('Perceptual scale', {exact: true}).click();
		level = {
			...level,
			options: [...level.options, "output: 'perceptual-scale'"],
		};
		await expectSource();
		await expectText('Moved: 80, 100');
		await expectRows(['20 60 100 20-60*', '20 100']);
	});

	await test.step('Delete makes the selected easing linear', async () => {
		await page.keyboard.press('Delete');
		// Without an easing that is not linear, the option is removed.
		level = {...level, options: level.options.slice(1)};
		await expectSource();
		await expectRows(['20 60 100 20-60*', '20 100']);
		await seek(40);
		// Linear again, with the perceptual scale.
		await expectText('Moved: 28, 20');
	});
});

test('a preset for several easings at once, and the easing of an effect param', async ({
	page,
}) => {
	const keyframes = (to: number): Keyframes => [
		[20, 0],
		[100, to],
	];
	let amount: Interpolation = {keyframes: keyframes(0.8), options: []};
	let parent: Interpolation = {keyframes: keyframes(1), options: []};
	let child: Interpolation = {keyframes: keyframes(80), options: []};
	let twins: Interpolation = {keyframes: keyframes(80), options: []};
	const {
		expectBrightness,
		expectRows,
		expectSource,
		expectText,
		line,
		studio,
		timeline,
	} = await openTimeline({
		page,
		files: {'/project/src/Level.tsx': levelSource},
		getSource: () => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {interpolate, Sequence, Solid, useCurrentFrame${[amount, parent, child, twins].some(({options}) => options.length > 0) ? ', Easing' : ''}} from 'remotion';
import {Level} from './Level';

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
					amount: ${formatInterpolation(amount, 5)}
				})]}
			/>
			<Sequence
				name="Parent"
				style={{
					opacity: ${formatInterpolation(parent, 5)}
				}}
			>
				<Level
					name="Child"
					label="Child"
					level={${formatInterpolation(child, 5)}}
				/>
			</Sequence>
			{[0, 1].map((index) => (
				<Level
					key={index}
					name="Twin"
					label={\`Twin \${index}\`}
					level={${formatInterpolation(twins, 5)}}
				/>
			))}
		</>
	);
};
`,
		firstLayer: 'Effects',
		playhead: 60,
	});

	for (const name of [
		'Expand track properties',
		'Expand Effects section',
		'Expand brightness() section',
		'Expand track properties',
		'Expand track properties',
		'Expand track properties',
	]) {
		await timeline.getByRole('button', {name, exact: true}).first().click();
	}

	// Both twins come from one line of code and share one row.
	await expectRows(['20 100', '20 100', '20 100', '20 100']);
	await expectBrightness(0.4);
	await expectText('Child: 40, 0');
	await expectText('Twin 0: 40, 0');
	await expectText('Twin 1: 40, 0');

	await test.step('the menu of a selected line applies a preset to every selected easing', async () => {
		const lines = line(20, 100);
		await lines.nth(0).click();
		for (const index of [1, 2, 3]) {
			await lines.nth(index).click({modifiers: ['ControlOrMeta']});
		}

		await expectRows([
			'20 100 20-100*',
			'20 100 20-100*',
			'20 100 20-100*',
			'20 100 20-100*',
		]);
		await lines.nth(2).click({button: 'right'});
		await studio.getByText('Ease out', {exact: true}).click();
		const easeOut = ['easing: [Easing.bezier(0, 0, 0.58, 1)]'];
		amount = {...amount, options: easeOut};
		parent = {...parent, options: easeOut};
		child = {...child, options: easeOut};
		twins = {...twins, options: easeOut};
		await expectSource();
		// Halfway, ease out is at 0.6846.
		await expectBrightness(0.8 * 0.6846);
		await expectText('Child: 55, 0');
		await expectText('Twin 0: 55, 0');
		await expectText('Twin 1: 55, 0');
		await expectRows([
			'20 100 20-100*',
			'20 100 20-100*',
			'20 100 20-100*',
			'20 100 20-100*',
		]);
	});

	await test.step('a preset and a setting in the inspector for the easing of an effect param', async () => {
		await line(20, 100).first().click();
		await expectRows(['20 100 20-100*', '20 100', '20 100', '20 100']);
		// The icons of the presets show their curves.
		await expect
			.poll(() =>
				studio
					.getByRole('button', {name: 'Apply Ease in easing', exact: true})
					.locator('path')
					.evaluate((path: SVGPathElement) => {
						const start = path.getPointAtLength(0);
						const end = path.getPointAtLength(path.getTotalLength());
						const middle = path.getPointAtLength(path.getTotalLength() / 2);
						const diagonal =
							start.y +
							((middle.x - start.x) / (end.x - start.x)) * (end.y - start.y);
						// SVG coordinates grow downward, so a curve that starts slowly is below the diagonal.
						return middle.y - diagonal > 1;
					}),
			)
			.toBe(true);
		await studio
			.getByRole('button', {name: 'Apply Ease in-out easing', exact: true})
			.click();
		amount = {
			...amount,
			options: ['easing: [Easing.bezier(0.42, 0, 0.58, 1)]'],
		};
		await expectSource();
		await expectBrightness(0.4);
		await expectRows(['20 100 20-100*', '20 100', '20 100', '20 100']);

		await studio.getByRole('button', {name: 'Extrapolate left'}).click();
		await studio.getByText('Clamp', {exact: true}).click();
		amount = {
			...amount,
			options: [
				...amount.options,
				"extrapolateLeft: 'clamp'",
				"extrapolateRight: 'extend'",
			],
		};
		await expectSource();
		await expectBrightness(0.4);
		await expectRows(['20 100 20-100*', '20 100', '20 100', '20 100']);
	});
});

const meterSource = `import React from 'react';
import {Interactive} from 'remotion';

const amount = (defaultValue: number) =>
	({type: 'number', default: defaultValue, description: 'Amount', hiddenFromList: false}) as const;

export const Meter = Interactive.create({
	Component: ({amount = 0}: {mode?: 'fixed' | 'automatic'; amount?: number}) => (
		<div>Meter: {amount}</div>
	),
	schema: {
		mode: {
			type: 'enum',
			default: 'fixed',
			description: 'Mode',
			variants: {
				fixed: {amount: amount(5)},
				automatic: {amount: amount(10)},
			},
		},
	},
});
`;

test('the value at a keyframe is typed in the row and in the inspector, for a layer and an effect', async ({
	page,
}) => {
	let level: Keyframes = [
		[20, 0],
		[60, 40],
		[100, 80],
	];
	let amount: Keyframes = [
		[20, 0],
		[100, 0.8],
	];
	let meter: Interpolation | null = null;
	const format = (keyframes: Keyframes) =>
		formatInterpolation({keyframes, options: []}, 0);
	const {
		expectBrightness,
		expectRows,
		expectSource,
		expectText,
		seek,
		studio,
		timeline,
	} = await openTimeline({
		page,
		files: {
			'/project/src/Level.tsx': levelSource,
			'/project/src/Meter.tsx': meterSource,
		},
		getSource: () => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {interpolate, Solid, useCurrentFrame} from 'remotion';
import {Level} from './Level';
import {Meter} from './Meter';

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
					amount: ${format(amount)}
				})]}
			/>
			<Level
				name="Moved"
				label="Moved"
				level={${format(level)}}
			/>
			${
				meter === null
					? '<Meter name="Meter" mode="automatic" />'
					: `<Meter
				name="Meter"
				mode="automatic"
				amount={${formatInterpolation(meter, 4)}}
			/>`
			}
		</>
	);
};
`,
		firstLayer: 'Effects',
		playhead: 40,
	});
	// Rows and the inspector name a number field after its prop.
	const rowField = (name: string) =>
		timeline.getByRole('button', {name, exact: true});
	const inInspector = (selector: string) =>
		studio.locator(`${selector}:not([aria-label="Timeline"] *)`);
	const inspectorField = (name: string) =>
		inInspector(`button[aria-label="${name}"]`);
	const type = async (field: ReturnType<typeof rowField>, value: number) => {
		await field.click();
		await studio.locator('input:focus').fill(String(value));
		await studio.locator('input:focus').press('Enter');
		await expect(studio.locator('input:focus')).toHaveCount(0);
	};

	for (const name of [
		'Expand track properties',
		'Expand Effects section',
		'Expand brightness() section',
		'Expand track properties',
	]) {
		await timeline.getByRole('button', {name, exact: true}).first().click();
	}

	await expectRows(['20 100', '20 60 100']);
	await expectBrightness(0.2);
	await expectText('Moved: 20, 0');

	await test.step('a value in the row of a layer adds a keyframe at the playhead, then replaces one', async () => {
		await type(rowField('Level'), 30);
		level = [
			[20, 0],
			[40, 30],
			[60, 40],
			[100, 80],
		];
		await expectSource();
		await expectText('Moved: 30, 0');
		await expectRows(['20 100', '20 40 60 100']);
		await seek(60);
		await type(rowField('Level'), 50);
		level = [
			[20, 0],
			[40, 30],
			[60, 50],
			[100, 80],
		];
		await expectSource();
		await expectText('Moved: 50, 0');
		await expect(rowField('Level')).toHaveText('50');
	});

	await test.step('a value in the row of an effect param adds a keyframe at the playhead', async () => {
		await type(rowField('Amount'), 0.5);
		amount = [
			[20, 0],
			[60, 0.5],
			[100, 0.8],
		];
		await expectSource();
		await expectBrightness(0.5);
		await expectRows(['20 60 100', '20 40 60 100']);
	});

	await test.step('the inspector of a selected keyframe changes its value', async () => {
		const keyframe = (frame: number) =>
			timeline.getByRole('button', {
				name: `Select keyframe at frame ${frame}`,
				exact: true,
			});
		await keyframe(100).last().click();
		await expectRows(['20 60 100', '20 40 60 100*']);
		await expect(inspectorField('Level')).toHaveText('80');
		await type(inspectorField('Level'), 90);
		level = [
			[20, 0],
			[40, 30],
			[60, 50],
			[100, 90],
		];
		await expectSource();
		await expect(inspectorField('Level')).toHaveText('90');
		await expectRows(['20 60 100', '20 40 60 100*']);

		await keyframe(60).first().click();
		await expectRows(['20 60* 100', '20 40 60 100']);
		await type(inspectorField('Amount'), 0.6);
		amount = [
			[20, 0],
			[60, 0.6],
			[100, 0.8],
		];
		await expectSource();
		await expectBrightness(0.6);
		await expectRows(['20 60* 100', '20 40 60 100']);
	});

	await test.step('a keyframe for a prop without a value takes the default of the selected variant', async () => {
		await timeline.getByText('Meter', {exact: true}).click();
		await inInspector('[role="group"][aria-label="Amount"]').click();
		await timeline
			.getByRole('button', {name: 'Add keyframe', exact: true})
			.last()
			.click();
		// 5 would be the default of the first variant.
		meter = {
			keyframes: [[60, 10]],
			options: ["extrapolateLeft: 'clamp'", "extrapolateRight: 'clamp'"],
		};
		await expectSource();
		await expectText('Meter: 10');
	});
});
