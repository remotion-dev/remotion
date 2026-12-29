import {afterEach, beforeEach, expect, test} from 'bun:test';
import type {
	BrowserStudioInsertCompositionElementsRequest,
	InsertCompositionElementsRequest,
	SequenceNodePathMutation,
} from '@remotion/studio-shared';
import {act, cleanup, render} from '@testing-library/react';
import {createElement} from 'react';
import {
	getComponentDimensions,
	getElementPositionForDrop,
	hasSvgFile,
	importAssets,
	insertExistingAssets,
} from '../components/import-assets';
import {portals} from '../components/Menu/portals';
import {NotificationCenter} from '../components/Notifications/NotificationCenter';
import {
	captureSourceRequest,
	rebaseSourceRequest,
} from '../helpers/rebase-source-request';
import {makeBrowserStudioOperations} from './make-browser-studio-operations';

// Minimal valid 1x1 PNG with IHDR dimensions (1x1)
const pngBytes = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
	0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02,
	0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44,
	0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x03, 0x01, 0x01,
	0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
	0xae, 0x42, 0x60, 0x82,
]);

const originalFetch = globalThis.fetch;
const originalImage = globalThis.Image;
const createdPortals: HTMLElement[] = [];

type HappyDomWindow = Window & {
	happyDOM?: {
		setURL: (url: string) => void;
	};
};

const savedWindowKeys = [
	'remotion_browserStudio',
	'remotion_cwd',
	'remotion_isPlayer',
	'remotion_isReadOnlyStudio',
	'remotion_isStudio',
	'remotion_staticBase',
	'remotion_staticFiles',
] as const;

let savedWindowDescriptors: Map<string, PropertyDescriptor | undefined> =
	new Map();
let savedHref: string | null = null;

beforeEach(() => {
	savedWindowDescriptors = new Map(
		savedWindowKeys.map((key) => [
			key,
			Object.getOwnPropertyDescriptor(window, key),
		]),
	);
	savedHref = window.location.href;
});

const mountNotificationCenter = () => {
	const testPortals = Array.from({length: 6}, (_, index) => {
		const id = `menuportal-${index}`;
		const existing = document.getElementById(id);
		if (existing) {
			return existing;
		}

		const element = document.createElement('div');
		element.id = id;
		document.body.appendChild(element);
		createdPortals.push(element);
		return element;
	});
	portals.splice(0, portals.length, ...testPortals);
	render(createElement(NotificationCenter));
};

afterEach(() => {
	cleanup();
	for (const portal of createdPortals.splice(0)) {
		portal.remove();
	}

	for (const [key, descriptor] of savedWindowDescriptors) {
		if (descriptor) {
			Object.defineProperty(window, key, descriptor);
		} else {
			Reflect.deleteProperty(window, key);
		}
	}

	if (savedHref !== null) {
		(window as HappyDomWindow).happyDOM?.setURL(savedHref);
	}

	globalThis.fetch = originalFetch;
	globalThis.Image = originalImage;
});

test('detects whether dropped files include an SVG', () => {
	expect(
		hasSvgFile([
			new File(['svg'], 'icon.SVG'),
			new File(['image'], 'image.png'),
		]),
	).toBe(true);
	expect(hasSvgFile([new File(['image'], 'image.png')])).toBe(false);
});

test('uses explicit component dimensions from drag data', () => {
	expect(
		getComponentDimensions({
			componentName: 'Heart',
			dimensions: {width: 110, height: 100},
			importName: 'Heart',
			importPath: '@remotion/shapes',
			props: [
				{name: 'height', value: 100},
				{name: 'aspectRatio', value: 1.1},
			],
		}),
	).toEqual({width: 110, height: 100});
});

test('falls back to generic component dimensions', () => {
	expect(
		getComponentDimensions({
			componentName: 'CustomBox',
			importName: 'CustomBox',
			importPath: './CustomBox',
			props: [
				{name: 'width', value: 320},
				{name: 'height', value: 180},
			],
		}),
	).toEqual({width: 320, height: 180});
});

test('places dimensionless Elements at the composition origin', () => {
	expect(
		getElementPositionForDrop({
			dimensions: null,
			dropPosition: {centerX: 500, centerY: 300},
		}),
	).toBe(null);
});

