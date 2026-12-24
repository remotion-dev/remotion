import {expect, test, type Page} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const compositionWidth = 1280;

const layer = ({
	name,
	text,
	left,
	top,
	width,
	height,
	translate,
}: {
	name: string;
	text: string;
	left: number;
	top: number;
	width: number;
	height: number;
	translate: string | null;
}) => `			<Interactive.Div
				name="${name}"
				style={{
					position: 'absolute',
					left: ${left},
					top: ${top},
					width: ${width},
					height: ${height},
					background: 'orange'${translate === null ? '' : `,\n\t\t\t\t\ttranslate: ${translate}`}
				}}
			>${text}</Interactive.Div>`;

const makeSource = ({
	keyframes,
	layers,
}: {
	keyframes: [number, string][];
	layers: string[];
}) => `import React from 'react';
import {Interactive, interpolate, Sequence, Track, useCurrentFrame} from 'remotion';

const getTranslate = () => '0px 0px';

const Clock: React.FC = () => <div>Frame: {useCurrentFrame()}</div>;

const Animated: React.FC<{label: string; top: number}> = ({label, top}) => {
	const frame = useCurrentFrame();
	return (
		<Interactive.Div
			name="Animated"
			style={{
				position: 'absolute',
				left: 100,
				top,
				width: 200,
				height: 50,
				background: 'orange',
				translate: interpolate(frame, [${keyframes.map(([frame]) => frame).join(', ')}], [${keyframes.map(([, value]) => `'${value}'`).join(', ')}], {
					outputType: 'translate'
				})
			}}
		>
			{label}
		</Interactive.Div>
	);
};

export const Layers: React.FC = () => {
	return (
		<>
			<Clock />
${layers.join('\n')}
		</>
	);
};
`;

