import fs from 'fs';
import path from 'path';
import {expect, test, type Page} from '@playwright/test';
import {EXPANDED_SIDEBAR_STATE, STUDIO_URL, exampleDir} from './constants.mts';
import {startStudio, stopStudio} from './studio-server.mts';

test.describe.configure({retries: 0});

test.use({
	storageState: EXPANDED_SIDEBAR_STATE,
	viewport: {width: 1920, height: 1200},
});

const fixtureFile = path.join(
	exampleDir,
	'src',
	'VisualModeTests',
	'OutlineSelectionCases.tsx',
);

const initialRotate = "rotate: interpolate(frame, [0, 30], ['0deg', '30deg'])";

const withKeyframe = (frame: number, value: string, indent: string) =>
	`rotate: interpolate(frame, [0, ${frame}, 30], ['0deg', '${value}', '30deg'], {\n${indent}\toutputType: 'rotate'\n${indent}})`;

const getSource = ({
	child,
	twin,
}: {
	child: string;
	twin: string;
}) => `import React from 'react';
import {AbsoluteFill, Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';

const Child: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Interactive.Div
			name="Child"
			style={{
				position: 'absolute',
				left: 100,
				top: 100,
				width: 200,
				height: 100,
				background: 'red',
				${child}
			}}
		>
			Child
		</Interactive.Div>
	);
};

const Twin: React.FC<{readonly label: string; readonly top: number}> = ({
	label,
	top,
}) => {
	const frame = useCurrentFrame();
	return (
		<Interactive.Div
			name="Twin"
			style={{
				position: 'absolute',
				left: 1200,
				top,
				width: 200,
				height: 100,
				background: 'orange',
				${twin}
			}}
		>
			{label}
		</Interactive.Div>
	);
};

export const OutlineSelectionCases: React.FC = () => {
	return (
		<AbsoluteFill style={{backgroundColor: '#111'}}>
			<Sequence name="Shifted" from={10} durationInFrames={100}>
				<Interactive.Div
					name="Parent"
					style={{
						position: 'absolute',
						left: 100,
						top: 100,
						width: 600,
						height: 400,
						background: 'orange'
					}}
				>
					Parent
					<Child />
				</Interactive.Div>
			</Sequence>
			<Sequence name="First" durationInFrames={100}>
				<Twin label="Twin A" top={100} />
			</Sequence>
			<Sequence name="Second" from={5} durationInFrames={100}>
				<Twin label="Twin B" top={400} />
			</Sequence>
		</AbsoluteFill>
	);
};
`;

// The top right corner of a 200 x 100 box rotated around its center.
const getTopRightCorner = (
	[left, top]: [number, number],
	degrees: number,
): [number, number] => {
	const radians = (degrees * Math.PI) / 180;
	return [
		left + 100 + 100 * Math.cos(radians) + 50 * Math.sin(radians),
		top + 50 + 100 * Math.sin(radians) - 50 * Math.cos(radians),
	];
};

