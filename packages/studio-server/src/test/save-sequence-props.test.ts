import {expect, spyOn, test} from 'bun:test';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {InteractivitySchema} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	createFileWatcherRegistry,
	setFileWatcherRegistry,
} from '../file-watcher';
import {setLiveEventsListener} from '../preview-server/live-events';
import {
	convertSequencePropEditToCodemodChange,
	saveSequencePropsHandler,
	shouldSuppressHmrForSequencePropEdits,
} from '../preview-server/routes/save-sequence-props';
import {
	clearUndoStackForTests,
	getUndoStack,
	replaySourceHistory,
} from '../preview-server/undo-stack';
import {lineColumnToNodePath} from './test-utils';

const starSchema = {
	points: {
		type: 'number',
		default: 5,
		description: 'Points',
		hiddenFromList: false,
	},
} satisfies InteractivitySchema;

const captionsSchema = {
	captions: {
		type: 'remotion-captions',
		default: undefined,
		keyframable: false,
	},
} satisfies InteractivitySchema;

test('saveSequenceProps suppresses HMR for regular visual prop edits', () => {
	expect(
		shouldSuppressHmrForSequencePropEdits([
			{key: 'style.translate'},
			{key: 'hidden'},
		]),
	).toBe(true);
});

test('saveSequenceProps does not suppress HMR for showInTimeline edits', () => {
	expect(
		shouldSuppressHmrForSequencePropEdits([
			{key: 'style.translate'},
			{key: 'showInTimeline'},
		]),
	).toBe(false);
});

test('saveSequenceProps does not suppress HMR for Google Font source edits', () => {
	expect(
		shouldSuppressHmrForSequencePropEdits([
			{
				key: 'style.fontFamily',
				sourceEdit: {
					type: 'google-font',
					font: {
						fontFamily: 'Roboto',
						importName: 'Roboto',
						style: 'normal',
						weights: ['400', '700', '800'],
						subsets: ['latin'],
					},
				},
			},
		]),
	).toBe(false);
});

test('saveSequenceProps pastes a keyframed property into source', async () => {
	clearUndoStackForTests();
	const cleanupFileWatcher = setFileWatcherRegistry(
		createFileWatcherRegistry(),
	);
	const cleanupLiveEvents = setLiveEventsListener({
		getClientIds: () => [],
		addNewClientListener: () => () => undefined,
		closeConnections: () => Promise.resolve(),
		router: () => Promise.resolve(),
		sendEventToClient: () => undefined,
		sendEventToClientId: () => true,
	});
	const dir = mkdtempSync(join(tmpdir(), 'remotion-save-sequence-props-'));
	const fileName = 'Comp.tsx';
	const filePath = join(dir, fileName);
	const input = `import {AbsoluteFill} from 'remotion';

export const Comp = () => {
	return <AbsoluteFill style={{rotate: '0deg'}} />;
};
`;
	const nodePath = {
		absolutePath: fileName,
		nodePath: lineColumnToNodePath(input, 4),
		sequenceKeys: ['style.rotate'],
		effectKeys: [],
		videoConfigValues: null,
	};
	const consoleSpy = spyOn(console, 'log').mockImplementation(() => undefined);

	try {
		writeFileSync(filePath, input);
		await saveSequencePropsHandler({
			input: {
				edits: [
					{
						fileName,
						nodePath,
						key: 'style.rotate',
						value: {type: 'undefined'},
						defaultValue: JSON.stringify('0deg'),
						schema: NoReactInternals.sequenceSchema,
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
				clientId: 'test-client',
				actionLabel: 'Paste property',
			},
			entryPoint: '',
			remotionRoot: dir,
			request: {} as never,
			response: {} as never,
			logLevel: 'trace',
			methods: {
				addJob: () => undefined,
				cancelJob: () => undefined,
				removeJob: () => undefined,
			},
			publicDir: '',
			binariesDirectory: null,
			configFile: null,
			getDefaultCodingAgent: () => null,
			getDefaultEditor: () => null,
		});

		const output = readFileSync(filePath, 'utf-8');
		expect(output).toMatch(
			/import \{[^}]*\binterpolate\b[^}]*\} from 'remotion';/,
		);
		expect(output).toMatch(
			/import \{[^}]*\buseCurrentFrame\b[^}]*\} from 'remotion';/,
		);
		expect(output).toContain('const frame = useCurrentFrame();');
		expect(output).toContain(
			"rotate: interpolate(frame, [0, 30], ['0deg', '90deg'])",
		);
		const completionLog = consoleSpy.mock.calls
			.map((call) => call.join(' '))
			.find((line) => line.includes('Comp.tsx:4'));
		expect(completionLog).toMatch(/^\[\d+ms\] /);
		expect(completionLog).toContain('Comp.tsx:4');
		expect(getUndoStack()).toHaveLength(1);
		const {id} = getUndoStack()[0];
		expect(replaySourceHistory('undo', id)).toEqual({
			success: true,
			nodePathMutation: null,
			route: null,
		});
		expect(readFileSync(filePath, 'utf-8')).toBe(input);
		expect(consoleSpy.mock.calls.at(-1)?.join(' ')).toEndWith(
			'↩️  Paste property',
		);
		expect(replaySourceHistory('redo', id).success).toBe(true);
		expect(readFileSync(filePath, 'utf-8')).toBe(output);
		expect(consoleSpy.mock.calls.at(-1)?.join(' ')).toEndWith(
			'↪️  Paste property',
		);
	} finally {
		clearUndoStackForTests();
		cleanupLiveEvents();
		cleanupFileWatcher();
		consoleSpy.mockRestore();
		rmSync(dir, {force: true, recursive: true});
	}
});

