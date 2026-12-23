import fs from 'fs';
import path from 'path';
import {expect, test} from '@playwright/test';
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

const getSource = ({
	child,
	twin,
}: {
	child: string;
	twin: string | null;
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
}) => (
	<Interactive.Div
		name="Twin"
		style={{
			position: 'absolute',
			left: 1200,
			top,
			width: 200,
			height: 100,
			background: 'orange'${twin === null ? '' : `,\n\t\t\t${twin}`}
		}}
	>
		{label}
	</Interactive.Div>
);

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

const initialChild = 'scale: interpolate(frame, [0, 30], [1, 2])';

test('scale edges write the scale at the playhead in the server Studio', async ({
	page,
}) => {
	const sourceBefore = fs.readFileSync(fixtureFile, 'utf-8');
	fs.writeFileSync(fixtureFile, getSource({child: initialChild, twin: null}));
	try {
		await startStudio();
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
		const expectSource = (expected: string) =>
			expect
				.poll(() => fs.readFileSync(fixtureFile, 'utf-8'), {timeout: 15_000})
				.toBe(expected);
		const expectWidth = (text: string, expected: number) =>
			expect
				.poll(async () => {
					const {scale} = await toScreen(0, 0);
					const box = await canvas.getByText(text, {exact: true}).boundingBox();
					return box === null ? null : Math.round(box.width / scale);
				})
				.toBe(expected);
		// Selects the layer at a point, then presses its right edge and moves the
		// pointer by a distance in composition pixels.
		const dragRightEdge = async (
			layer: [number, number],
			edge: [number, number],
			deltaX: number,
		) => {
			const pressed = await toScreen(...layer);
			await page.mouse.click(pressed.x, pressed.y);
			const point = await toScreen(...edge);
			await page.mouse.move(point.x, point.y);
			await expect
				.poll(() =>
					page
						.locator('line[data-remotion-studio-scale-edge="right"]')
						.evaluateAll(
							(lines, {x, y}) =>
								lines.some((line) => {
									const rect = line.getBoundingClientRect();
									return (
										Math.abs(rect.x - x) < 2 && y > rect.top && y < rect.bottom
									);
								}),
							point,
						),
				)
				.toBe(true);
			await page.mouse.down();
			await page.mouse.move(point.x + deltaX * point.scale, point.y, {
				steps: 3,
			});
			await page.mouse.up();
		};

		await test.step('an edge of a layer inside a shifted parent adds a keyframe on its clock', async () => {
			await expectWidth('Child', 300);
			await dragRightEdge([300, 250], [450, 250], 30);
			await expectSource(
				getSource({
					child:
						"scale: interpolate(frame, [0, 15, 30], [1, 1.65, 2], {\n\t\t\t\t\toutputType: 'scale'\n\t\t\t\t})",
					twin: null,
				}),
			);
			await expectWidth('Child', 330);
		});

		await test.step('an edge of one of two instances of the same code writes it once', async () => {
			await dragRightEdge([1300, 150], [1400, 150], 40);
			await expectSource(
				getSource({
					child:
						"scale: interpolate(frame, [0, 15, 30], [1, 1.65, 2], {\n\t\t\t\t\toutputType: 'scale'\n\t\t\t\t})",
					twin: 'scale: 1.2',
				}),
			);
			await expectWidth('Twin B', 240);
		});

		await test.step('undo restores the source', async () => {
			await page.keyboard.press('ControlOrMeta+z');
			await page.keyboard.press('ControlOrMeta+z');
			await expectSource(getSource({child: initialChild, twin: null}));
			await expectWidth('Child', 300);
		});
	} finally {
		await stopStudio();
		fs.writeFileSync(fixtureFile, sourceBefore);
	}
});
