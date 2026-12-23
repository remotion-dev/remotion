import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {expect, test} from '@playwright/test';
import {exampleDir} from './constants.mts';
import {nodeFetch} from './node-fetch.mts';

test.use({viewport: {width: 1920, height: 1200}});

test('SDK Canvas and SDK Starter evaluate and write source expressions per instance', async ({
	page,
	context,
}) => {
	test.setTimeout(180_000);
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const template = path.resolve(exampleDir, '../template-sdk-starter');
	const rootFile = path.join(
		template,
		'src/features/project/initial-state/root.tsx',
	);
	const fixture = path.join(
		template,
		'src/features/project/initial-state/SourceSubscriptionChurn.tsx',
	);
	const clipboardFixture = path.join(
		template,
		'src/features/project/initial-state/ClipboardFixture.tsx',
	);
	const originalRoot = fs.readFileSync(rootFile, 'utf8');
	const originalFixture = fs.existsSync(fixture)
		? fs.readFileSync(fixture, 'utf8')
		: null;
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	fs.writeFileSync(
		fixture,
		fs
			.readFileSync(
				path.join(exampleDir, 'src/SourceSubscriptionChurn.tsx'),
				'utf8',
			)
			.replace(
				/(<Sequence name="Trim this parent" durationInFrames=\{)\d+(\})/,
				(_, prefix: string, suffix: string) => `${prefix}300${suffix}`,
			),
	);
	fs.writeFileSync(
		rootFile,
		`import {Composition} from 'remotion';
import {ClipboardFixture} from './ClipboardFixture';
import {SourceSubscriptionChurn} from './SourceSubscriptionChurn';
export const RemotionRoot = () => <>
	<Composition id="SourceSubscriptionChurn" component={SourceSubscriptionChurn} durationInFrames={600} fps={30} width={1280} height={720} />
	<Composition id="Clipboard" component={ClipboardFixture} durationInFrames={100} fps={30} width={1280} height={720} />
</>;`,
	);
	fs.writeFileSync(
		clipboardFixture,
		`import {brightness} from '@remotion/effects/brightness';
import {invert} from '@remotion/effects/invert';
import {Solid} from 'remotion';
export const ClipboardFixture = () => <>
	<Solid name="Source" width={300} height={300} color="black" style={{opacity: 0.5}} effects={[brightness({amount: 0.2}), invert({})]} />
	<Solid name="Target" width={100} height={100} color="black" style={{opacity: 1}} />
</>;`,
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
		await page.goto('http://localhost:3124');
		const preview = page.frameLocator('iframe[title="Composition preview"]');
		const parent = page.getByRole('button', {
			name: /^Trim this parent: from frame/,
		});
		await expect(parent).toBeVisible({timeout: 60_000});
		await page.getByRole('textbox', {name: 'Current frame'}).fill('30');
		await page.getByRole('textbox', {name: 'Current frame'}).press('Enter');
		await expect(
			preview.getByText('Expression A: 150 frames', {exact: true}),
		).toBeVisible();
		await expect(
			preview.getByText('Expression B: 200 frames', {exact: true}),
		).toBeVisible();
		const box = await parent.boundingBox();
		if (!box) throw new Error('Expected parent timeline bar');
		const pixelsPerFrame = box.width / 300;
		const x = box.x + box.width - 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		for (const delta of [20, 40, 60]) {
			await page.mouse.move(x + delta * pixelsPerFrame, y, {steps: 3});
			await expect(
				preview.getByText(`Parent scope: ${300 + delta} frames`, {exact: true}),
			).toBeVisible();
			await expect(
				preview.getByText(`Expression A: ${(300 + delta) / 2} frames`, {
					exact: true,
				}),
			).toBeVisible();
			await expect(
				preview.getByText('Expression B: 200 frames', {exact: true}),
			).toBeVisible();
			await expect
				.poll(() =>
					preview
						.getByTestId('Expression A')
						.evaluate((element) =>
							Number(getComputedStyle(element.parentElement!).opacity),
						),
				)
				.toBeCloseTo(30 / (299 + delta), 5);
		}
		await page.mouse.up();
		// Timeline rows keep their identity across source commits, so the bar can
		// be measured once it shows the committed parent duration.
		const expression = page.getByRole('button', {
			name: /^Expression A: from frame \d+, 180 frames$/,
		});
		await expression.scrollIntoViewIfNeeded();
		const edge = await expression.boundingBox();
		if (!edge) throw new Error('Expected expression timeline bar');
		await page.mouse.move(edge.x + edge.width - 2, edge.y + edge.height / 2);
		await page.mouse.down();
		await page.mouse.move(
			edge.x + edge.width - 2 + pixelsPerFrame * 36,
			edge.y + edge.height / 2,
			{steps: 5},
		);
		await page.mouse.up();
		await expect(
			preview.getByText('Expression A: 216 frames', {exact: true}),
		).toBeVisible();
		await expect(
			preview.getByText('Expression B: 240 frames', {exact: true}),
		).toBeVisible();
		await expect
			.poll(() =>
				page.evaluate(() => {
					const {files} = (
						window as unknown as {
							remotionSdkStarterEditor: {files: Record<string, string>};
						}
					).remotionSdkStarterEditor;
					return Object.entries(files).find(([file]) =>
						file.endsWith('SourceSubscriptionChurn.tsx'),
					)?.[1];
				}),
			)
			.toMatch(/durationInFrames=\{duration \* 0\.6\}/);
		await page.getByRole('combobox', {name: 'Composition'}).click();
		await page.getByRole('option', {name: 'Clipboard'}).click();
		const inspector = page.getByRole('tabpanel', {name: 'Inspector'});
		const effect = (name: string) =>
			inspector.getByRole('button', {name, exact: true});
		const layer = (name: string) =>
			page.getByRole('button', {name: new RegExp(`^${name}: from frame`)});
		const expectSource = (name: string, expected: string) =>
			expect
				.poll(() =>
					page.evaluate((layerName) => {
						const {files} = (
							window as unknown as {
								remotionSdkStarterEditor: {files: Record<string, string>};
							}
						).remotionSdkStarterEditor;
						const source = Object.entries(files).find(([file]) =>
							file.endsWith('ClipboardFixture.tsx'),
						)?.[1];
						return source
							?.split(`name="${layerName}"`)[1]
							.split('/>')[0]
							.replace(/[\s,]/g, '');
					}, name),
				)
				.toContain(expected.replace(/[\s,]/g, ''));

		await test.step('effects are copied and pasted while the preview has the focus', async () => {
			await layer('Source').click();
			await effect('brightness()').click();
			await page.locator('iframe[title="Composition preview"]').focus();
			await page.keyboard.press('ControlOrMeta+c');
			await expect(page.getByText('Copied the effect.')).toBeVisible();
			await layer('Target').click();
			await page.locator('iframe[title="Composition preview"]').focus();
			await page.keyboard.press('ControlOrMeta+v');
			await expectSource('Target', 'effects={[brightness({amount: 0.2})]}');
		});

		await test.step('a paste right after a cut returns the effect to its place', async () => {
			await layer('Source').click();
			await effect('brightness()').click();
			await page.keyboard.press('ControlOrMeta+x');
			await page.keyboard.press('ControlOrMeta+v');
			// The cut selects the layer.
			await expect(
				inspector.getByRole('button', {name: 'brightness()', pressed: true}),
			).toBeHidden();
			await expectSource(
				'Source',
				'effects={[brightness({amount: 0.2}), invert({})]}',
			);
			await page.keyboard.press('ControlOrMeta+z');
			await expectSource('Source', 'effects={[invert({})]}');
			await page.keyboard.press('ControlOrMeta+Shift+z');
			await expectSource(
				'Source',
				'effects={[brightness({amount: 0.2}), invert({})]}',
			);
		});

		await test.step('an effect is deleted, and a prop is typed and copied', async () => {
			await layer('Source').click();
			await effect('invert()').click();
			await page.keyboard.press('Delete');
			await expectSource('Source', 'effects={[brightness({amount: 0.2})]}');
			const opacity = inspector.getByLabel('Opacity', {exact: true});
			await opacity.fill('0.4');
			await opacity.press('Enter');
			await expectSource('Source', 'opacity: 0.4');
			await inspector
				.getByText('Opacity', {exact: true})
				.click({button: 'right'});
			await page.getByRole('menuitem', {name: 'Copy Opacity'}).click();
			await expect(page.getByText('Copied the value.')).toBeVisible();
			await layer('Target').click();
			await page.keyboard.press('ControlOrMeta+v');
			await expectSource('Target', 'opacity: 0.4');
		});
		expect(
			errors.filter((error) => /maximum update depth/i.test(error)),
		).toEqual([]);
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
		fs.rmSync(clipboardFixture, {force: true});
		if (originalFixture === null) fs.rmSync(fixture, {force: true});
		else fs.writeFileSync(fixture, originalFixture);
	}
});
