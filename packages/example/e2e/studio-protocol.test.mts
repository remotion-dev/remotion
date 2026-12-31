import type {ChildProcess} from 'node:child_process';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {createServer} from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect, test} from '@playwright/test';
import {remotionBin} from './constants.mts';
import {nodeFetch} from './node-fetch.mts';

// Failures here should surface instead of being retried away.
test.describe.configure({retries: 0});

const waitForUrl = async (url: string, process: ChildProcess) => {
	const startedAt = Date.now();
	while (Date.now() - startedAt < 60_000) {
		if (process.exitCode !== null) {
			throw new Error(`Temporary Studio exited with code ${process.exitCode}`);
		}

		try {
			const response = await nodeFetch(url, null);
			if (response.ok) {
				return;
			}
		} catch {
			// Wait for Studio to start listening.
		}

		await new Promise((resolve) => setTimeout(resolve, 250));
	}

	throw new Error('Temporary Studio did not become ready');
};

const waitForFile = async (file: string) => {
	const startedAt = Date.now();
	while (Date.now() - startedAt < 20_000) {
		if (fs.existsSync(file)) {
			return;
		}

		await new Promise((resolve) => setTimeout(resolve, 100));
	}

	throw new Error(`Expected ${file} to be created`);
};

test('installs an Element from a website into a clean Studio project', async ({
	browser,
}) => {
	test.setTimeout(180_000);
	const dirname = path.dirname(fileURLToPath(import.meta.url));
	const packagesDirectory = path.resolve(dirname, '..', '..');
	const repositoryRoot = path.resolve(packagesDirectory, '..');
	const temporaryProject = fs.mkdtempSync(
		path.join(os.tmpdir(), 'remotion-studio-protocol-'),
	);
	const installedAsset = path.join(
		temporaryProject,
		'public',
		'protocol-element',
		'data.bin',
	);
	fs.cpSync(path.join(packagesDirectory, 'template-blank'), temporaryProject, {
		recursive: true,
	});
	fs.writeFileSync(
		path.join(temporaryProject, 'src', 'Composition.tsx'),
		`import {AbsoluteFill, Composition} from 'remotion';
import {CloseupFolder} from './closeups/Closeup';

export const MyComposition = () => {
	return (
		<>
			<Composition
				id="MyComp"
				component={MyComponent}
				durationInFrames={60}
				fps={30}
				width={1280}
				height={720}
			/>
			<Composition
				id="DirectCanvas"
				component={DirectCanvas}
				durationInFrames={60}
				fps={30}
				width={1280}
				height={720}
			/>
			<CloseupFolder />
		</>
	);
};

export const MyComponent = () => {
	return <AbsoluteFill></AbsoluteFill>;
};

export const DirectCanvas = () => {
	return <canvas width={1280} height={720} />;
};
`,
	);
	const closeupDirectory = path.join(temporaryProject, 'src', 'closeups');
	fs.mkdirSync(closeupDirectory);
	fs.writeFileSync(
		path.join(closeupDirectory, 'Closeup.tsx'),
		`import {AbsoluteFill, Composition, Folder} from 'remotion';

export const CloseupFolder = () => {
	return (
		<Folder name="Closeup">
			<Composition
				id="CloseupPlaceholder"
				component={CloseupPlaceholder}
				durationInFrames={60}
				fps={30}
				width={1280}
				height={720}
			/>
		</Folder>
	);
};

const CloseupPlaceholder = () => {
	return <AbsoluteFill />;
};
`,
	);
	const externalLibraryUrl = 'https://external-elements.example.com/library';
	const reloadedExternalLibraryUrl =
		'https://second-elements.example.com/components';
	const protocolLibraryUrl = 'https://protocol-library.example.com/library';
	const configFile = path.join(temporaryProject, 'remotion.config.ts');
	fs.appendFileSync(
		configFile,
		`\nConfig.addElementLibrary({url: 'https://www.remotion.dev/elements', displayName: 'Remotion Elements'});\nConfig.addElementLibrary({url: '${externalLibraryUrl}', displayName: 'External Elements'});\n`,
	);
	fs.rmSync(path.join(temporaryProject, 'node_modules'), {
		force: true,
		recursive: true,
	});
	fs.symlinkSync(
		path.join(repositoryRoot, 'node_modules'),
		path.join(temporaryProject, 'node_modules'),
		'dir',
	);

	const studioPort = 3009;
	const studioUrl = `http://localhost:${studioPort}`;
	const discoverStudio = () =>
		nodeFetch(`${studioUrl}/api/studio-protocol`, {
			method: 'GET',
			headers: {Origin: 'http://localhost:4000'},
			body: null,
		}).then((response) => response.json());
	const studioProcess = spawn(
		remotionBin,
		[
			'studio',
			path.join(temporaryProject, 'src', 'index.ts'),
			'--port',
			String(studioPort),
			'--log=error',
		],
		{
			cwd: temporaryProject,
			env: {...process.env, BROWSER: 'none'},
			stdio: 'pipe',
		},
	);
	let studioLogs = '';
	studioProcess.stdout?.on('data', (data: Buffer) => {
		studioLogs += data.toString();
	});
	studioProcess.stderr?.on('data', (data: Buffer) => {
		studioLogs += data.toString();
	});

	const protocolBundle = fs.readFileSync(
		path.join(packagesDirectory, 'studio-protocol', 'dist', 'esm', 'index.mjs'),
		'utf8',
	);
	const protocolElementSource = `export const ProtocolElement = ({assetSrc}: {assetSrc: string}) => (
	<div data-asset={assetSrc}>
		Installed through protocol
	</div>
);`;
	const senderServer = createServer((request, response) => {
		if (request.url === '/protocol.js') {
			response.writeHead(200, {'Content-Type': 'text/javascript'});
			response.end(protocolBundle);
			return;
		}

		response.writeHead(200, {'Content-Type': 'text/html'});
		response.end(`<!doctype html>
			<button id="install">Install in Studio</button>
			<button id="add-library">Add Element Library to Studio</button>
			<button id="license">Configure license in Studio</button>
			<p id="environment"></p>
			<p id="status"></p>
			<script type="module">
				import {addElementLibraryToStudio, createElementPayload, staticFileRef, installInStudio, isInsideStudio, setStudioDragData, StudioProtocolInternals} from '/protocol.js';
				document.querySelector('#environment').textContent = isInsideStudio() ? 'Inside Remotion Studio' : 'Outside Remotion Studio';
				const payload = createElementPayload({
					displayName: 'Protocol Element',
					slug: 'protocol-element',
					sourceCode: ${JSON.stringify(protocolElementSource)},
					dependencies: [],
					dimensions: {width: 640, height: 120},
					durationInFrames: 30,
					initialProps: {assetSrc: staticFileRef('protocol-element/data.bin')},
					assets: [{
						path: 'protocol-element/data.bin',
						type: 'base64',
						data: 'AAEC',
					}],
				});
				const dragHandle = document.createElement('div');
				dragHandle.id = 'drag-element';
				dragHandle.draggable = true;
				dragHandle.textContent = 'Drag into Studio';
				document.body.appendChild(dragHandle);
				dragHandle.ondragstart = (event) => {
					setStudioDragData({dataTransfer: event.dataTransfer, payload});
				};
				document.querySelector('#install').onclick = async () => {
					document.querySelector('#status').textContent = '';
					const result = await installInStudio({payload});
					document.querySelector('#status').textContent = JSON.stringify(result);
				};
				document.querySelector('#add-library').onclick = async () => {
					document.querySelector('#status').textContent = '';
					const result = await addElementLibraryToStudio({
						url: '${protocolLibraryUrl}',
						displayName: 'Protocol Library',
					});
					document.querySelector('#status').textContent = JSON.stringify(result);
				};
				document.querySelector('#license').onclick = async () => {
					document.querySelector('#status').textContent = '';
					const result = await StudioProtocolInternals.setLicenseKeyInStudio({
						licenseKey: 'rm_pub_${'a'.repeat(48)}',
					});
					document.querySelector('#status').textContent = JSON.stringify(result);
				};
			</script>`);
	});
	await new Promise<void>((resolve) =>
		senderServer.listen(0, '127.0.0.1', resolve),
	);
	const address = senderServer.address();
	if (address === null || typeof address === 'string') {
		throw new Error('Expected sender server address');
	}

	const senderUrl = `http://127.0.0.1:${address.port}`;
	const officialLibraryRequests: string[] = [];
	const externalLibraryRequests: string[] = [];
	const studioProtocolRequests: string[] = [];
	const context = await browser.newContext();
	await context.route('http://localhost:*/api/studio-protocol', (route) =>
		new URL(route.request().url()).origin === studioUrl
			? route.continue()
			: route.abort(),
	);
	context.on('request', (request) => {
		if (new URL(request.url()).pathname.startsWith('/api/studio-protocol')) {
			studioProtocolRequests.push(request.url());
		}
	});
	await context.route(
		'https://www.remotion.dev/elements?remotion-studio=true&docusaurus-theme=dark',
		async (route) => {
			officialLibraryRequests.push(route.request().url());
			await route.fulfill({
				status: 302,
				headers: {Location: senderUrl},
			});
		},
	);
	await context.route(
		`${externalLibraryUrl}?remotion-studio=true&docusaurus-theme=dark`,
		async (route) => {
			externalLibraryRequests.push(route.request().url());
			await route.fulfill({
				status: 302,
				headers: {Location: senderUrl},
			});
		},
	);
	try {
		await waitForUrl(studioUrl, studioProcess);
		const studioPage = await context.newPage();
		await studioPage.goto(studioUrl);
		await expect(studioPage.getByText('MyComp').first()).toBeVisible();
		await studioPage.bringToFront();
		await studioPage.mouse.click(500, 300);
		await expect
			.poll(discoverStudio, {
				message: 'Studio should expose MyComp as an installable target',
				timeout: 30_000,
			})
			.toMatchObject({
				protocol: 'remotion-studio-protocol',
				capabilities: [
					{
						type: 'install-element',
						target: {compositionId: 'MyComp'},
					},
					{type: 'set-license-key'},
					{type: 'add-element-library'},
				],
			});

		const decoyStudioPage = await context.newPage();
		await decoyStudioPage.goto(studioUrl);
		await expect(decoyStudioPage.getByText('MyComp').first()).toBeVisible();
		await decoyStudioPage.bringToFront();
		await decoyStudioPage.mouse.click(500, 300);

		await studioPage.bringToFront();
		await studioPage.keyboard.press('g');
		const currentFrameInput = studioPage.locator('input:focus');
		await expect(currentFrameInput).toBeVisible();
		await currentFrameInput.fill('45');
		await currentFrameInput.press('Enter');
		await expect(
			studioPage.getByRole('button', {name: '45', exact: true}),
		).toBeVisible();

		const expandRightSidebar = studioPage.getByRole('button', {
			name: 'Expand right sidebar',
		});
		if (await expandRightSidebar.isVisible()) {
			await expandRightSidebar.click();
		}

		await studioPage.setViewportSize({width: 900, height: 720});
		const closeTab = (label: string) =>
			studioPage
				.getByRole('button', {name: `Close ${label} tab`, exact: true})
				.click();
		const browseElements = studioPage.getByRole('button', {
			name: 'Browse Elements',
		});
		await expect(browseElements).toBeVisible();
		await browseElements.click();
		await expect(studioPage).toHaveURL(`${studioUrl}/#elements`);
		await expect(
			studioPage
				.getByRole('region', {name: 'Editor', exact: true})
				.getByRole('button', {name: 'Elements', exact: true, pressed: true}),
		).toBeVisible();
		await expect(
			studioPage.getByRole('heading', {name: 'Saved'}),
		).toBeVisible();
		await expect(
			studioPage.getByRole('heading', {name: 'Explore'}),
		).toBeVisible();
		const officialLibraryItem = studioPage.getByRole('button', {
			name: 'Remotion Elements',
			exact: true,
		});
		const externalLibraryLabel = 'External Elements';
		const externalLibraryItem = studioPage.getByRole('button', {
			name: externalLibraryLabel,
			exact: true,
		});
		await expect(officialLibraryItem).toBeVisible();
		await expect(externalLibraryItem).toBeVisible();
		await expect(
			studioPage.locator('iframe[data-remotion-element-library="elements"]'),
		).toHaveCount(0);
		expect(officialLibraryRequests).toEqual([]);
		await officialLibraryItem.click();

		const officialElementsIframe = studioPage.locator(
			'iframe[aria-label="Remotion Elements library"]',
		);
		await expect(officialElementsIframe).toBeVisible();
		expect(officialLibraryRequests).toEqual([
			'https://www.remotion.dev/elements?remotion-studio=true&docusaurus-theme=dark',
		]);
		expect(context.pages()).toHaveLength(2);
		const officialFrame = officialElementsIframe.contentFrame();
		await officialFrame
			.getByRole('button', {name: 'Install in Studio'})
			.click();
		await expect(officialFrame.locator('#status')).toContainText(
			'"compositionId":"MyComp"',
		);
		const dialog = studioPage.getByRole('dialog', {
			name: 'Install Protocol Element',
		});
		await expect(
			dialog.getByRole('button', {name: 'Current composition'}),
		).toHaveAttribute('aria-pressed', 'true');
		await dialog.getByRole('button', {name: 'Cancel'}).click();
		await closeTab('Remotion Elements');
		await expect(studioPage).toHaveURL(`${studioUrl}/#elements`);
		await closeTab('Elements');
		await expect(studioPage).toHaveURL(`${studioUrl}/MyComp`);
		await studioPage.setViewportSize({width: 1440, height: 800});

		fs.appendFileSync(
			configFile,
			`Config.addElementLibrary({url: '${reloadedExternalLibraryUrl}'});\n`,
		);
		await browseElements.click();
		await expect(
			studioPage
				.getByRole('region', {name: 'Left panel'})
				.getByRole('button', {name: 'MyComp', exact: true, pressed: true}),
		).toBeVisible();
		await expect(
			studioPage
				.getByRole('region', {name: 'Right panel'})
				.getByRole('button', {name: 'Elements', exact: true, pressed: true}),
		).toBeVisible();
		await expect(
			studioPage.getByRole('button', {
				name: 'second-elements.example.com/components',
				exact: true,
			}),
		).toBeVisible({timeout: 30_000});
		expect(externalLibraryRequests).toEqual([]);
		await externalLibraryItem.click();
		await expect(
			studioPage
				.getByRole('region', {name: 'Right panel'})
				.getByRole('button', {
					name: externalLibraryLabel,
					exact: true,
					pressed: true,
				}),
		).toBeVisible();
		const elementsIframe = studioPage.locator(
			`iframe[aria-label="${externalLibraryLabel} library"]`,
		);
		await expect(elementsIframe).toBeVisible();
		await expect(elementsIframe).toHaveAttribute(
			'allow',
			'local-network-access; loopback-network',
		);
		await expect(elementsIframe).toHaveAttribute('credentialless', '');
		expect(externalLibraryRequests).toEqual([
			`${externalLibraryUrl}?remotion-studio=true&docusaurus-theme=dark`,
		]);
		expect(context.pages()).toHaveLength(2);
		const elementsFrame = studioPage.frameLocator(
			`iframe[aria-label="${externalLibraryLabel} library"]`,
		);
		await expect(
			elementsFrame.getByText('Inside Remotion Studio', {exact: true}),
		).toBeVisible();
		const installInStudio = elementsFrame.getByRole('button', {
			name: 'Install in Studio',
		});
		await expect(installInStudio).toBeVisible();
		studioProtocolRequests.length = 0;
		const compositionPanel = studioPage.getByRole('region', {
			name: 'Left panel',
		});
		const dragHandle = elementsFrame.getByText('Drag into Studio', {
			exact: true,
		});
		for (const {target, preview} of [
			{
				target: compositionPanel.locator(
					'.remotion-studio-composition-container',
				),
				preview: compositionPanel.getByTestId('composition-drop-preview'),
			},
			{
				target: compositionPanel.locator('[data-timeline-scrollable="true"]'),
				preview: compositionPanel.locator(
					'[data-timeline-asset-drop-indicator]',
				),
			},
		]) {
			const start = await dragHandle.boundingBox();
			const end = await target.boundingBox();
			if (!start || !end) throw new Error('Expected visible drag endpoints');
			await studioPage.mouse.move(
				start.x + start.width / 2,
				start.y + start.height / 2,
			);
			await studioPage.mouse.down();
			await studioPage.mouse.move(
				end.x + end.width / 2,
				end.y + end.height / 2,
				{steps: 20},
			);
			await expect(preview).toBeVisible();
			await studioPage.mouse.up();
			await expect(dialog).toBeVisible();
			expect(await dialog.boundingBox()).toEqual(
				await compositionPanel.boundingBox(),
			);
			await expect(
				dialog.getByText('Unverified drag-and-drop payload'),
			).toBeVisible();
			await dialog.getByRole('button', {name: 'Cancel'}).click();
			await expect(dialog).toHaveCount(0);
		}

		await expect(elementsIframe).toBeVisible();
		expect(externalLibraryRequests).toHaveLength(1);
		expect(fs.existsSync(installedAsset)).toBe(false);
		await installInStudio.click();
		await expect(dialog).toBeVisible();
		const currentDestination = dialog.getByRole('button', {
			name: 'Current composition',
		});
		const newDestination = dialog.getByRole('button', {
			name: 'New composition',
		});
		await expect(currentDestination).toHaveAttribute('aria-pressed', 'true');
		let releaseNewCompositionPreflight = () => {};
		const newCompositionPreflightGate = new Promise<void>((resolve) => {
			releaseNewCompositionPreflight = resolve;
		});
		let newCompositionPreflightIsPending = false;
		await studioPage.route('**/api/prepare-element-install', async (route) => {
			const body = route.request().postDataJSON();
			if (
				!newCompositionPreflightIsPending &&
				body.installationName === 'protocol-element' &&
				body.destination.type === 'new-composition'
			) {
				newCompositionPreflightIsPending = true;
				await newCompositionPreflightGate;
			}

			await route.continue();
		});
		await currentDestination.press('ArrowRight');
		await expect(newDestination).toHaveAttribute('aria-pressed', 'true');
		await expect.poll(() => newCompositionPreflightIsPending).toBe(true);
		await expect(dialog.getByText('Destination', {exact: true})).toBeVisible();
		const addToControl = dialog.getByText('Add to', {exact: true});
		const addToPositionWhilePending = (await addToControl.boundingBox())?.y;
		expect(addToPositionWhilePending).toBeDefined();
		releaseNewCompositionPreflight();
		await expect(dialog.getByText('Destination', {exact: true})).toBeVisible();
		const addToPositionWhenReady = (await addToControl.boundingBox())?.y;
		expect(addToPositionWhenReady).toBe(addToPositionWhilePending);
		await newDestination.press('ArrowLeft');
		await expect(currentDestination).toHaveAttribute('aria-pressed', 'true');
		await expect(dialog.getByText(senderUrl, {exact: true})).toBeVisible();
		await expect(dialog.getByLabel('Installation name')).toBeHidden();
		await expect(
			decoyStudioPage.getByText('Install Protocol Element', {exact: true}),
		).toHaveCount(0);
		await expect(elementsIframe).toBeVisible();
		expect(studioProtocolRequests).toEqual([]);
		await dialog.getByRole('button', {name: /Install/}).click();
		await expect(studioPage).toHaveURL(`${studioUrl}/MyComp`);
		await expect(elementsIframe).toBeVisible();
		await closeTab(externalLibraryLabel);
		await closeTab('Elements');
		await expect(
			studioPage
				.getByRole('group', {name: 'Inspector source location'})
				.first(),
		).toContainText('Protocol Element', {timeout: 30_000});
		await expect(
			studioPage.getByText('Installed Protocol Element', {exact: true}),
		).toBeVisible();

		const elementFile = path.join(
			temporaryProject,
			'src',
			'protocol-element.element.tsx',
		);
		await waitForFile(elementFile);
		const installedElementSource = fs.readFileSync(elementFile, 'utf8');
		expect(installedElementSource).toBe(protocolElementSource);
		const compositionSource = fs.readFileSync(
			path.join(temporaryProject, 'src', 'Composition.tsx'),
			'utf8',
		);
		expect(compositionSource).toContain('protocol-element.element');
		expect(fs.readFileSync(installedAsset)).toEqual(Buffer.from([0, 1, 2]));
		expect(compositionSource).toMatch(/translate:\s*['"]320px 300px['"]/);
		expect(compositionSource).toMatch(
			/<Sequence\b(?=[^>]*\bfrom=\{0\})(?=[^>]*\bdurationInFrames=\{30\})[^>]*>\s*<ProtocolElement\s+assetSrc=\{staticFile\(["']protocol-element\/data\.bin["']\)\}\s*\/>\s*<\/Sequence>/,
		);

		const suppliedSource = fs.readFileSync(elementFile, 'utf8');
		const customizedSource = `${suppliedSource}\n// My customizations\n`;
		fs.writeFileSync(elementFile, customizedSource);
		const existingCopies = [
			'protocol-element-copy',
			'protocol-element-copy-2',
		].map((name) => path.join(temporaryProject, 'src', `${name}.element.tsx`));
		for (const file of existingCopies) {
			fs.writeFileSync(file, customizedSource);
		}

		await studioPage.bringToFront();
		await studioPage.mouse.click(500, 300);
		const senderPage = await context.newPage();
		await senderPage.goto(senderUrl);

		const elementDragData = await senderPage
			.locator('#drag-element')
			.evaluate((dragHandle) => {
				const dataTransfer = new DataTransfer();
				dragHandle.dispatchEvent(
					new DragEvent('dragstart', {
						bubbles: true,
						cancelable: true,
						dataTransfer,
					}),
				);
				return Array.from(dataTransfer.types, (type) => ({
					data: dataTransfer.getData(type),
					type,
				}));
			});
		expect(
			elementDragData.some(({type}) =>
				type.startsWith('application/vnd.remotion.drag+json;v=1;type=element'),
			),
		).toBe(true);

		await studioPage.bringToFront();
		const directCanvasInfo = studioPage.waitForResponse(
			(response) =>
				new URL(response.url()).pathname ===
					'/api/composition-component-info' &&
				response.request().postDataJSON().compositionId === 'DirectCanvas',
		);
		await studioPage.getByText('DirectCanvas', {exact: true}).first().click();
		expect(await (await directCanvasInfo).json()).toMatchObject({
			data: {canAddSequence: false},
			success: true,
		});

		const dropElementOn = async (selector: string) => {
			await studioPage.locator(selector).evaluate((target, dragData) => {
				const dataTransfer = new DataTransfer();
				for (const {data, type} of dragData) {
					dataTransfer.setData(type, data);
				}

				for (const type of ['dragover', 'drop']) {
					target.dispatchEvent(
						new DragEvent(type, {
							bubbles: true,
							cancelable: true,
							dataTransfer,
						}),
					);
				}
			}, elementDragData);
		};
		const expectNewCompositionFallback = async () => {
			const fallbackDialog = studioPage.getByRole('dialog', {
				name: 'Install Protocol Element',
			});
			await expect(fallbackDialog).toBeVisible();
			await expect(
				fallbackDialog.getByRole('button', {name: 'Current composition'}),
			).toBeDisabled();
			await expect(
				fallbackDialog.getByRole('button', {name: 'New composition'}),
			).toHaveAttribute('aria-pressed', 'true');
			await expect(
				fallbackDialog.getByText(
					'Studio could not find a safe place in “DirectCanvas” to insert the Element. Install it into a new composition instead.',
					{exact: true},
				),
			).toBeVisible();
			await expect(
				fallbackDialog.getByText('Unverified drag-and-drop payload', {
					exact: true,
				}),
			).toBeVisible();
			await fallbackDialog.getByRole('button', {name: 'Cancel'}).click();
			await expect(fallbackDialog).toBeHidden();
		};

		await dropElementOn('.remotion-studio-composition-container');
		await expectNewCompositionFallback();
		await dropElementOn('[data-timeline-scrollable="true"]');
		await expectNewCompositionFallback();

		await studioPage.getByText('MyComp', {exact: true}).first().click();
		await senderPage.getByRole('button', {name: 'Install in Studio'}).click();
		await studioPage.bringToFront();
		const newCompositionDialog = studioPage.getByRole('dialog', {
			name: 'Install Protocol Element',
		});
		await expect(newCompositionDialog).toBeVisible();
		await expect(
			newCompositionDialog.getByRole('radio', {name: 'Create a copy'}),
		).toBeChecked();
		await expect(newCompositionDialog.getByPlaceholder('New name')).toHaveValue(
			'protocol-element-copy-3',
		);
		await newCompositionDialog
			.getByLabel('Installation name')
			.fill('protocol-element-copy');
		await expect(
			newCompositionDialog.getByRole('button', {name: /^Install/}),
		).toBeDisabled();
		await newCompositionDialog
			.getByRole('radio', {name: 'Replace existing'})
			.check();
		await newCompositionDialog
			.getByRole('button', {name: 'New composition', exact: true})
			.click();
		await expect(
			newCompositionDialog.getByRole('radio', {name: 'Create a copy'}),
		).toBeChecked();
		let releaseCurrentCompositionPreflight = () => {};
		const currentCompositionPreflightGate = new Promise<void>((resolve) => {
			releaseCurrentCompositionPreflight = resolve;
		});
		let currentCompositionPreflightIsPending = false;
		await studioPage.route('**/api/prepare-element-install', async (route) => {
			const body = route.request().postDataJSON();
			if (
				!currentCompositionPreflightIsPending &&
				body.installationName === 'protocol-element' &&
				body.destination.type === 'current-composition'
			) {
				currentCompositionPreflightIsPending = true;
				await currentCompositionPreflightGate;
			}

			await route.continue();
		});
		await newCompositionDialog
			.getByRole('button', {name: 'Current composition', exact: true})
			.click();
		await expect.poll(() => currentCompositionPreflightIsPending).toBe(true);
		await expect(
			newCompositionDialog.getByRole('radio', {name: 'Create a copy'}),
		).toBeChecked();
		await expect(
			newCompositionDialog.getByLabel('Installation name'),
		).toHaveValue('protocol-element-copy-3');
		releaseCurrentCompositionPreflight();
		const independentFile = path.join(
			temporaryProject,
			'src',
			'speaker-name.element.tsx',
		);
		// Keep the real preflight response pending until installation finishes.
		await studioPage.route('**/api/prepare-element-install', async (route) => {
			if (route.request().postDataJSON().installationName !== 'speaker-name') {
				await route.continue();
				return;
			}

			const response = await route.fetch();
			await waitForFile(independentFile);
			await route.fulfill({response});
		});
		const destinationRow = newCompositionDialog
			.getByText('Destination', {exact: true})
			.locator('..');
		await expect(destinationRow).toContainText('.element.tsx');
		const destinationBeforeTyping = await destinationRow.textContent();
		expect(destinationBeforeTyping).not.toBeNull();
		await newCompositionDialog
			.getByLabel('Installation name')
			.fill('speaker-name');
		await expect(destinationRow).toHaveText(destinationBeforeTyping!);
		await expect(
			newCompositionDialog.getByRole('button', {name: /^Install/}),
		).toBeEnabled();
		await newCompositionDialog
			.getByRole('radio', {name: 'Replace existing'})
			.check();
		await expect(
			newCompositionDialog.getByLabel('Installation name'),
		).toBeHidden();
		await newCompositionDialog
			.getByRole('radio', {name: 'Create a copy', exact: true})
			.check();
		await expect(
			newCompositionDialog.getByLabel('Installation name'),
		).toHaveValue('speaker-name');
		await newCompositionDialog.getByRole('button', {name: /^Install/}).click();
		await expect(newCompositionDialog).toBeHidden();
		await waitForFile(independentFile);
		expect(fs.readFileSync(independentFile, 'utf8')).toBe(suppliedSource);
		expect(fs.readFileSync(elementFile, 'utf8')).toBe(customizedSource);
		for (const file of existingCopies) {
			expect(fs.readFileSync(file, 'utf8')).toBe(customizedSource);
		}
		expect(
			fs.readFileSync(
				path.join(temporaryProject, 'src', 'Composition.tsx'),
				'utf8',
			),
		).toContain('ProtocolElement as ProtocolElement2');

		await expect(
			studioPage
				.locator('.remotion-studio-composition-container')
				.getByText('Installed through protocol', {exact: true}),
		).toHaveCount(2);
		await expect
			.poll(discoverStudio, {
				message: 'Studio should expose MyComp after the previous install',
				timeout: 30_000,
			})
			.toMatchObject({
				capabilities: expect.arrayContaining([
					expect.objectContaining({
						type: 'install-element',
						target: expect.objectContaining({
							compositionId: 'MyComp',
						}),
					}),
				]),
			});
		await senderPage.getByRole('button', {name: 'Install in Studio'}).click();
		await newCompositionDialog
			.getByRole('radio', {name: 'Replace existing'})
			.check();
		const changedSinceConfirmation = `${customizedSource}// Another edit\n`;
		fs.writeFileSync(elementFile, changedSinceConfirmation);
		await newCompositionDialog
			.getByRole('button', {name: /Replace and insert/})
			.click();
		await expect(
			newCompositionDialog.getByRole('radio', {name: 'Create a copy'}),
		).toBeChecked();
		expect(fs.readFileSync(elementFile, 'utf8')).toBe(changedSinceConfirmation);
		await newCompositionDialog
			.getByRole('radio', {name: 'Replace existing'})
			.check();
		await newCompositionDialog
			.getByRole('button', {name: /Replace and insert/})
			.click();
		await expect(newCompositionDialog).toBeHidden();
		expect(fs.readFileSync(elementFile, 'utf8')).toBe(suppliedSource);
		expect(fs.readFileSync(independentFile, 'utf8')).toBe(suppliedSource);

		await senderPage.getByRole('button', {name: 'Install in Studio'}).click();
		await newCompositionDialog
			.getByRole('button', {name: 'New composition'})
			.click();
		await expect(
			newCompositionDialog.getByPlaceholder('Composition ID'),
		).toHaveValue('ProtocolElementComposition');
		const widthControl = newCompositionDialog.getByRole('button', {
			name: 'Width',
		});
		const heightControl = newCompositionDialog.getByRole('button', {
			name: 'Height',
		});
		const durationControl = newCompositionDialog.getByRole('button', {
			name: 'Duration in frames',
		});
		await expect(widthControl).toHaveText('640px');
		await expect(heightControl).toHaveText('120px');
		await expect(durationControl).toHaveText('30');
		await newCompositionDialog
			.getByPlaceholder('Composition ID')
			.fill('ProtocolElementScene');
		await newCompositionDialog.getByRole('button', {name: 'Folder'}).click();
		await studioPage
			.getByRole('button', {name: 'Closeup', exact: true})
			.last()
			.click();
		await widthControl.click();
		const widthInput = newCompositionDialog.getByRole('textbox', {
			name: 'Width',
		});
		await widthInput.fill('800');
		await widthInput.press('Enter');
		await heightControl.click();
		const heightInput = newCompositionDialog.getByRole('textbox', {
			name: 'Height',
		});
		await heightInput.fill('450');
		await heightInput.press('Enter');
		await durationControl.click();
		const durationInput = newCompositionDialog.getByRole('textbox', {
			name: 'Duration in frames',
		});
		await durationInput.fill('90');
		await durationInput.press('Enter');
		const installIntoNewComposition = newCompositionDialog.getByRole('button', {
			name: /Install/,
		});
		await expect(installIntoNewComposition).toBeEnabled();
		await installIntoNewComposition.click();

		const newCompositionFile = path.join(
			closeupDirectory,
			'ProtocolElementScene.tsx',
		);
		const newCompositionElementFile = path.join(
			closeupDirectory,
			'protocol-element.element.tsx',
		);
		await waitForFile(newCompositionFile);
		await waitForFile(newCompositionElementFile);
		await expect
			.poll(() => fs.readFileSync(newCompositionFile, 'utf8'))
			.toContain('ProtocolElement');
		const installedComposition = fs.readFileSync(newCompositionFile, 'utf8');
		expect(fs.readFileSync(newCompositionElementFile, 'utf8')).toContain(
			'export const ProtocolElement',
		);
		const sourceWithNewComposition = fs.readFileSync(
			path.join(closeupDirectory, 'Closeup.tsx'),
			'utf8',
		);
		expect(sourceWithNewComposition).toContain('id="ProtocolElementScene"');
		expect(sourceWithNewComposition).toContain('durationInFrames={90}');
		expect(sourceWithNewComposition).toContain('width={800}');
		expect(sourceWithNewComposition).toContain('height={450}');
		const folderStart = sourceWithNewComposition.indexOf(
			'<Folder name="Closeup">',
		);
		const folderEnd = sourceWithNewComposition.indexOf(
			'</Folder>',
			folderStart,
		);
		const newCompositionPosition = sourceWithNewComposition.indexOf(
			'id="ProtocolElementScene"',
		);
		expect(newCompositionPosition).toBeGreaterThan(folderStart);
		expect(newCompositionPosition).toBeLessThan(folderEnd);
		expect(
			fs.readFileSync(
				path.join(temporaryProject, 'src', 'Composition.tsx'),
				'utf8',
			),
		).not.toContain('id="ProtocolElementScene"');
		await expect(studioPage).toHaveURL(/ProtocolElementScene/, {
			timeout: 30_000,
		});
		await expect(
			studioPage
				.getByRole('group', {name: 'Inspector source location'})
				.first(),
		).toContainText('Protocol Element', {timeout: 30_000});

		await studioPage.getByRole('button', {name: /^Undo/}).click();
		await expect(studioPage).toHaveURL(`${studioUrl}/MyComp`, {
			timeout: 30_000,
		});
		await expect(studioPage).toHaveTitle(/MyComp/);
		await expect.poll(() => fs.existsSync(newCompositionFile)).toBe(false);
		expect(fs.existsSync(newCompositionElementFile)).toBe(false);
		expect(
			fs.readFileSync(path.join(closeupDirectory, 'Closeup.tsx'), 'utf8'),
		).not.toContain('id="ProtocolElementScene"');
		expect(fs.readFileSync(installedAsset)).toEqual(Buffer.from([0, 1, 2]));

		await studioPage.getByRole('button', {name: /^Redo/}).click();
		await expect(studioPage).toHaveURL(`${studioUrl}/ProtocolElementScene`, {
			timeout: 30_000,
		});
		await expect(studioPage).toHaveTitle(/ProtocolElementScene/);
		await expect.poll(() => fs.existsSync(newCompositionFile)).toBe(true);
		expect(fs.existsSync(newCompositionElementFile)).toBe(true);
		expect(
			fs.readFileSync(path.join(closeupDirectory, 'Closeup.tsx'), 'utf8'),
		).toBe(sourceWithNewComposition);
		expect(fs.readFileSync(newCompositionFile, 'utf8')).toBe(
			installedComposition,
		);
		expect(fs.readFileSync(newCompositionElementFile, 'utf8')).toContain(
			'export const ProtocolElement',
		);
		expect(fs.readFileSync(installedAsset)).toEqual(Buffer.from([0, 1, 2]));

		await studioPage.bringToFront();
		await studioPage.keyboard.press('Escape');
		await expect(browseElements).toBeVisible();
		await expect
			.poll(() =>
				nodeFetch(`${studioUrl}/api/studio-protocol`, {
					method: 'GET',
					headers: {Origin: 'http://localhost:4000'},
					body: null,
				})
					.then((response) => response.json())
					.then(
						(response) =>
							response.capabilities.find(
								(capability: {type: string}) =>
									capability.type === 'install-element',
							)?.target?.compositionId ?? null,
					),
			)
			.toBe('ProtocolElementScene');
		await senderPage.bringToFront();
		await expect(
			senderPage.getByText('Outside Remotion Studio', {exact: true}),
		).toBeVisible();
		await senderPage.locator('#status').evaluate((element) => {
			element.textContent = '';
		});
		const configBeforeLibraryConfirmation = fs.readFileSync(configFile, 'utf8');
		await senderPage
			.getByRole('button', {name: 'Add Element Library to Studio'})
			.click();
		await senderPage.waitForFunction(
			() => document.querySelector('#status')?.textContent !== '',
		);
		expect(await senderPage.locator('#status').textContent()).toContain(
			'awaiting-confirmation',
		);

		await studioPage.bringToFront();
		const addLibraryDialog = studioPage.getByRole('dialog');
		await expect(
			addLibraryDialog.getByText('Add Element Library', {exact: true}),
		).toBeVisible();
		await expect(
			addLibraryDialog.getByText(
				`${senderUrl.replace(/^https?:\/\//, '')} wants to add ${protocolLibraryUrl.replace(/^https?:\/\//, '')} as an Element library to ${path.basename(temporaryProject)}.`,
				{exact: true},
			),
		).toBeVisible();
		await expect(decoyStudioPage.getByText('Add Element Library')).toHaveCount(
			0,
		);
		expect(fs.readFileSync(configFile, 'utf8')).toBe(
			configBeforeLibraryConfirmation,
		);
		await addLibraryDialog
			.getByRole('button', {name: /^Add Element Library/})
			.click();
		await expect
			.poll(() => fs.readFileSync(configFile, 'utf8'), {timeout: 30_000})
			.toContain(protocolLibraryUrl);
		await expect(studioPage.getByLabel('Protocol Library library')).toBeVisible(
			{timeout: 30_000},
		);
		await closeTab('Protocol Library');

		await browseElements.click();
		await expect(
			studioPage.getByRole('button', {
				name: 'Protocol Library',
				exact: true,
			}),
		).toBeVisible({timeout: 30_000});
		await closeTab('Elements');

		await studioPage.bringToFront();
		await studioPage.mouse.click(500, 300);
		await senderPage.bringToFront();
		await senderPage
			.getByRole('button', {name: 'Add Element Library to Studio'})
			.click();
		await senderPage.waitForFunction(
			() => document.querySelector('#status')?.textContent !== '',
		);
		await studioPage.bringToFront();
		await studioPage
			.getByRole('dialog')
			.getByRole('button', {name: /^Add Element Library/})
			.click();
		await expect
			.poll(
				() =>
					fs.readFileSync(configFile, 'utf8').split(protocolLibraryUrl).length -
					1,
				{timeout: 30_000},
			)
			.toBe(1);
		await expect(studioPage.getByLabel('Protocol Library library')).toBeVisible(
			{timeout: 30_000},
		);
		await closeTab('Protocol Library');

		await studioPage.bringToFront();
		await studioPage.mouse.click(500, 300);
		await senderPage.bringToFront();
		await senderPage
			.getByRole('button', {name: 'Configure license in Studio'})
			.click();
		await senderPage.waitForFunction(
			() => document.querySelector('#status')?.textContent !== '',
		);
		expect(await senderPage.locator('#status').textContent()).toContain(
			'awaiting-confirmation',
		);

		await studioPage.bringToFront();
		const settings = studioPage.getByRole('region', {name: 'Settings'});
		await expect(settings).toBeVisible();
		await expect(
			settings.getByRole('textbox', {name: 'Public license key'}),
		).toHaveValue(`rm_pub_${'a'.repeat(48)}`);
	} catch (error) {
		throw new Error(`${String(error)}\nTemporary Studio logs:\n${studioLogs}`);
	} finally {
		// Closing disposes the request context before removing the browser context.
		// Finish both before the next test starts tracing existing contexts.
		await context.close().catch(() => undefined);
		senderServer.closeAllConnections();
		await new Promise<void>((resolve) => senderServer.close(() => resolve()));
		if (studioProcess.exitCode === null) {
			studioProcess.kill('SIGTERM');
		}
		await new Promise<void>((resolve) => {
			studioProcess.once('exit', () => resolve());
			setTimeout(resolve, 5000);
		});
		fs.rmSync(temporaryProject, {force: true, recursive: true});
	}
});
