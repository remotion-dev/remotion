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
			${div('Cropped', "left: 500, top: 100, width: 200, height: 100, transformOrigin: '62.5% 50%'", ' cropLeft={0.25}')}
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

	await test.step('a crop drag moves a transform origin at the center of the crop with it', async () => {
		await canvas.moveToComposition(650, 150);
		await canvas.expectVisibleOutline(box(550, 100, 150, 100));
		await page.mouse.down({button: 'right'});
		await page.mouse.up({button: 'right'});
		await canvas.studio
			.getByRole('button', {name: 'Crop', exact: true})
			.click();
		await canvas.moveToComposition(550, 150);
		await page.mouse.down();
		const {scale, ...origin} = await canvas.getCanvasBox();
		await page.mouse.move(origin.x + 600 * scale, origin.y + 150 * scale, {
			steps: 3,
		});
		await page.mouse.up();
		const readWritten = async () => {
			const file = await page.evaluate(
				() =>
					(
						window as typeof window & {
							__browserStudioProject: {files: Record<string, string>};
						}
					).__browserStudioProject.files['/project/src/Layers.tsx'],
			);
			return {
				file,
				cropLeft: Number(/cropLeft=\{([\d.]+)\}/.exec(file)?.[1]),
				originX: Number(/transformOrigin: '([\d.]+)% 50%'/.exec(file)?.[1]),
			};
		};

		await expect
			.poll(async () => {
				const read = await readWritten();
				return (
					Math.abs(read.cropLeft - 0.5) < 0.01 &&
					Math.abs(read.originX - ((read.cropLeft + 1) / 2) * 100) < 0.01
				);
			})
			.toBe(true);
		const {file: written, cropLeft, originX} = await readWritten();
		expect(written).toBe(
			source.replace(
				div(
					'Cropped',
					"left: 500, top: 100, width: 200, height: 100, transformOrigin: '62.5% 50%'",
					' cropLeft={0.25}',
				),
				`<Interactive.Div
				name="Cropped"
				cropLeft={${cropLeft}}
				style={{
					position: 'absolute',
					left: 500,
					top: 100,
					width: 200,
					height: 100,
					transformOrigin: '${originX}% 50%',
					background: 'orange'
				}}
			>Cropped</Interactive.Div>`,
			),
		);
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

type RotationCorner = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';
type Modifier = 'Shift' | 'ControlOrMeta';

const rotationLayers: Record<
	string,
	{
		readonly box: [number, number, number, number];
		readonly origin: [number, number];
		readonly attributes: string | null;
	}
> = {
	Turn: {box: [80, 80, 200, 100], origin: [0.5, 0.5], attributes: null},
	Spin: {box: [380, 80, 200, 100], origin: [0.5, 0.5], attributes: null},
	Late: {box: [680, 80, 200, 100], origin: [0.5, 0.5], attributes: null},
	Pivot: {box: [980, 80, 200, 100], origin: [0, 1], attributes: null},
	Cropped: {
		box: [80, 300, 200, 100],
		origin: [0.5, 0.5],
		attributes: 'cropLeft={0.5}',
	},
	A: {box: [380, 300, 200, 100], origin: [0.5, 0.5], attributes: null},
	B: {box: [680, 300, 200, 100], origin: [0.5, 0.5], attributes: null},
	Parent: {box: [960, 280, 250, 180], origin: [0.5, 0.5], attributes: null},
	Child: {box: [1035, 340, 100, 60], origin: [0.5, 0.5], attributes: null},
	Still: {box: [80, 540, 200, 100], origin: [0.5, 0.5], attributes: null},
	Tilt: {box: [380, 540, 200, 100], origin: [0.5, 0.5], attributes: null},
	Fixed: {box: [680, 540, 200, 100], origin: [0.5, 0.5], attributes: null},
};

const keyframedRotate =
	"rotate: interpolate(frame, [0, 30], ['0deg', '30deg'])";

const getRotationStyles = (): Record<string, string[]> => ({
	Turn: ["rotate: '20deg'"],
	Spin: [keyframedRotate],
	Late: [keyframedRotate],
	Pivot: ["rotate: '20deg'", "transformOrigin: '0% 100%'"],
	Cropped: ["rotate: '0deg'", "transformOrigin: '50% 50%'"],
	A: [],
	B: [keyframedRotate],
	Parent: ["rotate: '30deg'"],
	Child: [],
	Still: ["rotate: '10deg'"],
	Tilt: ["rotate: 'x 20deg'"],
	Fixed: ["rotate: frame >= 0 ? '0deg' : '10deg'"],
});

const withRotationKeyframe = (frame: number, value: string, indent: string) =>
	`rotate: interpolate(frame, [0, ${frame}, 30], ['0deg', '${value}', '30deg'], {\n${indent}\toutputType: 'rotate'\n${indent}})`;

const getRotationSource = (
	styles: Record<string, string[]>,
	texts: Record<string, string>,
) => {
	const div = ({
		name,
		position,
		children,
		indent,
		attributes,
	}: {
		name: string;
		position: string;
		children: string;
		indent: string;
		attributes: string | null;
	}) =>
		`${indent}<Interactive.Div\n${indent}\tname="${name}"\n${attributes === null ? '' : `${indent}\t${attributes}\n`}${indent}\tstyle={{\n${indent}\t\t${[
			"position: 'absolute'",
			...position.split(', '),
			"background: 'orange'",
			...styles[name],
		].join(
			`,\n${indent}\t\t`,
		)}\n${indent}\t}}\n${indent}>${children}</Interactive.Div>`;
	const layerDiv = (name: string, indent = '\t\t\t') => {
		const {
			box: [left, top, width, height],
			attributes,
		} = rotationLayers[name];
		const child = div({
			name: 'Child',
			position: 'left: 75, top: 60, width: 100, height: 60',
			children: 'Child',
			indent: `${indent}\t`,
			attributes: null,
		});
		return div({
			name,
			position: `left: ${left}, top: ${top}, width: ${width}, height: ${height}`,
			children:
				name === 'Parent'
					? `\n${indent}\tParent\n${child}\n${indent}`
					: (texts[name] ?? name),
			indent,
			attributes,
		});
	};

	return `import React from 'react';
import {Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';

const Clock: React.FC = () => <div>Frame: {useCurrentFrame()}</div>;

const Late: React.FC = () => {
	const frame = useCurrentFrame();
	return (
${layerDiv('Late', '\t\t')}
	);
};

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Clock />
${[
	'Turn',
	'Spin',
	'Pivot',
	'Cropped',
	'A',
	'B',
	'Parent',
	'Still',
	'Tilt',
	'Fixed',
]
	.map((name) => layerDiv(name))
	.join('\n')}
			<Sequence name="Later" from={6} layout="none">
				<Late />
			</Sequence>
		</>
	);
};
`;
};

const getRotatedCorners = (
	[left, top, width, height]: [number, number, number, number],
	[originX, originY]: [number, number],
	degrees: number,
): [number, number][] => {
	const pivotX = left + width * originX;
	const pivotY = top + height * originY;
	const radians = (degrees * Math.PI) / 180;
	return (
		[
			[left, top],
			[left + width, top],
			[left + width, top + height],
			[left, top + height],
		] as [number, number][]
	).map(([x, y]) => [
		pivotX +
			(x - pivotX) * Math.cos(radians) -
			(y - pivotY) * Math.sin(radians),
		pivotY +
			(x - pivotX) * Math.sin(radians) +
			(y - pivotY) * Math.cos(radians),
	]);
};

const cornerIndex: Record<RotationCorner, number> = {
	'top-left': 0,
	'top-right': 1,
	'bottom-right': 2,
	'bottom-left': 3,
};

const openRotationCanvas = async (page: Page) => {
	const styles = getRotationStyles();
	const texts: Record<string, string> = {};
	const canvas = await openCanvas(page, getRotationSource(styles, texts), 15);
	const {studio} = canvas;
	const container = studio.locator('.remotion-studio-composition-container');

	const toScreen = async (x: number, y: number) => {
		const {scale, ...origin} = await canvas.getCanvasBox();
		return {x: origin.x + x * scale, y: origin.y + y * scale, scale};
	};

	const getLayerCorners = (name: string, degrees: number) => {
		const {box, origin} = rotationLayers[name];
		return getRotatedCorners(box, origin, degrees);
	};

	const getLayerCenter = (name: string, degrees: number): [number, number] => {
		const corners = getLayerCorners(name, degrees);
		return [
			corners.reduce((sum, [x]) => sum + x, 0) / 4,
			corners.reduce((sum, [, y]) => sum + y, 0) / 4,
		];
	};

	const clickAt = async (
		[x, y]: [number, number],
		modifiers: Modifier[] = [],
	) => {
		const point = await toScreen(x, y);
		await page.mouse.move(point.x, point.y);
		await expect
			.poll(() =>
				container.evaluate(
					(element, {x: clientX, y: clientY}) =>
						element.ownerDocument
							.elementFromPoint(clientX, clientY)
							?.matches('[data-remotion-studio-selected-outline-key]') ?? false,
					point,
				),
			)
			.toBe(true);
		for (const modifier of modifiers) await page.keyboard.down(modifier);
		await page.mouse.down();
		await page.mouse.up();
		for (const modifier of modifiers) await page.keyboard.up(modifier);
	};

	const pressCorner = async ({
		corner,
		hover,
		name,
		degrees,
		modifiers = [],
	}: {
		corner: RotationCorner;
		hover: [number, number] | null;
		name: string;
		degrees: number;
		modifiers?: Modifier[];
	}) => {
		const hoverPoint = await toScreen(
			...(hover ?? getLayerCenter(name, degrees)),
		);
		await page.mouse.move(hoverPoint.x, hoverPoint.y);
		const cornerPoint = await toScreen(
			...getLayerCorners(name, degrees)[cornerIndex[corner]],
		);
		const circles = studio.locator(
			`circle[data-remotion-studio-rotation-corner="${corner}"]`,
		);
		let pressed = {x: 0, y: 0};
		await expect
			.poll(async () => {
				for (const circle of await circles.all()) {
					const box = await circle.boundingBox();
					if (
						box !== null &&
						Math.hypot(
							box.x + box.width / 2 - cornerPoint.x,
							box.y + box.height / 2 - cornerPoint.y,
						) < 12
					) {
						pressed = {x: box.x + box.width / 2, y: box.y + box.height / 2};
						return true;
					}
				}

				return false;
			})
			.toBe(true);
		await page.mouse.move(pressed.x, pressed.y);
		for (const modifier of modifiers) await page.keyboard.down(modifier);
		await page.mouse.down();
		const moveTo = (deltaX: number, deltaY: number) =>
			page.mouse.move(
				pressed.x + deltaX * cornerPoint.scale,
				pressed.y + deltaY * cornerPoint.scale,
				{steps: 3},
			);
		return {pressed, moveTo};
	};

	const dragCorner = async (
		options: Parameters<typeof pressCorner>[0],
		[deltaX, deltaY]: [number, number],
	) => {
		const corner = await pressCorner(options);
		await corner.moveTo(deltaX, deltaY);
		return corner;
	};

	const getOutlineCenter = async (name: string, degrees: number) => {
		const [expectedX, expectedY] = getLayerCenter(name, degrees);
		const centers = (await canvas.readOutlines())
			.filter(({points}) => points.length === 4)
			.map(({points}) => [
				points.reduce((sum, {x}) => sum + x, 0) / 4,
				points.reduce((sum, {y}) => sum + y, 0) / 4,
			]);
		const [centerX, centerY] = centers.reduce((closest, center) =>
			Math.hypot(center[0] - expectedX, center[1] - expectedY) <
			Math.hypot(closest[0] - expectedX, closest[1] - expectedY)
				? center
				: closest,
		);
		return toScreen(centerX, centerY);
	};

	const moveAroundCenter = async (
		from: {x: number; y: number},
		name: string,
		degrees: number,
		byDegrees: number,
	) => {
		const pivot = await getOutlineCenter(name, degrees);
		let point = from;
		for (const step of [1, 2, 3]) {
			const radians = (((byDegrees * step) / 3) * Math.PI) / 180;
			point = {
				x:
					pivot.x +
					(from.x - pivot.x) * Math.cos(radians) -
					(from.y - pivot.y) * Math.sin(radians),
				y:
					pivot.y +
					(from.x - pivot.x) * Math.sin(radians) +
					(from.y - pivot.y) * Math.cos(radians),
			};
			await page.mouse.move(point.x, point.y);
		}

		return point;
	};

	const dragCornerByTinyAngle = async (name: string, degrees: number) => {
		const {pressed} = await pressCorner({
			corner: 'top-right',
			hover: null,
			name,
			degrees,
		});
		const pivot = await getOutlineCenter(name, degrees);
		const length = Math.hypot(pressed.x - pivot.x, pressed.y - pivot.y);
		const x = (pressed.x - pivot.x) / length;
		const y = (pressed.y - pivot.y) / length;
		await page.mouse.move(pressed.x + x * 20, pressed.y + y * 20, {steps: 3});
		await page.mouse.move(pressed.x - y * 0.05, pressed.y + x * 0.05, {
			steps: 3,
		});
	};

	const readPreviewRotate = (name: string) =>
		container.evaluate((element, text) => {
			const match = Array.from(element.querySelectorAll('div')).find((div) =>
				Array.from(div.childNodes).some(
					(node) =>
						node.nodeType === Node.TEXT_NODE &&
						node.textContent?.trim() === text,
				),
			);
			if (!match) throw new Error(`Expected ${text} in the preview`);
			return getComputedStyle(match).rotate;
		}, name);

	return {
		...canvas,
		clickAt,
		dragCorner,
		dragCornerByTinyAngle,
		moveAroundCenter,
		getLayerCenter,
		getLayerCorners,
		pressCorner,
		styles,
		texts,
		toScreen,
		expectPreviewRotate: (name: string, expected: string) =>
			expect.poll(() => readPreviewRotate(name)).toBe(expected),
		expectRotationSource: () =>
			canvas.expectSource(getRotationSource(styles, texts)),
		selectLayer: (name: string, degrees: number, modifiers: Modifier[] = []) =>
			clickAt(getLayerCenter(name, degrees), modifiers),
		timeline: studio.getByRole('region', {name: 'Timeline', exact: true}),
	};
};

type RotationCanvas = Awaited<ReturnType<typeof openRotationCanvas>>;

const rotatePressedLayer = async (page: Page, canvas: RotationCanvas) => {
	const {studio, styles, timeline} = canvas;
	const keyframeAt = (frame: number) =>
		timeline.getByRole('button', {
			name: `Select keyframe at frame ${frame}`,
			exact: true,
		});
	const turnCorner = (degrees: number) => ({
		corner: 'top-right' as const,
		hover: null,
		name: 'Turn',
		degrees,
	});

	await test.step('a static rotation is written with one decimal, also across 180 degrees', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('Turn', 20);
		await canvas.expectSelected('Turn');
		await canvas.dragCorner(
			{corner: 'top-left', hover: null, name: 'Turn', degrees: 20},
			[0, 120],
		);
		await canvas.expectPreviewRotate('Turn', '-49.6deg');
		await canvas.expectVisibleOutline(canvas.getLayerCorners('Turn', -49.6));
		await page.mouse.up();
		styles.Turn = ["rotate: '-49.6deg'"];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');
		styles.Turn = ["rotate: '20deg'"];
		await canvas.expectRotationSource();
		await canvas.expectPreviewRotate('Turn', '20deg');
	});

	await test.step('Shift snaps to 15 degrees, also while the pointer rests, unless snapping is off', async () => {
		await canvas.dragCorner(
			{...turnCorner(20), modifiers: ['Shift']},
			[-10, 50],
		);
		await canvas.expectPreviewRotate('Turn', '45deg');
		await page.mouse.up();
		await page.keyboard.up('Shift');
		styles.Turn = ["rotate: '45deg'"];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');

		await canvas.dragCorner(
			{...turnCorner(20), modifiers: ['Shift']},
			[10, -40],
		);
		await canvas.expectPreviewRotate('Turn', '0deg');
		await page.mouse.up();
		await page.keyboard.up('Shift');
		styles.Turn = [];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');

		await canvas.dragCorner(turnCorner(20), [-10, 50]);
		await canvas.expectPreviewRotate('Turn', '45.3deg');
		await page.keyboard.down('Shift');
		await canvas.expectPreviewRotate('Turn', '45deg');
		await page.keyboard.up('Shift');
		await canvas.expectPreviewRotate('Turn', '45.3deg');
		await page.mouse.up();
		styles.Turn = ["rotate: '45.3deg'"];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');
		styles.Turn = ["rotate: '20deg'"];
		await canvas.expectRotationSource();

		await studio.getByRole('button', {name: 'Disable snapping'}).click();
		await canvas.dragCorner(
			{...turnCorner(20), modifiers: ['Shift']},
			[-10, 50],
		);
		await canvas.expectPreviewRotate('Turn', '45.3deg');
		await page.mouse.up();
		await page.keyboard.up('Shift');
		styles.Turn = ["rotate: '45.3deg'"];
		await canvas.expectRotationSource();
		await studio.getByRole('button', {name: 'Enable snapping'}).click();
	});

	await test.step('Escape, a blur and undo while held cancel the rotation; a second drag starts from the shown value', async () => {
		await canvas.dragCorner(turnCorner(45.3), [-10, 50]);
		await canvas.expectPreviewRotate('Turn', '67.5deg');
		await page.keyboard.press('Escape');
		await canvas.expectPreviewRotate('Turn', '45.3deg');
		await page.mouse.up();
		await canvas.expectRotationSource();

		await canvas.dragCorner(turnCorner(45.3), [-10, 50]);
		await canvas.expectPreviewRotate('Turn', '67.5deg');
		await studio
			.locator('body')
			.evaluate((body) =>
				body.ownerDocument.defaultView?.dispatchEvent(new Event('blur')),
			);
		await canvas.expectPreviewRotate('Turn', '45.3deg');
		await page.mouse.up();
		await canvas.expectRotationSource();

		const {pressed} = await canvas.pressCorner(turnCorner(45.3));
		const released = await canvas.moveAroundCenter(pressed, 'Turn', 45.3, 20);
		await page.mouse.up();
		await page.mouse.down();
		await canvas.moveAroundCenter(released, 'Turn', 65.3, 15);
		await page.mouse.up();
		styles.Turn = ["rotate: '80.3deg'"];
		await canvas.expectRotationSource();

		await canvas.dragCorner(turnCorner(80.3), [-30, 30]);
		await canvas.expectPreviewRotate('Turn', '99deg');
		await page.keyboard.press('ControlOrMeta+z');
		styles.Turn = ["rotate: '65.3deg'"];
		await canvas.expectRotationSource();
		await canvas.expectPreviewRotate('Turn', '65.3deg');
		await page.mouse.up();
		await canvas.expectRotationSource();
	});

	await test.step('a keyframed rotation adds a keyframe at the playhead on the clock of the layer', async () => {
		await canvas.selectLayer('Spin', 15);
		await canvas.expectSelected('Spin');
		await expect(keyframeAt(30)).toHaveCount(1);
		const spinCorner = {
			corner: 'top-right' as const,
			hover: null,
			name: 'Spin',
			degrees: 15,
		};
		const {pressed} = await canvas.pressCorner(spinCorner);
		const released = await canvas.moveAroundCenter(pressed, 'Spin', 15, 20);
		await canvas.expectPreviewRotate('Spin', '35deg');
		await expect(keyframeAt(15)).toHaveCount(1);
		await page.mouse.up();
		await page.mouse.down();
		await canvas.moveAroundCenter(released, 'Spin', 35, 15);
		await page.mouse.up();
		styles.Spin = [withRotationKeyframe(15, '50deg', '\t\t\t\t\t')];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');
		await page.keyboard.press('ControlOrMeta+z');
		styles.Spin = [keyframedRotate];
		await canvas.expectRotationSource();
		await canvas.expectPreviewRotate('Spin', '15deg');

		await canvas.clip('Late').click();
		await canvas.expectSelected('Late');
		await canvas.dragCorner(
			{...spinCorner, name: 'Late', degrees: 9},
			[-10, 50],
		);
		await canvas.expectPreviewRotate('Late', '34.3deg');
		await page.mouse.up();
		styles.Late = [withRotationKeyframe(9, '34.3deg', '\t\t\t\t')];
		await canvas.expectRotationSource();
	});

	await test.step('the pivot is the transform origin, and the uncropped center of a cropped layer', async () => {
		await canvas.selectLayer('Pivot', 20);
		await canvas.expectSelected('Pivot');
		await canvas.dragCorner(
			{corner: 'top-right', hover: null, name: 'Pivot', degrees: 20},
			[-40, 60],
		);
		await canvas.expectPreviewRotate('Pivot', '36.6deg');
		await canvas.expectVisibleOutline(canvas.getLayerCorners('Pivot', 36.6));
		await page.mouse.up();
		styles.Pivot = ["rotate: '36.6deg'", "transformOrigin: '0% 100%'"];
		await canvas.expectRotationSource();

		await canvas.clickAt([230, 350]);
		await canvas.expectSelected('Cropped');
		await canvas.expectVisibleOutline(
			getRotatedCorners([180, 300, 100, 100], [0, 0.5], 0),
		);
		const cropped = await canvas.pressCorner({
			corner: 'top-right',
			hover: [230, 350],
			name: 'Cropped',
			degrees: 0,
		});
		await cropped.moveTo(0, 50);
		await canvas.expectPreviewRotate('Cropped', '24.9deg');
		await canvas.expectVisibleOutline(
			getRotatedCorners([180, 300, 100, 100], [0, 0.5], 24.9),
		);
		await page.mouse.up();
		styles.Cropped = ["rotate: '24.9deg'", "transformOrigin: '50% 50%'"];
		await canvas.expectRotationSource();
	});
};

const rotateSelectedLayers = async (page: Page, canvas: RotationCanvas) => {
	const {studio, styles, texts, timeline} = canvas;
	const corner = (name: string, degrees: number) => ({
		corner: 'top-right' as const,
		hover: null,
		name,
		degrees,
	});

	await test.step('the selected layers are rotated by the same angle in one edit', async () => {
		await canvas.selectLayer('A', 0);
		await canvas.selectLayer('B', 15, ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		await canvas.dragCorner(corner('A', 0), [-10, 50]);
		await canvas.expectPreviewRotate('A', '24.6deg');
		await canvas.expectPreviewRotate('B', '39.6deg');
		await page.mouse.up();
		styles.A = ["rotate: '24.6deg'"];
		styles.B = [withRotationKeyframe(15, '39.6deg', '\t\t\t\t\t')];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');
		styles.A = [];
		styles.B = [keyframedRotate];
		await canvas.expectRotationSource();
	});

	await test.step('a selected layer whose rotation does not change keeps the change of the other layer', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('Still', 10);
		await canvas.selectLayer('Tilt', 0, ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		await canvas.dragCornerByTinyAngle('Still', 10);
		await page.mouse.up();
		styles.Tilt = ["rotate: '0.999999 -0.000225 0.001274 20.000016deg'"];
		await canvas.expectRotationSource();
		await canvas.expectPreviewRotate('Still', '10deg');
		await page.keyboard.press('ControlOrMeta+z');
		styles.Tilt = ["rotate: 'x 20deg'"];
		await canvas.expectRotationSource();

		await page.keyboard.press('Escape');
		await canvas.selectLayer('Spin', 15);
		await canvas.selectLayer('Tilt', 0, ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		await canvas.dragCornerByTinyAngle('Spin', 15);
		await page.mouse.up();
		styles.Tilt = ["rotate: '0.999999 -0.000224 0.001273 20.000016deg'"];
		await canvas.expectRotationSource();
		await canvas.expectPreviewRotate('Spin', '15deg');
		await page.keyboard.press('ControlOrMeta+z');
		styles.Tilt = ["rotate: 'x 20deg'"];
		await canvas.expectRotationSource();
	});

	await test.step('a selected layer with a computed rotation is left out', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('A', 0);
		await canvas.selectLayer('Fixed', 0, ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		await canvas.dragCorner(corner('A', 0), [-10, 50]);
		await page.mouse.up();
		styles.A = ["rotate: '24.6deg'"];
		await canvas.expectRotationSource();
		await canvas.expectPreviewRotate('Fixed', '0deg');
		await canvas.expectSelectedCount(2);
		await page.keyboard.press('ControlOrMeta+z');
		styles.A = [];
		await canvas.expectRotationSource();
	});

	await test.step('a child of a rotated parent rotates around its own center, and a press on the parent selects and rotates it', async () => {
		await page.keyboard.press('Escape');
		await canvas.clickAt([1085, 370]);
		await canvas.expectSelected('Child');
		await canvas.dragCorner(
			{corner: 'top-right', hover: [1085, 370], name: 'Child', degrees: 30},
			[-10, 30],
		);
		await canvas.expectPreviewRotate('Child', '28.7deg');
		await page.mouse.up();
		styles.Child = ["rotate: '28.7deg'"];
		await canvas.expectRotationSource();

		await canvas.dragCorner(
			{corner: 'top-right', hover: [1050, 430], name: 'Parent', degrees: 30},
			[-10, 50],
		);
		await page.mouse.up();
		styles.Parent = ["rotate: '48.4deg'"];
		await canvas.expectRotationSource();
		await page.mouse.move(0, 0);
		await canvas.expectVisibleOutline(canvas.getLayerCorners('Parent', 48.4));
	});

	await test.step('a press with Ctrl or Cmd toggles the selection and does not rotate', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('A', 0);
		await canvas.dragCorner(
			{...corner('Turn', 20), modifiers: ['ControlOrMeta']},
			[-10, 50],
		);
		await page.mouse.up();
		await page.keyboard.up('ControlOrMeta');
		await canvas.expectSelectedCount(2);
		await canvas.expectPreviewRotate('Turn', '20deg');
		await canvas.expectRotationSource();
	});

	await test.step('a corner of a layer whose keyframe is selected rotates only that layer', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('Spin', 15);
		await timeline
			.getByRole('button', {name: 'Expand track properties'})
			.first()
			.click();
		await timeline
			.getByRole('button', {name: 'Select keyframe at frame 30', exact: true})
			.click();
		await canvas.dragCorner(corner('Spin', 15), [-10, 50]);
		await page.mouse.up();
		styles.Spin = [withRotationKeyframe(15, '40.4deg', '\t\t\t\t\t')];
		await canvas.expectRotationSource();
		await expect(
			studio.getByText('Remove keyframe', {exact: true}),
		).toBeVisible();
		await page.keyboard.press('ControlOrMeta+z');
		styles.Spin = [keyframedRotate];
		await canvas.expectRotationSource();
	});

	await test.step('a press saves unsaved text of the previous layer and does not rotate', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('A', 0);
		await canvas.textField.fill('Ab');
		await canvas.dragCorner(corner('Turn', 20), [-10, 50]);
		await page.mouse.up();
		texts.A = 'Ab';
		await canvas.expectRotationSource();
		await canvas.expectSelected('Turn');
		await canvas.expectPreviewRotate('Turn', '20deg');
	});
};

