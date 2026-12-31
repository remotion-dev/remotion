import {expect, test} from 'bun:test';
import {
	addElement,
	applyCodemodChanges,
	CodemodsInternals,
	createElement,
	getNodes,
} from '@remotion/codemods';
import {createElementPayload} from '@remotion/studio-protocol';
import type {
	EventSourceEvent,
	SequenceNodePathMutation,
} from '@remotion/studio-shared';
import type {InteractivitySchema, SequenceNodePath} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {createBrowserStudioOperations} from '../browser-studio-operations';
import {createBlankTemplateProject} from '../templates/blank';
import type {VirtualProject} from '../types';
import {replayLastHistoryEntry} from './replay-last-history-entry';

const {basicCaptionsElementSource} = CodemodsInternals;

const solid = createElement({
	component: 'Solid',
	supportsTiming: true,
	importPath: 'remotion',
	props: {
		width: 1280,
		height: 720,
		color: 'gray',
		style: {position: 'absolute'},
	},
});

const insertSolid = (
	project: VirtualProject,
	compositionFile = '/project/src/Composition.tsx',
) => {
	return applyCodemodChanges(
		project,
		addElement({
			project,
			element: solid,
			target: {type: 'composition', compositionFile, compositionId: 'MyComp'},
		}).changes,
	);
};

test('consumes an initial Element payload only once', () => {
	const project = createBlankTemplateProject();
	const payload = createElementPayload({
		dependencies: [],
		dimensions: {height: 180, width: 320},
		displayName: 'Linked Element',
		durationInFrames: 60,
		installationMode: 'wrapped',
		slug: 'linked-element',
		sourceCode: 'export const LinkedElement = () => <div />;',
	});
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getProject: () => project,
		getStaticFiles: null,
		initialElement: {payload, sourceOrigin: 'https://elements.example.test'},
		onProjectChange: () => undefined,
		resolveDependencies: null,
	});

	expect(operations.consumeInitialElement()).toEqual({
		element: {
			...payload.element,
			durationInFrames: 60,
			installationMode: 'wrapped',
			isCaptionStyle: false,
		},
		sourceOrigin: 'https://elements.example.test',
	});
	expect(operations.consumeInitialElement()).toBe(null);
});

test('adds a Solid to the blank remotion.new project', () => {
	const project = createBlankTemplateProject();
	const updated = insertSolid(project);
	const composition = updated.files['/project/src/Composition.tsx'];

	expect(composition).toContain(
		'import { CalculateMetadataFunction, Composition, Solid } from "remotion";',
	);
	expect(composition).toMatch(
		/<Solid\s+width=\{1280\}\s+height=\{720\}\s+color="gray"/,
	);
	expect(composition).toMatch(/position: ["']absolute["']/);
	expect(project.files['/project/src/Composition.tsx']).not.toContain('<Solid');
});

test('adds multiple Solids without duplicating the import', () => {
	const once = insertSolid(createBlankTemplateProject());
	const twice = insertSolid(once);
	const composition = twice.files['/project/src/Composition.tsx'];

	expect(composition.match(/\bSolid\b/g)).toHaveLength(3);
	expect(composition.match(/<Solid\s/g)).toHaveLength(2);
});

test('adds a Solid at a timeline frame', () => {
	const project = createBlankTemplateProject();
	const updated = applyCodemodChanges(
		project,
		addElement({
			project,
			element: createElement({
				component: 'Sequence',
				supportsTiming: true,
				importPath: 'remotion',
				props: {
					from: 42,
					style: {position: 'absolute', translate: '100px 50px'},
				},
				children: [solid],
			}),
			target: {
				type: 'composition',
				compositionFile: '/project/src/Composition.tsx',
				compositionId: 'MyComp',
			},
		}).changes,
	);
	const composition = updated.files['/project/src/Composition.tsx'];

	expect(composition).toMatch(/<Sequence\s+from=\{42\}/);
	expect(composition).toContain('translate: "100px 50px"');
	expect(composition).toMatch(/<Solid\s+width=\{1280\}\s+height=\{720\}/);
});

test('resolves an imported composition component', async () => {
	const project: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {Composition, registerRoot} from 'remotion';
import {MyComponent} from './MyComponent';

const Root = () => <Composition id="MyComp" component={MyComponent} durationInFrames={60} fps={30} width={1280} height={720} />;
registerRoot(Root);
`,
			'/project/src/MyComponent.tsx': `import {AbsoluteFill} from 'remotion';

export const MyComponent = () => <AbsoluteFill>Existing</AbsoluteFill>;
`,
		},
	};
	const updated = insertSolid(project, 'src/index.tsx');

	expect(updated.files['/project/src/index.tsx']).toBe(
		project.files['/project/src/index.tsx'],
	);
	expect(updated.files['/project/src/MyComponent.tsx']).toMatch(
		/<Solid\s+width=\{1280\}/,
	);

	let currentProject = project;
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});
	expect(operations.getCompositionFile('MyComp')).toBe('src/index.tsx');
	expect(operations.getCompositionFile('Unknown')).toBeNull();

	const info = await operations.getCompositionComponentInfo({
		compositionFile: 'src/index.tsx',
		compositionId: 'MyComp',
	});

	expect(info).toEqual({
		canAddSequence: true,
		location: {
			source: 'src/MyComponent.tsx',
			line: 3,
			column: 13,
		},
	});

	const result = await operations.insertCompositionElement({
		track: null,
		compositionFile: 'src/index.tsx',
		compositionId: 'MyComp',
		from: null,
		element: {
			type: 'solid',
			width: 1280,
			height: 720,
			position: null,
		},
	});
	expect(result.success).toBe(true);
	expect(currentProject.files['/project/src/MyComponent.tsx']).toContain(
		'<Solid',
	);
	expect(currentProject.files['/project/src/MyComponent.tsx']).toContain(
		'width={1280}',
	);
});

test('inserts beside a self-closing root, aliases bindings, and remaps the root', () => {
	const project: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {AbsoluteFill, Composition, registerRoot} from 'remotion';

const Solid = () => null;
const Sequence = () => null;
const MyComponent = () => <AbsoluteFill />;
const Root = () => <Composition id="MyComp" component={MyComponent} durationInFrames={60} fps={30} width={1280} height={720} />;
registerRoot(Root);
`,
		},
	};
	const result = addElement({
		project,
		element: solid,
		target: {
			type: 'composition',
			compositionFile: '/project/src/index.tsx',
			compositionId: 'MyComp',
		},
	});
	const updated = applyCodemodChanges(project, result.changes);
	const {nodePathRemappings} = result;
	const output = updated.files['/project/src/index.tsx'];

	expect(output).toContain(`import {
  AbsoluteFill,
  Composition,
  registerRoot,
  Solid as Solid2,
} from 'remotion';`);
	expect(output).not.toContain('<Sequence');
	expect(output).toContain('<AbsoluteFill />');
	expect(output).toMatch(/<Solid2\s+width=\{1280\}/);
	expect(nodePathRemappings).toHaveLength(2);
	expect(nodePathRemappings).toEqual(
		expect.arrayContaining([
			expect.objectContaining({oldNodePath: expect.any(Array)}),
			expect.objectContaining({oldNodePath: null}),
		]),
	);
});

