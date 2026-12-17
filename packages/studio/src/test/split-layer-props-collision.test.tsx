import {afterEach, expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	CodemodsInternals,
	getNodes,
	splitSequences,
} from '@remotion/codemods';
import {EditorInternals} from '@remotion/sdk';
import {
	REACT_REFRESH_FINISHED_EVENT,
	REACT_REFRESH_STARTED_EVENT,
	type BrowserStudioOperations,
	type SubscribeToSequencePropsRequest,
} from '@remotion/studio-shared';
import {act, cleanup, render} from '@testing-library/react';
import {useContext, useState} from 'react';
import {
	Internals,
	Sequence,
	Track,
	type OverrideIdToNodePaths,
	type TSequence,
} from 'remotion';
import {ExpandedTracksProvider} from '../components/ExpandedTracksProvider';
import {SequencePropsSubscriptionProvider} from '../components/SequencePropsSubscriptionProvider';
import {
	acknowledgePendingSequenceSplit,
	beginPendingSequenceSplit,
	clearPendingSequenceSplits,
	getPendingSequenceSplits,
	reconcilePendingSequenceSplits,
} from '../components/Timeline/pending-sequence-splits';
import {SequencePropsObserver} from '../components/Timeline/SequencePropsObserver';
import {shouldSubscribeToSequenceProps} from '../components/Timeline/should-subscribe-to-sequence-props';
import {SubscribeToNodePaths} from '../components/Timeline/SubscribeToNodePaths';
import {TimelineSelectionProvider} from '../components/Timeline/TimelineSelection';
import {FastRefreshContext} from '../fast-refresh-context';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {getTimelineTrackOverlapError} from '../helpers/get-timeline-track-overlap-error';
import {
	queueSequenceNodePathMutation,
	recordSequenceNodePathMutationBuild,
} from '../helpers/sequence-node-path-mutations';
import {KeybindingContextProvider} from '../state/keybindings';

const fileName = '/project/src/Layers.tsx';

const beforeSource = [
	"import React from 'react';",
	"import {AbsoluteFill, Sequence, Track} from 'remotion';",
	'',
	'export const Layers = () => (',
	'  <AbsoluteFill>',
	'    <Sequence name="Endless" layout="none">',
	'      <div />',
	'    </Sequence>',
	'    <Sequence name="Parent" from={0} durationInFrames={200} layout="none">',
	'      <Sequence name="Nested" from={20} durationInFrames={120} layout="none">',
	'        <div />',
	'      </Sequence>',
	'    </Sequence>',
	'  </AbsoluteFill>',
	');',
].join('\n');

const makeOriginalStack = (line: number, column: number) =>
	Internals.makeOriginalSourceStack({
		fileName,
		lineNumber: line,
		columnNumber: column,
	});

const metadata = {
	durationInFrames: 200,
	fps: 30,
	width: 1280,
	height: 720,
	props: {},
	defaultCodec: null,
	defaultOutName: null,
	defaultPixelFormat: null,
	defaultProResProfile: null,
	defaultSampleRate: null,
	defaultVideoImageFormat: null,
};

const timeline = {
	frame: {test: 40},
	isPlaying: () => false,
	isInsideFreeze: false,
	audioAndVideoTags: {current: []},
};

afterEach(() => {
	cleanup();
	clearPendingSequenceSplits();
	recordSequenceNodePathMutationBuild(undefined, undefined);
	Reflect.deleteProperty(window, 'remotion_browserStudio');
});