const rotateInRotationMode = async (page: Page, canvas: RotationCanvas) => {
	const {studio, styles, timeline} = canvas;
	const rotationGroup = studio
		.getByRole('group', {name: 'Rotation', exact: true})
		.first();
	const surface = studio.locator('[data-remotion-studio-canvas-rotation]');
	const readSvgCursor = () =>
		surface.evaluate(
			(polygon) => (polygon as SVGElement).ownerSVGElement?.style.cursor,
		);
	const dragSurface = async (
		[x, y]: [number, number],
		[deltaX, deltaY]: [number, number],
		modifiers: Modifier[] = [],
	) => {
		const point = await canvas.toScreen(x, y);
		await page.mouse.move(point.x, point.y);
		for (const modifier of modifiers) await page.keyboard.down(modifier);
		await page.mouse.down();
		await page.mouse.move(
			point.x + deltaX * point.scale,
			point.y + deltaY * point.scale,
			{steps: 3},
		);
	};

	await test.step('a 2D rotation rotates around the pivot, Shift snaps to absolute 15 degree steps', async () => {
		await canvas.selectLayer('Turn', 20);
		await canvas.expectSelected('Turn');
		await rotationGroup.click();
		await expect(surface).toHaveCount(1);
		await dragSurface([240, 130], [0, 40]);
		await canvas.expectPreviewRotate('Turn', '53.8deg');
		expect(await readSvgCursor()).toContain('url(');
		await page.mouse.up();
		styles.Turn = ["rotate: '53.8deg'"];
		await canvas.expectRotationSource();
		expect(await readSvgCursor()).toBe('');
		await page.keyboard.press('ControlOrMeta+z');
		styles.Turn = ["rotate: '20deg'"];
		await canvas.expectRotationSource();

		await dragSurface([240, 130], [0, 40], ['Shift']);
		await canvas.expectPreviewRotate('Turn', '60deg');
		await page.mouse.up();
		await page.keyboard.up('Shift');
		styles.Turn = ["rotate: '60deg'"];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');
		styles.Turn = ["rotate: '20deg'"];
		await canvas.expectRotationSource();
	});

	await test.step('Escape and a blur cancel the rotation, Ctrl or Cmd moves the layer instead', async () => {
		await dragSurface([240, 130], [0, 40]);
		await canvas.expectPreviewRotate('Turn', '53.8deg');
		await page.keyboard.press('Escape');
		await canvas.expectPreviewRotate('Turn', '20deg');
		await page.mouse.up();
		expect(await readSvgCursor()).toBe('');

		await dragSurface([240, 130], [0, 40]);
		await canvas.expectPreviewRotate('Turn', '53.8deg');
		await studio
			.locator('body')
			.evaluate((body) =>
				body.ownerDocument.defaultView?.dispatchEvent(new Event('blur')),
			);
		await canvas.expectPreviewRotate('Turn', '20deg');
		await page.mouse.up();
		await canvas.expectRotationSource();

		await page.keyboard.down('ControlOrMeta');
		await dragSurface([240, 130], [30, 0]);
		await page.mouse.up();
		await page.keyboard.up('ControlOrMeta');
		styles.Turn = ["rotate: '20deg'", "translate: '30px 0px'"];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');
		styles.Turn = ["rotate: '20deg'"];
		await canvas.expectRotationSource();
	});

	await test.step('the transform origin marker is drawn at the pivot', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('Pivot', 20);
		await canvas.expectSelected('Pivot');
		await rotationGroup.click();
		await expect(surface).toHaveCount(1);
		const pivot = await canvas.toScreen(
			...canvas.getLayerCorners('Pivot', 20)[cornerIndex['bottom-left']],
		);
		const marker = studio.locator(
			'[data-remotion-studio-transform-origin-handle] circle',
		);
		await expect
			.poll(async () => {
				const box = await marker.boundingBox();
				return box === null
					? null
					: Math.hypot(
							box.x + box.width / 2 - pivot.x,
							box.y + box.height / 2 - pivot.y,
						) < 2;
			})
			.toBe(true);
	});

	await test.step('in 3D mode a drag tilts around X and Y, Shift snaps each axis', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('A', 0);
		await canvas.expectSelected(canvas.texts.A);
		await page.keyboard.press('r');
		await expect(surface).toHaveCount(1);
		await dragSurface([520, 350], [40, 20]);
		await page.mouse.up();
		styles.A = ["rotate: '-0.443603 0.893221 -0.073301 20.961801deg'"];
		await canvas.expectRotationSource();
		await dragSurface([520, 350], [10, 4], ['Shift']);
		await page.mouse.up();
		await page.keyboard.up('Shift');
		styles.A = ["rotate: '-0.437934 0.891316 -0.117344 33.463862deg'"];
		await canvas.expectRotationSource();

		await page.keyboard.press('Escape');
		await canvas.selectLayer('Tilt', 0);
		await canvas.expectSelected('Tilt');
		await expect(
			studio.getByRole('button', {
				name: '3D controls are required by the current transform values',
			}),
		).toBeVisible();
		await rotationGroup.click();
		await expect(surface).toHaveCount(1);
		await dragSurface([520, 590], [40, 20]);
		await page.mouse.up();
		styles.Tilt = ["rotate: '0.488544 0.868797 0.080727 21.537486deg'"];
		await canvas.expectRotationSource();
	});

	await test.step('with a keyframe selected, the keyframe at the playhead is written', async () => {
		await page.keyboard.press('Escape');
		await canvas.selectLayer('Spin', 15);
		await rotationGroup.click();
		await timeline
			.getByRole('button', {name: 'Select keyframe at frame 0', exact: true})
			.first()
			.click();
		await expect(surface).toHaveCount(1);
		await dragSurface([540, 130], [0, 40]);
		await canvas.expectPreviewRotate('Spin', '48.9deg');
		await page.mouse.up();
		styles.Spin = [withRotationKeyframe(15, '48.9deg', '\t\t\t\t\t')];
		await canvas.expectRotationSource();
		await page.keyboard.press('ControlOrMeta+z');
		styles.Spin = [keyframedRotate];
		await canvas.expectRotationSource();
	});
};