test('centers fixed-size Elements at the drop position', () => {
	expect(
		getElementPositionForDrop({
			dimensions: {width: 680, height: 138},
			dropPosition: {centerX: 500, centerY: 300},
		}),
	).toEqual({x: 160, y: 231});
});

test('does not position Elements without a drop position', () => {
	expect(
		getElementPositionForDrop({
			dimensions: {width: 680, height: 138},
			dropPosition: null,
		}),
	).toBe(null);
});

test('importAssets batches multiple dropped files and new static files into one Browser Studio request', async () => {
	const batchRequests: BrowserStudioInsertCompositionElementsRequest[] = [];
	const standaloneStaticWrites: string[] = [];
	const operations = makeBrowserStudioOperations({
		insertCompositionElements: (request) => {
			batchRequests.push(request);
			return Promise.resolve({
				success: true,
				insertedNodePaths: request.items.map((_, index) => ({
					absolutePath: '/project/src/Comp.tsx',
					nodePath: [0, index],
				})),
				nodePathMutation: {
					mutationId: 'm1',
					files: [],
					timelineSelection: null,
				},
			});
		},
		writeStaticFile: ({filePath}) => {
			standaloneStaticWrites.push(filePath);
			return Promise.resolve();
		},
	});

	mountNotificationCenter();
	window.remotion_browserStudio = operations;
	window.remotion_isPlayer = false;
	window.remotion_isReadOnlyStudio = false;
	window.remotion_isStudio = true;
	window.remotion_staticBase = '/public';
	window.remotion_staticFiles = [
		{
			name: 'existing.png',
			src: '/public/existing.png',
			sizeInBytes: pngBytes.byteLength,
			lastModified: 0,
		},
	];

	await act(async () => {
		await importAssets({
			insert: null,
			compositionFile: '/project/src/Root.tsx',
			compositionId: 'Comp',
			destinationDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 640, centerY: 360},
			files: [
				new File([pngBytes], 'a.png', {type: 'image/png'}),
				new File([pngBytes], 'existing.png', {type: 'image/png'}),
				new File([pngBytes], 'c.png', {type: 'image/png'}),
			],
			fps: 30,
			from: 15,
			preferCompositionStart: false,
			svgImportMode: 'image',
		});
	});

	expect(standaloneStaticWrites).toEqual([]);
	expect(batchRequests).toHaveLength(1);
	expect(batchRequests[0].items).toHaveLength(3);
	expect(
		batchRequests[0].items.map((item) =>
			item.element.type === 'asset' ? item.element.src : null,
		),
	).toEqual(['a.png', 'existing.png', 'c.png']);
	expect(batchRequests[0].staticFiles?.map((file) => file.filePath)).toEqual([
		'a.png',
		'c.png',
	]);
});

