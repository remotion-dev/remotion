import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {
	expect,
	test,
	type FrameLocator,
	type Locator,
	type Page,
} from '@playwright/test';
import {StudioProtocolInternals} from '@remotion/studio-protocol';
import type {BrowserStudioOperations} from '@remotion/studio-shared';

test.use({viewport: {width: 1920, height: 1200}});

const compositionDuration = 200;
const zoom = 0.5;

type Point = {x: number; y: number};
type CompositionName = 'Drops' | 'Square';

const fixture = (name: string) =>
	fileURLToPath(new URL(`../../example/public/${name}`, import.meta.url));

const badge =
	'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="red" /></svg>';

const makeSource = (
	name: CompositionName | 'Inner',
	{imports, layers}: {imports: string[]; layers: string[]} = {
		imports: ["import {AbsoluteFill} from 'remotion';"],
		layers: [],
	},
) => `${imports.join('\n')}

export const ${name} = () => (
	<>
${[`<AbsoluteFill name="${name} full" />`, ...layers]
	.map((layer) => layer.replace(/^/gm, '\t\t'))
	.join('\n')}
	</>
);
`;

const readSource = (page: Page, name: CompositionName) =>
	page.evaluate(
		(path) =>
			(
				window as typeof window & {
					__browserStudioProject: {files: Record<string, string>};
				}
			).__browserStudioProject.files[path],
		`/project/src/${name}.tsx`,
	);

const expectSource = (
	page: Page,
	name: CompositionName,
	added?: {imports: string[]; layers: string[]},
) => expect.poll(() => readSource(page, name)).toBe(makeSource(name, added));

const undo = async (page: Page, name: CompositionName) => {
	await page.keyboard.press('ControlOrMeta+z');
	await expectSource(page, name);
};

const clip = (studio: FrameLocator, name: string) =>
	studio.locator(`[data-timeline-marquee-item][aria-label="${name}"]`);

const inspectedLayer = (studio: FrameLocator, name: string) =>
	studio
		.getByRole('group', {name: 'Inspector source location', exact: true})
		.getByRole('group', {name, exact: true});

const canvasOf = (studio: FrameLocator) =>
	studio.locator('.remotion-studio-composition-container');

const getBox = async (locator: Locator) => {
	const box = await locator.boundingBox();
	if (!box) throw new Error('Expected a visible element');
	return box;
};

const movePlayhead = async (
	page: Page,
	studio: FrameLocator,
	frame: number,
) => {
	await page.keyboard.press('g');
	await studio.locator('input:focus').fill(String(frame));
	await studio.locator('input:focus').press('Enter');
	await expect(studio.locator('input:focus')).toHaveCount(0);
};

const openComposition = async (studio: FrameLocator, name: CompositionName) => {
	await studio.locator(`[data-compname="${name}"]`).click();
	await expect(clip(studio, `${name} full`)).toBeVisible();
	await expect(
		studio.getByRole('button', {name: 'Add asset...', exact: true}),
	).toBeEnabled();
};