test('saveSequenceProps forwards element schemas to the codemod', () => {
	const change = convertSequencePropEditToCodemodChange({
		nodePath: {
			absolutePath: '/tmp/Composition.tsx',
			nodePath: ['program', 'body', 0],
			sequenceKeys: [],
			effectKeys: [],
			videoConfigValues: null,
		},
		key: 'points',
		value: 7,
		defaultValue: 5,
		schema: starSchema,
		sourceEdit: null,
	});

	expect(change).toEqual({
		nodePath: ['program', 'body', 0],
		updates: [
			{
				key: 'points',
				value: 7,
				defaultValue: 5,
				googleFont: null,
				clipboardParam: null,
			},
		],
		schema: starSchema,
		videoConfigValues: null,
	});
});

test('saveSequenceProps saves inline caption patches as an undoable source edit', async () => {
	clearUndoStackForTests();
	const cleanupFileWatcher = setFileWatcherRegistry(
		createFileWatcherRegistry(),
	);
	const cleanupLiveEvents = setLiveEventsListener({
		getClientIds: () => [],
		addNewClientListener: () => () => undefined,
		closeConnections: () => Promise.resolve(),
		router: () => Promise.resolve(),
		sendEventToClient: () => undefined,
		sendEventToClientId: () => true,
	});
	const dir = mkdtempSync(join(tmpdir(), 'remotion-save-sequence-props-'));
	const fileName = 'Comp.tsx';
	const filePath = join(dir, fileName);
	const input = `export const Comp = () => {
	return (
		<Captions
			captions={[
				{
					text: 'First',
					startMs: 0,
					endMs: 1000,
					timestampMs: 500,
					confidence: null,
				},
			]}
		/>
	);
};
`;
	const nodePath = {
		absolutePath: fileName,
		nodePath: lineColumnToNodePath(input, 3),
		sequenceKeys: ['captions'],
		effectKeys: [],
		videoConfigValues: null,
	};

	try {
		writeFileSync(filePath, input);

		await saveSequencePropsHandler({
			input: {
				edits: [],
				captionPatches: [
					{
						fileName,
						nodePath,
						schema: captionsSchema,
						patches: [
							{
								index: 0,
								before: {
									text: 'First',
									startMs: 0,
									endMs: 1000,
									timestampMs: 500,
									confidence: null,
									pageBreakAfter: null,
								},
								insertAfter: null,
								changes: {text: 'Updated', pageBreakAfter: true},
							},
						],
					},
				],
				effectEdits: null,
				addedKeyframes: null,
				movedKeyframes: null,
				clientId: 'test-client',
				actionLabel: 'Edit caption',
			},
			entryPoint: '',
			remotionRoot: dir,
			request: {} as never,
			response: {} as never,
			logLevel: 'error',
			methods: {
				addJob: () => undefined,
				cancelJob: () => undefined,
				removeJob: () => undefined,
			},
			publicDir: '',
			binariesDirectory: null,
			configFile: null,
			getDefaultCodingAgent: () => null,
			getDefaultEditor: () => null,
		});

		expect(readFileSync(filePath, 'utf-8')).toContain("text: 'Updated'");
		expect(readFileSync(filePath, 'utf-8')).toContain('pageBreakAfter: true');
		expect(getUndoStack()).toHaveLength(1);
		expect(getUndoStack()[0]?.suppressHmrOnFileRestore).toBe(false);

		expect(replaySourceHistory('undo', getUndoStack().at(-1)!.id)).toEqual({
			success: true,
			nodePathMutation: null,
			route: null,
		});
		expect(readFileSync(filePath, 'utf-8')).toBe(input);
	} finally {
		clearUndoStackForTests();
		cleanupLiveEvents();
		cleanupFileWatcher();
		rmSync(dir, {force: true, recursive: true});
	}
});

