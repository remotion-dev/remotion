import {expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {CodemodsInternals} from '@remotion/codemods';
import type {SubscribeToSequencePropsBatchRequest} from '@remotion/studio-shared';
import {act, render, waitFor} from '@testing-library/react';
import {Internals, Sequence} from 'remotion';
import {ExpandedTracksProvider} from '../components/ExpandedTracksProvider';
import {SequencePropsSubscriptionProvider} from '../components/SequencePropsSubscriptionProvider';
import {shouldSubscribeToSequenceProps} from '../components/Timeline/should-subscribe-to-sequence-props';
import {SubscribeToNodePaths} from '../components/Timeline/SubscribeToNodePaths';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {
	queueSequenceNodePathMutation,
	takePendingSequenceNodePathMutations,
} from '../helpers/sequence-node-path-mutations';

const fileName = __filename;
const source = readFileSync(fileName, 'utf8').split('\ntest(')[0];

const Fixture = () => {
	const lineNumber = source
		.slice(0, source.lastIndexOf('<Sequence', source.indexOf('name="Only"')))
		.split('\n').length;
	return (
		<Sequence
			{...{
				[Internals.REMOTION_INTERNAL_STACK_PROP]:
					Internals.makeOriginalSourceStack({
						fileName,
						lineNumber,
						columnNumber: 0,
					}),
			}}
			name="Only"
			durationInFrames={60}
		/>
	);
};

const Subscriptions = () => {
	const sequences = Internals.useSequenceManagerSequences();
	return (
		<>
			{sequences.map((sequence) =>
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
		</>
	);
};

test('a layer looks itself up again after an edit without Fast Refresh cancels its lookup', async () => {
	takePendingSequenceNodePathMutations();
	const previousFetch = globalThis.fetch;
	let subscribeRequests = 0;
	globalThis.fetch = ((input, init) => {
		const endpoint = String(input);
		if (endpoint === '/api/unsubscribe-from-sequence-props') {
			return Promise.resolve(Response.json({success: true}));
		}

		if (endpoint !== '/api/subscribe-to-sequence-props') {
			throw new Error(`Unexpected request: ${endpoint}`);
		}

		subscribeRequests++;
		if (subscribeRequests === 1) {
			// Undoing a keyframe edit in the same file arrives while the lookup
			// is in flight. It applies without a Fast Refresh.
			queueSequenceNodePathMutation({
				mutationId: crypto.randomUUID(),
				applyWithoutFastRefresh: true,
				timelineSelection: null,
				files: [{absolutePath: fileName, remappings: []}],
			});
		}

		const body = JSON.parse(
			String(init?.body),
		) as SubscribeToSequencePropsBatchRequest;
		const results = body.requests.map((request) =>
			CodemodsInternals.computeSequencePropsSubscriptionFromContent({
				fileContents: source,
				absolutePath: fileName,
				line: request.line,
				column: request.column,
				preferredNodePath: request.nodePath,
				componentIdentity: request.componentIdentity,
				keys: request.keys,
				assetKeys: request.assetKeys,
				effects: request.effects,
			}),
		);
		return Promise.resolve(Response.json({success: true, data: {results}}));
	}) as typeof fetch;

	const metadata = {
		durationInFrames: 60,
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
		frame: {test: 0},
		isPlaying: () => false,
		isInsideFreeze: false,
		audioAndVideoTags: {current: []},
	};
	let rendered: ReturnType<typeof render> | null = null;
	try {
		rendered = render(
			<Internals.RemotionEnvironmentContext.Provider
				value={{
					isStudio: true,
					isPlayer: false,
					isRendering: false,
					isReadOnlyStudio: false,
					isClientSideRendering: false,
				}}
			>
				<Internals.CanUseRemotionHooksProvider>
					<Internals.CompositionManager.Provider
						value={{
							compositions: [
								{
									...metadata,
									id: 'test',
									component: Fixture,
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
							canvasContent: {type: 'composition', compositionId: 'test'},
							currentCompositionMetadata: metadata,
							currentAssetMetadata: null,
						}}
					>
						<Internals.VideoProvider>
							<Internals.AbsoluteTimeContext.Provider value={timeline}>
								<Internals.TimelineContext.Provider value={timeline}>
									<Internals.SequenceManagerProvider>
										<SequencePropsSubscriptionProvider>
											<ExpandedTracksProvider>
												<StudioServerConnectionCtx.Provider
													value={{
														previewServerState: {
															type: 'connected',
															clientId: 'test',
														},
														configFileChangeRevision: 0,
														restartRequired: false,
														subscribeToEvent: () => () => undefined,
													}}
												>
													<Fixture />
													<Subscriptions />
												</StudioServerConnectionCtx.Provider>
											</ExpandedTracksProvider>
										</SequencePropsSubscriptionProvider>
									</Internals.SequenceManagerProvider>
								</Internals.TimelineContext.Provider>
							</Internals.AbsoluteTimeContext.Provider>
						</Internals.VideoProvider>
					</Internals.CompositionManager.Provider>
				</Internals.CanUseRemotionHooksProvider>
			</Internals.RemotionEnvironmentContext.Provider>,
		);
		await waitFor(() => expect(subscribeRequests).toBe(1));
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 50));
		});
		expect(subscribeRequests).toBe(1);

		// The Studio applies the edit. No refresh event follows.
		act(() => {
			takePendingSequenceNodePathMutations(true);
		});
		await waitFor(() => expect(subscribeRequests).toBe(2));
	} finally {
		await act(async () => {
			rendered?.unmount();
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
		takePendingSequenceNodePathMutations();
		globalThis.fetch = previousFetch;
	}
});