test('rotation corners and the rotation surface rotate the pressed or the selected layers', async ({
	page,
}) => {
	const canvas = await openRotationCanvas(page);
	await test.step('a rotation corner rotates the selected layers that can be rotated', () =>
		rotateSelectedLayers(page, canvas));
	await test.step('the rotation surface rotates the layer in rotation mode', () =>
		rotateInRotationMode(page, canvas));
	await test.step('a rotation corner rotates the pressed layer around its pivot', () =>
		rotatePressedLayer(page, canvas));
});

type CropHandle =
	| 'left'
	| 'right'
	| 'top'
	| 'bottom'
	| 'top-left'
	| 'top-right'
	| 'bottom-right'
	| 'bottom-left';

type Point = [number, number];

const cropHandleCursors: Record<CropHandle, string> = {
	left: 'ew-resize',
	right: 'ew-resize',
	top: 'ns-resize',
	bottom: 'ns-resize',
	'top-left': 'nwse-resize',
	'bottom-right': 'nwse-resize',
	'top-right': 'nesw-resize',
	'bottom-left': 'nesw-resize',
};

// A layer's props and style entries in the order the codemod writes them.
type CropLayerState = {
	readonly position: string;
	readonly attributes: [string, string][];
	readonly styles: [string, string][];
	// Props that the codemod adds go after the style.
	readonly addedAttributes: [string, string][];
	text: string;
};

