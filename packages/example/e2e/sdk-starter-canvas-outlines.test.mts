import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {expect, test} from '@playwright/test';
import {exampleDir} from './constants.mts';
import {nodeFetch} from './node-fetch.mts';

test.use({viewport: {width: 1920, height: 1200}});

test('SDK Canvas outlines hovered, cropped and selected layers in the SDK Starter', async ({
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
		'src/features/project/initial-state/OutlinesFixture.tsx',
	);
	const originalRoot = fs.readFileSync(rootFile, 'utf8');
	fs.writeFileSync(
		fixture,
		`import {Interactive} from 'remotion';
export const OutlinesFixture = () => <>
	<Interactive.Div name="Parent" style={{position: 'absolute', left: 100, top: 100, width: 300, height: 200, background: 'orange'}}>
		Parent
		<Interactive.Div name="Child" style={{position: 'absolute', left: 100, top: 80, width: 120, height: 60, background: 'red'}}>Child</Interactive.Div>
	</Interactive.Div>
	<Interactive.Div name="Cropped" cropLeft={0.25} style={{position: 'absolute', left: 500, top: 100, width: 200, height: 100, background: 'skyblue'}}>Cropped</Interactive.Div>
	<Interactive.Div name="Plain" style={{position: 'absolute', left: 500, top: 450, width: 200, height: 80, background: 'lightgreen'}}>Plain</Interactive.Div>
</>;`,
	);
	fs.writeFileSync(
		rootFile,
		`import {Composition} from 'remotion';
import {OutlinesFixture} from './OutlinesFixture';
export const RemotionRoot = () => <Composition id="Outlines" component={OutlinesFixture} durationInFrames={100} fps={30} width={1280} height={720} />;`,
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
		await expect(preview.getByText('Plain', {exact: true})).toBeVisible({
			timeout: 60_000,
		});
		const overlay = preview.locator('svg[aria-label="Canvas selection"]');
		const readOutlines = (text: string, cropLeft: number) =>
			overlay.evaluate(
				(svg, {name, crop}) => {
					const element = Array.from(
						svg.ownerDocument.querySelectorAll('div'),
					).find((candidate) =>
						Array.from(candidate.childNodes).some(
							(node) =>
								node.nodeType === Node.TEXT_NODE &&
								node.textContent?.trim() === name,
						),
					);
					if (!element) throw new Error(`Expected ${name} in the preview`);
					const rect = element.getBoundingClientRect();
					const left = rect.x + rect.width * crop;
					return {
						layer: [
							[left, rect.y],
							[rect.right, rect.y],
							[rect.right, rect.bottom],
							[left, rect.bottom],
						],
						outlines: Array.from(
							svg.querySelectorAll('polygon[data-remotion-canvas-outline-key]'),
							(polygon) => {
								const matrix = (polygon as SVGPolygonElement).getScreenCTM();
								if (!matrix) throw new Error('Expected a rendered outline');
								return {
									visible: polygon.getAttribute('stroke-opacity') === '1',
									points: Array.from(
										(polygon as SVGPolygonElement).points,
										(point) => {
											const screen = new DOMPoint(
												point.x,
												point.y,
											).matrixTransform(matrix);
											return [screen.x, screen.y];
										},
									),
								};
							},
						),
					};
				},
				{name: text, crop: cropLeft},
			);
		const expectOnlyVisibleOutline = (text: string, cropLeft: number) =>
			expect
				.poll(async () => {
					const {layer, outlines} = await readOutlines(text, cropLeft);
					return outlines
						.filter(({visible}) => visible)
						.map(({points}) =>
							Math.max(
								...layer.map(([x, y]) =>
									Math.min(
										...points.map(([pointX, pointY]) =>
											Math.hypot(pointX - x, pointY - y),
										),
									),
								),
							) < 1
								? 'layer'
								: 'other',
						);
				})
				.toEqual(['layer']);
		const moveTo = async (text: string, x: number, y: number) => {
			const box = await preview.getByText(text, {exact: true}).boundingBox();
			if (!box) throw new Error(`Expected ${text} in the preview`);
			await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
		};
		const timelineRow = (name: string) =>
			page.getByRole('row').filter({
				has: page.getByRole('button', {
					name: new RegExp(`^${name}: from frame`),
				}),
			});

		await test.step('the outline of a cropped layer is the visible part', async () => {
			await moveTo('Cropped', 0.6, 0.5);
			await expectOnlyVisibleOutline('Cropped', 0.25);
		});

		await test.step('a press on a child over its parent selects the child', async () => {
			await moveTo('Child', 0.5, 0.5);
			await expectOnlyVisibleOutline('Child', 0);
			await page.mouse.down();
			await page.mouse.up();
			await expect(timelineRow('Child')).toHaveAttribute(
				'aria-selected',
				'true',
			);
			await page.mouse.move(5, 5);
			await expectOnlyVisibleOutline('Child', 0);
		});

		await test.step('a drag moves a layer', async () => {
			const plain = preview.getByText('Plain', {exact: true});
			const getPlainSource = () =>
				page.evaluate(() => {
					const {files} = (
						window as unknown as {
							remotionSdkStarterEditor: {files: Record<string, string>};
						}
					).remotionSdkStarterEditor;
					return Object.entries(files)
						.find(([file]) => file.endsWith('OutlinesFixture.tsx'))?.[1]
						.split('name="Plain"')[1]
						.split('</Interactive.Div>')[0];
				});
			const start = await plain.boundingBox();
			if (!start) throw new Error('Expected Plain in the preview');
			const scale = start.width / 200;
			const expectTop = (top: number) =>
				expect
					.poll(async () => {
						const box = await plain.boundingBox();
						return box === null
							? null
							: [box.x - start.x, (box.y - start.y) / scale].map(Math.round);
					})
					.toEqual([0, top]);
			await moveTo('Plain', 0.5, 0.5);
			await page.mouse.down();
			await moveTo('Plain', 0.5, 0.5 + (40 * scale) / start.height);
			await expectTop(40);
			await page.mouse.up();
			await expect
				.poll(getPlainSource)
				.toBe(
					"\n\t\tstyle={{\n\t\t\tposition: 'absolute',\n\t\t\tleft: 500,\n\t\t\ttop: 450,\n\t\t\twidth: 200,\n\t\t\theight: 80,\n\t\t\tbackground: 'lightgreen',\n\t\t\ttranslate: '0px 40px'\n\t\t}}\n\t>Plain",
				);
			await expectTop(40);
		});

		await test.step('the edges of a selected layer scale it, twice in a row and while its statuses are not known', async () => {
			await page.evaluate(() => {
				const w = window as unknown as Record<string, unknown>;
				const post = MessagePort.prototype.postMessage;
				w.__postToPreview = post;
				w.__statusesMode = 'newest';
				w.__heldBundles = [];
				MessagePort.prototype.postMessage = function (
					this: MessagePort,
					message: unknown,
					...rest: [StructuredSerializeOptions?]
				) {
					if (!Array.isArray(message)) {
						return post.call(this, message, ...rest);
					}

					const slowEditor = w.__statusesMode === 'slow-editor';
					const items = message.flatMap((item) => {
						if (slowEditor && item?.message?.method === 'apply-bundle') {
							(w.__heldBundles as unknown[]).push(item);
							return [];
						}

						if (item?.message?.type !== 'set-prop-statuses') {
							return [item];
						}

						w.__statusesPort = this;
						w.__statuses = item;
						if (slowEditor) {
							return [];
						}

						return w.__statusesMode === 'none'
							? [{...item, message: {type: 'set-prop-statuses', statuses: {}}}]
							: [item];
					});
					return items.length === 0
						? undefined
						: post.call(this, items, ...rest);
				};
			});
			const setStatuses = (mode: 'newest' | 'slow-editor' | 'none') =>
				page.evaluate((statusesMode) => {
					const w = window as unknown as {
						__statusesMode: string;
						__heldBundles: unknown[];
						__postToPreview: MessagePort['postMessage'];
						__statusesPort: MessagePort;
						__statuses: {message: unknown};
					};
					w.__statusesMode = statusesMode;
					if (statusesMode === 'slow-editor') {
						return;
					}

					w.__postToPreview.call(w.__statusesPort, [
						{
							channel: 'preview',
							message:
								statusesMode === 'newest'
									? w.__statuses.message
									: {type: 'set-prop-statuses', statuses: {}},
						},
						...w.__heldBundles.splice(0),
					]);
				}, mode);
			const getSource = (name: string) =>
				page.evaluate((layer) => {
					const {files} = (
						window as unknown as {
							remotionSdkStarterEditor: {files: Record<string, string>};
						}
					).remotionSdkStarterEditor;
					return Object.entries(files)
						.find(([file]) => file.endsWith('OutlinesFixture.tsx'))?.[1]
						.split(`name="${layer}"`)[1]
						.split('</Interactive.Div>')[0];
				}, name);
			const plain = preview.getByText('Plain', {exact: true});
			const rightEdge = preview.locator('line[data-scale-edge="right"]');
			const getRightEdgeX = async () => {
				const box = await rightEdge.boundingBox();
				return box === null ? null : box.x + box.width / 2;
			};
			const start = await plain.boundingBox();
			if (!start) throw new Error('Expected Plain in the preview');
			const scale = start.width / 200;
			const dragRightEdge = async (deltaX: number) => {
				const box = await rightEdge.boundingBox();
				if (!box) throw new Error('Expected a right edge');
				const x = box.x + box.width / 2;
				const y = box.y + box.height / 2;
				await page.mouse.move(x, y);
				await page.mouse.down();
				await page.mouse.move(x + deltaX * scale, y, {steps: 3});
				await page.mouse.up();
			};
			const expectScale = (name: string, source: string, value: number) =>
				expect
					.poll(async () => {
						const written = await getSource(name);
						const match = written?.match(/scale: ([\d.]+)/);
						return match && Math.abs(Number(match[1]) - value) < 0.006
							? written?.replace(match[0], `scale: ${value}`)
							: written;
					})
					.toBe(source);
			const plainStyle = (prop: string) =>
				`\n\t\tstyle={{\n\t\t\tposition: 'absolute',\n\t\t\tleft: 500,\n\t\t\ttop: 450,\n\t\t\twidth: 200,\n\t\t\theight: 80,\n\t\t\tbackground: 'lightgreen',\n\t\t\ttranslate: '0px 40px'${prop}\n\t\t}}\n\t>Plain`;

			await moveTo('Plain', 0.5, 0.5);
			await page.mouse.down();
			await page.mouse.up();
			await expect(rightEdge).toHaveCount(1);
			await setStatuses('slow-editor');
			await dragRightEdge(40);
			await expect
				.poll(async () => Math.round(((await getRightEdgeX()) ?? 0) - start.x))
				.toBe(Math.round(220 * scale));
			await dragRightEdge(40);
			await setStatuses('newest');
			await expectScale('Plain', plainStyle(',\n\t\t\tscale: 1.4'), 1.4);
			await expect
				.poll(async () =>
					Math.round(((await plain.boundingBox())?.width ?? 0) / scale),
				)
				.toBe(280);

			await setStatuses('none');
			await moveTo('Child', 0.5, 0.5);
			await page.mouse.down();
			await page.mouse.up();
			const child = preview.getByText('Child', {exact: true});
			const childBox = await child.boundingBox();
			if (!childBox) throw new Error('Expected Child in the preview');
			await expect
				.poll(async () => Math.round((await getRightEdgeX()) ?? 0))
				.toBe(Math.round(childBox.x + childBox.width));
			const childSource =
				" style={{position: 'absolute', left: 100, top: 80, width: 120, height: 60, background: 'red'}}>Child";
			await dragRightEdge(30);
			expect(await child.boundingBox()).toEqual(childBox);
			expect(await getSource('Child')).toBe(childSource);

			await setStatuses('newest');
			await dragRightEdge(30);
			await expectScale(
				'Child',
				"\n\t\t\tstyle={{\n\t\t\t\tposition: 'absolute',\n\t\t\t\tleft: 100,\n\t\t\t\ttop: 80,\n\t\t\t\twidth: 120,\n\t\t\t\theight: 60,\n\t\t\t\tbackground: 'red',\n\t\t\t\tscale: 1.25\n\t\t\t}}\n\t\t>Child",
				1.25,
			);
			await page.getByRole('button', {name: 'Undo'}).click();
			await expect.poll(() => getSource('Child')).toBe(childSource);
			await page.getByRole('button', {name: 'Undo'}).click();
			await expectScale('Plain', plainStyle(',\n\t\t\tscale: 1.2'), 1.2);
			await page.getByRole('button', {name: 'Undo'}).click();
			await expect.poll(() => getSource('Plain')).toBe(plainStyle(''));
			await page.getByRole('button', {name: 'Undo'}).click();
			await expect
				.poll(() => getSource('Plain'))
				.toBe(
					" style={{position: 'absolute', left: 500, top: 450, width: 200, height: 80, background: 'lightgreen'}}>Plain",
				);
			await expect
				.poll(async () => {
					const box = await plain.boundingBox();
					return box === null
						? null
						: [box.x - start.x, (box.y - start.y) / scale].map(Math.round);
				})
				.toEqual([0, -40]);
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
