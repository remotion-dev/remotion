import path from 'node:path';
import {expect, test, type FrameLocator, type Page} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const getFirst = (props: string) =>
	`<Card name="First" label="First"${props} />`;

const getSecond = (props: string[]) => `<Card
				name="Second"
				label="Second"
				${props.join('\n\t\t\t\t')}
			/>`;

const getPremounted = (name: string, props: string) =>
	`<Card name="${name}" label="${name}"${props} from={10} />`;

const getBox = (style: string[]) => `<Interactive.Div
				name="Box"
				id="box"
				style={{
					${style.join(',\n\t\t\t\t\t')}
				}}
			/>`;

const getText = (props: string) => `<Interactive.Div${props}>
				Text
			</Interactive.Div>`;

const getLast = (amounts: (number | null)[]) => `<Solid
				name="Last"
				className="last"
				width={100}
				height={100}
				color="#404040"
				effects={[${amounts
					.map((amount) =>
						amount === null
							? 'brightness({})'
							: `brightness({
					amount: ${amount}
				})`,
					)
					.join(', ')}]}
			/>`;

const mixed = `<Solid
				name="Mixed"
				width={100}
				height={100}
				color="#404040"
				style={{opacity: 0.5}}
				effects={[brightness({amount: 0.5})]}
			/>`;

const getGlow = (params: string) => `<Solid
				name="Glow"
				width={100}
				height={100}
				color="#404040"
				effects={[glow(${params})]}
			/>`;

const computedGain = 'gain={fps / 60}';
const keyframedOpacity =
	'style={{opacity: interpolate(frame, [0, 100], [0.5, 1])}}';
const helloCaption = "caption={'Hello'}";