const setEntry = (entries: [string, string][], key: string, value: string) => {
	const entry = entries.find(([name]) => name === key);
	if (entry) {
		entry[1] = value;
	} else {
		entries.push([key, value]);
	}
};

const setAttribute = (state: CropLayerState, key: string, value: string) => {
	setEntry(
		state.attributes.some(([name]) => name === key)
			? state.attributes
			: state.addedAttributes,
		key,
		value,
	);
};

const getCropFixture = (): Record<string, CropLayerState> => ({
	Box: {
		position: 'left: 60, top: 60, width: 200, height: 100',
		attributes: [],
		styles: [],
		addedAttributes: [],
		text: 'Box',
	},
	Anim: {
		position: 'left: 340, top: 60, width: 200, height: 100',
		attributes: [
			['cropLeft', '{interpolate(frame, [0, 30], [0, 0.4])}'],
			['cropTop', '{interpolate(frame, [0, 30], [0, 0.2])}'],
		],
		styles: [],
		addedAttributes: [],
		text: 'Anim',
	},
	Late: {
		position: 'left: 620, top: 60, width: 200, height: 100',
		attributes: [['cropLeft', '{interpolate(frame, [0, 30], [0, 0.4])}']],
		styles: [],
		addedAttributes: [],
		text: 'Late',
	},
	Corner: {
		position: 'left: 900, top: 60, width: 200, height: 100',
		attributes: [],
		styles: [['transformOrigin', "'0% 0%'"]],
		addedAttributes: [],
		text: 'Corner',
	},
	Turned: {
		position: 'left: 80, top: 280, width: 200, height: 100',
		attributes: [],
		styles: [['rotate', "'30deg'"]],
		addedAttributes: [],
		text: 'Turned',
	},
	Big: {
		position: 'left: 420, top: 300, width: 200, height: 100',
		attributes: [],
		styles: [['scale', '1.5']],
		addedAttributes: [],
		text: 'Big',
	},
	Parent: {
		position: 'left: 760, top: 260, width: 300, height: 200',
		attributes: [],
		styles: [['rotate', "'20deg'"]],
		addedAttributes: [],
		text: 'Parent',
	},
	Child: {
		position: 'left: 90, top: 70, width: 120, height: 60',
		attributes: [],
		styles: [],
		addedAttributes: [],
		text: 'Child',
	},
	Twin: {
		position: 'left, top: 540, width: 200, height: 100',
		attributes: [['cropLeft', '{interpolate(frame, [0, 30], [0, 0.3])}']],
		styles: [],
		addedAttributes: [],
		text: 'Twin',
	},
	Fixed: {
		position: 'left: 1040, top: 560, width: 200, height: 100',
		attributes: [['cropLeft', '{1 > 0 ? 0.1 : 0}']],
		styles: [],
		addedAttributes: [],
		text: 'Fixed',
	},
});