test('saveSequenceProps batches sequence movement and keyframe movement into one undo entry', async () => {
	clearUndoStackForTests();
	const cleanupFileWatcher = setFileWatcherRegistry(
		createFileWatcherRegistry(),
	);
	const cleanupLiveEvents = setLiveEventsListener({
		getClientIds: () => [],
		addNewClientListener: () => () => undefined,
		closeConnections: () => Promise.resolve(),
		router: () => Promise.resolve(),
		sendEventToClient: () => undefined,
		sendEventToClientId: () => true,
	});
	const dir = mkdtempSync(join(tmpdir(), 'remotion-save-sequence-props-'));
	const fileName = 'Comp.tsx';
	const filePath = join(dir, fileName);
	const input = `import {Sequence, interpolate, useCurrentFrame} from 'remotion';

export const Comp = () => {
\tconst frame = useCurrentFrame();
\treturn (
\t\t<Sequence
\t\t\tfrom={0}
\t\t\tstyle={{opacity: interpolate(frame, [0, 20], [0, 1])}}
\t\t/>
\t);
};
`;
	const nodePath = {
		absolutePath: fileName,
		nodePath: lineColumnToNodePath(input, 6),
		sequenceKeys: ['from', 'style.opacity'],
		effectKeys: [],
		videoConfigValues: null,
	};

	try {
		writeFileSync(filePath, input);

		await saveSequencePropsHandler({
			input: {
				addedKeyframes: null,
				effectEdits: null,
				edits: [
					{
						fileName,
						nodePath,
						key: 'from',
						value: {type: 'json', serialized: JSON.stringify(10)},
						defaultValue: '0',
						schema: NoReactInternals.sequenceSchema,
						sourceEdit: null,
					},
				],
				movedKeyframes: {
					sequenceKeyframes: [
						{
							fileName,
							nodePath,
							key: 'style.opacity',
							fromFrame: 0,
							toFrame: 10,
							schema: NoReactInternals.sequenceSchema,
						},
						{
							fileName,
							nodePath,
							key: 'style.opacity',
							fromFrame: 20,
							toFrame: 30,
							schema: NoReactInternals.sequenceSchema,
						},
					],
					effectKeyframes: [],
				},
				clientId: 'test-client',
				actionLabel: 'Move sequence',
			},
			entryPoint: '',
			remotionRoot: dir,
			request: {} as never,
			response: {} as never,
			logLevel: 'error',
			methods: {
				addJob: () => undefined,
				cancelJob: () => undefined,
				removeJob: () => undefined,
			},
			publicDir: '',
			binariesDirectory: null,
			configFile: null,
			getDefaultCodingAgent: () => null,
			getDefaultEditor: () => null,
		});

		const output = readFileSync(filePath, 'utf-8');
		expect(output).toContain('from={10}');
		expect(output).toContain('interpolate(frame, [10, 30], [0, 1])');
		expect(getUndoStack()).toHaveLength(1);

		expect(replaySourceHistory('undo', getUndoStack().at(-1)!.id)).toEqual({
			success: true,
			nodePathMutation: null,
			route: null,
		});
		expect(readFileSync(filePath, 'utf-8')).toBe(input);
	} finally {
		clearUndoStackForTests();
		cleanupLiveEvents();
		cleanupFileWatcher();
		rmSync(dir, {force: true, recursive: true});
	}
});