test('inserting a Solid broadcasts remappings without refreshing stale subscriptions', async () => {
	const fileName = '/project/src/Composition.tsx';
	let currentProject: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {registerRoot} from 'remotion';
import {Root} from './Composition';
registerRoot(Root);`,
			[fileName]: `import {Composition, Sequence} from 'remotion';
export const Component = () => <Sequence from={10} durationInFrames={20} />;
export const Root = () => <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} />;`,
		},
	};
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));
	const subscription = await operations.subscribeToSequenceProps({
		fileName: 'src/Composition.tsx',
		line: 2,
		column: 31,
		nodePath: null,
		componentIdentity: 'dev.remotion.remotion.Sequence',
		keys: ['from', 'durationInFrames'],
		assetKeys: [],
		effects: [],
		clientId: 'browser-studio',
	});
	if (!subscription.success) {
		throw new Error('Expected sequence props subscription to succeed');
	}

	events.length = 0;
	const result = await operations.insertCompositionElement({
		track: null,
		compositionFile: fileName,
		compositionId: 'MyComp',
		from: null,
		element: {
			type: 'solid',
			width: 1280,
			height: 720,
			position: null,
		},
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	expect(result.nodePathMutation.files).toEqual([
		{
			absolutePath: fileName,
			remappings: expect.arrayContaining([
				expect.objectContaining({
					oldNodePath: subscription.nodePath.nodePath,
					newNodePath: expect.any(Array),
				}),
				expect.objectContaining({
					oldNodePath: null,
					newNodePath: expect.any(Array),
				}),
			]),
		},
	]);
	expect(
		events.filter((event) => event.type === 'sequence-node-paths-remapped'),
	).toEqual([
		{
			type: 'sequence-node-paths-remapped',
			mutation: result.nodePathMutation,
		},
	]);
	expect(
		events.some(
			(event) =>
				event.type === 'lost-node-path' ||
				event.type === 'sequence-props-updated',
		),
	).toBe(false);
});

test('splits video audio and inserts captions with remappings and undo', async () => {
	const fileName = '/project/src/Composition.tsx';
	const registrationFile = '/project/src/Root.tsx';
	const registrationSource = `import {Composition} from 'remotion';
import {Component} from './Composition';
export const Root = () => <Composition id="Main" component={Component} width={1280} height={720} fps={30} durationInFrames={90} />;`;
	const initialSource = `import {Video} from '@remotion/media';
import {Punch} from './Punch';
export const Component = () => <Punch><Video src="video.mp4" from={10} durationInFrames={20} volume={0.5} style={{opacity: 0.5}} /></Punch>;`;
	let currentProject: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {registerRoot} from 'remotion';
import {Root} from './Root';
registerRoot(Root);`,
			[fileName]: initialSource,
			[registrationFile]: registrationSource,
			'/project/src/Punch.tsx': `import {Interactive} from 'remotion';
const PunchInner = ({children}) => <div>{children}</div>;
export const Punch = Interactive.create({Component: PunchInner, layout: 'none'});`,
		},
	};
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));
	const subscription = await operations.subscribeToSequenceProps({
		fileName: 'src/Composition.tsx',
		line: 3,
		column: 38,
		nodePath: null,
		componentIdentity: 'dev.remotion.media.Video',
		keys: ['from', 'durationInFrames'],
		assetKeys: [],
		effects: [],
		clientId: 'browser-studio',
	});
	if (!subscription.success) {
		throw new Error('Expected sequence props subscription to succeed');
	}

	events.length = 0;
	const result = await operations.splitVideoFromAudio({
		fileName: 'src/Composition.tsx',
		nodePath: subscription.nodePath.nodePath,
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	expect(operations.getSourceHistory().undoLabel).toBe('Audio Separation');
	const output = currentProject.files[fileName];
	const singleLine = output.replace(/\s+/g, ' ');
	expect(output).toContain(`import {Video, Audio} from '@remotion/media';`);
	expect(singleLine).toContain(
		'<Video src="video.mp4" from={10} durationInFrames={20} volume={0.5} style={{opacity: 0.5}} muted />',
	);
	expect(singleLine).toContain(
		'<Audio src="video.mp4" from={10} durationInFrames={20} volume={0.5} />',
	);
	expect(
		events.filter((event) => event.type === 'sequence-node-paths-remapped'),
	).toEqual([
		{
			type: 'sequence-node-paths-remapped',
			mutation: result.nodePathMutation,
		},
	]);

	const undoResult = await replayLastHistoryEntry(operations, 'undo');
	expect(undoResult.success).toBe(true);
	expect(currentProject.files[fileName]).toBe(initialSource);

	events.length = 0;
	const captionsResult = await operations.insertBasicCaptions({
		fileName: 'src/Composition.tsx',
		nodePath: subscription.nodePath.nodePath,
		durationInFrames: 20,
		composition: {
			fileName: registrationFile,
			existingCompositionIds: ['Main', 'CaptionedVideo'],
			metadata: {width: 1280, height: 720, fps: 30, durationInFrames: 120},
		},
		captions: [
			{
				text: ' Hello',
				startMs: 100,
				endMs: 500,
				timestampMs: 300,
				confidence: null,
			},
		],
	});
	if (!captionsResult.success) {
		throw new Error(captionsResult.reason);
	}

	expect(currentProject.files[fileName]).toContain(
		"import {BasicCaptions} from './basic-captions.element';",
	);
	expect(currentProject.files['/project/src/basic-captions.element.tsx']).toBe(
		basicCaptionsElementSource,
	);
	expect(currentProject.files[fileName].replace(/\s+/g, ' ')).toContain(
		'<BasicCaptions captions={[',
	);
	expect(currentProject.files[fileName]).toContain("text: ' Hello'");
	expect(currentProject.files[fileName]).toContain(
		'const CaptionedVideo = Interactive.create({',
	);
	expect(currentProject.files[fileName]).toContain(
		'export const CaptionedVideo',
	);
	expect(currentProject.files[registrationFile].replace(/\s+/g, ' ')).toContain(
		'<Composition id="CaptionedVideo2" component={CaptionedVideo} durationInFrames={120} fps={30} width={1280} height={720} />',
	);
	expect(events).toContainEqual({
		type: 'sequence-node-paths-remapped',
		mutation: captionsResult.nodePathMutation,
	});
	const localElementPath = '/project/src/basic-captions.element.tsx';
	const customizedSource = currentProject.files[localElementPath].replace(
		'bottom: 120',
		'bottom: 90',
	);
	currentProject = {
		...currentProject,
		files: {...currentProject.files, [localElementPath]: customizedSource},
	};
	const videoOffset = currentProject.files[fileName].indexOf('<Video');
	const beforeVideo = currentProject.files[fileName].slice(0, videoOffset);
	const currentSubscription = await operations.subscribeToSequenceProps({
		fileName: 'src/Composition.tsx',
		line: beforeVideo.split('\n').length,
		column: beforeVideo.length - beforeVideo.lastIndexOf('\n') - 1,
		nodePath: null,
		componentIdentity: 'dev.remotion.media.Video',
		keys: ['from', 'durationInFrames'],
		assetKeys: [],
		effects: [],
		clientId: 'browser-studio',
	});
	if (!currentSubscription.success) {
		throw new Error('Expected the updated Video node path');
	}

	const repeatedCaptionsResult = await operations.insertBasicCaptions({
		fileName: 'src/Composition.tsx',
		nodePath: currentSubscription.nodePath.nodePath,
		durationInFrames: 20,
		composition: {
			fileName: registrationFile,
			existingCompositionIds: ['Main', 'CaptionedVideo', 'CaptionedVideo2'],
			metadata: {width: 1280, height: 720, fps: 30, durationInFrames: 120},
		},
		captions: [
			{
				text: ' Again',
				startMs: 100,
				endMs: 500,
				timestampMs: 300,
				confidence: null,
			},
		],
	});
	if (!repeatedCaptionsResult.success) {
		throw new Error(repeatedCaptionsResult.reason);
	}

	expect(currentProject.files[localElementPath]).toBe(customizedSource);
	expect(
		currentProject.files['/project/src/basic-captions-2.element.tsx'],
	).toBeUndefined();
	expect(
		currentProject.files[fileName].match(/<BasicCaptions\b/g),
	).toHaveLength(2);
	expect((await replayLastHistoryEntry(operations, 'undo')).success).toBe(true);
	expect(currentProject.files[localElementPath]).toBe(customizedSource);
	expect(
		currentProject.files[fileName].match(/<BasicCaptions\b/g),
	).toHaveLength(1);
	expect((await replayLastHistoryEntry(operations, 'undo')).success).toBe(true);
	expect(currentProject.files[fileName]).toBe(initialSource);
	expect(currentProject.files[registrationFile]).toBe(registrationSource);
	expect(
		currentProject.files['/project/src/basic-captions.element.tsx'],
	).toBeUndefined();
});

test('reports invalid timeline Solid input without changing the project', async () => {
	const project = createBlankTemplateProject();
	let currentProject = project;
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});

	const result = await operations.insertCompositionElement({
		track: null,
		compositionFile: '/project/src/Composition.tsx',
		compositionId: 'MyComp',
		from: 1.5,
		element: {
			type: 'solid',
			width: 1280,
			height: 720,
			position: null,
		},
	});

	expect(result.success).toBe(false);
	if (!result.success) {
		expect(result.reason).toBe('from must be a non-negative integer');
	}

	expect(currentProject).toBe(project);
});