const getCropSource = (layers: Record<string, CropLayerState>) => {
	const div = (name: string, indent: string, children: string | null) => {
		const {position, attributes, styles, addedAttributes, text} = layers[name];
		return `${indent}<Interactive.Div\n${indent}\tname="${name}"\n${attributes
			.map(([key, value]) => `${indent}\t${key}=${value}\n`)
			.join('')}${indent}\tstyle={{\n${indent}\t\t${[
			"position: 'absolute'",
			...position.split(', '),
			"background: 'orange'",
			...styles.map(([key, value]) => `${key}: ${value}`),
		].join(`,\n${indent}\t\t`)}\n${indent}\t}}\n${addedAttributes
			.map(([key, value]) => `${indent}\t${key}=${value}\n`)
			.join('')}${indent}>${children ?? text}</Interactive.Div>`;
	};

	return `import React from 'react';
import {Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';

const Clock: React.FC = () => <div>Frame: {useCurrentFrame()}</div>;

const Late: React.FC = () => {
	const frame = useCurrentFrame();
	return (
${div('Late', '\t\t', null)}
	);
};

const Twin: React.FC<{readonly left: number}> = ({left}) => {
	const frame = useCurrentFrame();
	return (
${div('Twin', '\t\t', null)}
	);
};

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Clock />
${['Box', 'Anim', 'Corner', 'Turned', 'Big', 'Parent', 'Fixed']
	.map((name) =>
		div(
			name,
			'\t\t\t',
			name === 'Parent'
				? `\n\t\t\t\tParent\n${div('Child', '\t\t\t\t', null)}\n\t\t\t`
				: null,
		),
	)
	.join('\n')}
			<Sequence name="Later" from={6} layout="none">
				<Late />
			</Sequence>
			<Twin left={60} />
			<Sequence from={5} layout="none">
				<Twin left={360} />
			</Sequence>
		</>
	);
};
`;
};

const transformPoints = (
	points: Point[],
	{pivot, degrees, scale}: {pivot: Point; degrees: number; scale: number},
): Point[] => {
	const radians = (degrees * Math.PI) / 180;
	return points.map(([x, y]) => {
		const dx = (x - pivot[0]) * scale;
		const dy = (y - pivot[1]) * scale;
		return [
			pivot[0] + dx * Math.cos(radians) - dy * Math.sin(radians),
			pivot[1] + dx * Math.sin(radians) + dy * Math.cos(radians),
		];
	});
};

const boxPoints = (
	x: number,
	y: number,
	width: number,
	height: number,
): Point[] => [
	[x, y],
	[x + width, y],
	[x + width, y + height],
	[x, y + height],
];

const getCropHandlePoint = (quad: Point[], handle: CropHandle): Point => {
	const [topLeft, topRight, bottomRight, bottomLeft] = quad;
	const mid = (a: Point, b: Point): Point => [
		(a[0] + b[0]) / 2,
		(a[1] + b[1]) / 2,
	];
	return {
		'top-left': topLeft,
		'top-right': topRight,
		'bottom-right': bottomRight,
		'bottom-left': bottomLeft,
		top: mid(topLeft, topRight),
		right: mid(topRight, bottomRight),
		bottom: mid(bottomLeft, bottomRight),
		left: mid(topLeft, bottomLeft),
	}[handle];
};

