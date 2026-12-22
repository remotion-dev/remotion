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

	return {
		click,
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