test('subscribes to default prop updates in the virtual project', async () => {
	let currentProject: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {Composition, registerRoot} from 'remotion';
const Component = () => null;
const Root = () => <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} defaultProps={{title: 'Before'}} />;
registerRoot(Root);`,
		},
	};
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));

	expect(
		await operations.subscribeToDefaultProps({
			clientId: 'browser-studio',
			compositionId: 'MyComp',
			symbolicatedStack: null,
		}),
	).toEqual({
		canUpdate: true,
		currentDefaultProps: {title: 'Before'},
	});

	currentProject = {
		...currentProject,
		files: {
			...currentProject.files,
			'/project/src/index.tsx': currentProject.files[
				'/project/src/index.tsx'
			].replace("title: 'Before'", "title: 'After'"),
		},
	};
	operations.resetHistory();
	expect(
		events.filter((event) => event.type === 'default-props-updatable-changed'),
	).toEqual([
		{
			type: 'default-props-updatable-changed',
			compositionId: 'MyComp',
			result: {
				canUpdate: true,
				currentDefaultProps: {title: 'After'},
			},
		},
	]);

	await operations.unsubscribeFromDefaultProps({
		clientId: 'browser-studio',
		compositionId: 'MyComp',
	});
	currentProject = {
		...currentProject,
		files: {
			...currentProject.files,
			'/project/src/index.tsx': currentProject.files[
				'/project/src/index.tsx'
			].replace("title: 'After'", "title: 'Ignored'"),
		},
	};
	operations.resetHistory();
	expect(
		events.filter((event) => event.type === 'default-props-updatable-changed'),
	).toHaveLength(1);
});

test('saves sequence props with events and undo history', async () => {
	const fileName = '/project/src/Composition.tsx';
	let currentProject: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {registerRoot} from 'remotion';
import {Root} from './Composition';
registerRoot(Root);`,
			[fileName]: `import {Composition, Sequence} from 'remotion';
export const Component = () => <Sequence from={10} durationInFrames={20} />;
export const Root = () => <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} />;`,
		},
	};
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));

	const request = {
		fileName: 'src/Composition.tsx',
		line: 2,
		column: 31,
		nodePath: null,
		componentIdentity: 'dev.remotion.remotion.Sequence',
		keys: ['from', 'durationInFrames'],
		assetKeys: [],
		effects: [],
		clientId: 'browser-studio',
		videoConfigValues: {
			durationInFrames: 60,
			fps: 30,
			height: 720,
			width: 1280,
		},
	};
	const subscription = await operations.subscribeToSequenceProps(request);
	expect(subscription.success).toBe(true);
	if (!subscription.success) {
		throw new Error('Expected sequence props subscription to succeed');
	}

	expect(subscription.status.props).toEqual({
		from: {
			status: 'static',
			codeValue: 10,
			keyframeDisplayOffsetAdjustment: null,
		},
		durationInFrames: {
			status: 'static',
			codeValue: 20,
			keyframeDisplayOffsetAdjustment: null,
		},
	});
	expect(subscription.nodePath.absolutePath).toBe(fileName);

	const saveResult = await operations.saveSequenceProps({
		edits: [
			{
				fileName: request.fileName,
				nodePath: subscription.nodePath,
				key: 'from',
				value: {type: 'json', serialized: '15'},
				defaultValue: '0',
				schema: {
					from: {
						type: 'number',
						default: 0,
						hiddenFromList: false,
					},
					durationInFrames: {
						type: 'number',
						default: null,
						hiddenFromList: false,
					},
				},
				sourceEdit: null,
			},
		],
		effectEdits: null,
		addedKeyframes: null,
		movedKeyframes: null,
		clientId: request.clientId,
		actionLabel: 'Update from',
	});
	expect(saveResult).toMatchObject({canUpdate: true, nodePathMutation: null});
	expect(currentProject.files[fileName]).toContain('from={15}');
	const update = events.findLast(
		(
			event,
		): event is Extract<EventSourceEvent, {type: 'sequence-props-updated'}> =>
			event.type === 'sequence-props-updated',
	);
	expect(update?.fileName).toBe('src/Composition.tsx');
	expect(update?.result.canUpdate).toBe(true);
	if (!update?.result.canUpdate) {
		throw new Error('Expected updated sequence props to be editable');
	}

	expect(update.result.props.from).toEqual({
		status: 'static',
		codeValue: 15,
		keyframeDisplayOffsetAdjustment: null,
	});
	expect(await replayLastHistoryEntry(operations, 'undo')).toEqual({
		success: true,
		nodePathMutation: null,
		route: null,
	});
	expect(currentProject.files[fileName]).toContain('from={10}');
	expect(await replayLastHistoryEntry(operations, 'redo')).toEqual({
		success: true,
		nodePathMutation: null,
		route: null,
	});
	expect(currentProject.files[fileName]).toContain('from={15}');

	await operations.saveSequenceProps({
		edits: [
			{
				fileName: request.fileName,
				nodePath: subscription.nodePath,
				key: 'style.rotate',
				value: {type: 'undefined'},
				defaultValue: JSON.stringify('0deg'),
				schema: {
					'style.rotate': {type: 'rotation-css', default: '0deg'},
				},
				sourceEdit: {
					type: 'clipboard-param',
					param: {
						type: 'keyframed',
						interpolationFunction: 'interpolate',
						keyframes: [
							{frame: 0, value: '0deg'},
							{frame: 30, value: '90deg'},
						],
						easing: [{type: 'linear'}],
						clamping: {left: 'extend', right: 'extend'},
					},
				},
			},
		],
		effectEdits: null,
		addedKeyframes: null,
		movedKeyframes: null,
		clientId: request.clientId,
		actionLabel: 'Paste property',
	});
	expect(currentProject.files[fileName]).toContain(
		"rotate: interpolate(frame, [0, 30], ['0deg', '90deg'])",
	);
	expect(await replayLastHistoryEntry(operations, 'undo')).toEqual({
		success: true,
		nodePathMutation: expect.objectContaining({
			files: expect.arrayContaining([
				{
					absolutePath: fileName,
					remappings: expect.arrayContaining([
						expect.objectContaining({
							newNodePath: subscription.nodePath.nodePath,
						}),
					]),
				},
			]),
		}),
		route: null,
	});
	expect(currentProject.files[fileName]).not.toContain('style={{rotate:');
	expect(
		events.filter((event) => event.type === 'external-source-changed'),
	).toEqual([]);

	currentProject = {
		...currentProject,
		files: {
			...currentProject.files,
			[fileName]: currentProject.files[fileName].replace(
				'<Sequence from={15} durationInFrames={20} />',
				'<div />',
			),
		},
	};
	operations.resetHistory();
	expect(
		events.filter((event) => event.type === 'external-source-changed'),
	).toEqual([
		{
			type: 'external-source-changed',
			resetUndoHistory: true,
			fileName,
			sourceVersion: {
				sessionId: expect.any(String),
				revision: expect.any(Number),
			},
		},
	]);
	expect(events.findLast((event) => event.type === 'lost-node-path')).toEqual({
		type: 'lost-node-path',
		fileName: 'src/Composition.tsx',
		line: 2,
		column: 31,
		sourceVersion: {
			sessionId: expect.any(String),
			revision: expect.any(Number),
		},
	});

	await operations.unsubscribeFromSequenceProps({
		fileName: request.fileName,
		nodePath: subscription.nodePath,
		clientId: request.clientId,
		sequenceKeys: request.keys.slice(),
		assetKeys: [],
		effectKeys: [],
	});
	const sequenceEventCount = events.filter(
		(event) =>
			event.type === 'sequence-props-updated' ||
			event.type === 'lost-node-path',
	).length;
	operations.resetHistory();
	expect(
		events.filter((event) => event.type === 'external-source-changed'),
	).toHaveLength(1);
	expect(
		events.filter(
			(event) =>
				event.type === 'sequence-props-updated' ||
				event.type === 'lost-node-path',
		),
	).toHaveLength(sequenceEventCount);
});

