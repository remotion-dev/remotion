import {afterEach, expect, test} from 'bun:test';
import {Player, PlayerInternals} from '@remotion/player';
import {EditorInternals} from '@remotion/sdk';
import {cleanup, render, screen, waitFor} from '@testing-library/react';
import React, {useMemo, useState} from 'react';
import {
	AbsoluteFill,
	Interactive,
	Internals,
	type InteractivitySchema,
	type TSequence,
} from 'remotion';
import {MultiSequenceInspector} from '../components/InspectorPanel/MultiSequenceInspector';
import {InspectorSequenceSection} from '../components/InspectorSequenceSection';
import {
	getReadOnlyOverrideIdToNodePathMappings,
	SequencePropsSubscriptionProvider,
} from '../components/SequencePropsSubscriptionProvider';
import {SettingsProvider} from '../components/SettingsContext';
import {TimelineExpandedRow} from '../components/Timeline/TimelineExpandedRow';
import {TimelineSelectionProvider} from '../components/Timeline/TimelineSelection';
import {useTimelineExpandedTree} from '../components/Timeline/use-timeline-expanded-tree';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import type {EditorLayer} from '../helpers/get-timeline-sequence-sort-key';
import {KeybindingContextProvider} from '../state/keybindings';

const originalIsReadOnlyStudio = window.remotion_isReadOnlyStudio;
const originalIsPlayer = Object.getOwnPropertyDescriptor(
	window,
	'remotion_isPlayer',
);

afterEach(() => {
	cleanup();
	window.remotion_isReadOnlyStudio = originalIsReadOnlyStudio;
	if (originalIsPlayer) {
		Object.defineProperty(window, 'remotion_isPlayer', originalIsPlayer);
	} else {
		Reflect.deleteProperty(window, 'remotion_isPlayer');
	}
});

const schema = {
	volume: {
		type: 'number',
		default: 1,
		min: 0,
		max: 1,
		step: 0.01,
		description: 'Volume',
		hiddenFromList: false,
	},
	amount: {
		type: 'number',
		default: 3,
		min: 0,
		step: 0.1,
		description: 'Amount',
		hiddenFromList: false,
	},
} as const satisfies InteractivitySchema;

const Card = Interactive.create({
	Component: ({
		volume = 1,
		amount = 3,
		style,
	}: {
		readonly volume?: number;
		readonly amount?: number;
		readonly style?: React.CSSProperties;
	}) => <div style={style}>{`volume ${volume} amount ${amount}`}</div>,
	schema,
	componentName: 'Card',
});

const Layers: React.FC = () => (
	<Internals.EnableInteractivityProvider>
		<AbsoluteFill>
			<Card name="First" />
			<Card name="Full" volume={0.5} />
		</AbsoluteFill>
	</Internals.EnableInteractivityProvider>
);

const noServer: React.ContextType<typeof StudioServerConnectionCtx> = {
	previewServerState: {type: 'init'},
	configFileChangeRevision: 0,
	restartRequired: false,
	subscribeToEvent: () => () => undefined,
};

const renderReadOnlyInspector = (
	renderInspector: (layers: EditorLayer[]) => React.ReactNode,
) => {
	window.remotion_isReadOnlyStudio = true;
	const calculate = EditorInternals.createTimelineCalculator();

	const Harness = () => {
		const [sequences, setSequences] = useState<TSequence[]>([]);
		const registry = useMemo(
			() => ({
				getSnapshot: () => sequences,
				subscribe: () => () => undefined,
				setSnapshot: () => undefined,
			}),
			[sequences],
		);
		const layers = useMemo(
			() =>
				calculate({
					sequences,
					overrideIdsToNodePaths:
						getReadOnlyOverrideIdToNodePathMappings(sequences),
				}).tracks.filter((track) =>
					['First', 'Full'].includes(track.sequence.displayName),
				),
			[sequences],
		);

		return (
			<>
				<PlayerInternals.TimelineSequenceObserverContext.Provider
					value={setSequences}
				>
					<Player
						acknowledgeRemotionLicense
						component={Layers}
						durationInFrames={30}
						fps={30}
						compositionWidth={320}
						compositionHeight={180}
					/>
				</PlayerInternals.TimelineSequenceObserverContext.Provider>
				{layers.length === 2 ? (
					<StudioServerConnectionCtx.Provider value={noServer}>
						<Internals.SequenceManagerProvider>
							<Internals.SequenceRegistryContext.Provider value={registry}>
								<SequencePropsSubscriptionProvider>
									<SettingsProvider>
										<KeybindingContextProvider>
											<TimelineSelectionProvider>
												{renderInspector(layers)}
											</TimelineSelectionProvider>
										</KeybindingContextProvider>
									</SettingsProvider>
								</SequencePropsSubscriptionProvider>
							</Internals.SequenceRegistryContext.Provider>
						</Internals.SequenceManagerProvider>
					</StudioServerConnectionCtx.Provider>
				) : null}
			</>
		);
	};

	render(<Harness />);
};