const makeSource = (
	layers: Record<string, string>,
) => `import React from 'react';
import {brightness} from '@remotion/effects/brightness';
import {createEffect, Interactive, interpolate, Solid, useCurrentFrame, useVideoConfig} from 'remotion';

const glow = createEffect<{strength?: number | null}, null>({
	type: 'dev.remotion.test.glow',
	label: 'Glow',
	documentationLink: null,
	backend: '2d',
	calculateKey: (params) => \`glow-\${params.strength}\`,
	setup: () => null,
	apply: () => undefined,
	cleanup: () => undefined,
	schema: {
		strength: {type: 'number', default: null, step: 0.1, description: 'Strength', hiddenFromList: false},
	},
	validateParams: () => undefined,
});

const CardInner: React.FC<{
	label: string;
	volume?: number;
	gain?: number;
	caption?: string;
	style?: React.CSSProperties;
}> = ({label, volume = 1, gain = 1, caption = 'Hello', style}) => (
	<div style={style}>{[label, volume, gain, caption].join(' ')}</div>
);

const Card = Interactive.create({
	Component: CardInner,
	schema: {
		volume: {type: 'number', default: 1, step: 0.1, description: 'Volume', hiddenFromList: false},
		gain: {type: 'number', default: 1, step: 0.1, description: 'Gain', hiddenFromList: false},
		caption: {type: 'string', default: 'Hello', description: 'Caption'},
		...Interactive.premountSchema,
	},
});

export const Layers: React.FC = () => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	return (
		<>
			${Object.values(layers).join('\n\t\t\t')}
		</>
	);
};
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

const inspectorRow = (studio: FrameLocator, label: string) =>
	studio.getByText(label, {exact: true}).last();

const typeNumber = async (
	studio: FrameLocator,
	name: string,
	value: number,
) => {
	await inspectorField(studio, name).click();
	await studio.locator('input:focus').fill(String(value));
	await studio.locator('input:focus').press('Enter');
	await expect(studio.locator('input:focus')).toHaveCount(0);
};

const typeCaption = async (studio: FrameLocator, value: string) => {
	const caption = studio.getByRole('textbox', {name: 'Caption', exact: true});
	await caption.fill(value);
	await caption.blur();
};

const openResetMenu = async (studio: FrameLocator, label: string) => {
	await inspectorRow(studio, label).click({button: 'right'});
	return studio.getByRole('button', {name: 'Reset', exact: true});
};

test('edits and resets of props write the code and update the preview', async ({
	page,
}) => {
	const layers = {
		first: getFirst(' gain={1}'),
		second: getSecond(['volume={1}', computedGain, keyframedOpacity]),
		third: getPremounted('Third', ' premountFor={15}'),
		fourth: getPremounted('Fourth', ' premountFor={20}'),
		box: getBox(['borderRadius: 12', 'opacity: 0.5', 'width: 100']),
		text: getText(' name="Text"'),
		last: getLast([0.5, -0.5]),
		mixed,
		glow: getGlow('{strength: 3}'),
	};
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
	<Composition id="Layers" component={Layers} durationInFrames={200} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Layers.tsx': makeSource(layers),
		},
	);
	await page.route('https://fonts.googleapis.com/**', (route) =>
		route.fulfill({
			contentType: 'text/css',
			headers: {'Access-Control-Allow-Origin': '*'},
			body: '@font-face {src: url(https://fonts.gstatic.com/font.ttf)}',
		}),
	);
	await page.route('https://fonts.gstatic.com/**', (route) =>
		route.fulfill({
			headers: {'Access-Control-Allow-Origin': '*'},
			path: path.join(
				import.meta.dirname,
				'../../example/public/Roboto-Medium.ttf',
			),
		}),
	);
	await page.route('**/packages/google-fonts/dist/esm/*.mjs', (route) =>
		route.fulfill({
			contentType: 'text/javascript',
			body: 'export const loadFont = () => undefined;',
		}),
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Layers"]').click();
	await expect(clip(studio, 'Last')).toBeVisible();

	const expectSource = () =>
		expect.poll(() => readSource(page)).toBe(makeSource(layers));
	const expectCard = (text: string) =>
		expect(studio.getByText(text, {exact: true})).toBeVisible();

	await test.step('type values for one layer', async () => {
		await clip(studio, 'First').click();
		await typeNumber(studio, 'Volume', 1);
		await typeNumber(studio, 'Gain', 1);
		await typeCaption(studio, 'Hi');
		layers.first = getFirst(" gain={1} caption={'Hi'}");
		await expectSource();
		await expectCard('First 1 1 Hi');
		await typeCaption(studio, 'Hello');
		layers.first = getFirst(` gain={1} ${helloCaption}`);
		await expectSource();
		await expectCard('First 1 1 Hello');
		await typeNumber(studio, 'Gain', 0.5);
		layers.first = getFirst(` gain={0.5} ${helloCaption}`);
		await expectSource();
		await expectCard('First 1 0.5 Hello');
		await typeNumber(studio, 'Gain', 1);
		layers.first = getFirst(` ${helloCaption}`);
		await expectSource();
		await expectCard('First 1 1 Hello');
	});

	await test.step('drag a value of one layer', async () => {
		const bounds = await inspectorField(studio, 'Volume').boundingBox();
		if (!bounds) throw new Error('Expected the volume field');
		const x = bounds.x + bounds.width / 2;
		const y = bounds.y + bounds.height / 2;
		for (const end of ['cancel', 'release']) {
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + 9, y, {steps: 3});
			await expectCard('First 1.5 1 Hello');
			expect(await readSource(page)).toBe(makeSource(layers));
			if (end === 'cancel') {
				await page.keyboard.press('Escape');
				await expectCard('First 1 1 Hello');
			}

			await page.mouse.up();
		}

		layers.first = getFirst(` ${helloCaption} volume={1.5}`);
		await expectSource();
		await expectCard('First 1.5 1 Hello');
	});

	await test.step('type values for several layers', async () => {
		await clip(studio, 'Second').click({modifiers: ['ControlOrMeta']});
		await expect(inspectorField(studio, 'Volume')).toHaveText('Mixed');
		await typeNumber(studio, 'Volume', 1);
		layers.first = getFirst(` ${helloCaption}`);
		layers.second = getSecond([computedGain, keyframedOpacity]);
		await expectSource();
		await expectCard('First 1 1 Hello');
		await typeCaption(studio, 'Hi');
		await expectCard('Second 1 0.5 Hi');
		await typeCaption(studio, 'Hello');
		layers.second = getSecond([computedGain, keyframedOpacity, helloCaption]);
		await expectSource();
		await expectCard('Second 1 0.5 Hello');
		await expect(
			studio.getByText('2 sequences selected', {exact: true}),
		).toBeVisible();
	});

	const boxStyle = studio.locator('#box');
	await test.step('delete two props of one layer', async () => {
		await clip(studio, 'Box').click();
		await boxStyle.evaluate(() => {
			const samples: string[] = [];
			(window as typeof window & {__boxSamples: string[]}).__boxSamples =
				samples;
			const sample = () => {
				const box = document.querySelector('#box');
				if (!box) return;
				const {borderRadius, opacity} = getComputedStyle(box);
				const corners = document.body.textContent?.includes('Top left radius');
				const value = `${borderRadius} ${opacity}${corners ? ' corners' : ''}`;
				if (samples.at(-1) !== value) samples.push(value);
			};

			sample();
			new MutationObserver(sample).observe(document.body, {
				attributes: true,
				attributeFilter: ['style'],
				childList: true,
				subtree: true,
			});
		});
		await inspectorRow(studio, 'Opacity').click();
		await inspectorRow(studio, 'Border radius').click({
			modifiers: ['ControlOrMeta'],
		});
		await page.keyboard.press('Backspace');
		const before = layers.box;
		layers.box = getBox(['width: 100']);
		await expectSource();
		await page.keyboard.press('ControlOrMeta+z');
		layers.box = before;
		await expectSource();
	});

	await test.step('reset props in the menu', async () => {
		await (await openResetMenu(studio, 'Border radius')).click();
		layers.box = getBox(['opacity: 0.5', 'width: 100']);
		await expectSource();
		await expect
			.poll(() =>
				boxStyle.evaluate(
					() =>
						(window as typeof window & {__boxSamples: string[]}).__boxSamples,
				),
			)
			.toEqual(['12px 0.5', '0px 1', '12px 0.5', '0px 0.5']);
		await expect(await openResetMenu(studio, 'Font size')).toBeDisabled();
		await page.keyboard.press('Escape');

		await clip(studio, 'Second').click();
		await expect(await openResetMenu(studio, 'Gain')).toBeDisabled();
		await page.keyboard.press('Escape');
		await expect(await openResetMenu(studio, 'Volume')).toBeDisabled();
		await page.keyboard.press('Escape');
		await (await openResetMenu(studio, 'Opacity')).click();
		layers.second = `<Card name="Second" label="Second" ${computedGain} ${helloCaption} />`;
		await expectSource();
		await (await openResetMenu(studio, 'Caption')).click();
		layers.second = `<Card name="Second" label="Second" ${computedGain} />`;
		await expectSource();

		await clip(studio, 'Third').click();
		await (await openResetMenu(studio, 'Premount For')).click();
		layers.third = getPremounted('Third', '');
		await expectSource();
		await page.keyboard.press('ControlOrMeta+z');
		layers.third = getPremounted('Third', ' premountFor={15}');
		await expectSource();
		await clip(studio, 'Third').click();
		await clip(studio, 'Fourth').click({modifiers: ['ControlOrMeta']});
		await expect(inspectorField(studio, 'Premount For')).toHaveText('Mixed');
		await (await openResetMenu(studio, 'Premount For')).click();
		layers.third = getPremounted('Third', '');
		layers.fourth = getPremounted('Fourth', '');
		await expectSource();
		await expect(inspectorField(studio, 'Premount For')).toHaveText('unset');
	});

	await test.step('edit, reset and delete params of effects', async () => {
		const expectGray = (gray: number) =>
			expect
				.poll(() =>
					studio.locator('canvas.last').evaluate((canvas) => {
						const copy = document.createElement('canvas');
						const context = copy.getContext('2d')!;
						context.drawImage(canvas as HTMLCanvasElement, 0, 0);
						return context.getImageData(50, 50, 1, 1).data[0];
					}),
				)
				.toBeCloseTo(gray, -1);

		await clip(studio, 'Last').click();
		await typeNumber(studio, 'Amount', -0.25);
		layers.last = getLast([0.5, -0.25]);
		await expectSource();
		await expectGray(128);
		await (await openResetMenu(studio, 'Amount')).click();
		layers.last = getLast([0.5, null]);
		await expectSource();
		await expectGray(192);
		await expect(await openResetMenu(studio, 'Amount')).toBeDisabled();
		await page.keyboard.press('Escape');
		await studio.getByText('Amount', {exact: true}).first().click();
		await page.keyboard.press('Backspace');
		layers.last = getLast([null, null]);
		await expectSource();
		await expectGray(64);

		await clip(studio, 'Glow').click();
		await (await openResetMenu(studio, 'Strength')).click();
		layers.glow = getGlow('{}');
		await expectSource();
		await expect(await openResetMenu(studio, 'Strength')).toBeDisabled();
		await page.keyboard.press('Escape');
	});

	await test.step('one undo brings back a prop and an effect param reset together', async () => {
		await clip(studio, 'Mixed').click();
		await inspectorRow(studio, 'Opacity').click();
		await inspectorRow(studio, 'Amount').click({modifiers: ['ControlOrMeta']});
		await page.keyboard.press('Backspace');
		layers.mixed = `<Solid
				name="Mixed"
				width={100}
				height={100}
				color="#404040"
				effects={[brightness({})]}
			/>`;
		await expectSource();
		await page.keyboard.press('ControlOrMeta+z');
		layers.mixed = mixed;
		await expectSource();
	});

	await test.step('choose a Google font for several layers and for one', async () => {
		const chooseFont = async (name: string) => {
			await inspectorField(studio, 'style.fontFamily').click();
			const search = studio.getByPlaceholder('Search fonts');
			await search.fill(name);
			await search.press('Enter');
			await expect
				.poll(() => readSource(page))
				.toBe(
					`import {loadFont as load${name}} from '@remotion/google-fonts/${name}';
${makeSource(layers).replace(
	'\n\n',
	`

load${name}('normal', {
	weights: ['400'],
	subsets: ['latin']
});

`,
)}`,
				);
			await expect(boxStyle).toHaveCSS('font-family', name);
		};

		const {box, text} = layers;
		await clip(studio, 'Box').click();
		await clip(studio, 'Text').click({modifiers: ['ControlOrMeta']});
		layers.box = getBox(['opacity: 0.5', 'width: 100', "fontFamily: 'Anton'"]);
		layers.text = getText(`
				name="Text"
				style={{
					fontFamily: 'Anton'
				}}
			`);
		await chooseFont('Anton');
		await page.keyboard.press('ControlOrMeta+z');
		Object.assign(layers, {box, text});
		await expectSource();

		await clip(studio, 'Box').click();
		layers.box = getBox([
			'opacity: 0.5',
			'width: 100',
			"fontFamily: 'Pacifico'",
		]);
		await chooseFont('Pacifico');
	});
});