test('splits a JSX sequence at the playhead as an undoable project mutation', async () => {
	const fileName = '/project/src/Composition.tsx';
	const initialContents = `import {Composition, Sequence} from 'remotion';
export const Component = () => <Sequence from={10} durationInFrames={20} />;
export const Root = () => <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} />;`;
	let currentProject: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {registerRoot} from 'remotion';
import {Root} from './Composition';
registerRoot(Root);`,
			[fileName]: initialContents,
		},
	};
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));

	const subscription = await operations.subscribeToSequenceProps({
		fileName: 'src/Composition.tsx',
		line: 2,
		column: 31,
		nodePath: null,
		componentIdentity: 'dev.remotion.remotion.Sequence',
		keys: ['from', 'durationInFrames'],
		assetKeys: [],
		effects: [],
		clientId: 'browser-studio',
	});
	if (!subscription.success) {
		throw new Error('Expected sequence props subscription to succeed');
	}

	const failure = await operations.splitSequences({
		sequences: [
			{
				fileName: 'src/Composition.tsx',
				nodePath: subscription.nodePath.nodePath,
				sequenceKeys: ['from', 'durationInFrames', 'trimBefore'],
				splitFrame: 10,
				videoConfigValues: subscription.nodePath.videoConfigValues,
			},
		],
	});
	expect(failure).toMatchObject({
		success: false,
		reason: 'Cannot split at or before the sequence start',
		stack: expect.any(String),
	});
	expect(currentProject.files[fileName]).toBe(initialContents);

	const splitResult = await operations.splitSequences({
		sequences: [
			{
				fileName: 'src/Composition.tsx',
				nodePath: subscription.nodePath.nodePath,
				sequenceKeys: ['from', 'durationInFrames', 'trimBefore'],
				splitFrame: 15,
				videoConfigValues: subscription.nodePath.videoConfigValues,
			},
		],
	});
	if (!splitResult.success) {
		throw new Error(splitResult.reason);
	}

	expect(splitResult.splitNodes).toEqual([
		{
			absolutePath: fileName,
			nodePath: getNodes({project: currentProject, filePath: fileName}).filter(
				(node) => node.tagName === 'Sequence',
			)[1].nodePath,
		},
	]);
	const sourceVersionSessionId = events.find(
		(event) => event.type === 'init',
	)?.sourceVersionSessionId;
	if (sourceVersionSessionId === null || sourceVersionSessionId === undefined) {
		throw new Error('Expected a source version session');
	}

	expect(splitResult.sourceVersions).toEqual([
		{
			absolutePath: fileName,
			sourceVersion: {
				sessionId: sourceVersionSessionId,
				revision: expect.any(Number),
			},
		},
	]);

	expect(currentProject.files[fileName]).toContain('<Track name="Sequence">');
	expect(currentProject.files[fileName]).toContain(
		'<Sequence from={10} durationInFrames={5} />',
	);
	expect(currentProject.files[fileName]).toContain(
		'<Sequence from={15} durationInFrames={15} trimBefore={5} />',
	);
	expect(
		events.findLast((event) => event.type === 'sequence-node-paths-remapped'),
	).toEqual({
		type: 'sequence-node-paths-remapped',
		mutation: splitResult.nodePathMutation,
	});
	expect(splitResult.nodePathMutation.files).toEqual([
		{
			absolutePath: fileName,
			remappings: expect.any(Array),
		},
	]);

	const undoResult = await replayLastHistoryEntry(operations, 'undo');
	expect(undoResult.success).toBe(true);
	expect(currentProject.files[fileName]).toBe(initialContents);
	const redoResult = await replayLastHistoryEntry(operations, 'redo');
	expect(redoResult.success).toBe(true);
	expect(currentProject.files[fileName]).toContain(
		'<Sequence from={15} durationInFrames={15} trimBefore={5} />',
	);
});

const makeOperationsForProject = (project: VirtualProject) => {
	let currentProject = project;
	const operations = createBrowserStudioOperations({
		dependencyVersions: {},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (nextProject) => {
			currentProject = nextProject;
		},
		resolveDependencies: null,
	});
	return {operations, getProject: () => currentProject};
};

test('wraps JSX as an undoable virtual project mutation', async () => {
	const fileName = '/project/src/Composition.tsx';
	const compositionId = 'MyComp';
	const initialContents = `import {Sequence} from 'remotion';

export const Component = ({portrait}: {portrait: boolean}) => <Sequence width={portrait ? 1080 : 960} height={portrait ? 960 : 1080}><div /></Sequence>;`;
	const project: VirtualProject = {
		rootDir: '/project',
		entryPoint: fileName,
		files: {[fileName]: initialContents},
	};
	const {operations, getProject} = makeOperationsForProject(project);
	const nodePath = getNodes({project, filePath: fileName}).find(
		({tagName}) => tagName === 'Sequence',
	)?.nodePath;
	if (!nodePath) {
		throw new Error('Expected a Sequence node');
	}

	const result = await operations.wrapNode({
		mode: 'edit',
		fileName,
		compositionId,
		nodePath,
		wrapper: 'HtmlInCanvasMotionBlur',
		measuredSize: null,
		timing: null,
	});
	expect(result).toMatchObject({
		success: true,
		nodePathMutation: {
			timelineSelection: {
				compositionId,
				absolutePath: fileName,
				nodePath: getNodes({project: getProject(), filePath: fileName}).find(
					({tagName}) => tagName === 'HtmlInCanvasMotionBlur',
				)?.nodePath,
			},
		},
	});
	expect(getProject().files[fileName]).toContain('@remotion/motion-blur');
	const wrapped = getProject().files[fileName];
	expect(wrapped.match(/width=\{portrait \? 1080 : 960\}/g)).toHaveLength(2);
	expect(wrapped.match(/height=\{portrait \? 960 : 1080\}/g)).toHaveLength(2);
	expect(await replayLastHistoryEntry(operations, 'undo')).toMatchObject({
		success: true,
	});
	expect(getProject().files[fileName]).toBe(initialContents);
	expect(await replayLastHistoryEntry(operations, 'redo')).toMatchObject({
		success: true,
	});
	expect(getProject().files[fileName]).toBe(wrapped);
});

test('duplicates a JSX sequence as an undoable project mutation', async () => {
	const fileName = '/project/src/Composition.tsx';
	const initialContents = `import {Composition, Sequence} from 'remotion';

export const Component = () => (
	<>
		<Sequence name="first" from={0} durationInFrames={20} />
		<Sequence name="second" from={20} durationInFrames={20} />
	</>
);
export const Root = () => <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} />;`;
	const {operations, getProject} = makeOperationsForProject({
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {registerRoot} from 'remotion';
import {Root} from './Composition';
registerRoot(Root);`,
			[fileName]: initialContents,
		},
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));
	const subscription = await operations.subscribeToSequenceProps({
		fileName: 'src/Composition.tsx',
		line: 5,
		column: 2,
		nodePath: null,
		componentIdentity: 'dev.remotion.remotion.Sequence',
		keys: ['from', 'durationInFrames'],
		assetKeys: [],
		effects: [],
		clientId: 'browser-studio',
	});
	if (!subscription.success) {
		throw new Error('Expected sequence props subscription to succeed');
	}

	const failure = await operations.duplicateNodes({
		nodes: [
			{
				fileName: 'src/Composition.tsx',
				nodePath: [...subscription.nodePath.nodePath, 'missing'],
			},
		],
	});
	expect(failure).toMatchObject({
		success: false,
		reason:
			'Could not find a JSX element at the specified location to duplicate',
		stack: expect.any(String),
	});
	expect(getProject().files[fileName]).toBe(initialContents);

	const result = await operations.duplicateNodes({
		nodes: [
			{
				fileName: 'src/Composition.tsx',
				nodePath: subscription.nodePath.nodePath,
			},
		],
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	const output = getProject().files[fileName];
	expect(output.match(/<Sequence/g)).toHaveLength(3);
	expect(output).toContain('name="first-copy"');
	expect(result.nodePathMutation.files).toEqual([
		{
			absolutePath: fileName,
			remappings: expect.any(Array),
		},
	]);
	expect(
		events.findLast((event) => event.type === 'sequence-node-paths-remapped'),
	).toEqual({
		type: 'sequence-node-paths-remapped',
		mutation: result.nodePathMutation,
	});

	expect(await replayLastHistoryEntry(operations, 'undo')).toMatchObject({
		success: true,
	});
	expect(getProject().files[fileName]).toBe(initialContents);
	expect(await replayLastHistoryEntry(operations, 'redo')).toMatchObject({
		success: true,
	});
	expect(getProject().files[fileName]).toContain('name="first-copy"');
});