test('saveSequenceProps batches a static edit and added keyframes into one undo entry', async () => {
	clearUndoStackForTests();
	const cleanupFileWatcher = setFileWatcherRegistry(
		createFileWatcherRegistry(),
	);
	const cleanupLiveEvents = setLiveEventsListener({
		getClientIds: () => [],
		addNewClientListener: () => () => undefined,
		closeConnections: () => Promise.resolve(),
		router: () => Promise.resolve(),
		sendEventToClient: () => undefined,
		sendEventToClientId: () => true,
	});
	const dir = mkdtempSync(join(tmpdir(), 'remotion-save-sequence-props-'));
	const fileName = 'Comp.tsx';
	const filePath = join(dir, fileName);
	const input = `import {Sequence, interpolate, useCurrentFrame} from 'remotion';

export const Comp = () => {
\tconst frame = useCurrentFrame();
\treturn (
\t\t<Sequence
\t\t\tstyle={{
\t\t\t\ttransformOrigin: '50% 50%',
\t\t\t\ttranslate: interpolate(
\t\t\t\t\tframe,
\t\t\t\t\t[0, 20],
\t\t\t\t\t['0px 0px', '20px 40px'],
\t\t\t\t),
\t\t\t}}
\t\t/>
\t);
};
`;
	const nodePath = {
		absolutePath: fileName,
		nodePath: lineColumnToNodePath(input, 6),
		sequenceKeys: ['style.transformOrigin', 'style.translate'],
		effectKeys: [],
		videoConfigValues: null,
	};

	try {
		writeFileSync(filePath, input);

		await saveSequencePropsHandler({
			input: {
				edits: [
					{
						fileName,
						nodePath,
						key: 'style.transformOrigin',
						value: {
							type: 'json',
							serialized: JSON.stringify('25% 75%'),
						},
						defaultValue: JSON.stringify('50% 50%'),
						schema: NoReactInternals.sequenceSchema,
						sourceEdit: null,
					},
				],
				effectEdits: null,
				addedKeyframes: [
					{
						fileName,
						nodePath,
						key: 'style.translate',
						frame: 0,
						value: JSON.stringify('3px 4px'),
						schema: NoReactInternals.sequenceSchema,
					},
					{
						fileName,
						nodePath,
						key: 'style.translate',
						frame: 20,
						value: JSON.stringify('23px 44px'),
						schema: NoReactInternals.sequenceSchema,
					},
				],
				movedKeyframes: null,
				clientId: 'test-client',
				actionLabel: 'Move transform origin',
			},
			entryPoint: '',
			remotionRoot: dir,
			request: {} as never,
			response: {} as never,
			logLevel: 'error',
			methods: {
				addJob: () => undefined,
				cancelJob: () => undefined,
				removeJob: () => undefined,
			},
			publicDir: '',
			binariesDirectory: null,
			configFile: null,
			getDefaultCodingAgent: () => null,
			getDefaultEditor: () => null,
		});

		const output = readFileSync(filePath, 'utf-8');
		expect(output).toContain("transformOrigin: '25% 75%'");
		expect(output).toContain("['3px 4px', '23px 44px']");
		expect(getUndoStack()).toHaveLength(1);

		expect(replaySourceHistory('undo', getUndoStack().at(-1)!.id)).toEqual({
			success: true,
			nodePathMutation: null,
			route: null,
		});
		expect(readFileSync(filePath, 'utf-8')).toBe(input);
	} finally {
		clearUndoStackForTests();
		cleanupLiveEvents();
		cleanupFileWatcher();
		rmSync(dir, {force: true, recursive: true});
	}
});