test.each([
	{name: 'with installed mutation build', withMutationBuild: true},
	{name: 'without installed mutation build', withMutationBuild: false},
])(
	'right half of a split does not inherit props from a sibling that previously occupied the same line and column ($name)',
	async ({withMutationBuild}) => {
		const project = {rootDir: '/project', files: {[fileName]: beforeSource}};
		const endlessNode = getNodes({project, filePath: fileName}).find(
			(node) => node.tagName === 'Sequence',
		)!;
		const splitResult = splitSequences({
			project,
			splits: [
				{
					node: endlessNode,
					frame: 40,
					sequenceKeys: [
						'from',
						'durationInFrames',
						'trimBefore',
						'playbackRate',
					],
				},
			],
		});
		const afterSource = applyCodemodChanges(project, splitResult.changes).files[
			fileName
		];
		// Confirm the split places the right half on the exact line/column
		// where "Nested" started before the split.
		expect(beforeSource.split('\n')[9]).toContain('name="Nested"');
		expect(afterSource.split('\n')[9]).toContain('name="Endless"');

		let currentSource = beforeSource;
		const previousHash = Object.getOwnPropertyDescriptor(
			globalThis,
			'__webpack_hash__',
		);
		window.remotion_browserStudio = {
			subscribeToEvent: () => () => undefined,
			subscribeToSequenceProps: (request: SubscribeToSequencePropsRequest) =>
				Promise.resolve(
					CodemodsInternals.computeSequencePropsSubscriptionFromContent({
						fileContents: currentSource,
						absolutePath: fileName,
						line: request.line,
						column: request.column,
						preferredNodePath: request.nodePath,
						componentIdentity: request.componentIdentity,
						keys: request.keys,
						assetKeys: request.assetKeys,
						effects: request.effects,
					}),
				),
			unsubscribeFromSequenceProps: () => Promise.resolve(undefined),
		} as unknown as BrowserStudioOperations;

		let latestSequences: readonly TSequence[] = [];
		let latestMappings: OverrideIdToNodePaths = {};
		const calculateTimeline = EditorInternals.createTimelineCalculator();

		const Observer = () => {
			latestSequences = Internals.useSequenceManagerSequences();
			latestMappings = useContext(
				Internals.OverrideIdsToNodePathsGettersContext,
			).overrideIdToNodePathMappings;
			return (
				<>
					{latestSequences.map((sequence) =>
						shouldSubscribeToSequenceProps(sequence, true) ? (
							<SubscribeToNodePaths
								key={sequence.id}
								overrideId={sequence.controls.overrideId}
								componentIdentity={sequence.controls.componentIdentity}
								schema={sequence.controls.schema}
								getStack={sequence.getStack}
								effects={sequence.effects}
							/>
						) : null,
					)}
					<SequencePropsObserver remapCollapsedLayers={() => undefined} />
				</>
			);
		};

		let setSplitState: ((value: boolean) => void) | null = null;
		let setFastRefreshCount:
			| ((updater: (prev: number) => number) => void)
			| null = null;

		const Comp = () => {
			const [isSplit, _setSplit] = useState(false);
			setSplitState = _setSplit;
			if (!isSplit) {
				return (
					<>
						<Sequence
							{...{
								[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(
									6,
									4,
								),
							}}
							name="Endless"
							layout="none"
						>
							<div />
						</Sequence>
						<Sequence
							{...{
								[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(
									9,
									4,
								),
							}}
							name="Parent"
							from={0}
							durationInFrames={200}
							layout="none"
						>
							<Sequence
								{...{
									[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(
										10,
										6,
									),
								}}
								name="Nested"
								from={20}
								durationInFrames={120}
								layout="none"
							>
								<div />
							</Sequence>
						</Sequence>
					</>
				);
			}

			return (
				<>
					<Track
						{...{
							[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(6, 4),
						}}
						name="Endless"
					>
						<Sequence
							{...{
								[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(
									7,
									6,
								),
							}}
							name="Endless"
							durationInFrames={40}
							layout="none"
						>
							<div />
						</Sequence>
						<Sequence
							{...{
								[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(
									10,
									6,
								),
							}}
							name="Endless"
							from={40}
							trimBefore={40}
							layout="none"
						>
							<div />
						</Sequence>
					</Track>
					<Sequence
						{...{
							[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(
								14,
								4,
							),
						}}
						name="Parent"
						from={0}
						durationInFrames={200}
						layout="none"
					>
						<Sequence
							{...{
								[Internals.REMOTION_INTERNAL_STACK_PROP]: makeOriginalStack(
									15,
									6,
								),
							}}
							name="Nested"
							from={20}
							durationInFrames={120}
							layout="none"
						>
							<div />
						</Sequence>
					</Sequence>
				</>
			);
		};

		const remotionEnv = {
			isStudio: true,
			isPlayer: false,
			isRendering: false,
			isReadOnlyStudio: false,
			isClientSideRendering: false,
		};
		const compositionManagerValue = {
			compositions: [
				{
					...metadata,
					id: 'test',
					component: Comp,
					defaultProps: {},
					folderName: null,
					parentFolderName: null,
					order: null,
					calculateMetadata: null,
					schema: null,
					stack: null,
				},
			],
			folders: [],
			canvasContent: {type: 'composition' as const, compositionId: 'test'},
			currentCompositionMetadata: metadata,
			currentAssetMetadata: null,
		};
		const serverConnectionValue = {
			previewServerState: {
				type: 'connected' as const,
				clientId: `client-${String(withMutationBuild)}`,
			},
			configFileChangeRevision: 0,
			restartRequired: false,
			subscribeToEvent: () => () => undefined,
		};

		const App = () => {
			const [fastRefreshes, setFr] = useState(0);
			setFastRefreshCount = setFr;
			return (
				<Internals.RemotionEnvironmentContext.Provider value={remotionEnv}>
					<Internals.CanUseRemotionHooksProvider>
						<Internals.CompositionManager.Provider
							value={compositionManagerValue}
						>
							<Internals.VideoProvider>
								<Internals.AbsoluteTimeContext.Provider value={timeline}>
									<Internals.TimelineContext.Provider value={timeline}>
										<Internals.SequenceManagerProvider>
											<SequencePropsSubscriptionProvider>
												<ExpandedTracksProvider>
													<KeybindingContextProvider>
														<TimelineSelectionProvider>
															<FastRefreshContext.Provider
																value={fastRefreshes}
															>
																<StudioServerConnectionCtx.Provider
																	value={serverConnectionValue}
																>
																	<Comp />
																	<Observer />
																</StudioServerConnectionCtx.Provider>
															</FastRefreshContext.Provider>
														</TimelineSelectionProvider>
													</KeybindingContextProvider>
												</ExpandedTracksProvider>
											</SequencePropsSubscriptionProvider>
										</Internals.SequenceManagerProvider>
									</Internals.TimelineContext.Provider>
								</Internals.AbsoluteTimeContext.Provider>
							</Internals.VideoProvider>
						</Internals.CompositionManager.Provider>
					</Internals.CanUseRemotionHooksProvider>
				</Internals.RemotionEnvironmentContext.Provider>
			);
		};

		try {
			render(<App />);
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 20));
			});

			const initialTracks = calculateTimeline({
				sequences: latestSequences,
				overrideIdsToNodePaths: latestMappings,
			}).tracks;
			const endlessTrack = initialTracks.find(
				(track) => track.sequence.displayName === 'Endless',
			)!;
			expect(endlessTrack.nodePathInfo).not.toBeNull();

			let splitFinished = false;
			const pendingSplit = beginPendingSequenceSplit(
				[
					{
						nodePathInfo: endlessTrack.nodePathInfo!,
						splitFrame: 40,
						expectedDuration: 40,
					},
				],
				() => {
					splitFinished = true;
				},
			)!;
			expect(pendingSplit).not.toBeNull();

			// Apply the split source and Fast Refresh.
			currentSource = afterSource;
			const mutationId = `split-${String(withMutationBuild)}`;
			if (withMutationBuild) {
				const buildHash = `build-${mutationId}`;
				Object.defineProperty(globalThis, '__webpack_hash__', {
					configurable: true,
					writable: true,
					value: buildHash,
				});
				recordSequenceNodePathMutationBuild(buildHash, mutationId);
			}

			queueSequenceNodePathMutation({
				mutationId,
				timelineSelection: null,
				files: [
					{absolutePath: fileName, remappings: splitResult.nodePathRemappings},
				],
			});
			acknowledgePendingSequenceSplit(
				pendingSplit,
				mutationId,
				splitResult.insertedNodes.map(({filePath, nodePath}) => ({
					absolutePath: filePath,
					nodePath,
				})),
				[{absolutePath: fileName, sourceVersion: null}],
			);

			await act(async () => {
				window.dispatchEvent(new Event(REACT_REFRESH_STARTED_EVENT));
				setSplitState!(true);
				setFastRefreshCount!((count) => count + 1);
				window.dispatchEvent(new Event(REACT_REFRESH_FINISHED_EVENT));
				await new Promise((resolve) => setTimeout(resolve, 50));
			});

			const tracksAfterSplit = calculateTimeline({
				sequences: latestSequences,
				overrideIdsToNodePaths: latestMappings,
			}).tracks;
			reconcilePendingSequenceSplits({
				compositionId: 'test',
				tracks: tracksAfterSplit,
			});

			expect(
				getTimelineTrackOverlapError(tracksAfterSplit, 200, 30, new Map()),
			).toBeNull();
			expect(splitFinished).toBe(true);
			expect(getPendingSequenceSplits()).toEqual([]);

			const trackClips = tracksAfterSplit
				.filter((track) => track.sequence.timelineTrack?.role === 'clip')
				.map((track) => ({
					name: track.sequence.displayName,
					from: track.sequence.from,
					duration: track.sequence.duration,
				}));
			expect(trackClips).toEqual([
				{name: 'Endless', from: 0, duration: 40},
				{name: 'Endless', from: 40, duration: 160},
			]);

			const nestedTrack = tracksAfterSplit.find(
				(track) => track.sequence.displayName === 'Nested',
			)!;
			expect(nestedTrack.sequence.from).toBe(20);
			expect(nestedTrack.sequence.duration).toBe(120);

			// Undo back to the original source: "Nested" moves back onto line 10, col 6
			// and must not inherit the right half's props either.
			currentSource = beforeSource;
			await act(async () => {
				window.dispatchEvent(new Event(REACT_REFRESH_STARTED_EVENT));
				setSplitState!(false);
				setFastRefreshCount!((count) => count + 1);
				window.dispatchEvent(new Event(REACT_REFRESH_FINISHED_EVENT));
				await new Promise((resolve) => setTimeout(resolve, 50));
			});

			const tracksAfterUndo = calculateTimeline({
				sequences: latestSequences,
				overrideIdsToNodePaths: latestMappings,
			}).tracks;
			const nestedAfterUndo = tracksAfterUndo.find(
				(track) => track.sequence.displayName === 'Nested',
			)!;
			expect(nestedAfterUndo.sequence.from).toBe(20);
			expect(nestedAfterUndo.sequence.duration).toBe(120);
			const endlessAfterUndo = tracksAfterUndo.find(
				(track) => track.sequence.displayName === 'Endless',
			)!;
			expect(endlessAfterUndo.sequence.from).toBe(0);
			expect(endlessAfterUndo.sequence.duration).toBe(200);
		} finally {
			if (previousHash) {
				Object.defineProperty(globalThis, '__webpack_hash__', previousHash);
			} else {
				Reflect.deleteProperty(globalThis, '__webpack_hash__');
			}
		}
	},
);