test('pre-composes with a suggested or requested name in the virtual project', async () => {
	const fileName = '/project/src/Composition.tsx';
	const initialContents = `import {Composition, Sequence} from 'remotion';

const Title = () => <div>Title</div>;
const trim = () => 3;

export const Component = () => (
	<>
		<Title />
		<Sequence name="Chart title" durationInFrames={60}>
			<div>Chart</div>
		</Sequence>
		<Sequence name="Dynamic" durationInFrames={trim()}>
			<div>Dynamic</div>
		</Sequence>
	</>
);
export const Root = () => <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} />;`;
	const project: VirtualProject = {
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {registerRoot} from 'remotion';
import {Root} from './Composition';
registerRoot(Root);`,
			[fileName]: initialContents,
		},
	};
	const [chartTitle, dynamic] = getNodes({project, filePath: fileName}).filter(
		(node) => node.tagName === 'Sequence',
	);
	const {operations, getProject} = makeOperationsForProject(project);
	const precompose = (
		nodePath: SequenceNodePath,
		action:
			| {mode: 'check'}
			| {mode: 'edit'; name: {compositionId: string; componentName: string}},
	) =>
		operations.precomposeJsxNodes({
			nodes: [{fileName: 'src/Composition.tsx', nodePath}],
			compositionFile: 'src/Composition.tsx',
			compositionId: 'MyComp',
			existingCompositionIds: ['MyComp'],
			metadata: {width: 1280, height: 720, fps: 30, durationInFrames: 60},
			...action,
		});

	expect(await precompose(dynamic.nodePath, {mode: 'check'})).toMatchObject({
		success: true,
		canPrecompose: false,
		invalidName: false,
	});
	expect(await precompose(chartTitle.nodePath, {mode: 'check'})).toMatchObject({
		success: true,
		canPrecompose: true,
		invalidName: false,
		newCompositionId: 'ChartTitle',
	});
	expect(
		await precompose(chartTitle.nodePath, {
			mode: 'edit',
			name: {compositionId: 'title', componentName: 'Title'},
		}),
	).toMatchObject({
		success: true,
		canPrecompose: false,
		invalidName: true,
		reason:
			'The component name "Title" is already used in this file. Choose a different ID.',
	});
	expect(getProject().files[fileName]).toBe(initialContents);

	expect(
		await precompose(chartTitle.nodePath, {
			mode: 'edit',
			name: {compositionId: 'chart-title', componentName: 'ChartTitle'},
		}),
	).toMatchObject({
		success: true,
		canPrecompose: true,
		invalidName: false,
		newCompositionId: 'chart-title',
	});
	const output = getProject().files[fileName];
	expect(output).toContain('<ChartTitle name={"Chart title"} />');
	expect(output).toContain('id="chart-title"');
	expect(output).toContain('component={ChartTitle}');
});

test('edits sequence and effect keyframes in the virtual project', async () => {
	const fileName = '/project/src/Comp.tsx';
	const initialContents = `import {tint} from '@remotion/effects/tint';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';

export const Comp = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill
			style={{opacity: interpolate(frame, [0, 20], [0, 1])}}
			effects={[tint({amount: interpolate(frame, [0, 20], [0.2, 0.8])})]}
		/>
	);
};
`;
	const effectSchema = {
		amount: {type: 'number', default: 0, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const {operations, getProject} = makeOperationsForProject({
		rootDir: '/project',
		entryPoint: fileName,
		files: {[fileName]: initialContents},
	});
	const subscription = await operations.subscribeToSequenceProps({
		fileName: 'src/Comp.tsx',
		line: 7,
		column: 2,
		nodePath: null,
		componentIdentity: null,
		keys: ['style.opacity'],
		assetKeys: [],
		effects: [['amount']],
		clientId: 'browser-studio',
	});
	if (!subscription.success) {
		throw new Error('Expected sequence props subscription');
	}

	const failedContents = getProject().files[fileName];
	await expect(
		operations.keyframes.moveKeyframes({
			sequenceKeyframes: [
				{
					fileName: 'src/Comp.tsx',
					nodePath: subscription.nodePath,
					key: 'style.opacity',
					fromFrame: 99,
					toFrame: 10,
					schema: NoReactInternals.sequenceSchema,
				},
			],
			effectKeyframes: [],
			clientId: 'browser-studio',
		}),
	).rejects.toThrow('Cannot move keyframe at frame 99: not found');
	expect(getProject().files[fileName]).toBe(failedContents);

	const sequenceResult = await operations.keyframes.addKeyframes({
		sequenceKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				nodePath: subscription.nodePath,
				key: 'style.opacity',
				frame: 5,
				value: '0.25',
				schema: NoReactInternals.sequenceSchema,
			},
		],
		effectKeyframes: [],
		paste: null,
		clientId: 'browser-studio',
	});
	expect(sequenceResult.results[0].props['style.opacity']).toMatchObject({
		status: 'keyframed',
		keyframes: [{frame: 0}, {frame: 5}, {frame: 20}],
	});
	expect(getProject().files[fileName]).toContain(
		'opacity: interpolate(frame, [0, 5, 20], [0, 0.25, 1])',
	);
	const beforeQueuedSave = getProject().files[fileName];
	await operations.saveSequenceProps({
		edits: [],
		captionPatches: [],
		effectEdits: null,
		addedKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				nodePath: subscription.nodePath,
				key: 'style.opacity',
				frame: 8,
				value: '0.4',
				schema: NoReactInternals.sequenceSchema,
			},
		],
		movedKeyframes: null,
		clientId: 'browser-studio',
		actionLabel: 'Add opacity keyframe',
	});
	expect(getProject().files[fileName]).toContain(
		'opacity: interpolate(frame, [0, 5, 8, 20], [0, 0.25, 0.4, 1])',
	);
	expect(await replayLastHistoryEntry(operations, 'undo')).toMatchObject({
		success: true,
	});
	expect(getProject().files[fileName]).toBe(beforeQueuedSave);

	const effectResult = await operations.keyframes.addEffectKeyframe({
		fileName: 'src/Comp.tsx',
		sequenceNodePath: subscription.nodePath,
		effectIndex: 0,
		key: 'amount',
		frame: 10,
		value: '0.5',
		schema: effectSchema,
		clientId: 'browser-studio',
	});
	expect(effectResult).toMatchObject({canUpdate: true, effectIndex: 0});
	expect(operations.getSourceHistory().undoLabel).toBe('Keyframe Addition');
	expect(getProject().files[fileName]).toContain(
		'amount: interpolate(frame, [0, 10, 20], [0.2, 0.5, 0.8])',
	);

	const moved = await operations.keyframes.moveKeyframes({
		sequenceKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				nodePath: subscription.nodePath,
				key: 'style.opacity',
				fromFrame: 5,
				toFrame: 6,
				schema: NoReactInternals.sequenceSchema,
			},
		],
		effectKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				sequenceNodePath: subscription.nodePath,
				effectIndex: 0,
				key: 'amount',
				fromFrame: 10,
				toFrame: 12,
				schema: effectSchema,
			},
		],
		clientId: 'browser-studio',
	});
	expect(
		moved.results.map((result) => ({
			effectIndex: result.effectIndex,
			keys: Object.keys(result.props),
		})),
	).toEqual([
		{effectIndex: null, keys: ['style.opacity']},
		{effectIndex: 0, keys: ['amount']},
	]);
	expect(moved.results[0].props['style.opacity']).toMatchObject({
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframes: [{frame: 0}, {frame: 6}, {frame: 20}],
	});
	expect(moved.results[1].props.amount).toMatchObject({
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframes: [{frame: 0}, {frame: 12}, {frame: 20}],
	});

	expect(getProject().files[fileName]).toContain('[0, 6, 20], [0, 0.25, 1]');
	expect(getProject().files[fileName]).toContain(
		'[0, 12, 20], [0.2, 0.5, 0.8]',
	);

	const eased = await operations.keyframes.batchUpdateKeyframeSettings({
		sequenceKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				nodePath: subscription.nodePath,
				key: 'style.opacity',
				settings: {
					type: 'easing',
					segmentIndex: 0,
					easing: {type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
				},
				schema: NoReactInternals.sequenceSchema,
			},
		],
		effectKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				sequenceNodePath: subscription.nodePath,
				effectIndex: 0,
				key: 'amount',
				settings: {
					type: 'easing',
					segmentIndex: 0,
					easing: {type: 'bezier', x1: 0, y1: 0, x2: 0.58, y2: 1},
				},
				schema: effectSchema,
			},
		],
		clientId: 'browser-studio',
	});
	expect(eased.results[0].props['style.opacity']).toMatchObject({
		status: 'keyframed',
		easing: [{type: 'bezier', x1: 0.42}, expect.anything()],
	});
	expect(eased.results[1].props.amount).toMatchObject({
		status: 'keyframed',
		easing: [{type: 'bezier', x2: 0.58}, expect.anything()],
	});
	expect(eased.results[0].sourceVersion).toMatchObject({
		revision: expect.any(Number),
	});
	expect(eased.results[1].sourceVersion).toEqual(
		eased.results[0].sourceVersion,
	);
	expect(getProject().files[fileName]).toContain(
		'Easing.bezier(0.42, 0, 1, 1)',
	);
	expect(getProject().files[fileName]).toContain(
		'Easing.bezier(0, 0, 0.58, 1)',
	);

	const beforeDelete = getProject().files[fileName];
	const deleted = await operations.keyframes.deleteKeyframes({
		sequenceKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				nodePath: subscription.nodePath,
				key: 'style.opacity',
				frame: 6,
				schema: NoReactInternals.sequenceSchema,
			},
		],
		effectKeyframes: [
			{
				fileName: 'src/Comp.tsx',
				sequenceNodePath: subscription.nodePath,
				effectIndex: 0,
				key: 'amount',
				frame: 12,
				schema: effectSchema,
			},
		],
		clientId: 'browser-studio',
	});
	expect(deleted.results[0].props['style.opacity']).toMatchObject({
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframes: [{frame: 0}, {frame: 20}],
	});
	expect(deleted.results[1].props.amount).toMatchObject({
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframes: [{frame: 0}, {frame: 20}],
	});

	expect(getProject().files[fileName]).not.toContain('[0, 6, 20]');
	expect(getProject().files[fileName]).not.toContain('[0, 12, 20]');
	expect(await replayLastHistoryEntry(operations, 'undo')).toMatchObject({
		success: true,
	});
	expect(getProject().files[fileName]).toBe(beforeDelete);
});

test('renames a composition by resolving the file from the composition id', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);

	const result = await operations.renameComposition({
		idToRename: 'MyComp',
		newId: 'RenamedComp',
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	expect(getProject().files['/project/src/Composition.tsx']).toContain(
		'id="RenamedComp"',
	);

	const undoResult = await replayLastHistoryEntry(operations, 'undo');
	expect(undoResult.success).toBe(true);
	expect(getProject().files['/project/src/Composition.tsx']).toContain(
		'id="MyComp"',
	);
});

test('updates composition metadata in remotion.new', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);

	const result = await operations.updateCompositionMetadata({
		idToUpdate: 'MyComp',
		newDurationInFrames: 120,
		newFps: 60,
		newHeight: 1080,
		newWidth: 1920,
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	const composition = getProject().files['/project/src/Composition.tsx'];
	expect(composition).toContain('durationInFrames={120}');
	expect(composition).toContain('fps={60}');
	expect(composition).toContain('width={1920}');
	expect(composition).toContain('height={1080}');
});

test('deletes a composition', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);
	const result = await operations.deleteComposition({
		idToDelete: 'MyComp',
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	expect(getProject().files['/project/src/Composition.tsx']).not.toContain(
		'<Composition',
	);
});

test('creates a composition with a component file in the root file', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);

	const options = {
		asset: null,
		newId: 'FreshComp',
		componentName: 'FreshComp',
		componentImportPath: './FreshComp',
		folderName: null,
		parentName: null,
		newHeight: 720,
		newWidth: 1280,
		newFps: 30,
		newDurationInFrames: 90,
		canvasCapture: null,
		openTimeline: null,
	};
	const result = await operations.addComposition({
		options,
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	const rootFile = getProject().files['/project/src/Root.tsx'];
	expect(rootFile).toContain('id="FreshComp"');
	expect(rootFile).toContain('import { Composition } from "remotion"');
	expect(rootFile).toContain('import { FreshComp } from "./FreshComp"');
	expect(getProject().files['/project/src/FreshComp.tsx']).toContain(
		'export const FreshComp: React.FC',
	);

	const conflict = await operations.addComposition({
		options: {...options, newId: 'FreshComp2'},
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	expect(conflict).toMatchObject({
		success: false,
		reason: 'Cannot create src/FreshComp.tsx because it already exists',
	});

	const undoResult = await replayLastHistoryEntry(operations, 'undo');
	expect(undoResult.success).toBe(true);
	expect(getProject().files['/project/src/FreshComp.tsx']).toBeUndefined();
	expect(getProject().files['/project/src/Root.tsx']).not.toContain(
		'id="FreshComp"',
	);
});

test('imports a Canvas Capture as an interactive composition', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);

	const result = await operations.addComposition({
		options: {
			asset: null,
			newId: 'CanvasComp',
			componentName: 'CanvasComp',
			componentImportPath: './CanvasComp',
			folderName: null,
			parentName: null,
			newHeight: 1080,
			newWidth: 1920,
			newFps: 60,
			newDurationInFrames: 180,
			openTimeline: null,
			canvasCapture: {
				videoFileName: 'capture.mp4',
				videoHeight: 720,
				videoWidth: 1280,
				keyframeFps: 60,
				data: {
					captureMetadata: {density: 2},
					mouseMovements: [
						{
							timeInSeconds: 0,
							canvasX: 100,
							canvasY: 200,
							cursor: 'default',
						},
						{
							timeInSeconds: 0.5,
							canvasX: 150,
							canvasY: 250,
							cursor: 'pointer',
						},
					],
					pointerClicks: [
						{timeInSeconds: 0.25, type: 'pointer-down'},
						{timeInSeconds: 0.3, type: 'pointer-up'},
					],
				},
			},
		},
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	const rootFile = getProject().files['/project/src/Root.tsx'];
	const componentFile = getProject().files['/project/src/CanvasComp.tsx'];
	expect(rootFile).toContain('id="CanvasComp"');
	expect(rootFile).toContain('component={CanvasComp}');
	expect(rootFile).toContain('import { CanvasComp } from "./CanvasComp"');
	expect(componentFile).toContain("src={staticFile('capture.mp4')}");
	expect(componentFile).toContain('<MacOSCursor');
	expect(componentFile).toContain('translate: interpolate(');
	expect(rootFile).toContain('width={1920}');
	expect(rootFile).toContain('height={1080}');

	const undoResult = await replayLastHistoryEntry(operations, 'undo');
	expect(undoResult.success).toBe(true);
	expect(getProject().files['/project/src/CanvasComp.tsx']).toBeUndefined();
	expect(getProject().files['/project/src/Root.tsx']).not.toContain(
		'id="CanvasComp"',
	);
});

test('creates, renames and deletes a folder in remotion.new', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);

	const createResult = await operations.addFolder({
		folderName: 'my-folder',
		parentName: null,
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!createResult.success) {
		throw new Error(createResult.reason);
	}

	const rootFile = getProject().files['/project/src/Root.tsx'];
	expect(rootFile).toContain('<Folder name="my-folder" />');
	expect(rootFile).toContain('import { Folder } from "remotion"');

	const renameResult = await operations.renameFolder({
		folderName: 'my-folder',
		parentName: null,
		newName: 'renamed-folder',
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!renameResult.success) {
		throw new Error(renameResult.reason);
	}

	expect(getProject().files['/project/src/Root.tsx']).toContain(
		'<Folder name="renamed-folder" />',
	);

	const deleteResult = await operations.unwrapFolder({
		folderName: 'renamed-folder',
		parentName: null,
		undoRedoNavigation: null,
		symbolicatedStack: null,
	});
	if (!deleteResult.success) {
		throw new Error(deleteResult.reason);
	}

	expect(getProject().files['/project/src/Root.tsx']).not.toContain('<Folder');
});

test('moves a composition into a folder using a symbolicated stack', async () => {
	const fileName = '/project/src/Root.tsx';
	const destinationFile = '/project/src/nested/Registrations.tsx';
	const destinationContents = `import {Folder} from 'remotion';
export const Registrations = () => <Folder name="target-folder"/>;
`;
	const {operations, getProject} = makeOperationsForProject({
		rootDir: '/project',
		entryPoint: '/project/src/index.ts',
		files: {
			'/project/src/index.ts': `import {registerRoot} from 'remotion';
import {Root} from './Root';
registerRoot(Root);
`,
			[destinationFile]: destinationContents,
			'/project/src/Video.tsx': 'export default () => null;',
			[fileName]: `import {Composition} from 'remotion';
import MyComponent from './Video';
import {Registrations} from './nested/Registrations';

export const Root = () => {
	return (
		<>
			<Registrations />
			<Composition id="MyComp" component={MyComponent} durationInFrames={60} fps={30} width={1280} height={720} />
		</>
	);
};
`,
		},
	});

	const initialFiles = {...getProject().files};
	const result = await operations.moveComposition({
		compositionId: 'MyComp',
		destinationFile,
		destination: {
			type: 'folder',
			folderName: 'target-folder',
			parentName: null,
		},
		undoRedoNavigation: null,
		symbolicatedStack: {
			originalFileName: 'src/Root.tsx',
			originalFunctionName: null,
			originalLineNumber: 9,
			originalColumnNumber: 4,
			originalScriptCode: null,
		},
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	expect(result.nodePathMutation).not.toBeNull();
	const files = {...getProject().files};
	expect(files[fileName]).not.toContain('id="MyComp"');
	expect(files[fileName]).not.toContain('import MyComponent');
	expect(files[destinationFile]).toContain('id="MyComp"');
	expect(files[destinationFile]).toContain(
		"import MyComponent from '../Video';",
	);
	expect((await replayLastHistoryEntry(operations, 'undo')).success).toBe(true);
	expect(getProject().files).toEqual(initialFiles);
	expect((await replayLastHistoryEntry(operations, 'redo')).success).toBe(true);
	expect(getProject().files).toEqual(files);
});

test('reorders JSX sequences as an undoable project mutation', async () => {
	const fileName = '/project/src/Composition.tsx';
	const initialContents = `import {Composition,Sequence} from "remotion"

export const Component=()=>{
	return (
		<>
			<Sequence name="first" from={0} durationInFrames={20} />
			<Sequence name="second" from={20} durationInFrames={20} />
		</>
	)
}

export const Root=()=> <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} />
`;
	const {operations, getProject} = makeOperationsForProject({
		rootDir: '/project',
		entryPoint: '/project/src/index.tsx',
		files: {
			'/project/src/index.tsx': `import {registerRoot} from 'remotion';
