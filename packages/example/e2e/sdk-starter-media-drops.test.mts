import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {expect, test} from '@playwright/test';
import {exampleDir} from './constants.mts';
import {nodeFetch} from './node-fetch.mts';

test.use({viewport: {width: 1920, height: 1200}});

test('SDK Starter adds and selects dropped media, media from a URL and copies', async ({
	page,
}) => {
	test.setTimeout(180_000);
	const template = path.resolve(exampleDir, '../template-sdk-starter');
	const rootFile = path.join(
		template,
		'src/features/project/initial-state/root.tsx',
	);
	const fixture = path.join(
		template,
		'src/features/project/initial-state/MediaDropsFixture.tsx',
	);
	const imagePath = path.join(exampleDir, 'public/stuttgart-pin.png');
	const imageUrl = 'https://media.test/image';
	const originalRoot = fs.readFileSync(rootFile, 'utf8');
	fs.writeFileSync(
		fixture,
		`import {Interactive} from 'remotion';
export const MediaDropsFixture = () => <>
	<Interactive.Div name="Whole" data-testid="composition" style={{position: 'absolute', width: 1280, height: 720}} />
	<Interactive.Div name="Box" style={{position: 'absolute', width: 100, height: 100, background: 'orange'}} />
</>;`,
	);
	fs.writeFileSync(
		rootFile,
		`import {Composition} from 'remotion';
import {MediaDropsFixture} from './MediaDropsFixture';
export const RemotionRoot = () => <Composition id="MediaDrops" component={MediaDropsFixture} durationInFrames={100} fps={30} width={1280} height={720} />;`,
	);
	const server = spawn('bun', ['run', 'dev', '--port', '3124'], {
		cwd: template,
		detached: true,
		stdio: 'pipe',
	});
	let serverLogs = '';
	server.stdout.on('data', (chunk: Buffer) => {
		serverLogs += chunk.toString();
	});
	server.stderr.on('data', (chunk: Buffer) => {
		serverLogs += chunk.toString();
	});
	try {
		await expect
			.poll(
				async () => {
					try {
						return (await nodeFetch('http://localhost:3124', null)).ok;
					} catch {
						return false;
					}
				},
				{timeout: 90_000, message: 'SDK Starter dev server should start'},
			)
			.toBe(true);
		await page.route(imageUrl, (route) =>
			route.fulfill({
				path: imagePath,
				contentType: 'image/png',
				headers: {'access-control-allow-origin': '*'},
			}),
		);
		await page.goto('http://localhost:3124');
		const preview = page.frameLocator('iframe[title="Composition preview"]');
		const bar = page.getByRole('button', {name: /^Box: from frame/});
		await expect(bar).toBeVisible({timeout: 60_000});
		await page.getByRole('textbox', {name: 'Current frame'}).fill('30');
		await page.getByRole('textbox', {name: 'Current frame'}).press('Enter');

		const readSource = () =>
			page.evaluate(() => {
				const {files} = (
					window as unknown as {
						remotionSdkStarterEditor: {files: Record<string, string>};
					}
				).remotionSdkStarterEditor;
				return Object.entries(files).find(([file]) =>
					file.endsWith('MediaDropsFixture.tsx'),
				)![1];
			});
		const original = await readSource();
		const expectImage = (props: string) =>
			expect
				.poll(async () =>
					(await readSource())
						.split('<CanvasImage')[1]
						?.split('/>')[0]
						.replace(/\s+/g, ' ')
						.trim(),
				)
				.toBe(`src="${imageUrl}" ${props}`);
		const expectSelected = (name: string) =>
			expect(page.locator('[role="row"][aria-selected="true"]')).toHaveText(
				new RegExp(`^${name}`),
			);
		const undo = async () => {
			await page.locator('body').press('ControlOrMeta+z');
			await expect.poll(readSource).toBe(original);
			await expect(preview.locator('canvas')).toHaveCount(0);
		};

		// Real drag events, which Chromium also sends into the sandboxed preview.
		// Like a real drag, this one repeats "dragover" while the pointer rests.
		const client = await page.context().newCDPSession(page);
		const drop = async (
			point: {x: number; y: number},
			payload: {url: string; html?: string} | {file: string},
		) => {
			const data = {
				dragOperationsMask: 1,
				files: 'file' in payload ? [payload.file] : [],
				items:
					'url' in payload
						? [
								{mimeType: 'text/uri-list', data: payload.url},
								{mimeType: 'text/html', data: payload.html ?? ''},
							]
						: [],
			};
			for (const type of [
				'dragEnter',
				'dragOver',
				'dragOver',
				'dragOver',
				'drop',
			] as const) {
				await client.send('Input.dispatchDragEvent', {type, ...point, data});
			}
		};

		const composition = await preview.getByTestId('composition').boundingBox();
		if (!composition) throw new Error('Expected the composition');
		const pointer = {
			x: Math.round(composition.x + composition.width * 0.7),
			y: Math.round(composition.y + composition.height * 0.6),
		};

		await test.step('an image is centered on the pointer and starts with the composition', async () => {
			await drop(pointer, {url: imageUrl});
			await expect
				.poll(async () => {
					const box = await preview.locator('canvas').boundingBox();
					return (
						box !== null &&
						Math.abs(box.x + box.width / 2 - pointer.x) < 1 &&
						Math.abs(box.y + box.height / 2 - pointer.y) < 1
					);
				})
				.toBe(true);
			expect(await readSource()).not.toContain('from=');
			await expectSelected('<CanvasImage>');
			await undo();
		});

		await test.step('an image starts at the pointer in the timeline and is centered in the composition', async () => {
			const box = await bar.boundingBox();
			if (!box) throw new Error('Expected the timeline bar of the box');
			await drop(
				{x: box.x + box.width * 0.6, y: box.y + box.height / 2},
				{url: imageUrl},
			);
			await expectImage(
				`from={60} style={{position: 'absolute', translate: '384px 104px'}}`,
			);
			await expectSelected('<CanvasImage>');
			await undo();
		});

		await test.step('an image inside a link is added, not the link', async () => {
			await drop(pointer, {
				url: 'https://example.com/page',
				html: `<img src="${imageUrl}">`,
			});
			await expect.poll(readSource).toContain(`src="${imageUrl}"`);
			await undo();
		});

		await test.step('an image from the menu starts at the playhead', async () => {
			page.once('dialog', (dialog) => dialog.accept(imageUrl));
			await page.getByRole('button', {name: 'Add layer'}).first().click();
			await page.getByRole('menuitem', {name: /from URL/}).click();
			await expectImage("from={30} style={{position: 'absolute'}}");
			await expectSelected('<CanvasImage>');
			await undo();
		});

		await test.step('the menu also takes a data: URL', async () => {
			const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"/>`;
			const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
			page.once('dialog', (dialog) => dialog.accept(dataUrl));
			await page.getByRole('button', {name: 'Add layer'}).first().click();
			await page.getByRole('menuitem', {name: /from URL/}).click();
			await expect.poll(readSource).toContain(`src="${dataUrl}"`);
			await expect(preview.locator('canvas')).toHaveAttribute('width', '300');
			await undo();
		});

		await test.step('a local file is refused with a text', async () => {
			await drop(pointer, {file: imagePath});
			await expect(page.getByText(/^Files from this computer/)).toBeVisible();
			expect(await readSource()).toBe(original);
		});

		await test.step('the copy of a layer is selected', async () => {
			await bar.click();
			await expectSelected('Box');
			await page.keyboard.press('ControlOrMeta+d');
			await expectSelected('Box-copy');
			await undo();
		});
	} catch (error) {
		await test.info().attach('sdk-starter-server.log', {
			body: serverLogs,
			contentType: 'text/plain',
		});
		throw error;
	} finally {
		if (server.pid) process.kill(-server.pid, 'SIGTERM');
		await new Promise<void>((resolve) => {
			server.once('exit', () => resolve());
			setTimeout(resolve, 5_000);
		});
		fs.writeFileSync(rootFile, originalRoot);
		fs.rmSync(fixture, {force: true});
	}
});