const openDrops = async (page: Page) => {
	await page.addInitScript(
		({files, previewSizes}) => {
			(
				window as typeof window & {
					__browserStudioFixtureFiles: Record<string, string>;
				}
			).__browserStudioFixtureFiles = files;
			localStorage.setItem(
				'remotion.previewSizeMap',
				JSON.stringify(previewSizes),
			);
		},
		{
			files: {
				'/project/src/Root.tsx': `import {Composition} from 'remotion';
import {Drops} from './Drops';
import {Inner} from './Inner';
import {Square} from './Square';

export const RemotionRoot = () => (
	<>
		<Composition id="Drops" component={Drops} durationInFrames={${compositionDuration}} fps={30} width={1280} height={720} />
		<Composition id="Square" component={Square} durationInFrames={${compositionDuration}} fps={30} width={1080} height={1080} />
		<Composition id="Inner" component={Inner} durationInFrames={40} fps={30} width={400} height={300} />
	</>
);
`,
				'/project/src/Drops.tsx': makeSource('Drops'),
				'/project/src/Square.tsx': makeSource('Square'),
				'/project/src/Inner.tsx': makeSource('Inner'),
			},
			previewSizes: Object.fromEntries(
				['Drops', 'Square'].map((name) => [
					`composition:${name}`,
					// Chromium truncates drag coordinates. Align the centered canvas to whole CSS pixels.
					{size: zoom, translation: {x: 0, y: 0.5}},
				]),
			),
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await openComposition(studio, 'Drops');
	await studio.locator('body').evaluate(() => {
		let count = 0;
		window.addEventListener(
			'dragenter',
			() => {
				count = 0;
			},
			{capture: true},
		);
		window.addEventListener(
			'dragover',
			(event) => {
				count++;
				setTimeout(() => {
					document.body.dataset.dragOver = `${event.defaultPrevented} ${event.dataTransfer?.dropEffect} ${Math.min(count, 3)}`;
				});
			},
			{capture: true},
		);
	});
	return studio;
};

const canvasPoint = async (studio: FrameLocator, {x, y}: Point) => {
	const box = await getBox(canvasOf(studio));
	return {x: box.x + x * zoom, y: box.y + y * zoom};
};

// A real drag repeats `dragover` while the pointer rests. Chromium only drops on
// an element that accepted one, and the element below the pointer can change.
const dragFiles = async (
	page: Page,
	studio: FrameLocator,
	files: string[],
	point: Point,
) => {
	const client = await page.context().newCDPSession(page);
	const send = (type: 'dragEnter' | 'dragOver' | 'drop') =>
		client.send('Input.dispatchDragEvent', {
			...point,
			type,
			data: {dragOperationsMask: 1, files, items: []},
		});
	await studio.locator('body').evaluate((body) => {
		delete body.dataset.dragOver;
	});
	await send('dragEnter');
	await expect
		.poll(
			async () => {
				await send('dragOver');
				return studio.locator('body').getAttribute('data-drag-over');
			},
			{intervals: [50]},
		)
		.toBe('true copy 3');
	return () => send('drop');
};

// Drags from other pages cannot be made with real input. `dropEffect` cannot be
// set on a synthetic event, `defaultPrevented` tells if the drop is accepted.
type DragItem = {mimeType: string; payload: string};

const dropData = async (
	studio: FrameLocator,
	point: Point,
	data: DragItem | DragItem[],
) => {
	const accepted = await canvasOf(studio).evaluate(
		(element, {items, x, y}) => {
			const dataTransfer = new DataTransfer();
			for (const {mimeType, payload} of items) {
				dataTransfer.setData(mimeType, payload);
			}

			const [, dragOver] = ['dragenter', 'dragover', 'drop'].map((type) => {
				const event = new DragEvent(type, {
					bubbles: true,
					cancelable: true,
					clientX: x,
					clientY: y,
					dataTransfer,
				});
				element.dispatchEvent(event);
				return event.defaultPrevented;
			});
			return dragOver;
		},
		{
			items: [data].flat(),
			...(await canvasPoint(studio, point)),
		},
	);
	expect(accepted).toBe(true);
};

// Native drag and drop in Chromium needs a real press, moves in steps, then a release.
const pressAndMove = async (page: Page, source: Locator, to: Point) => {
	const box = await getBox(source);
	const from = {x: box.x + 40, y: box.y + box.height / 2};
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x, from.y - 5, {steps: 3});
	await page.mouse.move(to.x, to.y, {steps: 8});
	await page.mouse.move(to.x, to.y);
};

const writeAssets = (studio: FrameLocator, files: Record<string, Buffer>) =>
	studio.locator('body').evaluate(
		async (_, entries) => {
			for (const [filePath, contents] of entries) {
				await (
					window as typeof window & {
						remotion_browserStudio: BrowserStudioOperations;
					}
				).remotion_browserStudio.writeStaticFile({
					filePath,
					contents: Uint8Array.from(atob(contents), (character) =>
						character.charCodeAt(0),
					).buffer,
				});
			}
		},
		Object.entries(files).map(
			([name, contents]) => [name, contents.toString('base64')] as const,
		),
	);

const expectPreview = (
	studio: FrameLocator,
	selector: string,
	expected: number[],
) =>
	expect
		.poll(async () => {
			const layer = await canvasOf(studio)
				.locator(selector)
				.first()
				.boundingBox();
			const canvas = await getBox(canvasOf(studio));
			return layer
				? [
						(layer.x - canvas.x) / zoom,
						(layer.y - canvas.y) / zoom,
						layer.width / zoom,
						layer.height / zoom,
					].map(Math.round)
				: null;
		})
		.toEqual(expected);

const style = (translate: string, [width, height]: [number, number]) =>
	`	style={{
		position: 'absolute',
		translate: '${translate}',
		width: ${width},
		height: ${height}
	}}`;

const remotionImport = (...names: string[]) =>
	`import {${['AbsoluteFill', ...names].join(', ')}} from 'remotion';`;

const audioImport = "import {Audio} from '@remotion/media';";
const videoImport = "import {Video} from '@remotion/media';";

test('files dropped on the canvas become layers under the pointer', async ({
	page,
}, testInfo) => {
	const studio = await openDrops(page);
	const dropFile = async (file: string, point: Point) => {
		const drop = await dragFiles(
			page,
			studio,
			[file],
			await canvasPoint(studio, point),
		);
		await drop();
	};

	await movePlayhead(page, studio, 30);

	await test.step('an image is centered on the pointer and starts with the composition', async () => {
		await dropFile(fixture('zurich-pin.png'), {x: 900, y: 200});
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('zurich-pin.png')}
${style('360px -340px', [1080, 1080])}
/>`,
			],
		});
		await expectPreview(studio, 'canvas', [360, -340, 1080, 1080]);
		await expect(inspectedLayer(studio, '<CanvasImage>')).toBeVisible();
		await undo(page, 'Drops');
	});

	await test.step('a sound has a length and no position', async () => {
		await dropFile(fixture('22khz.wav'), {x: 300, y: 400});
		await expectSource(page, 'Drops', {
			imports: [audioImport, remotionImport('staticFile')],
			layers: [
				`<Audio src={staticFile('22khz.wav')} durationInFrames={55.03} />`,
			],
		});
		await expect(inspectedLayer(studio, '<Audio>')).toBeVisible();
		await undo(page, 'Drops');
	});

	await test.step('an SVG file can be used as an image', async () => {
		const file = testInfo.outputPath('badge.svg');
		await writeFile(file, badge);
		await dropFile(file, {x: 300, y: 400});
		await studio.getByRole('button', {name: /import as <CanvasImage>/}).click();
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('badge.svg')}
${style('200px 350px', [200, 100])}
/>`,
			],
		});
		await expectPreview(studio, 'canvas', [200, 350, 200, 100]);
		await undo(page, 'Drops');
	});

	await test.step('a video that would be over at the playhead starts there', async () => {
		await movePlayhead(page, studio, 150);
		await dropFile(fixture('framer.webm'), {x: 640, y: 300});
		await expectSource(page, 'Drops', {
			imports: [videoImport, remotionImport('staticFile')],
			layers: [
				`<Video
	src={staticFile('framer.webm')}
	durationInFrames={99.99}
	from={150}
${style('100px -240px', [1080, 1080])}
/>`,
			],
		});
		await expectPreview(studio, 'canvas', [100, -240, 1080, 1080]);
		await expect(inspectedLayer(studio, '<Video>')).toBeVisible();
	});

	await test.step('an image in the size of the composition fills it', async () => {
		await openComposition(studio, 'Square');
		await dropFile(fixture('zurich-pin.png'), {x: 200, y: 300});
		await expectSource(page, 'Square', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('zurich-pin.png')}
	style={{position: 'absolute', width: 1080, height: 1080}}
/>`,
			],
		});
		await expectPreview(studio, 'canvas', [0, 0, 1080, 1080]);
		await undo(page, 'Square');
	});

	await test.step('a GIF has a size and a length', async () => {
		await dropFile(fixture('giphy.gif'), {x: 300, y: 400});
		await expectSource(page, 'Square', {
			imports: [
				"import {Gif} from '@remotion/gif';",
				remotionImport('staticFile'),
			],
			layers: [
				`<Gif
	src={staticFile('giphy.gif')}
	durationInFrames={69.3}
${style('60px 160px', [480, 480])}
/>`,
			],
		});
	});
});

test('files dropped in the timeline start at the pointer', async ({page}) => {
	const studio = await openDrops(page);
	const full = clip(studio, 'Drops full');
	const getScale = async () => {
		const box = await getBox(full);
		return {
			origin: box.x,
			pixelsPerFrame: box.width / compositionDuration,
			y: box.y + box.height / 2,
		};
	};

	const dragToFrame = async (files: string[], frame: number) => {
		const {origin, pixelsPerFrame, y} = await getScale();
		const x = origin + frame * pixelsPerFrame;
		const drop = await dragFiles(page, studio, files.map(fixture), {x, y});
		const line = await getBox(
			studio.locator('[data-timeline-asset-drop-indicator]'),
		);
		expect(Math.abs(line.x + line.width / 2 - x)).toBeLessThan(
			pixelsPerFrame / 2,
		);
		return drop;
	};

	const expectStart = (name: string, frame: number) =>
		expect
			.poll(async () => {
				const {origin, pixelsPerFrame} = await getScale();
				const box = await getBox(clip(studio, name));
				return Math.round((box.x - origin) / pixelsPerFrame);
			})
			.toBe(frame);
	await movePlayhead(page, studio, 30);

	await test.step('the first frame is written too', async () => {
		const drop = await dragToFrame(['zurich-pin.png'], 0);
		await drop();
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('zurich-pin.png')}
	from={0}
	style={{position: 'absolute', translate: '100px -180px'}}
/>`,
			],
		});
		await expect(inspectedLayer(studio, '<CanvasImage>')).toBeVisible();
		await undo(page, 'Drops');
	});

	await test.step('a sound over the layer list starts at the playhead', async () => {
		const row = await getBox(
			studio
				.locator('[data-remotion-sequence-reorder-row]')
				.getByText('Drops full', {exact: true}),
		);
		const drop = await dragFiles(page, studio, [fixture('22khz.wav')], {
			x: row.x + 10,
			y: row.y + row.height / 2,
		});
		await drop();
		await expectSource(page, 'Drops', {
			imports: [audioImport, remotionImport('staticFile')],
			layers: [
				`<Audio src={staticFile('22khz.wav')} durationInFrames={55.03} from={30} />`,
			],
		});
		await expectStart('<Audio>', 30);
		await undo(page, 'Drops');
	});

	await test.step('two files start together in a zoomed and scrolled timeline', async () => {
		const zoomIn = studio.getByRole('button', {
			name: 'Zoom in timeline',
			exact: true,
		});
		for (let index = 0; index < 4; index++) await zoomIn.click();
		await full.hover();
		const {origin} = await getScale();
		const scrollBy = 300;
		await page.mouse.wheel(scrollBy, 0);
		await expect
			.poll(async () => (await getScale()).origin)
			.toBe(origin - scrollBy);
		const drop = await dragToFrame(['zurich-pin.png', 'framer.webm'], 60);
		await drop();
		await expectSource(page, 'Drops', {
			imports: [videoImport, remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('zurich-pin.png')}
	from={60}
	style={{position: 'absolute', translate: '100px -180px'}}
/>`,
				`<Video
	src={staticFile('framer.webm')}
	durationInFrames={99.99}
	from={60}
${style('100px -180px', [1080, 1080])}
/>`,
			],
		});
		await expectStart('<CanvasImage>', 60);
		await expectStart('<Video>', 60);
		await expect(inspectedLayer(studio, '<Video>')).toBeVisible();
	});
});

test('assets, sounds, URLs, compositions and components are dropped on the canvas', async ({
	page,
}) => {
	await page.context().route('https://media.test/**', async (route) => {
		const body = await readFile(
			fixture(new URL(route.request().url()).pathname.slice(1)),
		);
		const range = /^bytes=(\d+)-(\d*)$/.exec(
			(await route.request().headerValue('range')) ?? '',
		);
		const start = range ? Number(range[1]) : 0;
		const end = Math.min(
			range?.[2] ? Number(range[2]) + 1 : body.byteLength,
			body.byteLength,
		);
		await route.fulfill({
			status: range ? 206 : 200,
			body: body.subarray(start, end),
			headers: {
				'accept-ranges': 'bytes',
				'access-control-allow-origin': '*',
				'access-control-expose-headers': '*',
				'content-range': `bytes ${start}-${end - 1}/${body.byteLength}`,
			},
		});
	});
	const studio = await openDrops(page);
	await writeAssets(studio, {
		'zurich-pin.png': await readFile(fixture('zurich-pin.png')),
		'framer.webm': await readFile(fixture('framer.webm')),
		'badge.svg': Buffer.from(badge),
	});
	await movePlayhead(page, studio, 30);

	await test.step('assets of the panel', async () => {
		await studio.getByRole('button', {name: 'Assets', exact: true}).click();
		const dropAsset = async (name: string, point: Point) => {
			await pressAndMove(
				page,
				studio
					.locator('[data-asset-selector]')
					.getByRole('group', {name, exact: true}),
				await canvasPoint(studio, point),
			);
			await page.mouse.up();
		};

		await dropAsset('zurich-pin.png', {x: 900, y: 200});
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('zurich-pin.png')}
${style('360px -340px', [1080, 1080])}
/>`,
			],
		});
		await expect(inspectedLayer(studio, '<CanvasImage>')).toBeVisible();
		await undo(page, 'Drops');

		await dropAsset('framer.webm', {x: 640, y: 300});
		await expectSource(page, 'Drops', {
			imports: [videoImport, remotionImport('staticFile')],
			layers: [
				`<Video
	src={staticFile('framer.webm')}
	durationInFrames={99.99}
${style('100px -240px', [1080, 1080])}
/>`,
			],
		});
		await undo(page, 'Drops');

		await dropAsset('badge.svg', {x: 300, y: 400});
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('badge.svg')}
${style('200px 350px', [200, 100])}
/>`,
			],
		});
		await expectPreview(studio, 'canvas', [200, 350, 200, 100]);
		await undo(page, 'Drops');
	});

	await test.step('a sound effect of the docs', async () => {
		await dropData(
			studio,
			{x: 100, y: 100},
			StudioProtocolInternals.makeDragData({
				type: 'sfx',
				name: 'Beep',
				url: 'https://media.test/22khz.wav',
			}),
		);
		await expectSource(page, 'Drops', {
			imports: [audioImport, remotionImport()],
			layers: [
				`<Audio src="https://media.test/22khz.wav" durationInFrames={55.03} />`,
			],
		});
		await undo(page, 'Drops');
	});

	await test.step('the address of an image is downloaded', async () => {
		await dropData(
			studio,
			{x: 1000, y: 500},
			{
				mimeType: 'text/uri-list',
				payload: 'https://media.test/stuttgart-pin.png',
			},
		);
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('stuttgart-pin.png')}
${style('744px 244px', [512, 512])}
/>`,
			],
		});
		await expectPreview(studio, 'canvas', [744, 244, 512, 512]);
		await undo(page, 'Drops');
	});

	await test.step('an image inside a link is downloaded, not the link', async () => {
		await dropData(studio, {x: 1000, y: 500}, [
			{mimeType: 'text/uri-list', payload: 'https://media.test/page'},
			{
				mimeType: 'text/html',
				payload:
					'<img src="https://media.test/effects-noise-displacement-text.png">',
			},
		]);
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('effects-noise-displacement-text.png')}
${style('40px -40px', [1920, 1080])}
/>`,
			],
		});
		await undo(page, 'Drops');
	});

	await test.step('a component is centered on the pointer', async () => {
		await dropData(
			studio,
			{x: 700, y: 300},
			StudioProtocolInternals.makeDragData({
				type: 'component',
				supportsTiming: true,
				componentName: 'Rect',
				importName: 'Rect',
				importPath: '@remotion/shapes',
				props: [
					{name: 'width', value: 200},
					{name: 'height', value: 100},
				],
			}),
		);
		await expectSource(page, 'Drops', {
			imports: ["import {Rect} from '@remotion/shapes';", remotionImport()],
			layers: [
				`<Rect
	width={200}
	height={100}
	style={{position: 'absolute', translate: '600px 250px'}}
/>`,
			],
		});
		await expectPreview(studio, 'svg', [600, 250, 200, 100]);
		await undo(page, 'Drops');
	});

	await test.step('a composition shows its box while it is dragged', async () => {
		await studio
			.getByRole('button', {name: 'Compositions', exact: true})
			.click();
		const box = studio.getByTestId('composition-drop-preview');
		const target = await canvasPoint(studio, {x: 500, y: 250});
		await pressAndMove(page, studio.locator('[data-compname="Inner"]'), target);
		await expect
			.poll(() => box.boundingBox())
			.toEqual({x: target.x - 100, y: target.y - 75, width: 200, height: 150});
		await page.mouse.up();
		await expectSource(page, 'Drops', {
			imports: ["import {Inner} from './Inner';", remotionImport('Sequence')],
			layers: [
				`<Sequence
	name="Inner"
	width={400}
	height={300}
	durationInFrames={40}
	style={{position: 'absolute', translate: '300px 100px'}}
>
	<Inner />
</Sequence>`,
			],
		});
		await expect(box).toHaveCount(0);
		await expect(inspectedLayer(studio, 'Inner')).toBeVisible();
	});
});

test('media is added without dragging, and other files are refused', async ({
	page,
}) => {
	const studio = await openDrops(page);
	await movePlayhead(page, studio, 30);
	const chooseFile = async (name: string, open: () => Promise<void>) => {
		const chooser = page.waitForEvent('filechooser');
		await open();
		await (await chooser).setFiles(fixture(name));
	};

	const unplacedVideo = {
		imports: [videoImport, remotionImport('staticFile')],
		layers: [
			`<Video
	src={staticFile('framer.webm')}
	durationInFrames={99.99}
	style={{position: 'absolute', width: 1080, height: 1080}}
/>`,
		],
	};

	await test.step('a pasted image is centered and starts with the composition', async () => {
		await studio.locator('body').evaluate(
			(body, contents) => {
				const clipboardData = new DataTransfer();
				clipboardData.items.add(
					new File(
						[
							Uint8Array.from(atob(contents), (character) =>
								character.charCodeAt(0),
							),
						],
						'zurich-pin.png',
						{type: 'image/png'},
					),
				);
				body.dispatchEvent(
					new ClipboardEvent('paste', {
						bubbles: true,
						cancelable: true,
						clipboardData,
					}),
				);
			},
			(await readFile(fixture('zurich-pin.png'))).toString('base64'),
		);
		await expectSource(page, 'Drops', {
			imports: [remotionImport('CanvasImage', 'staticFile')],
			layers: [
				`<CanvasImage
	src={staticFile('zurich-pin.png')}
${style('100px -180px', [1080, 1080])}
/>`,
			],
		});
		await undo(page, 'Drops');
	});

	await test.step('the menu of the timeline writes no position and no start', async () => {
		const timeline = studio.getByRole('region', {
			name: 'Timeline',
			exact: true,
		});
		const {width, height} = await getBox(timeline);
		await chooseFile('framer.webm', async () => {
			await timeline.click({
				button: 'right',
				position: {x: width - 30, y: height - 10},
			});
			await studio
				.getByRole('button', {name: 'Add asset', exact: true})
				.click();
		});
		await expectSource(page, 'Drops', unplacedVideo);
		await undo(page, 'Drops');
	});

	await test.step('the inspector writes a start only if the media would be over at the playhead', async () => {
		await movePlayhead(page, studio, 60);
		const openAssets = () =>
			studio.getByRole('button', {name: 'Add asset...', exact: true}).click();

		await openAssets();
		await studio
			.getByRole('dialog')
			.getByText('framer.webm', {exact: true})
			.click();
		await expectSource(page, 'Drops', unplacedVideo);
		await undo(page, 'Drops');

		await chooseFile('22khz.wav', async () => {
			await openAssets();
			await studio.getByText('Import file...', {exact: true}).click();
		});
		await expectSource(page, 'Drops', {
			imports: [audioImport, remotionImport('staticFile')],
			layers: [
				`<Audio src={staticFile('22khz.wav')} durationInFrames={55.03} from={60} />`,
			],
		});
		await undo(page, 'Drops');
	});

	await test.step('a text file is refused after the drop', async () => {
		// The browser does not tell which file it is before it is dropped.
		const drop = await dragFiles(
			page,
			studio,
			[fixture('example.txt')],
			await canvasPoint(studio, {x: 300, y: 400}),
		);
		await drop();
		await expect(
			studio.getByText('Cannot add example.txt: Unsupported file type', {
				exact: true,
			}),
		).toBeVisible();
		expect(await readSource(page, 'Drops')).toBe(makeSource('Drops'));
	});
});

test('reports unsupported files when another dropped file fails', async ({
	page,
}) => {
	const studio = await openDrops(page);
	for (const order of ['skip-first', 'fail-first'] as const) {
		await canvasOf(studio).evaluate((canvas, fileOrder) => {
			const transfer = new DataTransfer();
			const unsupported = new File(['text'], 'example.txt', {
				type: 'text/plain',
			});
			const bytes = Uint8Array.from(
				atob(
					'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII=',
				),
				(char) => char.charCodeAt(0),
			);
			const failing = new File([bytes], 'bad\\name.png', {type: 'image/png'});
			for (const file of fileOrder === 'skip-first'
				? [unsupported, failing]
				: [failing, unsupported]) {
				transfer.items.add(file);
			}

			const rect = canvas.getBoundingClientRect();
			for (const type of ['dragenter', 'dragover', 'drop']) {
				canvas.dispatchEvent(
					new DragEvent(type, {
						bubbles: true,
						cancelable: true,
						clientX: rect.left + rect.width / 2,
						clientY: rect.top + rect.height / 2,
						dataTransfer: transfer,
					}),
				);
			}
		}, order);
		await expect(
			studio.getByText(
				'Could not add asset: File path cannot contain backslashes',
				{exact: true},
			),
		).toBeVisible();
		await expect(
			studio.getByText('Cannot add example.txt: Unsupported file type', {
				exact: true,
			}),
		).toBeVisible();
		await expectSource(page, 'Drops');
		await expect(
			studio.getByText('Cannot add example.txt: Unsupported file type', {
				exact: true,
			}),
		).toHaveCount(0);
		await expect(
			studio.getByText(
				'Could not add asset: File path cannot contain backslashes',
				{exact: true},
			),
		).toHaveCount(0);
	}
});

test('keeps sequential imports and reports errors while checking remaining files', async ({
	page,
}) => {
	const studio = await openDrops(page);
	const png = Array.from(await readFile(fixture('zurich-pin.png')));
	await canvasOf(studio).evaluate((canvas, bytes) => {
		const original = File.prototype.arrayBuffer;
		const reads: string[] = [];
		(window as typeof window & {testFileReads: string[]}).testFileReads = reads;
		File.prototype.arrayBuffer = function () {
			reads.push(this.name);
			if (this.name === 'broken.png') {
				return Promise.reject(new Error(`read failed: ${this.name}`));
			}

			return original.call(this);
		};

		const {createObjectURL} = URL;
		URL.createObjectURL = (object) => {
			if (object instanceof File && object.name === 'unreadable.txt') {
				throw new Error('read failed: unreadable.txt');
			}

			return createObjectURL.call(URL, object);
		};

		const transfer = new DataTransfer();
		for (const file of [
			new File([new Uint8Array(bytes)], 'good.png', {type: 'image/png'}),
			new File(['broken'], 'broken.png', {type: 'image/png'}),
			new File(['unreadable'], 'unreadable.txt', {type: 'text/plain'}),
			new File(['text'], 'example.txt', {type: 'text/plain'}),
		]) {
			transfer.items.add(file);
		}

		const rect = canvas.getBoundingClientRect();
		for (const type of ['dragenter', 'dragover', 'drop']) {
			canvas.dispatchEvent(
				new DragEvent(type, {
					bubbles: true,
					cancelable: true,
					dataTransfer: transfer,
					clientX: rect.left + rect.width / 2,
					clientY: rect.top + rect.height / 2,
				}),
			);
		}
	}, png);

	await expect(
		studio.getByText('Could not add asset: read failed: broken.png', {
			exact: true,
		}),
	).toBeVisible();
	await expect(
		studio.getByText(
			'Could not inspect unreadable.txt: read failed: unreadable.txt',
			{exact: true},
		),
	).toBeVisible();
	await expect(
		studio.getByText('Cannot add example.txt: Unsupported file type', {
			exact: true,
		}),
	).toBeVisible();
	await expect.poll(() => readSource(page, 'Drops')).toContain('good.png');
	expect(
		await studio
			.locator('body')
			.evaluate(
				() =>
					(window as typeof window & {testFileReads: string[]}).testFileReads,
			),
	).toEqual(['good.png', 'broken.png']);
});