const openCanvas = async (page: Page, source: string, frame: number) => {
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
	<Composition id="Layers" component={Layers} durationInFrames={200} fps={30} width={${compositionWidth}} height={720} />
);
`,
			'/project/src/Layers.tsx': source,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	const canvas = studio.locator('.remotion-studio-composition-container');
	await expect(canvas.getByText('Frame: 0', {exact: true})).toBeVisible();
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill(String(frame));
	await studio.locator('input:focus').press('Enter');
	await expect(studio.locator('input:focus')).toHaveCount(0);

	const expectFrame = (expected: number) =>
		expect(canvas.getByText(`Frame: ${expected}`, {exact: true})).toBeVisible();
	await expectFrame(frame);

	const getScreenBox = async (text: string) => {
		const box = await canvas.getByText(text, {exact: true}).boundingBox();
		if (!box) throw new Error(`Expected ${text} on the canvas`);
		return box;
	};

	const getCanvasBox = async () => {
		const box = await canvas.boundingBox();
		if (!box) throw new Error('Expected the canvas');
		return {...box, scale: box.width / compositionWidth};
	};

	const expectPosition = (text: string, x: number, y: number) =>
		expect
			.poll(async () => {
				const {scale, ...origin} = await getCanvasBox();
				const box = await getScreenBox(text);
				return [
					Math.round((box.x - origin.x) / scale),
					Math.round((box.y - origin.y) / scale),
				];
			})
			.toEqual([x, y]);

	// Presses at a distance in composition pixels from the top left corner of the
	// layer. The outlines follow a layer with a delay, so this waits for them.
	const press = async (text: string, modifiers: 'ControlOrMeta'[] = []) => {
		const {scale} = await getCanvasBox();
		const box = await getScreenBox(text);
		const x = box.x + 20 * scale;
		const y = box.y + 20 * scale;
		await page.mouse.move(x, y);
		await expect
			.poll(() =>
				studio
					.locator('polygon[data-remotion-studio-selected-outline-key]')
					.evaluateAll(
						(outlines, {width, height, ...position}) =>
							outlines.some((outline) => {
								const rect = outline.getBoundingClientRect();
								return (
									Math.abs(rect.x - position.x) < 1 &&
									Math.abs(rect.y - position.y) < 1 &&
									Math.abs(rect.width - width) < 1 &&
									Math.abs(rect.height - height) < 1
								);
							}),
						box,
					),
			)
			.toBe(true);
		for (const modifier of modifiers) await page.keyboard.down(modifier);
		await page.mouse.down();
		for (const modifier of modifiers) await page.keyboard.up(modifier);
		return {
			moveBy: (deltaX: number, deltaY: number) =>
				page.mouse.move(x + deltaX * scale, y + deltaY * scale, {steps: 3}),
		};
	};

	const click = async (text: string, modifiers: 'ControlOrMeta'[] = []) => {
		await press(text, modifiers);
		await page.mouse.up();
	};

	const textField = studio.getByRole('textbox', {name: 'Text', exact: true});

	const readOutlines = () =>
		studio
			.locator('polygon[data-remotion-studio-selected-outline-key]')
			.evaluateAll((polygons, width) => {
				const container = polygons[0]?.ownerDocument.querySelector(
					'.remotion-studio-composition-container',
				);
				if (!container) return [];
				const origin = container.getBoundingClientRect();
				const scale = origin.width / width;
				return polygons.map((polygon) => {
					const matrix = (polygon as SVGPolygonElement).getScreenCTM();
					if (!matrix) throw new Error('Expected a rendered outline');
					return {
						visible: polygon.getAttribute('stroke-opacity') === '1',
						points: Array.from(
							(polygon as SVGPolygonElement).points,
							(point) => {
								const screen = new DOMPoint(point.x, point.y).matrixTransform(
									matrix,
								);
								return {
									x: (screen.x - origin.x) / scale,
									y: (screen.y - origin.y) / scale,
								};
							},
						),
					};
				});
			}, compositionWidth);

	const expectVisibleOutline = (corners: [number, number][]) =>
		expect
			.poll(async () =>
				Math.min(
					Infinity,
					...(await readOutlines())
						.filter(({visible, points}) => visible && points.length === 4)
						.map(({points}) =>
							Math.max(
								...corners.map(([x, y]) =>
									Math.min(
										...points.map((point) =>
											Math.hypot(point.x - x, point.y - y),
										),
									),
								),
							),
						),
				),
			)
			.toBeLessThan(1);

	const readVerticalSnapLines = () =>
		studio
			.locator('svg line:not([data-remotion-studio-scale-edge])')
			.evaluateAll((lines, width) => {
				const container = lines[0]?.ownerDocument.querySelector(
					'.remotion-studio-composition-container',
				);
				if (!container) return [];
				const origin = container.getBoundingClientRect();
				const scale = origin.width / width;
				return lines.flatMap((line) => {
					const rect = line.getBoundingClientRect();
					return rect.width < 1 && Math.abs(rect.height - origin.height) < 1
						? [Math.round((rect.x - origin.x) / scale)]
						: [];
				});
			}, compositionWidth);

	const moveToComposition = async (x: number, y: number) => {
		const {scale, ...origin} = await getCanvasBox();
		await page.mouse.move(origin.x + x * scale, origin.y + y * scale);
	};

	const seek = async (target: number) => {
		await page.keyboard.press('g');
		await studio.locator('input:focus').fill(String(target));
		await studio.locator('input:focus').press('Enter');
		await expect(studio.locator('input:focus')).toHaveCount(0);
		await expectFrame(target);
	};

	return {
		click,
		expectVisibleOutline,
		getCanvasBox,
		moveToComposition,
		readOutlines,
		readVerticalSnapLines,
		seek,
		studio,
		clip: (name: string) =>
			studio.locator(`[data-timeline-marquee-item][aria-label="${name}"]`),
		expectFrame,
		expectPosition,
		expectSelected: (text: string) => expect(textField).toHaveValue(text),
		expectSelectedCount: (count: number) =>
			expect(
				studio.getByText(`${count} sequences selected`, {exact: true}),
			).toBeVisible(),
		expectSource: (expected: string) =>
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
				.toBe(expected),
		press,
		textField,
	};
};

test('layers are selected on the canvas, dragged, snapped and nudged', async ({
	page,
}) => {
	const translates: {alpha: string | null; beta: string | null} = {
		alpha: "'10px 0px'",
		beta: null,
	};
	let betaText = 'Beta';
	const getSource = () =>
		makeSource({
			keyframes: [[0, '0px 0px']],
			layers: [
				layer({
					name: 'Alpha',
					text: 'Alpha',
					left: 100,
					top: 100,
					width: 200,
					height: 80,
					translate: translates.alpha,
				}),
				layer({
					name: 'Beta',
					text: betaText,
					left: 100,
					top: 240,
					width: 200,
					height: 80,
					translate: translates.beta,
				}),
			],
		});
	const canvas = await openCanvas(page, getSource(), 20);

	await test.step('arrow keys seek until a layer is selected', async () => {
		await page.keyboard.press('ArrowRight');
		await canvas.expectFrame(21);
	});

	await test.step('a click with a trembling hand selects without moving, and a nudge to the default removes the prop', async () => {
		const pointer = await canvas.press('Alpha');
		await pointer.moveBy(2, 2);
		await page.mouse.up();
		await canvas.expectSelected('Alpha');
		await page.keyboard.press('Shift+ArrowLeft');
		translates.alpha = null;
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Alpha', 100, 100);
	});

	await test.step('a held arrow key is one edit', async () => {
		await page.keyboard.down('ArrowRight');
		await page.keyboard.down('ArrowRight');
		await page.keyboard.down('Shift');
		await page.keyboard.down('ArrowRight');
		await canvas.expectPosition('Alpha', 112, 100);
		await page.keyboard.up('ArrowRight');
		await page.keyboard.up('Shift');
		translates.alpha = "'12px 0px'";
		await canvas.expectSource(getSource());
		await page.keyboard.press('ControlOrMeta+z');
		translates.alpha = null;
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Alpha', 100, 100);
	});

	await test.step('Escape cancels a drag', async () => {
		const pointer = await canvas.press('Alpha');
		await pointer.moveBy(60, 20);
		await canvas.expectPosition('Alpha', 160, 120);
		await page.keyboard.press('Escape');
		await canvas.expectPosition('Alpha', 100, 100);
		await pointer.moveBy(80, 40);
		await page.mouse.up();
		await canvas.expectSelected('Alpha');
	});

	await test.step('Shift keeps one axis', async () => {
		const pointer = await canvas.press('Alpha');
		await pointer.moveBy(60, 20);
		await canvas.expectPosition('Alpha', 160, 120);
		await page.keyboard.down('Shift');
		await canvas.expectPosition('Alpha', 160, 100);
		await page.mouse.up();
		await page.keyboard.up('Shift');
		translates.alpha = "'60px 0px'";
		await canvas.expectSource(getSource());
	});

	await test.step('a layer snaps to the center unless Ctrl is held', async () => {
		const pointer = await canvas.press('Alpha');
		await pointer.moveBy(376, 40);
		await canvas.expectPosition('Alpha', 540, 140);
		await page.keyboard.down('ControlOrMeta');
		await pointer.moveBy(375, 40);
		await canvas.expectPosition('Alpha', 535, 140);
		await page.keyboard.up('ControlOrMeta');
		await pointer.moveBy(376, 40);
		await page.mouse.up();
		translates.alpha = "'440px 40px'";
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Alpha', 540, 140);
	});

	await test.step('two layers are dragged in one edit', async () => {
		await canvas.click('Beta', ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		const pointer = await canvas.press('Alpha');
		await pointer.moveBy(-60, 50);
		await page.mouse.up();
		const before = {...translates};
		translates.alpha = "'380px 90px'";
		translates.beta = "'-60px 50px'";
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Alpha', 480, 190);
		await canvas.expectPosition('Beta', 40, 290);
		await page.keyboard.press('ControlOrMeta+z');
		Object.assign(translates, before);
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Alpha', 540, 140);
		await canvas.expectPosition('Beta', 100, 240);
	});

	await test.step('a press saves unsaved text of the previous layer and does not drag', async () => {
		await page.keyboard.press('Escape');
		await canvas.click('Beta');
		await canvas.expectSelected('Beta');
		await canvas.textField.fill('Changed');
		const pointer = await canvas.press('Alpha');
		await pointer.moveBy(30, 30);
		await page.mouse.up();
		betaText = 'Changed';
		await canvas.expectSource(getSource());
		await canvas.expectSelected('Alpha');
		await page.keyboard.press('ArrowDown');
		translates.alpha = "'440px 41px'";
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Alpha', 540, 141);
	});

	await test.step('a snap line is drawn while a layer is snapped', async () => {
		const pointer = await canvas.press('Alpha');
		await pointer.moveBy(1, -60);
		await canvas.expectPosition('Alpha', 540, 81);
		await expect.poll(canvas.readVerticalSnapLines).toContain(640);
		await page.keyboard.press('Escape');
		await canvas.expectPosition('Alpha', 540, 141);
		await page.mouse.up();
		await canvas.expectSource(getSource());
	});
});

test('a drag moves the selected layers that can be moved, at the playhead', async ({
	page,
}) => {
	const keyframes: [number, string][] = [
		[0, '0px 0px'],
		[100, '100px 0px'],
	];
	let below: string | null = null;
	const getSource = (allKeyframes = keyframes) =>
		makeSource({
			keyframes: allKeyframes,
			layers: [
				`			<Track name="Reel">
				<Sequence name="Early" durationInFrames={40} trimBefore={30}>
					<Animated label="First" top={500} />
				</Sequence>
				<Sequence name="Late" from={40} trimBefore={90}>
					<Animated label="Second" top={500} />
				</Sequence>
			</Track>`,
				layer({
					name: 'Below',
					text: 'Below',
					left: 700,
					top: 100,
					width: 400,
					height: 200,
					translate: below,
				}),
				layer({
					name: 'Above',
					text: 'Above',
					left: 850,
					top: 170,
					width: 100,
					height: 60,
					translate: null,
				}),
				layer({
					name: 'Computed',
					text: 'Computed',
					left: 100,
					top: 100,
					width: 200,
					height: 80,
					translate: 'getTranslate()',
				}),
			],
		});
	const canvas = await openCanvas(page, getSource(), 20);

	await test.step('an animated layer gets a keyframe on its own clock', async () => {
		await canvas.expectPosition('First', 150, 500);
		const pointer = await canvas.press('First');
		await pointer.moveBy(20, 40);
		await canvas.expectPosition('First', 170, 540);
		await page.mouse.up();
		await canvas.expectSource(
			getSource([keyframes[0], [50, '70px 40px'], keyframes[1]]),
		);
		await canvas.expectPosition('First', 170, 540);
		await page.keyboard.press('ControlOrMeta+z');
		await canvas.expectSource(getSource());
		await canvas.expectPosition('First', 150, 500);
	});

	await test.step('two instances of the same code are written once', async () => {
		// The second instance is at frame 70 of its own clock.
		await canvas
			.clip('Animated')
			.last()
			.click({modifiers: ['ControlOrMeta']});
		await canvas.expectSelectedCount(2);
		const pointer = await canvas.press('First');
		await pointer.moveBy(-20, 40);
		await page.mouse.up();
		keyframes.splice(1, 0, [50, '30px 40px']);
		await canvas.expectSource(getSource());
		await canvas.expectPosition('First', 130, 540);
	});

	await test.step('a computed position is selected but not moved', async () => {
		await page.keyboard.press('Escape');
		await canvas.click('Computed');
		await canvas.expectSelected('Computed');
		await page.keyboard.press('ArrowRight');
		await canvas.click('Below', ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		const pointer = await canvas.press('Computed');
		await pointer.moveBy(40, 40);
		await page.mouse.up();
		await page.keyboard.press('ArrowDown');
		below = "'0px 1px'";
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Below', 700, 101);
		await canvas.expectPosition('Computed', 100, 100);
		await canvas.expectFrame(20);
	});

	await test.step('a selected layer is dragged through the layer on top of it', async () => {
		await page.keyboard.press('Escape');
		await canvas.click('Below');
		await canvas.expectSelected('Below');
		const pointer = await canvas.press('Above');
		await pointer.moveBy(30, 40);
		await page.mouse.up();
		below = "'30px 41px'";
		await canvas.expectSource(getSource());
		await canvas.expectPosition('Below', 730, 141);
		await canvas.expectPosition('Above', 850, 170);
		await canvas.expectSelected('Below');
		await canvas.click('Above');
		await canvas.expectSelected('Above');
	});
});

test('a scale handle inside a parent with a playbackRate callback edits the keyframe on the parent clock', async ({
	page,
}) => {
	const source = `import React from 'react';
