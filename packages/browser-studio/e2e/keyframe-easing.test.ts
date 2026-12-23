import {expect, test, type Locator, type Page} from '@playwright/test';
import type {BrowserStudioOperations} from '@remotion/studio-shared';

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

	await test.step('an agent reads which easing is selected through WebMCP', async () => {
		const selection = await studio.locator('body').evaluate(() =>
			(
				window as typeof window & {
					__webMcpTools: Map<
						string,
						{execute: (input: Record<string, unknown>) => Promise<unknown>}
					>;
				}
			).__webMcpTools
				.get('get_selection')
				?.execute({}),
		);
		expect(selection).toMatchObject({
			currentSelection: expect.stringContaining(
				'Property "level", easing from frame 20 to 60',
			),
			selectedItems: [
				{type: 'easing', fieldKey: 'level', effectIndex: null, segmentIndex: 0},
			],
		});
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

test('keyframes and easings are copied and pasted', async ({context, page}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const easeIn = 'Easing.bezier(0.42, 0, 1, 1)';
	const snappy = spring([
		'damping: 10',
		'mass: 1',
		'stiffness: 100',
		'overshootClamping: false',
	]);
	const amount: Interpolation = {
		keyframes: [
			[20, 0],
			[100, 0.4],
		],
		options: [`easing: [${snappy}]`],
	};
	const linearScale: Interpolation = {
		keyframes: [
			[20, 1],
			[100, 2],
		],
		options: [],
	};
	const opacity: Interpolation = {
		keyframes: [
			[20, 0],
			[60, 0.5],
			[100, 1],
		],
		options: [`easing: [Easing.linear, ${easeIn}]`],
	};
	let amounts = [amount];
	let scale = linearScale;
	let target: Interpolation | null = null;
	const {
		expectBrightness,
		expectRows,
		expectSource,
		line,
		seek,
		studio,
		timeline,
	} = await openTimeline({
		page,
		files: {},
		getSource: () => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {Easing, Interactive, interpolate, Sequence, Solid, useCurrentFrame} from 'remotion';

const Scene: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Interactive.Div
			name="Target"
			title={String(frame)}${
				target === null
					? ''
					: `
			style={{
				opacity: ${formatInterpolation(target, 4)}
			}}`
			}
		>
			Target
		</Interactive.Div>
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
				effects={[${amounts
					.map(
						(item) => `brightness({
					amount: ${formatInterpolation(item, 5)}
				})`,
					)
					.join(', ')}]}
			/>
			<Interactive.Div
				name="Source"
				style={{
					scale: ${formatInterpolation(scale, 5)},
					opacity: ${formatInterpolation(opacity, 5)},
					rotate: \`\${frame}deg\`
				}}
			>
				Source
			</Interactive.Div>
			<Sequence name="Fast" from={10} playbackRate={2} layout="none">
				<Scene />
			</Sequence>
		</>
	);
};
`,
		firstLayer: 'Effects',
		playhead: 120,
	});
	const body = studio.locator('body');
	const press = (key: 'c' | 'd' | 'v' | 'x' | 'z') =>
		page.keyboard.press(`ControlOrMeta+${key}`);
	const clip = (name: string) =>
		timeline.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);
	const keyframe = (frame: number) =>
		timeline.getByRole('button', {
			name: `Select keyframe at frame ${frame}`,
			exact: true,
		});
	const pick = async (...items: Locator[]) => {
		for (const [index, item] of items.entries()) {
			await item.click({modifiers: index === 0 ? [] : ['ControlOrMeta']});
		}
	};

	const expand = (name: string) =>
		timeline
			.getByRole('button', {name: `Expand ${name}`, exact: true})
			.first()
			.click();
	const write = (content: Record<string, string>) =>
		page.evaluate(
			(texts) =>
				navigator.clipboard.write([
					new ClipboardItem(
						Object.fromEntries(
							Object.entries(texts).map(([type, text]) => [
								type,
								new Blob([text], {type}),
							]),
						),
					),
				]),
			content,
		);
	const expectClipboard = (text: string) =>
		expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toBe(text);
	const expectTargetOpacity = (value: number) =>
		expect
			.poll(() =>
				studio
					.locator('.remotion-studio-composition-container')
					.getByText('Target', {exact: true})
					.evaluate((node) => Number(getComputedStyle(node).opacity)),
			)
			.toBeCloseTo(value, 2);

	await body.evaluate((element) => {
		const studioWindow = window as typeof window & {__notices: string[]};
		studioWindow.__notices = [];
		new MutationObserver((records) => {
			for (const node of records.flatMap(({addedNodes}) => [...addedNodes])) {
				const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
				while (texts.nextNode()) {
					const text = texts.currentNode.nodeValue ?? '';
					if (
						/^(Cannot|Copied|Could not|Select|The copied|This layer) /.test(
							text,
						)
					) {
						studioWindow.__notices.push(text);
					}
				}
			}
		}).observe(element, {childList: true, subtree: true});
	});
	// Everything that Studio said since the last check.
	const expectNotices = async (notices: string[]) => {
		await expect
			.poll(() =>
				body.evaluate(
					() => (window as unknown as {__notices: string[]}).__notices,
				),
			)
			.toEqual(notices);
		await body.evaluate(() => {
			(window as unknown as {__notices: string[]}).__notices = [];
		});
	};

	// New edits are only written after releaseSaves().
	const holdSaves = () =>
		body.evaluate(() => {
			const studioWindow = window as typeof window & {
				remotion_browserStudio: BrowserStudioOperations;
				__releaseSaves: () => void;
			};
			const operations = studioWindow.remotion_browserStudio;
			const {withHistoryId} = operations;
			const gate = new Promise<void>((resolve) => {
				studioWindow.__releaseSaves = () => {
					operations.withHistoryId = withHistoryId;
					resolve();
				};
			});
			operations.withHistoryId = (id) => {
				const scoped = withHistoryId(id);
				if (!scoped.effects || !scoped.keyframes) {
					throw new Error('Expected operations for effects and keyframes');
				}

				const {duplicateEffects} = scoped.effects;
				const {addKeyframes, batchUpdateKeyframeSettings} = scoped.keyframes;
				scoped.effects.duplicateEffects = (request) =>
					gate.then(() => duplicateEffects(request));
				scoped.keyframes.addKeyframes = (request) =>
					gate.then(() => addKeyframes(request));
				scoped.keyframes.batchUpdateKeyframeSettings = (request) =>
					gate.then(() => batchUpdateKeyframeSettings(request));
				return scoped;
			};
		});
	const releaseSaves = () =>
		body.evaluate(() => {
			(window as unknown as {__releaseSaves: () => void}).__releaseSaves();
		});

	const easeInJson = '{"type":"bezier","x1":0.42,"y1":0,"x2":1,"y2":1}';
	const springJson =
		'{"type":"spring","allowTail":null,"damping":10,"durationRestThreshold":null,"mass":1,"overshootClamping":false,"stiffness":100}';
	const keyframePayload = `{"type":"keyframe","version":1,"remotionClipboard":"keyframe","fieldType":"number","field":{"type":"sequence","fieldKey":"style.opacity"},"keyframes":[{"frameOffset":0,"value":0.5},{"frameOffset":40,"value":1}],"easing":[${easeInJson}]}`;
	const easingPayload = `{"type":"easing","version":1,"remotionClipboard":"easing","easing":${easeInJson}}`;
	const springPayload = `{"type":"easing","version":1,"remotionClipboard":"easing","easing":${springJson}}`;
	// As if the text was copied together with an effect that was cut.
	const cutEffect = `<span data-remotion-effects-clipboard="${encodeURIComponent(
		JSON.stringify({
			envelopeVersion: 1,
			payload: {
				type: 'effects-additive',
				version: 3,
				remotionClipboard: 'effects',
				effects: [
					{
						callee: 'brightness',
						importPath: '@remotion/effects/brightness',
						params: {},
					},
				],
			},
			sourceIdentity: null,
			originalEffectIndices: [],
		}),
	)}">1 Remotion effect</span>`;
	// The keyframes of the effect param, the scale and the opacity.
	const rows = ['20 100', '20 100', '20 60 100'];

	await expand('track properties');
	await expand('Effects section');
	await expand('brightness() section');
	await expand('track properties');
	await expectRows(rows);

	await test.step('keyframes that are not one range of one prop are not copied', async () => {
		await write({'text/plain': 'nothing'});
		await pick(keyframe(60), line(20, 60));
		await press('c');
		await pick(keyframe(20).nth(2), keyframe(100).nth(2));
		await press('c');
		await pick(keyframe(20).first(), keyframe(20).nth(2));
		await press('c');
		await expectNotices(
			Array(3).fill(
				'Select a continuous keyframe range from one property to copy',
			),
		);
		await expectClipboard('nothing');
	});

	await test.step('keyframes are pasted onto a layer in a faster parent, twice before the first paste is saved', async () => {
		await pick(keyframe(60), line(60, 100), keyframe(100).nth(2));
		await press('c');
		await expectClipboard(keyframePayload);
		await press('x');
		await expectRows(['20 100', '20 100', '20 60* 100* 60-100*']);
		await clip('Target').click();
		await holdSaves();
		await press('v');
		await expand('track properties');
		await expectRows([...rows, '120 160']);
		await seek(140);
		await expectTargetOpacity(0.5 + 0.5 * 0.3154);
		await press('v');
		await expectRows([...rows, '120 140 180']);
		await expectTargetOpacity(0.5);
		await expectSource();
		await releaseSaves();
		const clamp = ["extrapolateLeft: 'clamp'", "extrapolateRight: 'clamp'"];
		// Frame 140 of the composition is frame 260 of the target.
		target = {
			keyframes: [
				[220, 0.5],
				[260, 0.5],
				[340, 1],
			],
			options: [...clamp, `easing: [${easeIn}, ${easeIn}]`],
		};
		await expectSource();
		await press('z');
		target = {
			keyframes: [
				[220, 0.5],
				[300, 1],
			],
			options: [...clamp, `easing: [${easeIn}]`],
		};
		await expectSource();
		await expectRows([...rows, '120 160']);
		await line(120, 160).click();
		await press('z');
		target = null;
		await expectSource();
		await expectRows(rows);
		// The easing is still selected, but its prop has no keyframes any more.
		await press('c');
		await write({'text/plain': easingPayload});
		await press('v');
		await expectNotices([
			'Cannot copy easing because it cannot be read',
			'Cannot paste onto an easing that cannot be updated',
		]);
		await write({'text/plain': keyframePayload});
	});

	await test.step('keyframes replace those inside of their range on an effect prop, which stays selected', async () => {
		await clip('Effects').click();
		await studio
			.locator('section[aria-label="Effects"]')
			.getByText('Amount', {exact: true})
			.click();
		await seek(70);
		await press('v');
		amounts = [
			{
				keyframes: [
					[20, 0],
					[70, 0.5],
					[110, 1],
				],
				options: [`easing: [${snappy}, ${easeIn}]`],
			},
		];
		await expectSource();
		await expectBrightness(0.5);
		await expectRows(['20 70 110', '20 100', '20 60 100']);
		await seek(60);
		await press('v');
		amounts = [
			{
				keyframes: [
					[20, 0],
					[60, 0.5],
					[100, 1],
					[110, 1],
				],
				options: [`easing: [${snappy}, ${easeIn}, ${easeIn}]`],
			},
		];
		await expectSource();
		await press('z');
		await expectRows(['20 70 110', '20 100', '20 60 100']);
		await press('z');
		amounts = [amount];
		await expectSource();
		await expectRows(rows);
	});

	await test.step('a selection that keyframes cannot be pasted onto says why', async () => {
		await line(20, 100).last().click();
		await press('v');
		await clip('Source').click();
		await studio.getByText('Rotation', {exact: true}).click();
		await press('v');
		await pick(keyframe(20).nth(1), keyframe(20).nth(2));
		await press('v');
		await pick(keyframe(20).first(), keyframe(100).first());
		await press('c');
		const effectPayload = `{"type":"keyframe","version":1,"remotionClipboard":"keyframe","fieldType":"number","field":{"type":"effect","fieldKey":"amount"},"keyframes":[{"frameOffset":0,"value":0},{"frameOffset":80,"value":0.4}],"easing":[${springJson}]}`;
		await expectClipboard(effectPayload);
		await clip('Effects').click();
		// The text decides, although the effect could be pasted.
		await write({'text/plain': effectPayload, 'text/html': cutEffect});
		await press('v');
		await write({
			'text/plain': keyframePayload.replace('"version":1', '"version":2'),
		});
		await press('v');
		await expectNotices([
			'The copied keyframe is not compatible with this property',
			'Cannot paste onto a property that cannot be updated',
			'Select one property or keyframe to paste onto',
			'Select a property or keyframe to paste onto',
			'Cannot paste keyframe copied from a different Remotion Studio version',
		]);
		await expectSource();
	});

	await test.step('an effect that is still being saved takes an easing together with a layer, and gives it', async () => {
		await line(60, 100).click();
		await press('c');
		await expectClipboard(easingPayload);
		await press('x');
		await holdSaves();
		await timeline
			.getByRole('group', {name: 'brightness()', exact: true})
			.click();
		await press('d');
		await expand('brightness() section');
		const added = line(20, 100).nth(1);
		await pick(added, line(20, 100).last());
		await press('v');
		// Halfway, the spring is at 1.106 and ease in at 0.3154.
		await expectBrightness(0.4 * (1.106 + 0.3154));
		await write({'text/plain': 'nothing'});
		await added.click();
		await press('c');
		await expectClipboard(easingPayload);
		await expectSource();
		await releaseSaves();
		const options = [`easing: [${easeIn}]`];
		amounts = [amount, {...amount, options}];
		scale = {...linearScale, options};
		await expectSource();
		await expectRows(['20 100', '20 100 20-100*', '20 100', '20 60 100']);
		await press('z');
		amounts = [amount, amount];
		scale = linearScale;
		await expectSource();
		await expectRows(['20 100', '20 100 20-100*', '20 100', '20 60 100']);
		await press('z');
		amounts = [amount];
		await expectSource();
		await expectRows(rows);
	});

	await test.step('a selection that an easing cannot be copied from or pasted onto says why, unless its easing is gone', async () => {
		await line(20, 100).first().click();
		await press('c');
		await expectClipboard(springPayload);
		await pick(line(20, 100).first(), line(20, 60));
		await press('c');

		await timeline
			.getByRole('button', {name: 'Add keyframe', exact: true})
			.nth(1)
			.click();
		await expectRows(['20 100', '20 60* 100', '20 60 100']);
		await line(60, 100).first().click();
		await press('z');
		await expectRows(rows);
		await press('c');
		await press('v');

		await keyframe(60).click();
		await write({'text/plain': easingPayload, 'text/html': cutEffect});
		await press('v');
		await write({
			'text/plain': easingPayload.replace('"version":1', '"version":2'),
		});
		await press('v');
		await expectNotices([
			...Array(3).fill('Copied easing to clipboard'),
			'Select one easing to copy',
			'Select an easing to paste onto',
			'Cannot paste easing copied from a different Remotion Studio version',
		]);
		await expectSource();
	});
});