const getShownRows = () =>
	screen
		.getAllByRole('group')
		.slice(0, 4)
		.map((group) => group.getAttribute('aria-label'));

test('read-only Studio shows the runtime values of several selected layers instead of loading forever', async () => {
	renderReadOnlyInspector((layers) => (
		<MultiSequenceInspector
			selections={layers.map((layer) => ({
				type: 'sequence',
				nodePathInfo: layer.nodePathInfo!,
			}))}
			readOnlyStudio
		/>
	));

	await waitFor(() => {
		expect(screen.getByText('2 sequences selected')).toBeTruthy();
	});
	expect(getShownRows()).toEqual(['Volume', 'Mixed', 'Amount', '3.0']);
	expect(screen.queryByText('Loading…')).toBeNull();
	expect(
		screen.getByText(
			(_, element) =>
				element?.textContent ===
				'This Studio is read-only. To edit, run remotion studio.',
		),
	).toBeTruthy();
	expect(screen.getByText('remotion studio').tagName).toBe('CODE');
});

test('read-only Studio shows the runtime values of one selected layer', async () => {
	renderReadOnlyInspector((layers) => {
		const full = layers.find((layer) => layer.sequence.displayName === 'Full')!;
		return (
			<InspectorSequenceSection
				sequence={
					full.sequence as React.ComponentProps<
						typeof InspectorSequenceSection
					>['sequence']
				}
				readOnlyStudio
				validatedLocation={{source: 'src/Layers.tsx', line: 1, column: 0}}
				nodePathInfo={full.nodePathInfo!}
				keyframeDisplayOffset={full.keyframeDisplayOffset}
				keyframePlaybackRate={full.keyframePlaybackRate}
				sequenceFrameOffset={full.sequenceFrameOffset}
				renderTransformControls={() => null}
			/>
		);
	});

	await waitFor(() => {
		expect(screen.getByText('Controls')).toBeTruthy();
	});
	expect(getShownRows()).toEqual(['Volume', '0.50', 'Amount', '3.0']);
});

test('read-only Studio shows the runtime values in the expanded timeline rows of a layer', async () => {
	const ExpandedRows: React.FC<{readonly layer: EditorLayer}> = ({layer}) => {
		const {tree, getIsExpanded, toggleTrack} = useTimelineExpandedTree({
			sequence: layer.sequence,
			nodePathInfo: layer.nodePathInfo!,
			includeTextContent: false,
			includeSourceControls: false,
			includeInspectorOnlyFields: false,
		});

		return tree.map((node) => (
			<TimelineExpandedRow
				key={node.label}
				node={node}
				depth={0}
				nestedDepth={0}
				getIsExpanded={getIsExpanded}
				toggleTrack={toggleTrack}
				validatedLocation={{source: 'src/Layers.tsx', line: 1, column: 0}}
				nodePath={layer.nodePathInfo!.sequenceSubscriptionKey}
				schema={layer.sequence.controls!.schema}
				keyframeDisplayOffset={layer.keyframeDisplayOffset}
				keyframePlaybackRate={layer.keyframePlaybackRate}
				keyframeControlsMode="timeline"
				beforeDropTargetRef={null}
			>
				{null}
			</TimelineExpandedRow>
		));
	};

	renderReadOnlyInspector((layers) => (
		<ExpandedRows
			layer={layers.find((layer) => layer.sequence.displayName === 'Full')!}
		/>
	));

	await waitFor(() => {
		expect(getShownRows()).toEqual(['Volume', '0.50', 'Amount', '3.0']);
	});
});