import {Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';

const Clock: React.FC = () => <div>Frame: {useCurrentFrame()}</div>;

const Scaled: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Interactive.Div
			name="Scaled"
			style={{
				position: 'absolute',
				left: 400,
				top: 300,
				width: 200,
				height: 100,
				background: 'orange',
				scale: interpolate(frame, [0, 10, 30], [1, 1.5, 2])
			}}
		>
			Scaled
		</Interactive.Div>
	);
};

export const Layers: React.FC = () => {
	return (
		<>
			<Clock />
			<Sequence name="Ramp" playbackRate={(f) => (f < 20 ? 1 : 2)}>
				<Scaled />
			</Sequence>
		</>
	);
};
`;
	// Frame 30 of the composition is frame 40 of the child.
	const canvas = await openCanvas(page, source, 30);
	await canvas.click('Scaled');
	await canvas.expectSelected('Scaled');

	const studio = page.frameLocator('iframe');
	const edge = studio.locator('line[data-remotion-studio-scale-edge="right"]');
	await expect(edge).toHaveCount(1);
	const box = await edge.boundingBox();
	if (!box) throw new Error('Expected the right scale edge');
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 60, y, {steps: 3});
	await page.mouse.up();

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
		.toMatch(
			/scale: interpolate\(frame, \[0, 10, 30, 40\], \[1, 1\.5, 2, [\d.]+\]/,
		);
});

test('outlines show hovered and selected layers with their crop and rotation', async ({
	page,
}) => {
	const div = (name: string, style: string, props = '', children = name) =>
		`<Interactive.Div name="${name}"${props} style={{position: 'absolute', ${style}, background: 'orange'}}>${children}</Interactive.Div>`;
	const source = `import React from 'react';