test('saveSequenceProps resets a layer prop and an effect param in one undo entry', async () => {
	clearUndoStackForTests();
	const cleanupFileWatcher = setFileWatcherRegistry(
		createFileWatcherRegistry(),
	);
	const cleanupLiveEvents = setLiveEventsListener({
		getClientIds: () => [],
		addNewClientListener: () => () => undefined,
		closeConnections: () => Promise.resolve(),
		router: () => Promise.resolve(),
		sendEventToClient: () => undefined,
		sendEventToClientId: () => true,
	});
	const dir = mkdtempSync(join(tmpdir(), 'remotion-save-sequence-props-'));
	const fileName = 'Comp.tsx';
	const filePath = join(dir, fileName);
	const input = `import {blur} from '@remotion/effects/blur';
import {Solid} from 'remotion';

export const Comp = () => {
\treturn (
\t\t<Solid
\t\t\twidth={240}
\t\t\theight={240}
\t\t\tcolor="#0b84f3"
\t\t\tstyle={{opacity: 0.5}}
\t\t\teffects={[blur({radius: 20})]}
\t\t/>
\t);
};
`;
	const nodePath = {
		absolutePath: fileName,
		nodePath: lineColumnToNodePath(input, 6),
		sequenceKeys: ['style.opacity'],
		effectKeys: [['radius']],
		videoConfigValues: null,
	};

	try {
		writeFileSync(filePath, input);

		await saveSequencePropsHandler({
			input: {
				edits: [
					{
						fileName,
						nodePath,
						key: 'style.opacity',
						value: {type: 'json', serialized: '1'},
						defaultValue: '1',
						schema: NoReactInternals.sequenceSchema,
						sourceEdit: null,
					},
				],
				effectEdits: [
					{
						type: 'value',
						fileName,
						sequenceNodePath: nodePath,
						effectIndex: 0,
						key: 'radius',
						value: '40',
						defaultValue: '40',
						schema: {
							radius: {
								type: 'number',
								default: 40,
								description: 'Blur radius',
								hiddenFromList: false,
							},
						},
					},
				],
				addedKeyframes: null,
				movedKeyframes: null,
				clientId: 'test-client',
				actionLabel: 'Reset selected props',
			},
			entryPoint: '',
			remotionRoot: dir,
			request: {} as never,
			response: {} as never,
			logLevel: 'error',
			methods: {
				addJob: () => undefined,
				cancelJob: () => undefined,
				removeJob: () => undefined,
			},
			publicDir: '',
			binariesDirectory: null,
			configFile: null,
			getDefaultCodingAgent: () => null,
			getDefaultEditor: () => null,
		});

		const output = readFileSync(filePath, 'utf-8');
		expect(output).not.toContain('opacity');
		expect(output).toContain('effects={[blur({})]}');
		expect(getUndoStack()).toHaveLength(1);

		expect(replaySourceHistory('undo', getUndoStack().at(-1)!.id)).toEqual({
			success: true,
			nodePathMutation: null,
			route: null,
		});
		expect(readFileSync(filePath, 'utf-8')).toBe(input);
	} finally {
		clearUndoStackForTests();
		cleanupLiveEvents();
		cleanupFileWatcher();
		rmSync(dir, {force: true, recursive: true});
	}
});