import {Root} from './Composition';
registerRoot(Root);`,
			[fileName]: initialContents,
		},
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));

	const subscribeAtLine = async (line: number) => {
		const subscription = await operations.subscribeToSequenceProps({
			fileName: 'src/Composition.tsx',
			line,
			column: 3,
			nodePath: null,
			componentIdentity: 'dev.remotion.remotion.Sequence',
			keys: ['from', 'durationInFrames'],
			assetKeys: [],
			effects: [],
			clientId: 'browser-studio',
		});
		if (!subscription.success) {
			throw new Error('Expected sequence props subscription to succeed');
		}

		return subscription.nodePath;
	};

	const firstNodePath = await subscribeAtLine(6);
	const secondNodePath = await subscribeAtLine(7);

	const identicalFailure = await operations.reorderSequence({
		fileName: 'src/Composition.tsx',
		sourceNodePaths: [firstNodePath],
		targetNodePath: firstNodePath,
		position: 'after',
		clientId: 'browser-studio',
	});
	expect(identicalFailure).toMatchObject({
		success: false,
		reason: 'Cannot reorder sequences relative to a selected sequence',
		stack: expect.any(String),
	});
	expect(getProject().files[fileName]).toBe(initialContents);

	const result = await operations.reorderSequence({
		fileName: 'src/Composition.tsx',
		sourceNodePaths: [firstNodePath],
		targetNodePath: secondNodePath,
		position: 'after',
		clientId: 'browser-studio',
	});
	if (!result.success) {
		throw new Error(result.reason);
	}

	const reordered = getProject().files[fileName];
	expect(reordered).toBe(`import {Composition,Sequence} from "remotion"

export const Component=()=>{
	return (
		<>
			<Sequence name="second" from={20} durationInFrames={20} />
			<Sequence name="first" from={0} durationInFrames={20} />
		</>
	)
}

export const Root=()=> <Composition id="MyComp" component={Component} durationInFrames={60} fps={30} width={1280} height={720} />
`);
	expect(result.nodePathMutation.files).toEqual([
		{
			absolutePath: fileName,
			remappings: expect.any(Array),
		},
	]);
	expect(
		events.findLast((event) => event.type === 'sequence-node-paths-remapped'),
	).toEqual({
		type: 'sequence-node-paths-remapped',
		mutation: result.nodePathMutation,
	});

	const undoResult = await replayLastHistoryEntry(operations, 'undo');
	expect(undoResult.success).toBe(true);
	expect(getProject().files[fileName]).toBe(initialContents);
});

test('updates default props in the virtual project', async () => {
	const fileName = '/project/src/Root.tsx';
	const {operations, getProject} = makeOperationsForProject({
		rootDir: '/project',
		entryPoint: '/project/src/index.ts',
		files: {
			'/project/src/index.ts': `import {registerRoot} from 'remotion';
import {Root} from './Root';
registerRoot(Root);
`,
			[fileName]: `import {Composition} from 'remotion';

const MyComponent = (props: {title: string; count: number}) => null;

export const Root = () => {
	return (
		<Composition
			id="MyComp"
			component={MyComponent}
			durationInFrames={60}
			fps={30}
			width={1280}
			height={720}
			defaultProps={{title: 'Hello', count: 1}}
		/>
	);
};
`,
		},
	});
	const events: EventSourceEvent[] = [];
	operations.subscribeToEvent((event) => events.push(event));
	await operations.subscribeToDefaultProps({
		clientId: 'browser-studio',
		compositionId: 'MyComp',
		symbolicatedStack: null,
	});

	const result = await operations.updateDefaultProps({
		compositionId: 'MyComp',
		defaultProps: JSON.stringify({title: 'Updated', count: 2}),
		enumPaths: [],
		symbolicatedStack: null,
	});
	expect(result).toEqual({success: true, nodePathMutation: null});
	expect(getProject().files[fileName]).toContain(
		`defaultProps={{title: 'Updated', count: 2}}`,
	);
	expect(
		events.some((event) => event.type === 'default-props-updatable-changed'),
	).toBe(true);

	const undoResult = await replayLastHistoryEntry(operations, 'undo');
	expect(undoResult.success).toBe(true);
	expect(getProject().files[fileName]).toContain(
		`defaultProps={{title: 'Hello', count: 1}}`,
	);

	const missingDefaultProps = await operations.updateDefaultProps({
		compositionId: 'Unknown',
		defaultProps: JSON.stringify({}),
		enumPaths: [],
		symbolicatedStack: null,
	});
	expect(missingDefaultProps).toEqual({
		success: false,
		reason: 'Could not find composition "Unknown"',
		stack: expect.any(String),
	});
});

test('edits default props in the file that registered the composition, not in an unused file with the same ID', async () => {
	const makeComposition = (
		title: string,
	) => `import {Composition} from 'remotion';

const Title = (props: {title: string}) => null;

export const Main = () => (
	<Composition
		id="Main"
		component={Title}
		defaultProps={{title: '${title}'}}
		durationInFrames={60}
		fps={30}
		width={1280}
		height={720}
	/>
);
`;
	const {operations, getProject} = makeOperationsForProject({
		rootDir: '/project',
		entryPoint: '/project/src/index.ts',
		files: {
			'/project/src/index.ts': `import {registerRoot} from 'remotion';
import {Root} from './Root';
registerRoot(Root);
`,
			'/project/src/Root.tsx': `import {Main} from './Video';