import {Interactive, useCurrentFrame} from 'remotion';

const Clock: React.FC = () => <div>Frame: {useCurrentFrame()}</div>;

const Repeated: React.FC<{readonly from: number}> = ({from}) => (
	${div('Repeated', 'left: 100, top: 450, width: 200, height: 80', ' from={from} durationInFrames={30}')}
);

export const Layers: React.FC = () => {
	return (
		<>
			<Clock />
			${div('Parent', 'left: 100, top: 100, width: 300, height: 200', '', `Parent${div('Child', 'left: 100, top: 80, width: 120, height: 60')}`)}
			${div('Cropped', 'left: 500, top: 100, width: 200, height: 100', ' cropLeft={0.25}')}
			${div('Rotated', "left: 850, top: 100, width: 200, height: 100, rotate: '30deg'")}
			${div('Plain', 'left: 500, top: 450, width: 200, height: 80')}
			<Repeated from={0} />
			<Repeated from={60} />
		</>
	);
};
`;
	const canvas = await openCanvas(page, source, 10);
	const neutralArea = canvas.studio.locator('[data-sidebar-toggle="right"]');
	const visibleOutlineCount = async () =>
		(await canvas.readOutlines()).filter(({visible}) => visible).length;
	const box = (x: number, y: number, width: number, height: number) =>
		[
			[x, y],
			[x + width, y],
			[x + width, y + height],
			[x, y + height],
		] as [number, number][];

	await test.step('the pointer over a layer shows its outline', async () => {
		await canvas.moveToComposition(600, 490);
		await canvas.expectVisibleOutline(box(500, 450, 200, 80));
		await expect.poll(visibleOutlineCount).toBe(1);
		await neutralArea.hover();
		await expect.poll(async () => (await canvas.readOutlines()).length).toBe(0);
	});

	await test.step('a press on a child over its parent selects the child', async () => {
		await canvas.moveToComposition(260, 210);
		await canvas.expectVisibleOutline(box(200, 180, 120, 60));
		await page.mouse.down();
		await page.mouse.up();
		await canvas.expectSelected('Child');
		await neutralArea.hover();
		await canvas.expectVisibleOutline(box(200, 180, 120, 60));
		await expect.poll(visibleOutlineCount).toBe(1);
	});

	await test.step('the outline of a cropped layer is the visible part', async () => {
		await canvas.moveToComposition(650, 150);
		await canvas.expectVisibleOutline(box(550, 100, 150, 100));
		await page.mouse.down();
		await page.mouse.up();
		await canvas.expectSelected('Cropped');
		await neutralArea.hover();
		await canvas.expectVisibleOutline(box(550, 100, 150, 100));
	});

	await test.step('the outline of a rotated layer is rotated', async () => {
		const angle = Math.PI / 6;
		const corners = box(-100, -50, 200, 100).map(([x, y]) => [
			950 + x * Math.cos(angle) - y * Math.sin(angle),
			150 + x * Math.sin(angle) + y * Math.cos(angle),
		]) as [number, number][];
		await canvas.moveToComposition(950, 150);
		await canvas.expectVisibleOutline(corners);
		await page.mouse.down();
		await page.mouse.up();
		await canvas.expectSelected('Rotated');
		await neutralArea.hover();
		await canvas.expectVisibleOutline(corners);
	});

	await test.step('outlines can be turned off', async () => {
		await page.keyboard.press('Shift+O');
		await expect.poll(async () => (await canvas.readOutlines()).length).toBe(0);
		await page.keyboard.press('Shift+O');
		await expect.poll(visibleOutlineCount).toBe(1);
	});

	await test.step('a selected instance outside the frame does not outline its other instance', async () => {
		await canvas.moveToComposition(200, 490);
		await canvas.expectVisibleOutline(box(100, 450, 200, 80));
		await page.mouse.down();
		await page.mouse.up();
		await canvas.expectSelected('Repeated');
		await neutralArea.hover();
		await canvas.expectVisibleOutline(box(100, 450, 200, 80));
		await canvas.seek(70);
		await expect.poll(async () => (await canvas.readOutlines()).length).toBe(0);
	});
});

test('scale, rotation and transform origin values are read and written', async ({
	page,
}) => {
	const transforms: Record<string, string[]> = {
		Linked: ['scale: 2'],
		Pivot: ["rotate: '20deg'", "transformOrigin: '0% 100%'"],
		Origin: ["transformOrigin: '25% 75%'"],
	};
	const boxes: Record<string, [number, number, number, number]> = {
		Linked: [100, 100, 100, 50],
		Pivot: [500, 100, 200, 100],
		Origin: [900, 100, 100, 50],
	};
	const getSource = () => `import React from 'react';