const openCropCanvas = async (page: Page) => {
	const layers = getCropFixture();
	const fixture = getCropSource(getCropFixture());
	const canvas = await openCanvas(page, fixture, 15);
	const {studio} = canvas;
	const container = studio.locator('.remotion-studio-composition-container');
	const inspector = studio.locator('[data-remotion-inspector-background]');

	const toScreen = async ([x, y]: Point) => {
		const {scale, ...origin} = await canvas.getCanvasBox();
		return {x: origin.x + x * scale, y: origin.y + y * scale, scale};
	};

	const elementAt = async (point: Point) => {
		const screen = await toScreen(point);
		return container.evaluate((element, {x, y}) => {
			const hit = element.ownerDocument.elementFromPoint(x, y);
			return {
				outline:
					hit?.matches('[data-remotion-studio-selected-outline-key]') ?? false,
				cursor: hit?.getAttribute('cursor') ?? null,
				tag: hit?.tagName ?? null,
			};
		}, screen);
	};

	const clickAt = async (point: Point, modifiers: Modifier[] = []) => {
		const screen = await toScreen(point);
		await page.mouse.move(screen.x, screen.y);
		await expect.poll(async () => (await elementAt(point)).outline).toBe(true);
		for (const modifier of modifiers) await page.keyboard.down(modifier);
		await page.mouse.down();
		await page.mouse.up();
		for (const modifier of modifiers) await page.keyboard.up(modifier);
	};

	const openMenuAt = async (point: Point) => {
		await clickAt(point);
		await page.mouse.down({button: 'right'});
		await page.mouse.up({button: 'right'});
	};

	// The anchors of the crop handles that are drawn, in composition pixels:
	// the middle of an edge handle, the corner of a corner handle.
	const readCropHandles = () =>
		container.evaluate((element, width) => {
			const origin = element.getBoundingClientRect();
			const scale = origin.width / width;
			return Array.from(
				element.ownerDocument.querySelectorAll(
					'svg path[pointer-events="stroke"]',
				),
			).flatMap((path) => {
				const cursor = path.getAttribute('cursor');
				const matrix = (path as SVGPathElement).getScreenCTM();
				const numbers = (path.getAttribute('d') ?? '')
					.split(/[ML ]+/)
					.filter(Boolean)
					.map(Number);
				if (cursor === null || matrix === null) return [];
				const points: [number, number][] = [];
				for (let i = 0; i < numbers.length; i += 2) {
					const screen = new DOMPoint(
						numbers[i],
						numbers[i + 1],
					).matrixTransform(matrix);
					points.push([
						(screen.x - origin.x) / scale,
						(screen.y - origin.y) / scale,
					]);
				}

				const anchor =
					points.length === 3
						? points[1]
						: [
								(points[0][0] + points[1][0]) / 2,
								(points[0][1] + points[1][1]) / 2,
							];
				return [{cursor, anchor}];
			});
		}, compositionWidth);

	const hasCropHandlesAt = async (quad: Point[]) => {
		const handles = await readCropHandles();
		return (Object.keys(cropHandleCursors) as CropHandle[]).every((handle) => {
			const [x, y] = getCropHandlePoint(quad, handle);
			return handles.some(
				({cursor, anchor}) =>
					cursor === cropHandleCursors[handle] &&
					Math.hypot(anchor[0] - x, anchor[1] - y) < 1,
			);
		});
	};

	const expectCropHandles = (quad: Point[]) =>
		expect.poll(() => hasCropHandlesAt(quad)).toBe(true);

	const expectNoCropHandles = () =>
		expect.poll(async () => (await readCropHandles()).length).toBe(0);

	// Presses a crop handle of the visible part `quad`, and moves by a distance
	// in composition pixels.
	const pressCropHandle = async (quad: Point[], handle: CropHandle) => {
		const point = getCropHandlePoint(quad, handle);
		const screen = await toScreen(point);
		await page.mouse.move(screen.x, screen.y);
		await expectCropHandles(quad);
		await expect
			.poll(async () => (await elementAt(point)).cursor)
			.toBe(cropHandleCursors[handle]);
		await page.mouse.down();
		return {
			moveBy: (deltaX: number, deltaY: number, steps = 3) =>
				page.mouse.move(
					screen.x + deltaX * screen.scale,
					screen.y + deltaY * screen.scale,
					{steps},
				),
		};
	};

	const dragCropHandle = async (
		quad: Point[],
		handle: CropHandle,
		[deltaX, deltaY]: Point,
	) => {
		const pressed = await pressCropHandle(quad, handle);
		await pressed.moveBy(deltaX, deltaY);
		return pressed;
	};

	const readFile = () =>
		page.evaluate(
			() =>
				(
					window as typeof window & {
						__browserStudioProject: {files: Record<string, string>};
					}
				).__browserStudioProject.files['/project/src/Layers.tsx'],
		);

	// The props and style of a layer as written, read with a tolerance because
	// the pointer lands on fractional pixels.
	const readLayer = async (name: string) => {
		const file = await readFile();
		const start = file.indexOf(`name="${name}"`);
		const block = file.slice(start, file.indexOf('</Interactive.Div>', start));
		const read = (pattern: RegExp) => pattern.exec(block)?.[1] ?? null;
		return {
			cropLeft: read(/cropLeft=\{([^\n]*)\}\n/),
			cropRight: read(/cropRight=\{([^\n]*)\}\n/),
			cropTop: read(/cropTop=\{([^\n]*)\}\n/),
			cropBottom: read(/cropBottom=\{([^\n]*)\}\n/),
			transformOrigin: read(/transformOrigin: '([^']*)'/),
		};
	};

	type CropKey = 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom';

	// Waits until the written crop of a layer is close to `expected`, stores the
	// written text in the layer state, and returns the written numbers. A
	// keyframed field is read as the value of its keyframe at `keyframeAt`.
	const expectWrittenCrop = async (
		name: string,
		expected: Partial<Record<CropKey, number>>,
		{
			keyframeAt = null,
			tolerance = 0.01,
		}: {
			keyframeAt?: {frame: number; to: string} | null;
			tolerance?: number;
		} = {},
	) => {
		const parse = (text: string | null) => {
			if (text === null) return null;
			if (keyframeAt === null) return Number(text);
			const match = new RegExp(
				`^interpolate\\(frame, \\[0, ${keyframeAt.frame}, 30\\], \\[0, ([\\d.]+), ${keyframeAt.to.replace('.', '\\.')}\\]\\)$`,
			).exec(text);
			return match ? Number(match[1]) : null;
		};

		let written: Record<string, number> = {};
		await expect
			.poll(async () => {
				const current = await readLayer(name);
				written = {};
				for (const [key, value] of Object.entries(expected) as [
					CropKey,
					number,
				][]) {
					const number = parse(current[key]);
					if (number === null || Math.abs(number - value) > tolerance) {
						return `${key}: ${current[key]}`;
					}

					written[key] = number;
				}

				return 'written';
			})
			.toBe('written');
		const writtenLayer = await readLayer(name);
		for (const key of Object.keys(expected) as CropKey[]) {
			setAttribute(layers[name], key, `{${writtenLayer[key]}}`);
			// Up to four decimals.
			expect(Number((written[key] * 10000).toFixed(6)) % 1).toBe(0);
		}

		return {written, origin: writtenLayer.transformOrigin};
	};

	// The origin that follows the center of the crop, as written.
	const expectOriginAtCropCenter = async (
		name: string,
		crop: Record<CropKey, number>,
	) => {
		const {transformOrigin} = await readLayer(name);
		const [x, y] = (transformOrigin ?? '').split(' ').map(parseFloat);
		expect(
			Math.abs(x - ((crop.cropLeft + 1 - crop.cropRight) / 2) * 100),
		).toBeLessThan(0.01);
		expect(
			Math.abs(y - ((crop.cropTop + 1 - crop.cropBottom) / 2) * 100),
		).toBeLessThan(0.01);
		setEntry(layers[name].styles, 'transformOrigin', `'${transformOrigin}'`);
	};

	const readPreviewClip = (text: string, index: number) =>
		container.evaluate(
			(element, {text: wanted, index: at}) =>
				Array.from(element.querySelectorAll('div'))
					.filter((div) =>
						Array.from(div.childNodes).some(
							(node) =>
								node.nodeType === Node.TEXT_NODE &&
								node.textContent?.trim() === wanted,
						),
					)
					.map((div) => ({
						clipPath: getComputedStyle(div).clipPath,
						cropPreview: div.hasAttribute('data-remotion-studio-crop-preview'),
					}))[at],
			{text, index},
		);

	return {
		...canvas,
		clickAt,
		dragCropHandle,
		expectCropHandles,
		expectNoCropHandles,
		expectOriginAtCropCenter,
		expectWrittenCrop,
		fixture,
		inspector,
		layers,
		openMenuAt,
		pressCropHandle,
		readPreviewClip,
		expectCropSource: () => canvas.expectSource(getCropSource(layers)),
		resetLayers: () => Object.assign(layers, getCropFixture()),
		scaleEdges: studio.locator('line[data-remotion-studio-scale-edge]'),
		rotationCorners: studio.locator(
			'circle[data-remotion-studio-rotation-corner]',
		),
		timeline: studio.getByRole('region', {name: 'Timeline', exact: true}),
	};
};