export const Root = () => <Main />;
`,
			'/project/src/Archive.tsx': makeComposition('Old'),
			'/project/src/Video.tsx': makeComposition('Hello'),
		},
	});
	const symbolicatedStack = {
		originalFileName: '/project/src/Video.tsx',
		originalLineNumber: 6,
		originalColumnNumber: 1,
		originalFunctionName: 'Main',
		originalScriptCode: null,
	};

	const subscription = await operations.subscribeToDefaultProps({
		clientId: 'browser-studio',
		compositionId: 'Main',
		symbolicatedStack,
	});
	expect(subscription).toEqual({
		canUpdate: true,
		currentDefaultProps: {title: 'Hello'},
	});

	const result = await operations.updateDefaultProps({
		compositionId: 'Main',
		defaultProps: JSON.stringify({title: 'World'}),
		enumPaths: [],
		symbolicatedStack,
	});
	expect(result).toEqual({success: true, nodePathMutation: null});
	expect(getProject().files['/project/src/Video.tsx']).toContain(
		`defaultProps={{title: 'World'}}`,
	);
	expect(getProject().files['/project/src/Archive.tsx']).toBe(
		makeComposition('Old'),
	);
});

test('formats wrapped default props with spaces', async () => {
	const fileName = '/project/src/Root.tsx';
	const {operations, getProject} = makeOperationsForProject({
		rootDir: '/project',
		entryPoint: '/project/src/index.ts',
		files: {
			'/project/src/index.ts': `import {registerRoot} from 'remotion';
import {Root} from './Root';
registerRoot(Root);
`,
			[fileName]: `import {Composition} from 'remotion';

const MyComponent = () => null;

export const Root = () => (
  <Composition
    id="MyComp"
    component={MyComponent}
    durationInFrames={60}
    fps={30}
    width={1280}
    height={720}
    defaultProps={{title: 'Before'}}
  />
);
`,
		},
	});

	const result = await operations.updateDefaultProps({
		compositionId: 'MyComp',
		defaultProps: JSON.stringify({
			title: 'A sufficiently long title to wrap the default props object',
			count: 2,
		}),
		enumPaths: [],
		symbolicatedStack: null,
	});

	expect(result).toEqual({success: true, nodePathMutation: null});
	expect(getProject().files[fileName]).toContain(`defaultProps={{
      title: 'A sufficiently long title to wrap the default props object',
      count: 2,
    }}`);
	expect(getProject().files[fileName]).not.toContain('\t');
});

test('adds missing composition defaultProps and restores them through undo and redo', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);
	const initialFiles = {...getProject().files};

	const result = await operations.updateDefaultProps({
		compositionId: 'MyComp',
		defaultProps: JSON.stringify({title: 'Hello'}),
		enumPaths: [],
		symbolicatedStack: null,
	});
	expect(result).toEqual({success: true, nodePathMutation: null});
	const updatedFiles = getProject().files;
	expect(updatedFiles['/project/src/Composition.tsx']).toContain(
		'title: "Hello"',
	);
	expect((await replayLastHistoryEntry(operations, 'undo')).success).toBe(true);
	expect(getProject().files).toEqual(initialFiles);
	expect((await replayLastHistoryEntry(operations, 'redo')).success).toBe(true);
	expect(getProject().files).toEqual(updatedFiles);
});

test('reports structured failures for composition edits', async () => {
	const {operations, getProject} = makeOperationsForProject(
		createBlankTemplateProject(),
	);
	const initialFiles = {...getProject().files};

	expect(
		await operations.deleteComposition({
			idToDelete: 'MissingComp',
			undoRedoNavigation: null,
			symbolicatedStack: null,
		}),
	).toMatchObject({
		success: false,
		reason: 'Could not find composition "MissingComp"',
	});

	expect(getProject().files).toEqual(initialFiles);
});

test('mutates effects in the virtual project and reports structured failures', async () => {
	const fileName = '/project/src/Comp.tsx';
	const initialContents = `import {brightness} from '@remotion/effects/brightness';
import {contrast} from '@remotion/effects/contrast';
import {AbsoluteFill} from 'remotion';

const unrelated    = {keep:"this spacing"}