test('importAssets and insertExistingAssets send one batch request on Server Studio', async () => {
	const uploadedFiles: string[] = [];
	const batchRequests: InsertCompositionElementsRequest[] = [];

	mountNotificationCenter();
	(window as HappyDomWindow).happyDOM?.setURL('http://localhost:3000/');
	globalThis.Image = class MockImage {
		private currentSrc = '';
		naturalWidth = 1;
		naturalHeight = 1;
		onload: (() => void) | null = null;
		onerror: (() => void) | null = null;
		get src() {
			return this.currentSrc;
		}

		set src(value: string) {
			this.currentSrc = value;
			queueMicrotask(() => this.onload?.());
		}
	} as unknown as typeof Image;
	delete window.remotion_browserStudio;
	window.remotion_cwd = '/project';
	window.remotion_isPlayer = false;
	window.remotion_isReadOnlyStudio = false;
	window.remotion_isStudio = true;
	window.remotion_staticBase = '/public';
	window.remotion_staticFiles = [];

	globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
		const url =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.toString()
					: input.url;
		if (url.includes('/api/add-asset')) {
			const parsed = new URL(url);
			uploadedFiles.push(parsed.searchParams.get('filePath') ?? '');
			return Promise.resolve(
				new Response(JSON.stringify({success: true}), {status: 200}),
			);
		}

		if (url.startsWith('/public/')) {
			return Promise.resolve(new Response(pngBytes, {status: 200}));
		}

		if (url === '/api/insert-composition-elements') {
			const body = JSON.parse(
				String(init?.body),
			) as InsertCompositionElementsRequest;
			batchRequests.push(body);
			return Promise.resolve(
				new Response(
					JSON.stringify({
						success: true,
						data: {
							success: true,
							insertedNodePaths: body.items.map((_, index) => ({
								absolutePath: '/project/src/Comp.tsx',
								nodePath: [0, index],
							})),
							nodePathMutation: {
								mutationId: `m-${batchRequests.length}`,
								files: [],
								timelineSelection: null,
							},
						},
					}),
					{status: 200},
				),
			);
		}

		return Promise.reject(new Error(`Unexpected fetch: ${url}`));
	}) as unknown as typeof fetch;

	await act(async () => {
		await importAssets({
			insert: null,
			compositionFile: 'src/Root.tsx',
			compositionId: 'Comp',
			destinationDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 640, centerY: 360},
			files: [
				new File([pngBytes], 'one.png', {type: 'image/png'}),
				new File([pngBytes], 'two.png', {type: 'image/png'}),
				new File([pngBytes], 'three.png', {type: 'image/png'}),
			],
			fps: 30,
			from: 20,
			preferCompositionStart: false,
			svgImportMode: 'image',
		});
	});

	expect(uploadedFiles).toEqual(['one.png', 'two.png', 'three.png']);
	expect(batchRequests).toHaveLength(1);
	expect(batchRequests[0].items).toHaveLength(3);

	await act(async () => {
		await insertExistingAssets({
			insert: null,
			assetPaths: ['one.png', 'two.png', 'three.png'],
			compositionFile: 'src/Root.tsx',
			compositionId: 'Comp',
			destinationDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 640, centerY: 360},
			fps: 30,
			from: 20,
			preferCompositionStart: false,
		});
	});

	expect(batchRequests).toHaveLength(2);
	expect(batchRequests[1].items).toHaveLength(3);
});

test('rebaseSourceRequest rebases track targetNodePath inside batch items', () => {
	const request: InsertCompositionElementsRequest = {
		compositionFile: 'src/Root.tsx',
		compositionId: 'Comp',
		items: [
			{
				element: {
					type: 'solid',
					width: 100,
					height: 100,
					position: null,
				},
				from: 0,
				track: {
					durationInFrames: 30,
					targetNodePath: {
						absolutePath: '/project/src/Comp.tsx',
						effectKeys: [],
						nodePath: [0, 1],
						sequenceKeys: [],
						videoConfigValues: null,
					},
				},
			},
		],
	};
	const captured = captureSourceRequest(request, []);
	const mutation: SequenceNodePathMutation = {
		mutationId: 'm1',
		files: [
			{
				absolutePath: '/project/src/Comp.tsx',
				remappings: [{oldNodePath: [0, 1], newNodePath: [0, 2]}],
			},
		],
		timelineSelection: null,
	};
	const rebased = rebaseSourceRequest(captured, [mutation], false, '/project');
	expect(rebased.items[0].track?.targetNodePath.nodePath).toEqual([0, 2]);
});