import {Interactive, useCurrentFrame} from 'remotion';

const Clock: React.FC = () => <div>Frame: {useCurrentFrame()}</div>;

export const Layers: React.FC = () => {
	return (
		<>
			<Clock />
${Object.entries(boxes)
	.map(([name, [left, top, width, height]]) =>
		layer({
			name,
			text: name,
			left,
			top,
			width,
			height,
			translate: null,
		}).replace(
			"background: 'orange'",
			[...transforms[name], "background: 'orange'"].join(',\n\t\t\t\t\t'),
		),
	)
	.join('\n')}
		</>
	);
};
`;
	const canvas = await openCanvas(page, getSource(), 10);
	const {studio} = canvas;
	const field = (name: string) =>
		studio.getByRole('button', {name, exact: true}).last();
	const typeNumber = async (name: string, value: number) => {
		await field(name).click();
		await studio.locator('input:focus').fill(String(value));
		await studio.locator('input:focus').press('Enter');
		await expect(studio.locator('input:focus')).toHaveCount(0);
	};

	const expectBox = (
		text: string,
		expected: [number, number, number, number],
	) =>
		expect
			.poll(async () => {
				const {scale, ...origin} = await canvas.getCanvasBox();
				const box = await studio
					.locator('.remotion-studio-composition-container')
					.getByText(text, {exact: true})
					.boundingBox();
				if (!box) throw new Error(`Expected ${text} on the canvas`);
				return [
					Math.round((box.x - origin.x) / scale),
					Math.round((box.y - origin.y) / scale),
					Math.round(box.width / scale),
					Math.round(box.height / scale),
				];
			})
			.toEqual(expected);
	const dragHandle = async (handle: string, deltaX: number, deltaY: number) => {
		const box = await studio.locator(handle).boundingBox();
		if (!box) throw new Error(`Expected ${handle}`);
		const {scale} = await canvas.getCanvasBox();
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + deltaX * scale, y + deltaY * scale, {
			steps: 3,
		});
	};

	const hasVisibleCorner = async (x: number, y: number) =>
		(await canvas.readOutlines()).some(
			({visible, points}) =>
				visible &&
				points.some((point) => Math.hypot(point.x - x, point.y - y) < 1),
		);
	const rightEdge = 'line[data-remotion-studio-scale-edge="right"]';

	await test.step('a scale edge of a linked scale scales both axes', async () => {
		await canvas.clip('Linked').click();
		await canvas.expectSelected('Linked');
		await expectBox('Linked', [50, 75, 200, 100]);
		await dragHandle(rightEdge, 40, 0);
		await expectBox('Linked', [30, 65, 240, 120]);
		await canvas.expectVisibleOutline([
			[30, 65],
			[270, 65],
			[270, 185],
			[30, 185],
		]);
		await page.keyboard.press('Escape');
		await expectBox('Linked', [50, 75, 200, 100]);
		await page.mouse.up();
		await canvas.expectSource(getSource());

		await dragHandle(rightEdge, 40, 0);
		await expectBox('Linked', [30, 65, 240, 120]);
		await page.mouse.up();
		await dragHandle(rightEdge, 20, 0);
		await page.mouse.up();
		transforms.Linked = ['scale: 2.6'];
		await canvas.expectSource(getSource());
		await expectBox('Linked', [20, 60, 260, 130]);
	});

	await test.step('a rotation corner rotates around the transform origin', async () => {
		await canvas.clip('Pivot').click();
		await canvas.expectSelected('Pivot');
		await dragHandle(
			'circle[data-remotion-studio-rotation-corner="top-right"]',
			-60,
			120,
		);
		await expect.poll(() => hasVisibleCorner(500, 200)).toBe(true);
		await page.mouse.up();
		transforms.Pivot = ["rotate: '55.6deg'", "transformOrigin: '0% 100%'"];
		await canvas.expectSource(getSource());
		await page.keyboard.press('ControlOrMeta+z');
		transforms.Pivot = ["rotate: '20deg'", "transformOrigin: '0% 100%'"];
		await canvas.expectSource(getSource());
		await expect(field('Rotation Z')).toHaveText('20°');
		await typeNumber('Rotation Z', 45);
		transforms.Pivot = ["rotate: '45deg'", "transformOrigin: '0% 100%'"];
		await canvas.expectSource(getSource());
	});

	await test.step('a transform origin field shows and writes percentages', async () => {
		await canvas.clip('Origin').click();
		await expect(field('Transform origin X')).toHaveText('25%');
		await expect(field('Transform origin Y')).toHaveText('75%');
		await typeNumber('Transform origin X', 30);
		transforms.Origin = ["transformOrigin: '30% 75%'"];
		await canvas.expectSource(getSource());
	});
});

test('scale edges scale the pressed or the selected layers', async ({page}) => {
	const keyframed = 'interpolate(frame, [0, 30], [1, 2])';
	const withKeyframe = (
		value: string,
		{frame = 15, indent = '\t\t\t\t\t'} = {},
	) =>
		`scale: interpolate(frame, [0, ${frame}, 30], [1, ${value}, 2], {\n${indent}\toutputType: 'scale'\n${indent}})`;
	const styles: Record<string, string[]> = {
		Wide: ["scale: '2 1'"],
		Grow: [`scale: ${keyframed}`],
		Loose: [`scale: ${keyframed}`],
		Left: [],
		Right: ['scale: 1.5'],
		Small: ['scale: 0.1'],
		Parent: [],
		Child: [],
		Twin: [`scale: ${keyframed}`],
	};
	let wideText = 'Wide';
	const style = (name: string, position: string, indent: string) =>
		`{{\n${indent}\t${[
			"position: 'absolute'",
			...position.split(', '),
			"background: 'orange'",
			...styles[name],
		].join(`,\n${indent}\t`)}\n${indent}}}`;
	const div = (
		name: string,
		position: string,
		children: string,
		indent = '\t\t\t',
	) =>
		`${indent}<Interactive.Div\n${indent}\tname="${name}"\n${indent}\tstyle=${style(name, position, `${indent}\t`)}\n${indent}>${children}</Interactive.Div>`;
	const getSource = () => `import React from 'react';