export const Comp = () => (
	<AbsoluteFill effects={[brightness({amount: 1}), contrast({amount: 2})]} />
);
`;
	let currentProject: VirtualProject = {
		rootDir: '/project',
		entryPoint: fileName,
		files: {
			[fileName]: initialContents,
			'/project/package.json': '{"dependencies": {}}',
		},
	};
	const sourceMutationIds: (string | null)[] = [];
	const events: EventSourceEvent[] = [];
	const operations = createBrowserStudioOperations({
		dependencyVersions: {remotion: '4.0.514'},
		getStaticFiles: null,
		getProject: () => currentProject,
		initialElement: null,
		onProjectChange: (project, sourceMutationId) => {
			sourceMutationIds.push(sourceMutationId);
			currentProject = project;
		},
		resolveDependencies: null,
	});
	operations.subscribeToEvent((event) => events.push(event));
	const subscription = await operations.subscribeToSequenceProps({
		fileName: 'src/Comp.tsx',
		line: 8,
		column: 2,
		nodePath: null,
		componentIdentity: null,
		keys: [],
		assetKeys: [],
		effects: [['amount'], ['amount']],
		clientId: 'browser-studio',
	});
	if (!subscription.success) {
		throw new Error('Expected sequence props subscription');
	}

	let sequenceNodePath = subscription.nodePath;
	const acceptReceipt = (mutation: SequenceNodePathMutation | null) => {
		if (mutation === null) {
			throw new Error('Expected source mutation receipt');
		}

		expect(
			events.filter((event) => event.type === 'sequence-node-paths-remapped'),
		).toEqual([{type: 'sequence-node-paths-remapped', mutation}]);
		expect(sourceMutationIds.at(-1)).toBe(mutation.mutationId);
		expect(events.some((event) => event.type === 'lost-node-path')).toBe(false);
		const remapping = mutation.files
			.find((file) => file.absolutePath === fileName)
			?.remappings.find(
				(mapping) =>
					JSON.stringify(mapping.oldNodePath) ===
					JSON.stringify(sequenceNodePath.nodePath),
			);
		if (remapping?.newNodePath) {
			sequenceNodePath = {
				...sequenceNodePath,
				nodePath: remapping.newNodePath,
			};
		}

		events.length = 0;
	};

	events.length = 0;

	const {effects} = operations;
	const addResult = await effects.addEffect({
		wrapInHtmlInCanvas: null,
		fileName: 'src/Comp.tsx',
		sequenceNodePath,
		effectName: 'tint',
		effectImportPath: '@remotion/effects/tint',
		effectConfig: {color: 'red'},
		clientId: 'browser-studio',
	});
	if (!addResult.success) {
		throw new Error(addResult.reason);
	}

	acceptReceipt(addResult.nodePathMutation);
	expect(operations.getSourceHistory().undoLabel).toBe('Tint Effect Addition');
	expect(addResult).toMatchObject({
		success: true,
		nodePathMutation: {mutationId: expect.any(String)},
		insertedEffect: {
			effectIndex: 2,
			nodePath: expect.any(Array),
		},
	});
	expect(currentProject.files[fileName]).toContain('tint({');
	expect(currentProject.files['/project/package.json']).toContain(
		'"@remotion/effects": "4.0.514"',
	);

	const duplicateResult = await effects.duplicateEffects([
		{
			fileName: 'src/Comp.tsx',
			sequenceNodePath,
			effectIndex: 0,
		},
	]);
	if (!duplicateResult.success) {
		throw new Error(duplicateResult.reason);
	}

	acceptReceipt(duplicateResult.nodePathMutation);
	expect(duplicateResult).toMatchObject({
		success: true,
		nodePathMutation: {mutationId: expect.any(String)},
		duplicatedEffects: [
			{absolutePath: fileName, nodePath: expect.any(Array), effectIndex: 1},
		],
	});
	expect(currentProject.files[fileName].match(/brightness\(\{/g)).toHaveLength(
		2,
	);

	const reorderResult = await effects.reorderEffect({
		sequenceProps: [
			{
				subscription: {
					fileName: 'src/Comp.tsx',
					nodePath: subscription.nodePath,
					clientId: 'browser-studio',
					sequenceKeys: [],
					assetKeys: [],
					effectKeys: [['amount'], ['amount']],
				},
				effects: [['color'], ['amount'], ['amount'], ['amount']],
			},
		],
		fileName: 'src/Comp.tsx',
		sequenceNodePath,
		fromIndices: [3],
		toIndex: 0,
		clientId: 'browser-studio',
	});
	if (!reorderResult.success) {
		throw new Error(reorderResult.reason);
	}

	acceptReceipt(reorderResult.nodePathMutation);
	expect(currentProject.files[fileName].indexOf('tint({')).toBeLessThan(
		currentProject.files[fileName].indexOf('brightness({'),
	);

	const metadata = reorderResult.sequenceProps?.[0].result;
	expect(metadata).toMatchObject({
		success: true,
		status: {
			effects: [
				{
					canUpdate: true,
					effectIndex: 0,
					callee: 'tint',
					props: {color: {status: 'static', codeValue: 'red'}},
				},
				{
					canUpdate: true,
					effectIndex: 1,
					callee: 'brightness',
					props: {amount: {status: 'static', codeValue: 1}},
				},
				{
					canUpdate: true,
					effectIndex: 2,
					callee: 'brightness',
					props: {amount: {status: 'static', codeValue: 1}},
				},
				{
					canUpdate: true,
					effectIndex: 3,
					callee: 'contrast',
					props: {amount: {status: 'static', codeValue: 2}},
				},
			],
		},
	});

	const beforeNoopReorder = currentProject;
	const changesBeforeNoopReorder = sourceMutationIds.length;
	expect(
		await effects.reorderEffect({
			fileName: 'src/Comp.tsx',
			sequenceNodePath,
			fromIndices: [0],
			toIndex: 0,
			clientId: 'browser-studio',
		}),
	).toEqual({success: true, nodePathMutation: null});
	expect(currentProject).toBe(beforeNoopReorder);
	expect(sourceMutationIds).toHaveLength(changesBeforeNoopReorder);
	expect(events).toEqual([]);

	const effectSchema = {
		amount: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const editResult = await effects.saveEffectProps({
		type: 'value',
		fileName: 'src/Comp.tsx',
		sequenceNodePath,
		effectIndex: 1,
		key: 'amount',
		value: '0.5',
		defaultValue: '1',
		schema: effectSchema,
		clientId: 'browser-studio',
	});
	expect(editResult).toMatchObject({
		canUpdate: true,
		sequenceNodePath,
		nodePathMutation: null,
		effectIndex: 1,
		props: {amount: {status: 'static', codeValue: 0.5}},
	});
	expect(currentProject.files[fileName]).toContain('amount: 0.5');
	const updated = events.findLast(
		(event) => event.type === 'sequence-props-updated',
	);
	expect(updated).toMatchObject({
		type: 'sequence-props-updated',
		nodePath: {effectKeys: [['color'], ['amount'], ['amount'], ['amount']]},
		result: {
			effects: [
				{callee: 'tint'},
				{callee: 'brightness', props: {amount: {codeValue: 0.5}}},
				{callee: 'brightness'},
				{callee: 'contrast'},
			],
		},
	});

	const multipleEditResult = await effects.saveMultipleEffectProps({
		edits: [
			{
				type: 'value',
				fileName: 'src/Comp.tsx',
				sequenceNodePath,
				effectIndex: 2,
				key: 'amount',
				value: '0.25',
				defaultValue: '1',
				schema: effectSchema,
			},
		],
		clientId: 'browser-studio',
		actionLabel: 'Update effect props',
	});
	expect(multipleEditResult.nodePathMutation).toBeNull();
	expect(multipleEditResult.results[0]?.status).toMatchObject({
		canUpdate: true,
		props: {amount: {status: 'static', codeValue: 0.25}},
	});

	const amountEdit = {
		type: 'value' as const,
		fileName: 'src/Comp.tsx',
		sequenceNodePath,
		effectIndex: 2,
		key: 'amount',
	};
	const resetToNullDefault = {
		...amountEdit,
		value: null,
		defaultValue: null,
		schema: {
			amount: {type: 'number', default: null, hiddenFromList: false},
		} satisfies InteractivitySchema,
	};
	const setAmount = {
		...amountEdit,
		value: '0.25',
		defaultValue: '1',
		schema: effectSchema,
	};
	await effects.saveEffectProps({
		...resetToNullDefault,
		clientId: 'browser-studio',
	});
	expect(currentProject.files[fileName]).not.toMatch(
		/amount: (0\.25|null|undefined)/,
	);
	await effects.saveMultipleEffectProps({
		edits: [setAmount],
		clientId: 'browser-studio',
		actionLabel: 'Update effect props',
	});
	expect(currentProject.files[fileName]).toContain('amount: 0.25');
	await effects.saveMultipleEffectProps({
		edits: [resetToNullDefault],
		clientId: 'browser-studio',
		actionLabel: 'Reset effect props',
	});
	expect(currentProject.files[fileName]).not.toMatch(
		/amount: (0\.25|null|undefined)/,
	);
	await effects.saveEffectProps({...setAmount, clientId: 'browser-studio'});
	expect(currentProject.files[fileName]).toContain('amount: 0.25');

	events.length = 0;
	const beforePaste = currentProject.files[fileName];
	const pathBeforePaste = sequenceNodePath.nodePath;
	const pasteResult = await effects.pasteEffects({
		targetFileName: 'src/Comp.tsx',
		targetSequenceNodePath: sequenceNodePath,
		type: 'effects-additive',
		effects: [
			{
				callee: 'blur',
				importPath: '@remotion/effects/blur',
				params: {
					radius: {
						type: 'keyframed',
						interpolationFunction: 'interpolate',
						keyframes: [
							{frame: 0, value: 0},
							{frame: 30, value: 12},
						],
						easing: [{type: 'linear'}],
						clamping: {left: 'clamp', right: 'clamp'},
					},
				},
			},
		],
		clientId: 'browser-studio',
		insertAtIndices: null,
	});
	if (!pasteResult.success) {
		throw new Error(pasteResult.reason);
	}

	acceptReceipt(pasteResult.nodePathMutation);
	expect(sequenceNodePath.nodePath).not.toEqual(pathBeforePaste);
	expect(currentProject.files[fileName]).toContain('blur({');
	expect(currentProject.files[fileName]).toContain(
		'const frame = useCurrentFrame();',
	);
	const afterPaste = currentProject.files[fileName];
	const pathAfterPaste = sequenceNodePath.nodePath;
	const undoPaste = await replayLastHistoryEntry(operations, 'undo');
	if (!undoPaste.success) {
		throw new Error(undoPaste.reason);
	}

	acceptReceipt(undoPaste.nodePathMutation);
	expect(currentProject.files[fileName]).toBe(beforePaste);
	expect(sequenceNodePath.nodePath).toEqual(pathBeforePaste);
	const redoPaste = await replayLastHistoryEntry(operations, 'redo');
	if (!redoPaste.success) {
		throw new Error(redoPaste.reason);
	}

	acceptReceipt(redoPaste.nodePathMutation);
	expect(currentProject.files[fileName]).toBe(afterPaste);
	expect(sequenceNodePath.nodePath).toEqual(pathAfterPaste);

	const deleted = await effects.deleteEffects([
		{
			type: 'single-effect',
			fileName: 'src/Comp.tsx',
			sequenceNodePath,
			effectIndex: 0,
		},
	]);
	if (!deleted.success) {
		throw new Error(deleted.reason);
	}

	acceptReceipt(deleted.nodePathMutation);
	expect(currentProject.files[fileName].indexOf('tint({')).toBe(-1);
	const undoDelete = await replayLastHistoryEntry(operations, 'undo');
	if (!undoDelete.success) {
		throw new Error(undoDelete.reason);
	}

	acceptReceipt(undoDelete.nodePathMutation);
	expect(currentProject.files[fileName]).toBe(afterPaste);
	const redoDelete = await replayLastHistoryEntry(operations, 'redo');
	if (!redoDelete.success) {
		throw new Error(redoDelete.reason);
	}

	acceptReceipt(redoDelete.nodePathMutation);
	expect(currentProject.files[fileName].indexOf('tint({')).toBe(-1);
	expect(currentProject.files[fileName]).toContain(
		'const unrelated    = {keep:"this spacing"}',
	);

	const beforeClear = currentProject.files[fileName];
	const cleared = await effects.deleteEffects([
		{type: 'all-effects', fileName: 'src/Comp.tsx', sequenceNodePath},
	]);
	if (!cleared.success) {
		throw new Error(cleared.reason);
	}

	acceptReceipt(cleared.nodePathMutation);
	expect(currentProject.files[fileName]).not.toContain('effects=');
	const afterClear = currentProject;
	const changesAfterClear = sourceMutationIds.length;
	expect(
		await effects.deleteEffects([
			{type: 'all-effects', fileName: 'src/Comp.tsx', sequenceNodePath},
		]),
	).toMatchObject({
		success: false,
		reason: 'Could not find effects on the target JSX element',
	});
	expect(
		await effects.pasteEffects({
			targetFileName: 'src/Comp.tsx',
			targetSequenceNodePath: sequenceNodePath,
			type: 'effects-replacing',
			effects: [],
			clientId: 'browser-studio',
			insertAtIndices: null,
		}),
	).toEqual({success: true, nodePathMutation: null});
	expect(currentProject).toBe(afterClear);
	expect(sourceMutationIds).toHaveLength(changesAfterClear);
	expect(events).toEqual([]);
	const undoClear = await replayLastHistoryEntry(operations, 'undo');
	if (!undoClear.success) {
		throw new Error(undoClear.reason);
	}

	acceptReceipt(undoClear.nodePathMutation);
	expect(currentProject.files[fileName]).toBe(beforeClear);

	const beforeFailures = currentProject.files[fileName];
	expect(
		await effects.duplicateEffects([
			{
				fileName: 'src/Comp.tsx',
				sequenceNodePath,
				effectIndex: 99,
			},
		]),
	).toEqual({
		success: false,
		reason: 'Effect index is out of range',
		stack: expect.any(String),
	});
	expect(
		await effects.addEffect({
			wrapInHtmlInCanvas: null,
			fileName: 'src/Comp.tsx',
			sequenceNodePath,
			effectName: 'unsafe',
			effectImportPath: 'untrusted-package',
			effectConfig: {},
			clientId: 'browser-studio',
		}),
	).toEqual({
		success: false,
		reason: 'Unsupported effect import "untrusted-package"',
		stack: expect.any(String),
	});
	expect(
		await effects.pasteEffects({
			targetFileName: 'src/Comp.tsx',
			targetSequenceNodePath: sequenceNodePath,
			type: 'effects-additive',
			effects: [
				{
					callee: 'blur',
					importPath: '@remotion/effects/blur',
					params: {},
				},
			],
			clientId: 'browser-studio',
			insertAtIndices: [0, 1],
		}),
	).toEqual({
		success: false,
		reason: 'Cannot paste effects: invalid insertion indices',
		stack: expect.any(String),
	});
	expect(currentProject.files[fileName]).toBe(beforeFailures);
});