test('importAssets skips unsupported files while batching valid files and rejects conflicting duplicates', async () => {
	const batchRequests: BrowserStudioInsertCompositionElementsRequest[] = [];
	const operations = makeBrowserStudioOperations({
		insertCompositionElements: (request) => {
			batchRequests.push(request);
			return Promise.resolve({
				success: true,
				insertedNodePaths: request.items.map((_, index) => ({
					absolutePath: '/project/src/Comp.tsx',
					nodePath: [0, index],
				})),
				nodePathMutation: {
					mutationId: 'm-mixed',
					files: [],
					timelineSelection: null,
				},
			});
		},
	});

	mountNotificationCenter();
	window.remotion_browserStudio = operations;
	window.remotion_isPlayer = false;
	window.remotion_isReadOnlyStudio = false;
	window.remotion_isStudio = true;
	window.remotion_staticBase = '/public';
	window.remotion_staticFiles = [];

	// Conflicting duplicate filenames in the same drop are rejected before any mutation
	await act(async () => {
		await importAssets({
			insert: null,
			compositionFile: '/project/src/Root.tsx',
			compositionId: 'Comp',
			destinationDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 640, centerY: 360},
			files: [
				new File([pngBytes], 'dup.png', {type: 'image/png'}),
				new File([new Uint8Array([...pngBytes, 0])], 'dup.png', {
					type: 'image/png',
				}),
			],
			fps: 30,
			from: 0,
			preferCompositionStart: false,
			svgImportMode: 'image',
		});
	});
	expect(batchRequests).toHaveLength(0);

	// Unsupported files are skipped while supported files are still batched into one request
	await act(async () => {
		await importAssets({
			insert: null,
			compositionFile: '/project/src/Root.tsx',
			compositionId: 'Comp',
			destinationDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 640, centerY: 360},
			files: [
				new File([pngBytes], 'valid-1.png', {type: 'image/png'}),
				new File(['plain text'], 'notes.txt', {type: 'text/plain'}),
				new File([pngBytes], 'valid-2.png', {type: 'image/png'}),
			],
			fps: 30,
			from: 0,
			preferCompositionStart: false,
			svgImportMode: 'image',
		});
	});
	expect(batchRequests).toHaveLength(1);
	expect(batchRequests[0].items).toHaveLength(2);
	expect(batchRequests[0].staticFiles?.map((file) => file.filePath)).toEqual([
		'valid-1.png',
		'valid-2.png',
	]);

	// Dropping only already-existing files passes staticFiles: null
	window.remotion_staticFiles = [
		{
			name: 'valid-1.png',
			src: '/public/valid-1.png',
			sizeInBytes: pngBytes.byteLength,
			lastModified: 0,
		},
	];
	await act(async () => {
		await importAssets({
			insert: null,
			compositionFile: '/project/src/Root.tsx',
			compositionId: 'Comp',
			destinationDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 640, centerY: 360},
			files: [new File([pngBytes], 'valid-1.png', {type: 'image/png'})],
			fps: 30,
			from: 0,
			preferCompositionStart: false,
			svgImportMode: 'image',
		});
	});
	expect(batchRequests).toHaveLength(2);
	expect(batchRequests[1].staticFiles).toBeNull();
});

test('importAssets reads and uploads Server Studio files sequentially without buffering all ArrayBuffers upfront', async () => {
	const timeline: string[] = [];

	mountNotificationCenter();
	(window as HappyDomWindow).happyDOM?.setURL('http://localhost:3000/');
	delete window.remotion_browserStudio;
	window.remotion_cwd = '/project';
	window.remotion_isPlayer = false;
	window.remotion_isReadOnlyStudio = false;
	window.remotion_isStudio = true;
	window.remotion_staticBase = '/public';
	window.remotion_staticFiles = [];

	const makeTrackedFile = (name: string) => {
		const file = new File([pngBytes], name, {type: 'image/png'});
		const originalArrayBuffer = file.arrayBuffer.bind(file);
		file.arrayBuffer = () => {
			timeline.push(`read:${name}`);
			return originalArrayBuffer();
		};

		return file;
	};

	globalThis.fetch = ((input: string | URL | Request) => {
		const url =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.toString()
					: input.url;
		if (url.includes('/api/add-asset')) {
			const parsed = new URL(url);
			timeline.push(`upload:${parsed.searchParams.get('filePath') ?? ''}`);
			return Promise.resolve(
				new Response(JSON.stringify({success: true}), {status: 200}),
			);
		}

		if (url === '/api/insert-composition-elements') {
			timeline.push('insert');
			return Promise.resolve(
				new Response(
					JSON.stringify({
						success: true,
						data: {
							success: true,
							insertedNodePaths: [
								{absolutePath: '/project/src/Comp.tsx', nodePath: [0, 0]},
								{absolutePath: '/project/src/Comp.tsx', nodePath: [0, 1]},
							],
							nodePathMutation: {
								mutationId: 'm-seq',
								files: [],
								timelineSelection: null,
							},
						},
					}),
					{status: 200},
				),
			);
		}

		return Promise.reject(new Error(`Unexpected fetch: ${url}`));
	}) as unknown as typeof fetch;

	await act(async () => {
		await importAssets({
			insert: null,
			compositionFile: 'src/Root.tsx',
			compositionId: 'Comp',
			destinationDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 640, centerY: 360},
			files: [makeTrackedFile('first.png'), makeTrackedFile('second.png')],
			fps: 30,
			from: 0,
			preferCompositionStart: false,
			svgImportMode: 'image',
		});
	});

	expect(timeline).toEqual([
		'read:first.png',
		'upload:first.png',
		'read:second.png',
		'upload:second.png',
		'insert',
	]);
});