test('crop handles crop the layer in crop mode', async ({page}) => {
	const canvas = await openCropCanvas(page);
	const {studio, layers, timeline} = canvas;
	const menuItem = (name: string) =>
		studio.getByRole('button', {name, exact: true});
	const undo = () => page.keyboard.press('ControlOrMeta+z');
	const box = boxPoints(60, 60, 200, 100);
	const cropOfBox = ({
		cropLeft = 0,
		cropRight = 0,
		cropTop = 0,
		cropBottom = 0,
	}: Partial<
		Record<'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom', number>
	>) =>
		boxPoints(
			60 + cropLeft * 200,
			60 + cropTop * 100,
			(1 - cropLeft - cropRight) * 200,
			(1 - cropTop - cropBottom) * 100,
		);
	const blur = () =>
		studio
			.locator('body')
			.evaluate((body) =>
				body.ownerDocument.defaultView?.dispatchEvent(new Event('blur')),
			);

	await test.step('the canvas menu enters crop mode, which replaces the scale edges and rotation corners', async () => {
		await canvas.clickAt([160, 110]);
		await canvas.expectSelected('Box');
		await expect(canvas.scaleEdges).toHaveCount(4);
		await expect(canvas.rotationCorners).toHaveCount(4);
		await canvas.openMenuAt([160, 110]);
		await menuItem('Crop').click();
		await canvas.expectCropHandles(box);
		await expect(canvas.scaleEdges).toHaveCount(0);
		await expect(canvas.rotationCorners).toHaveCount(0);
		await expect
			.poll(async () => (await canvas.readPreviewClip('Box', 0)).cropPreview)
			.toBe(true);
	});

	await test.step('a 1 pixel move crops, a press without a move writes nothing', async () => {
		const pressed = await canvas.pressCropHandle(box, 'left');
		await pressed.moveBy(1.5, 0, 1);
		await page.mouse.up();
		const {written} = await canvas.expectWrittenCrop(
			'Box',
			{cropLeft: 0.0075},
			{tolerance: 0.005},
		);
		expect(written.cropLeft).toBeGreaterThan(0);
		await canvas.expectOriginAtCropCenter('Box', {
			cropLeft: written.cropLeft,
			cropRight: 0,
			cropTop: 0,
			cropBottom: 0,
		});
		await canvas.expectCropSource();

		await canvas.pressCropHandle(cropOfBox(written), 'right');
		await page.mouse.up();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('each edge and corner crops with up to four decimals, Shift changes nothing, the origin follows the center of the crop', async () => {
		const crop = {cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0};
		const drags: [CropHandle, Point, Partial<typeof crop>, boolean][] = [
			['left', [30, 0], {cropLeft: 0.15}, false],
			['right', [-30, 0], {cropRight: 0.15}, false],
			['top', [0, 20], {cropTop: 0.2}, false],
			['bottom', [0, -20], {cropBottom: 0.2}, false],
			['top-left', [10, 10], {cropLeft: 0.2, cropTop: 0.3}, false],
			['top-right', [-10, 10], {cropRight: 0.2, cropTop: 0.4}, false],
			['bottom-right', [-10, -10], {cropRight: 0.25, cropBottom: 0.3}, false],
			['bottom-left', [10, -10], {cropLeft: 0.25, cropBottom: 0.4}, true],
		];
		const sources = [canvas.fixture];
		const writtenValues: number[] = [];
		for (const [handle, delta, expected, shift] of drags) {
			if (shift) await page.keyboard.down('Shift');
			await canvas.dragCropHandle(cropOfBox(crop), handle, delta);
			await canvas.expectVisibleOutline(cropOfBox({...crop, ...expected}));
			await page.mouse.up();
			if (shift) await page.keyboard.up('Shift');
			const {written} = await canvas.expectWrittenCrop('Box', expected);
			writtenValues.push(...Object.values(written));
			Object.assign(crop, written);
			await canvas.expectOriginAtCropCenter('Box', crop);
			await canvas.expectCropSource();
			await canvas.expectVisibleOutline(cropOfBox(crop));
			sources.push(getCropSource(layers));
		}

		// The fourth decimal is used, not only allowed.
		expect(
			writtenValues.some((value) => Math.round(value * 1000) !== value * 1000),
		).toBe(true);

		// One undo step per drag, with the crop and the origin together.
		sources.pop();
		for (const source of sources.reverse()) {
			await undo();
			await canvas.expectSource(source);
		}

		canvas.resetLayers();
		await canvas.expectVisibleOutline(box);
	});

	await test.step('the left edge stops before the right edge, the top edge before the bottom edge', async () => {
		await canvas.dragCropHandle(box, 'left', [400, 0]);
		await page.mouse.up();
		setAttribute(layers.Box, 'cropLeft', '{0.995}');
		setEntry(layers.Box.styles, 'transformOrigin', "'99.75% 50%'");
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();

		await canvas.dragCropHandle(box, 'top', [0, 300]);
		await page.mouse.up();
		setAttribute(layers.Box, 'cropTop', '{0.99}');
		setEntry(layers.Box.styles, 'transformOrigin', "'50% 99.5%'");
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('Escape, a blur and undo while held cancel the crop; a second drag right after the first starts from its value', async () => {
		await canvas.dragCropHandle(box, 'left', [30, 0]);
		await canvas.expectVisibleOutline(cropOfBox({cropLeft: 0.15}));
		await page.keyboard.press('Escape');
		await canvas.expectVisibleOutline(box);
		await page.mouse.up();
		await canvas.expectCropSource();
		await canvas.expectCropHandles(box);

		await canvas.dragCropHandle(box, 'left', [30, 0]);
		await canvas.expectVisibleOutline(cropOfBox({cropLeft: 0.15}));
		await blur();
		await canvas.expectVisibleOutline(box);
		await page.mouse.up();
		await canvas.expectCropSource();

		const first = await canvas.dragCropHandle(box, 'left', [30, 0]);
		await page.mouse.up();
		await page.mouse.down();
		await first.moveBy(50, 0);
		await page.mouse.up();
		const {written} = await canvas.expectWrittenCrop('Box', {cropLeft: 0.25});
		await canvas.expectOriginAtCropCenter('Box', {
			cropLeft: written.cropLeft,
			cropRight: 0,
			cropTop: 0,
			cropBottom: 0,
		});
		await canvas.expectCropSource();

		await canvas.dragCropHandle(cropOfBox(written), 'left', [20, 0]);
		await canvas.expectVisibleOutline(cropOfBox({cropLeft: 0.35}));
		await undo();
		await canvas.expectVisibleOutline(cropOfBox({cropLeft: 0.15}));
		await page.mouse.up();
		const back = await canvas.expectWrittenCrop('Box', {cropLeft: 0.15});
		await canvas.expectOriginAtCropCenter('Box', {
			cropLeft: back.written.cropLeft,
			cropRight: 0,
			cropTop: 0,
			cropBottom: 0,
		});
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('Escape leaves crop mode and keeps the layer selected, a click on another layer leaves it too', async () => {
		await canvas.expectCropHandles(box);
		await page.keyboard.press('Escape');
		await canvas.expectNoCropHandles();
		await canvas.expectSelected('Box');
		await expect(canvas.scaleEdges).toHaveCount(4);
		await expect
			.poll(async () => (await canvas.readPreviewClip('Box', 0)).cropPreview)
			.toBe(false);

		await canvas.openMenuAt([160, 110]);
		await menuItem('Crop').click();
		await canvas.expectCropHandles(box);
		await canvas.clickAt([1000, 110]);
		await canvas.expectSelected('Corner');
		await canvas.expectNoCropHandles();
	});

	await test.step('a keyframed crop gets a keyframe at the playhead, its other keyframed fields get none', async () => {
		await page.keyboard.press('Escape');
		await timeline.getByText('Anim', {exact: true}).click({button: 'right'});
		await menuItem('Crop').click();
		const anim = boxPoints(380, 70, 160, 90);
		await canvas.dragCropHandle(anim, 'left', [20, 0]);
		await canvas.expectVisibleOutline(boxPoints(400, 70, 140, 90));
		await page.mouse.up();
		const {written} = await canvas.expectWrittenCrop(
			'Anim',
			{cropLeft: 0.3},
			{keyframeAt: {frame: 15, to: '0.4'}},
		);
		await canvas.expectOriginAtCropCenter('Anim', {
			cropLeft: written.cropLeft,
			cropRight: 0,
			cropTop: 0.1,
			cropBottom: 0,
		});
		await canvas.expectCropSource();

		await timeline
			.getByRole('button', {name: 'Expand track properties'})
			.first()
			.click();
		await timeline
			.getByRole('button', {name: 'Select keyframe at frame 15', exact: true})
			.first()
			.click();
		const cropped = boxPoints(
			340 + written.cropLeft * 200,
			70,
			200 - written.cropLeft * 200,
			90,
		);
		await canvas.dragCropHandle(cropped, 'left', [20, 0]);
		await page.mouse.up();
		const second = await canvas.expectWrittenCrop(
			'Anim',
			{cropLeft: 0.4},
			{keyframeAt: {frame: 15, to: '0.4'}},
		);
		await canvas.expectOriginAtCropCenter('Anim', {
			cropLeft: second.written.cropLeft,
			cropRight: 0,
			cropTop: 0.1,
			cropBottom: 0,
		});
		await canvas.expectCropSource();
		await undo();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('a crop on a shifted clock gets a keyframe at the local frame', async () => {
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await canvas.clip('Late').click();
		await canvas.expectSelected('Late');
		await canvas.inspector
			.getByRole('group', {name: 'Crop left', exact: true})
			.click();
		await canvas.dragCropHandle(boxPoints(644, 60, 176, 100), 'left', [20, 0]);
		await canvas.expectVisibleOutline(boxPoints(664, 60, 156, 100));
		await page.mouse.up();
		const {written} = await canvas.expectWrittenCrop(
			'Late',
			{cropLeft: 0.22},
			{keyframeAt: {frame: 9, to: '0.4'}},
		);
		await canvas.expectOriginAtCropCenter('Late', {
			cropLeft: written.cropLeft,
			cropRight: 0,
			cropTop: 0,
			cropBottom: 0,
		});
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('a custom transform origin does not follow the crop', async () => {
		await page.keyboard.press('Escape');
		await canvas.openMenuAt([1000, 110]);
		await menuItem('Crop').click();
		await canvas.dragCropHandle(boxPoints(900, 60, 200, 100), 'left', [20, 0]);
		await page.mouse.up();
		await canvas.expectWrittenCrop('Corner', {cropLeft: 0.1});
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('rotated, scaled and nested layers are cropped along their own axes', async () => {
		await page.keyboard.press('Escape');
		await canvas.openMenuAt([180, 330]);
		await menuItem('Crop').click();
		const turned = (cropRight: number) => {
			const width = 200 * (1 - cropRight);
			return transformPoints(boxPoints(80, 280, width, 100), {
				pivot: [80 + width / 2, 330],
				degrees: 30,
				scale: 1,
			});
		};

		const angle = Math.PI / 6;
		await canvas.dragCropHandle(turned(0), 'right', [
			-30 * Math.cos(angle),
			-30 * Math.sin(angle),
		]);
		await canvas.expectVisibleOutline(turned(0.15));
		await page.mouse.up();
		const turnedCrop = await canvas.expectWrittenCrop('Turned', {
			cropRight: 0.15,
		});
		await canvas.expectOriginAtCropCenter('Turned', {
			cropLeft: 0,
			cropRight: turnedCrop.written.cropRight,
			cropTop: 0,
			cropBottom: 0,
		});
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();

		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await canvas.openMenuAt([520, 350]);
		await menuItem('Crop').click();
		const big = (cropBottom: number) => {
			const height = 100 * (1 - cropBottom);
			return transformPoints(boxPoints(420, 300, 200, height), {
				pivot: [520, 300 + height / 2],
				degrees: 0,
				scale: 1.5,
			});
		};

		await canvas.dragCropHandle(big(0), 'bottom', [0, -30]);
		await canvas.expectVisibleOutline(big(0.2));
		await page.mouse.up();
		const bigCrop = await canvas.expectWrittenCrop('Big', {cropBottom: 0.2});
		await canvas.expectOriginAtCropCenter('Big', {
			cropLeft: 0,
			cropRight: 0,
			cropTop: 0,
			cropBottom: bigCrop.written.cropBottom,
		});
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();

		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await canvas.openMenuAt([910, 360]);
		await canvas.expectSelected('Child');
		await menuItem('Crop').click();
		const child = (cropLeft: number, cropTop: number) =>
			transformPoints(
				boxPoints(
					850 + 120 * cropLeft,
					330 + 60 * cropTop,
					120 * (1 - cropLeft),
					60 * (1 - cropTop),
				),
				{pivot: [910, 360], degrees: 20, scale: 1},
			);
		const [[deltaX, deltaY]] = transformPoints([[12, 6]], {
			pivot: [0, 0],
			degrees: 20,
			scale: 1,
		});
		await canvas.dragCropHandle(child(0, 0), 'top-left', [deltaX, deltaY]);
		await canvas.expectVisibleOutline(child(0.1, 0.1));
		await page.mouse.up();
		const childCrop = await canvas.expectWrittenCrop('Child', {
			cropLeft: 0.1,
			cropTop: 0.1,
		});
		await canvas.expectOriginAtCropCenter('Child', {
			cropLeft: childCrop.written.cropLeft,
			cropRight: 0,
			cropTop: childCrop.written.cropTop,
			cropBottom: 0,
		});
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('two selected layers have no crop handles; Crop all writes the code once and both instances preview it', async () => {
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await canvas.clickAt([160, 110]);
		await canvas.clickAt([1000, 110], ['ControlOrMeta']);
		await canvas.expectSelectedCount(2);
		await expect(canvas.scaleEdges).not.toHaveCount(0);
		await canvas.expectNoCropHandles();

		await page.keyboard.press('Escape');
		await canvas.openMenuAt([160, 590]);
		await menuItem('Crop all').click();
		await canvas.dragCropHandle(boxPoints(90, 540, 170, 100), 'left', [30, 0]);
		await canvas.expectVisibleOutline(boxPoints(120, 540, 140, 100));
		await expect
			.poll(async () => (await canvas.readPreviewClip('Twin', 1)).clipPath)
			.toMatch(/^inset\(0% 0% 0% (19\.[89]|20\.[01])\d*%\)$/);
		await page.mouse.up();
		const {written} = await canvas.expectWrittenCrop(
			'Twin',
			{cropLeft: 0.3},
			{keyframeAt: {frame: 15, to: '0.3'}},
		);
		await canvas.expectOriginAtCropCenter('Twin', {
			cropLeft: written.cropLeft,
			cropRight: 0,
			cropTop: 0,
			cropBottom: 0,
		});
		await canvas.expectCropSource();
		await undo();
		canvas.resetLayers();
		await canvas.expectCropSource();
	});

	await test.step('a computed crop cannot be cropped', async () => {
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await canvas.openMenuAt([1140, 610]);
		await canvas.expectSelected('Fixed');
		await expect(menuItem('Crop')).toBeDisabled();
		await page.keyboard.press('Escape');
		await canvas.inspector
			.getByRole('group', {name: 'Crop left', exact: true})
			.click();
		await expect(canvas.scaleEdges).toHaveCount(4);
		await canvas.expectNoCropHandles();
	});

	await test.step('the transform origin marker is drawn in transform origin mode', async () => {
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await canvas.clickAt([1000, 110]);
		await canvas.expectSelected('Corner');
		await canvas.inspector
			.getByRole('group', {name: 'Origin', exact: true})
			.click();
		const {scale, ...origin} = await canvas.getCanvasBox();
		await expect
			.poll(async () => {
				const marker = await studio
					.locator('[data-remotion-studio-transform-origin-handle] circle')
					.boundingBox();
				return marker === null
					? null
					: Math.hypot(
							marker.x + marker.width / 2 - (origin.x + 900 * scale),
							marker.y + marker.height / 2 - (origin.y + 60 * scale),
						) < 2;
			})
			.toBe(true);
		await canvas.expectSource(canvas.fixture);
	});

	await test.step('a press saves unsaved text and does not crop', async () => {
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await canvas.openMenuAt([160, 110]);
		await menuItem('Crop').click();
		await canvas.textField.fill('Boxed');
		await canvas.dragCropHandle(box, 'left', [30, 0]);
		await page.mouse.up();
		layers.Box.text = 'Boxed';
		await canvas.expectCropSource();
		await canvas.expectVisibleOutline(box);
	});
});