const openCanvas = async (page: Page) => {
	await page.goto(`${STUDIO_URL}/outline-selection-cases`);
	await page.waitForFunction(
		() => !document.body.innerText.includes('Loading...'),
		{timeout: 30_000},
	);
	const canvas = page.locator('.remotion-studio-composition-container');
	await expect(canvas.getByText('Twin A', {exact: true})).toBeVisible({
		timeout: 30_000,
	});
	await page.keyboard.press('g');
	await page.locator('input:focus').fill('25');
	await page.locator('input:focus').press('Enter');
	await expect(page.locator('input:focus')).toHaveCount(0);

	const toScreen = async (x: number, y: number) => {
		const box = await canvas.boundingBox();
		if (!box) throw new Error('Expected the canvas');
		const scale = box.width / 1920;
		return {x: box.x + x * scale, y: box.y + y * scale, scale};
	};

	const readRotate = (text: string) =>
		canvas
			.getByText(text, {exact: true})
			.evaluate((element) => getComputedStyle(element).rotate);

	// Clicks a layer at a point, then presses its top right rotation corner and
	// moves the pointer by a distance in composition pixels.
	const dragTopRightCorner = async ({
		layer,
		corner,
		delta: [deltaX, deltaY],
	}: {
		layer: [number, number];
		corner: [number, number];
		delta: [number, number];
	}) => {
		const pressed = await toScreen(...layer);
		await page.mouse.click(pressed.x, pressed.y);
		const point = await toScreen(...corner);
		let center = {x: 0, y: 0};
		await expect
			.poll(async () => {
				for (const circle of await page
					.locator('circle[data-remotion-studio-rotation-corner="top-right"]')
					.all()) {
					const box = await circle.boundingBox();
					if (
						box !== null &&
						Math.hypot(
							box.x + box.width / 2 - point.x,
							box.y + box.height / 2 - point.y,
						) < 12
					) {
						center = {x: box.x + box.width / 2, y: box.y + box.height / 2};
						return true;
					}
				}

				return false;
			})
			.toBe(true);
		await page.mouse.move(center.x, center.y);
		await page.mouse.down();
		await page.mouse.move(
			center.x + deltaX * point.scale,
			center.y + deltaY * point.scale,
			{steps: 3},
		);
	};

	return {
		dragTopRightCorner,
		expectRotate: (text: string, expected: string) =>
			expect.poll(() => readRotate(text)).toBe(expected),
	};
};

test('rotation corners write the rotation at the playhead in the server Studio', async ({
	page,
}) => {
	const sourceBefore = fs.readFileSync(fixtureFile, 'utf-8');
	fs.writeFileSync(
		fixtureFile,
		getSource({child: initialRotate, twin: initialRotate}),
	);
	try {
		await startStudio();
		const canvas = await openCanvas(page);
		const expectSource = (expected: string) =>
			expect
				.poll(() => fs.readFileSync(fixtureFile, 'utf-8'), {timeout: 15_000})
				.toBe(expected);

		await test.step('Escape cancels the rotation of a layer inside a shifted parent', async () => {
			await canvas.expectRotate('Child', '15deg');
			await canvas.dragTopRightCorner({
				layer: [300, 250],
				corner: getTopRightCorner([200, 200], 15),
				delta: [-10, 50],
			});
			await canvas.expectRotate('Child', '39.7deg');
			await page.keyboard.press('Escape');
			await canvas.expectRotate('Child', '15deg');
			await page.mouse.up();
			await expectSource(
				getSource({child: initialRotate, twin: initialRotate}),
			);
		});

		const child = withKeyframe(15, '39.7deg', '\t\t\t\t');
		await test.step('a corner of a layer inside a shifted parent adds a keyframe on its clock', async () => {
			await canvas.dragTopRightCorner({
				layer: [300, 250],
				corner: getTopRightCorner([200, 200], 15),
				delta: [-10, 50],
			});
			await page.mouse.up();
			await expectSource(getSource({child, twin: initialRotate}));
			await canvas.expectRotate('Child', '39.7deg');
		});

		await test.step('a corner of one of two instances of the same code writes it once', async () => {
			await canvas.dragTopRightCorner({
				layer: [1300, 450],
				corner: getTopRightCorner([1200, 400], 20),
				delta: [-10, 50],
			});
			await canvas.expectRotate('Twin B', '44.6deg');
			await canvas.expectRotate('Twin A', '37.3deg');
			await page.mouse.up();
			await expectSource(
				getSource({child, twin: withKeyframe(20, '44.6deg', '\t\t\t\t')}),
			);
		});

		await test.step('undo restores the source', async () => {
			await page.keyboard.press('ControlOrMeta+z');
			await page.keyboard.press('ControlOrMeta+z');
			await expectSource(
				getSource({child: initialRotate, twin: initialRotate}),
			);
			await canvas.expectRotate('Child', '15deg');
		});
	} finally {
		await stopStudio();
		fs.writeFileSync(fixtureFile, sourceBefore);
	}
});
