import {expect, test} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;

const metersSource = `import React from 'react';
import {Interactive} from 'remotion';

const number = (defaultValue: number | undefined, description: string) =>
	({type: 'number', default: defaultValue, description, hiddenFromList: false}) as const;

export const Meters = Interactive.create({
	Component: ({left = 0, right = 0}: {
		mode?: 'fixed' | 'automatic';
		amount?: number;
		left?: number;
		right?: number;
	}) => <div>{Math.round(left)}, {Math.round(right)}</div>,
	schema: {
		mode: {
			type: 'enum',
			default: 'fixed',
			description: 'Mode',
			variants: {
				fixed: {amount: number(5, 'Amount')},
				automatic: {amount: number(undefined, 'Amount')},
			},
		},
		left: number(0, 'Left'),
		right: number(0, 'Right'),
	},
});
`;

const getSource = (left: string, right: string) => `import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import {Meters} from './Meters';

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Meters
			name="Meters"
			mode="automatic"
			left={${left}}
			right={${right}}
		/>
	);
};
`;

test('the diamond of a prop without a value, and a range after dragging an easing line of another prop', async ({
	page,
}) => {
	const left = 'interpolate(frame, [20, 60, 100], [0, 40, 80])';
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
			'/project/src/Meters.tsx': metersSource,
			'/project/src/Layers.tsx': getSource(
				left,
				'interpolate(frame, [20, 100], [0, 80])',
			),
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	const timeline = studio.getByRole('region', {name: 'Timeline', exact: true});
	const keyframe = (frame: number) =>
		timeline
			.getByRole('button', {
				name: `Select keyframe at frame ${frame}`,
				exact: true,
			})
			.first();
	const expectSource = (source: string) =>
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
			.toBe(source);

	await timeline.getByRole('button', {name: 'Expand track properties'}).click();
	await expect(keyframe(60)).toBeVisible();

	await test.step('the default of another variant is not written', async () => {
		await timeline.getByText('Meters', {exact: true}).click();
		await studio.getByRole('group', {name: 'Amount', exact: true}).click();
		// The timeline shows a prop without keyframes while it is selected.
		const toggles = timeline.getByRole('button', {name: 'Add keyframe'});
		await expect(toggles).toHaveCount(3);
		await expect(toggles.first()).toBeDisabled();
		await toggles.first().hover();
		await expect(
			studio.getByText('This property has no value to keyframe', {
				exact: true,
			}),
		).toBeVisible();
		await toggles.last().click();
		await expectSource(
			getSource(left, 'interpolate(frame, [0, 20, 100], [-20, 0, 80])'),
		);
	});

	await test.step('the range starts at the last selected keyframe', async () => {
		await keyframe(60).click();
		await keyframe(20).click({modifiers: ['ControlOrMeta']});
		const line = timeline.getByRole('button', {
			name: 'Select easing from frame 20 to 100',
			exact: true,
		});
		const clip = await timeline
			.locator('[data-timeline-marquee-item][aria-label="Meters"]')
			.boundingBox();
		const box = await line.boundingBox();
		if (!clip || !box) throw new Error('Expected a layer and a line');
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.keyboard.down('ControlOrMeta');
		await page.mouse.down();
		await page.mouse.move(x + (clip.width / compositionDuration) * 10, y, {
			steps: 5,
		});
		await page.mouse.up();
		await page.keyboard.up('ControlOrMeta');
		const dragged = 'interpolate(frame, [0, 30, 110], [-20, 0, 80])';
		await expectSource(getSource(left, dragged));

		await keyframe(100).click({modifiers: ['Shift']});
		await page.keyboard.press('Delete');
		await expectSource(getSource('interpolate(frame, [20], [0])', dragged));
	});
});

test('a line that is dragged past a keyframe stays marked while it is held and after release', async ({
	page,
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
			'/project/src/Meters.tsx': metersSource,
			'/project/src/Layers.tsx': getSource(
				'interpolate(frame, [0, 20, 60, 100], [0, 30, 60, 100])',
				'0',
			),
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	const timeline = studio.getByRole('region', {name: 'Timeline', exact: true});
	const line = (from: number, to: number) =>
		timeline.getByRole('button', {
			name: `Select easing from frame ${from} to ${to}`,
			exact: true,
		});
	const expectMarked = async (from: number, to: number, marked: boolean) =>
		expect(line(from, to).locator('div')).toHaveCSS(
			'outline-style',
			marked ? 'solid' : 'none',
		);

	await timeline.getByRole('button', {name: 'Expand track properties'}).click();
	const clip = await timeline
		.locator('[data-timeline-marquee-item][aria-label="Meters"]')
		.boundingBox();
	const box = await line(0, 20).boundingBox();
	if (!clip || !box) throw new Error('Expected a layer and a line');
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + (clip.width / compositionDuration) * 70, y, {
		steps: 10,
	});

	await expectMarked(70, 90, true);
	await expectMarked(60, 70, false);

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
		.toBe(
			getSource('interpolate(frame, [60, 70, 90, 100], [60, 0, 30, 100])', '0'),
		);
	await expectMarked(70, 90, true);
	await expectMarked(60, 70, false);
});