import {Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';

const Clock: React.FC = () => <div>Frame: {useCurrentFrame()}</div>;

const Twin: React.FC<{readonly label: string; readonly top: number}> = ({
	label,
	top,
}) => {
	const frame = useCurrentFrame();
	return (
${div('Twin', 'left: 900, top, width: 100, height: 60', '{label}', '\t\t')}
	);
};

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Clock />
${div('Wide', 'left: 100, top: 100, width: 150, height: 50', wideText)}
${div('Grow', 'left: 500, top: 100, width: 100, height: 60', 'Grow')}
${div('Loose', 'left: 800, top: 100, width: 100, height: 60', 'Loose')}
${div('Left', 'left: 100, top: 300, width: 100, height: 50', 'Left')}
${div('Right', 'left: 300, top: 300, width: 100, height: 50', 'Right')}
${div('Small', 'left: 50, top: 400, width: 600, height: 500', 'Small')}
${div('Parent', 'left: 500, top: 300, width: 300, height: 200', `\n\t\t\t\tParent\n${div('Child', 'left: 100, top: 70, width: 100, height: 60', 'Child', '\t\t\t\t')}\n\t\t\t`)}
			<Twin label="Twin A" top={300} />
			<Sequence name="Later" from={6}>
				<Twin label="Twin B" top={500} />
			</Sequence>
		</>
	);
};
`;
	const canvas = await openCanvas(page, getSource(), 15);
	const {studio} = canvas;

	const expectBox = (
		text: string,
		expected: [number, number, number, number],
	) =>
		expect
			.poll(async () => {
				const {scale, ...origin} = await canvas.getCanvasBox();
				const box = await studio
					.locator('.remotion-studio-composition-container')
					.getByText(text, {exact: true})
					.boundingBox();
				if (!box) throw new Error(`Expected ${text} on the canvas`);
				return [
					Math.round((box.x - origin.x) / scale),
					Math.round((box.y - origin.y) / scale),
					Math.round(box.width / scale),
					Math.round(box.height / scale),
				];
			})
			.toEqual(expected);

	const timeline = studio.getByRole('region', {name: 'Timeline', exact: true});
	const keyframeAt = (frame: number) =>
		timeline.getByRole('button', {
			name: `Select keyframe at frame ${frame}`,
			exact: true,
		});

	const dragEdge = async (
		edge: 'top' | 'right' | 'bottom' | 'left',
		[x, y]: [number, number],
		[deltaX, deltaY]: [number, number],
		modifiers: ('Shift' | 'ControlOrMeta')[] = [],
	) => {
		const {scale, ...origin} = await canvas.getCanvasBox();
		const point = {x: origin.x + x * scale, y: origin.y + y * scale};
		await page.mouse.move(point.x, point.y);
		const lines = studio.locator(
			`line[data-remotion-studio-scale-edge="${edge}"]`,
		);
		await expect
			.poll(async () => {
				for (const line of await lines.all()) {
					const box = await line.boundingBox();
					if (
						box !== null &&
						Math.hypot(
							box.x + box.width / 2 - point.x,
							box.y + box.height / 2 - point.y,
						) < 2
					) {
						return true;
					}
				}

				return false;
			})
			.toBe(true);
		for (const modifier of modifiers) await page.keyboard.down(modifier);
		await page.mouse.down();
		for (const modifier of modifiers) await page.keyboard.up(modifier);
		await page.mouse.move(point.x + deltaX * scale, point.y + deltaY * scale, {
			steps: 3,
		});
	};

	await test.step('an edge of an unlinked scale changes one axis', async () => {
		await canvas.click('Wide');
		await canvas.expectSelected('Wide');
		await expectBox('Wide', [25, 100, 300, 50]);
		await dragEdge('right', [325, 125], [10, 0]);
		await expectBox('Wide', [20, 100, 310, 50]);
		await page.mouse.up();
		styles.Wide = ["scale: '2.067 1'"];
		await canvas.expectSource(getSource());
		await dragEdge('bottom', [175, 150], [0, 10]);
		await page.mouse.up();
		styles.Wide = ["scale: '2.067 1.2'"];
		await canvas.expectSource(getSource());
		await expectBox('Wide', [20, 95, 310, 60]);
		await page.keyboard.press('ControlOrMeta+z');
		styles.Wide = ["scale: '2.067 1'"];
		await canvas.expectSource(getSource());
		await expectBox('Wide', [20, 100, 310, 50]);
	});

	await test.step('the left and top edges grow outwards', async () => {
		await dragEdge('left', [20, 125], [-10, 0]);
		await page.mouse.up();
		await dragEdge('top', [175, 100], [0, -10]);
		await page.mouse.up();
		styles.Wide = ["scale: '2.134 1.2'"];
		await canvas.expectSource(getSource());
	});

	await test.step('an edge of a keyframed scale adds a keyframe at the playhead', async () => {
		await canvas.click('Grow');
		await canvas.expectSelected('Grow');
		await timeline
			.getByRole('button', {name: 'Expand track properties'})
			.first()
			.click();
		await expect(keyframeAt(30)).toHaveCount(1);
		await expectBox('Grow', [475, 85, 150, 90]);
		await dragEdge('right', [625, 130], [30, 0]);
		await expectBox('Grow', [460, 76, 180, 108]);
		await expect(keyframeAt(15)).toHaveCount(1);
		await page.keyboard.press('Escape');
		await expectBox('Grow', [475, 85, 150, 90]);
		await expect(keyframeAt(15)).toHaveCount(0);
		await page.mouse.up();
		await canvas.expectSource(getSource());

		await dragEdge('right', [625, 130], [30, 0]);
		await expectBox('Grow', [460, 76, 180, 108]);
		await studio
			.locator('body')
			.evaluate((body) =>
				body.ownerDocument.defaultView?.dispatchEvent(new Event('blur')),
			);
		await expectBox('Grow', [475, 85, 150, 90]);
		await page.mouse.up();
		await canvas.expectSource(getSource());

		await dragEdge('right', [625, 130], [30, 0]);
		await page.mouse.up();
		await dragEdge('right', [640, 130], [36, 0]);
		await page.mouse.up();
		styles.Grow = [withKeyframe('2.16')];
		await canvas.expectSource(getSource());
		await expectBox('Grow', [442, 65, 216, 130]);

		await dragEdge('right', [658, 130], [30, 0]);
		await page.keyboard.press('ControlOrMeta+z');
		styles.Grow = [withKeyframe('1.8')];
		await canvas.expectSource(getSource());
		await expectBox('Grow', [460, 76, 180, 108]);
		await page.mouse.up();
		await canvas.expectSource(getSource());
	});

	await test.step('an unlinked keyframed scale changes one axis', async () => {
		await canvas.click('Loose');
		await canvas.expectSelected('Loose');
		await studio
			.getByRole('button', {name: 'Unlink scale axes'})
			.first()
			.click();
		await dragEdge('right', [925, 130], [30, 0]);
		await page.mouse.up();
		styles.Loose = [withKeyframe("'1.8 1.5'")];
		await canvas.expectSource(getSource());
	});

	await test.step('the selected layers are scaled by the same factor in one edit', async () => {
		await canvas.click('Left');
		await canvas.click('Right', ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		await dragEdge('right', [200, 325], [20, 0]);
		await page.mouse.up();
		styles.Left = ['scale: 1.2'];
		styles.Right = ['scale: 1.8'];
		await canvas.expectSource(getSource());
		await expectBox('Right', [260, 280, 180, 90]);
		await page.keyboard.press('ControlOrMeta+z');
		styles.Left = [];
		styles.Right = ['scale: 1.5'];
		await canvas.expectSource(getSource());
	});

	await test.step('a selected layer whose scale does not change keeps the change of the other layer', async () => {
		await page.keyboard.press('Escape');
		await canvas.click('Left');
		await canvas.click('Small', ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		await dragEdge('right', [200, 325], [25, 0]);
		const {scale, ...origin} = await canvas.getCanvasBox();
		await page.mouse.move(origin.x + 200.4 * scale, origin.y + 325 * scale);
		await page.mouse.up();
		styles.Left = ['scale: 1.004'];
		await canvas.expectSource(getSource());
		await page.keyboard.press('ControlOrMeta+z');
		styles.Left = [];
		await canvas.expectSource(getSource());
	});

	await test.step('an edge of a layer that contains the selection scales only that layer', async () => {
		await keyframeAt(30).click();
		await dragEdge('right', [640, 130], [30, 0]);
		await page.mouse.up();
		styles.Grow = [withKeyframe('2.1')];
		await canvas.expectSource(getSource());
		await expect(
			studio.getByText('Remove keyframe', {exact: true}),
		).toBeVisible();
	});

	await test.step('a press on the edge of a parent selects and scales the parent', async () => {
		await page.keyboard.press('Escape');
		await canvas.click('Child');
		await canvas.expectSelected('Child');
		await dragEdge('right', [800, 400], [30, 0]);
		await page.mouse.up();
		styles.Parent = ['scale: 1.1'];
		await canvas.expectSource(getSource());
		await expectBox('Child', [595, 367, 110, 66]);
		await canvas.click('Child');
		await canvas.expectSelected('Child');
		await dragEdge('right', [705, 400], [22, 0]);
		await page.mouse.up();
		styles.Child = ['scale: 1.2'];
		await canvas.expectSource(getSource());
		await expectBox('Child', [584, 361, 132, 79]);
	});

	await test.step('one of two instances of the same code is scaled and both preview it', async () => {
		await canvas.click('Twin B');
		await expectBox('Twin A', [875, 285, 150, 90]);
		await expectBox('Twin B', [885, 491, 130, 78]);
		await dragEdge('right', [1015, 530], [26, 0]);
		await expectBox('Twin B', [872, 484, 156, 94]);
		await expectBox('Twin A', [866, 280, 169, 101]);
		await page.mouse.up();
		styles.Twin = [withKeyframe('1.56', {frame: 9, indent: '\t\t\t\t'})];
		await canvas.expectSource(getSource());
	});

	await test.step('a press with a modifier changes the selection and does not scale', async () => {
		await page.keyboard.press('Escape');
		await canvas.click('Wide');
		await dragEdge('right', [655, 130], [30, 0], ['ControlOrMeta']);
		await page.mouse.up();
		await canvas.expectSelectedCount(2);
		await expectBox('Grow', [445, 67, 210, 126]);
		await page.keyboard.press('Escape');
		await canvas.click('Wide');
		await dragEdge('right', [200, 325], [30, 0], ['Shift']);
		await page.mouse.up();
		await expectBox('Left', [100, 300, 100, 50]);
		await canvas.expectSource(getSource());
	});

	await test.step('a press saves unsaved text of the previous layer and does not scale', async () => {
		await page.keyboard.press('Escape');
		await canvas.click('Wide');
		await canvas.textField.fill('Wider');
		await dragEdge('right', [655, 130], [30, 0]);
		await page.mouse.up();
		wideText = 'Wider';
		await canvas.expectSource(getSource());
		await canvas.expectSelected('Grow');
		await expectBox('Grow', [445, 67, 210, 126]);
	});
});
