import {afterEach, expect, test} from 'bun:test';
import {act, cleanup, fireEvent, render} from '@testing-library/react';
import React, {useMemo} from 'react';
import {
	Internals,
	type CanUpdateSequencePropsResponse,
	type InteractivitySchema,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import {ExpandedTracksProvider} from '../components/ExpandedTracksProvider';
import {CompositionMarkersSection} from '../components/InspectorPanel/CompositionMarkersSection';
import {SettingsProvider} from '../components/SettingsContext';
import {
	TimelineSelectionProvider,
	useTimelineSelection,
} from '../components/Timeline/TimelineSelection';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {ActivePanelContext} from '../state/editor-panels';
import {KeybindingContextProvider} from '../state/keybindings';

const originalIsReadOnlyStudio = window.remotion_isReadOnlyStudio;

afterEach(() => {
	cleanup();
	window.remotion_isReadOnlyStudio = originalIsReadOnlyStudio;
});

const ABSOLUTE_PATH = '/project/src/Composition.tsx';

const markerSchema: InteractivitySchema = {
	from: {
		type: 'number',
		default: 0,
		description: 'From',
		hiddenFromList: false,
	},
	durationInFrames: {
		type: 'number',
		default: 1,
		description: 'Duration in frames',
		hiddenFromList: false,
	},
	children: {type: 'string', default: '', description: 'Text'},
	color: {type: 'color', default: '#0b84f3', description: 'Color'},
};

type TestMarkerSpec = {
	readonly id: string;
	readonly overrideId: string;
	readonly from: number;
	readonly children: string | null;
	readonly nodePath: number[];
	readonly commentStatus?: 'static' | 'dynamic';
};

const makeNodePathKey = (nodePath: number[]): SequencePropsSubscriptionKey => ({
	absolutePath: ABSOLUTE_PATH,
	nodePath,
	sequenceKeys: ['from', 'durationInFrames', 'children', 'color'],
	effectKeys: [],
	videoConfigValues: null,
});

const makeMarkerSequence = (spec: TestMarkerSpec): TSequence => ({
	type: 'sequence',
	marker: {
		color: '#0b84f3',
		durationInFrames: 1,
		children: spec.children,
	},
	id: spec.id,
	from: spec.from,
	duration: 1,
	sequencePlaybackRate: 1,
	playbackRateCurve: null,
	trimBefore: null,
	displayName: '',
	documentationLink: null,
	parent: null,
	showInTimeline: false,
	timelineOrder: null,
	loopDisplay: undefined,
	getStack: () => null,
	premountDisplay: null,
	postmountDisplay: null,
	controls: {
		schema: markerSchema,
		runtimeValues: {
			getSnapshot: () => ({
				from: spec.from,
				durationInFrames: 1,
				children: spec.children ?? undefined,
				color: '#0b84f3',
			}),
			subscribe: () => () => undefined,
		},
		overrideId: spec.overrideId,
		supportsEffects: false,
		componentIdentity: 'dev.remotion.remotion.Marker',
		componentName: '<Marker>',
		videoConfigValues: null,
	},
	refForOutline: null,
	effects: [],
	effectRuntimeValues: null,
	isInsideSeries: false,
	frozenFrame: null,
});

const makePropStatus = (
	children: string | null,
	status: 'static' | 'dynamic' = 'static',
): CanUpdateSequencePropsResponse => ({
	canUpdate: true,
	sourceLocation: {line: 1, column: 0},
	effects: [],
	effectsSource: 'editable',
	durationDependentKeyframes: null,
	props: {
		children:
			status === 'static'
				? {
						status: 'static',
						codeValue: children ?? '',
						keyframeDisplayOffsetAdjustment: null,
					}
				: {status: 'computed'},
	},
});

const connectedServer: React.ContextType<typeof StudioServerConnectionCtx> = {
	previewServerState: {type: 'connected', clientId: 'test-client'},
	configFileChangeRevision: 0,
	restartRequired: false,
	subscribeToEvent: () => () => undefined,
};

const Harness: React.FC<{
	readonly specs: readonly TestMarkerSpec[];
	readonly onSelectionRef?: (
		value: ReturnType<typeof useTimelineSelection>,
	) => void;
	readonly onClearDragOverrides?: (
		nodePath: SequencePropsSubscriptionKey,
	) => void;
}> = ({specs, onSelectionRef, onClearDragOverrides}) => {
	const sequences = useMemo(() => specs.map(makeMarkerSequence), [specs]);
	const registry = useMemo(
		() => ({
			getSnapshot: () => sequences,
			subscribe: () => () => undefined,
			setSnapshot: () => undefined,
		}),
		[sequences],
	);
	const overrideIdToNodePathMappings = useMemo(
		() =>
			Object.fromEntries(
				specs.map((spec) => [spec.overrideId, makeNodePathKey(spec.nodePath)]),
			),
		[specs],
	);
	const [propStatuses, setPropStatusesState] = React.useState<
		Record<string, CanUpdateSequencePropsResponse>
	>(() =>
		Object.fromEntries(
			specs.map((spec) => [
				Internals.makeSequencePropsSubscriptionKey(
					makeNodePathKey(spec.nodePath),
				),
				makePropStatus(spec.children, spec.commentStatus ?? 'static'),
			]),
		),
	);
	const propStatusesRef = React.useRef(propStatuses);
	propStatusesRef.current = propStatuses;
	const onClearDragOverridesRef = React.useRef(onClearDragOverrides);
	onClearDragOverridesRef.current = onClearDragOverrides;
	const visualModeSetters = useMemo(
		() =>
			({
				setPropStatuses: (
					nodePath: SequencePropsSubscriptionKey,
					update: (
						prev: CanUpdateSequencePropsResponse,
					) => CanUpdateSequencePropsResponse,
				) => {
					const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
					setPropStatusesState((prev) => ({
						...prev,
						[key]: update(prev[key]),
					}));
				},
				setDragOverrides: () => undefined,
				updateDragOverrides: () => undefined,
				updateDragOverridesBatch: () => undefined,
				remapDragOverrideFields: () => undefined,
				clearDragOverrides: (nodePath: SequencePropsSubscriptionKey) => {
					onClearDragOverridesRef.current?.(nodePath);
				},
				setEffectDragOverrides: () => undefined,
				updateEffectDragOverridesBatch: () => undefined,
				remapEffectDragOverrideFields: () => undefined,
				clearEffectDragOverrides: () => undefined,
				setPropStatusesBatch: () => undefined,
				remapPropStatuses: () => undefined,
			}) as never,
		[],
	);

	const composition = useMemo(
		() => ({
			id: 'Main',
			durationInFrames: 120,
			fps: 30,
			width: 1280,
			height: 720,
			defaultProps: {},
			props: {},
			defaultCodec: null,
			defaultOutName: null,
			defaultVideoImageFormat: null,
			defaultPixelFormat: null,
			defaultProResProfile: null,
			schema: null,
			calculateMetadata: null,
			component: {current: () => null},
			nonce: 0,
			folderName: null,
			parentFolderName: null,
			stack: null,
		}),
		[],
	);

	const compositionManager = useMemo(
		() =>
			({
				compositions: [composition],
				canvasContent: {type: 'composition', compositionId: 'Main'},
				folders: [],
				currentCompositionMetadata: null,
				currentAssetMetadata: null,
			}) as never,
		[composition],
	);

	const overrideIdToNodePathGetters = useMemo(
		() => ({overrideIdToNodePathMappings}),
		[overrideIdToNodePathMappings],
	);
	const propStatusesContextValue = useMemo(
		() => ({propStatuses}),
		[propStatuses],
	);

	const CaptureSelection = () => {
		const sel = useTimelineSelection();
		onSelectionRef?.(sel);
		return null;
	};

	return (
		<StudioServerConnectionCtx.Provider value={connectedServer}>
			<Internals.CompositionManager.Provider value={compositionManager}>
				<Internals.VideoProvider>
					<Internals.SequenceManagerProvider>
						<Internals.SequenceRegistryContext.Provider value={registry}>
							<Internals.OverrideIdsToNodePathsGettersContext.Provider
								value={overrideIdToNodePathGetters}
							>
								<Internals.VisualModePropStatusesContext.Provider
									value={propStatusesContextValue}
								>
									<Internals.VisualModePropStatusesRefContext.Provider
										value={propStatusesRef}
									>
										<Internals.VisualModeSettersContext.Provider
											value={visualModeSetters}
										>
											<SettingsProvider>
												<KeybindingContextProvider>
													<ExpandedTracksProvider>
														<ActivePanelContext.Provider value>
															<TimelineSelectionProvider>
																<CaptureSelection />
																<CompositionMarkersSection />
															</TimelineSelectionProvider>
														</ActivePanelContext.Provider>
													</ExpandedTracksProvider>
												</KeybindingContextProvider>
											</SettingsProvider>
										</Internals.VisualModeSettersContext.Provider>
									</Internals.VisualModePropStatusesRefContext.Provider>
								</Internals.VisualModePropStatusesContext.Provider>
							</Internals.OverrideIdsToNodePathsGettersContext.Provider>
						</Internals.SequenceRegistryContext.Provider>
					</Internals.SequenceManagerProvider>
				</Internals.VideoProvider>
			</Internals.CompositionManager.Provider>
		</StudioServerConnectionCtx.Provider>
	);
};

const startEditingComment = (text: string): HTMLTextAreaElement => {
	const label = Array.from(document.querySelectorAll('span')).find(
		(el) => el.textContent === text && el.children.length === 0,
	);
	if (!label) {
		throw new Error(`Could not find marker label "${text}"`);
	}

	fireEvent.click(label);
	const textarea = document.querySelector('textarea');
	if (!textarea) {
		throw new Error('Expected comment textarea to mount');
	}

	return textarea;
};

const getSelectedMarkerNodePath = (
	selection: ReturnType<typeof useTimelineSelection> | null,
) =>
	selection?.selectedItems[0]?.type === 'marker-prop'
		? selection.selectedItems[0].nodePathInfo.sequenceSubscriptionKey.nodePath
		: null;

test('keeps focus, draft text, and caret when an external edit removes an earlier marker (#15095)', () => {
	window.remotion_isReadOnlyStudio = false;
	const selectionRef: {
		current: ReturnType<typeof useTimelineSelection> | null;
	} = {current: null};
	const rendered = render(
		<Harness
			specs={[
				{
					id: 's1',
					overrideId: 'ov1',
					from: 10,
					children: 'First',
					nodePath: [0, 0],
				},
				{
					id: 's2',
					overrideId: 'ov2',
					from: 30,
					children: 'Second',
					nodePath: [0, 1],
				},
			]}
			onSelectionRef={(sel) => {
				selectionRef.current = sel;
			}}
		/>,
	);

	const textarea = startEditingComment('Second');
	expect(document.activeElement).toBe(textarea);

	fireEvent.change(textarea, {target: {value: 'Second in progress'}});
	textarea.setSelectionRange(6, 6);

	// Agent removes the first <Marker> from JSX and saves: React reuses s1/ov1
	// for the second marker at [0, 0] and unmounts s2/ov2.
	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's1',
						overrideId: 'ov1',
						from: 30,
						children: 'Second',
						nodePath: [0, 0],
					},
				]}
				onSelectionRef={(sel) => {
					selectionRef.current = sel;
				}}
			/>,
		);
	});

	const after = document.querySelector('textarea');
	expect(after).not.toBeNull();
	expect(document.activeElement).toBe(after);
	expect(after?.value).toBe('Second in progress');
	expect(after?.selectionStart).toBe(6);
	expect(after?.selectionEnd).toBe(6);
	expect(getSelectedMarkerNodePath(selectionRef.current)).toEqual([0, 0]);
});

test('keeps focus on middle marker instead of jumping to third marker when first is removed (#15095)', () => {
	window.remotion_isReadOnlyStudio = false;
	const selectionRef: {
		current: ReturnType<typeof useTimelineSelection> | null;
	} = {current: null};
	const rendered = render(
		<Harness
			specs={[
				{
					id: 's1',
					overrideId: 'ov1',
					from: 10,
					children: 'First',
					nodePath: [0, 0],
				},
				{
					id: 's2',
					overrideId: 'ov2',
					from: 30,
					children: 'Second',
					nodePath: [0, 1],
				},
				{
					id: 's3',
					overrideId: 'ov3',
					from: 50,
					children: 'Third',
					nodePath: [0, 2],
				},
			]}
			onSelectionRef={(sel) => {
				selectionRef.current = sel;
			}}
		/>,
	);

	const textarea = startEditingComment('Second');
	fireEvent.change(textarea, {target: {value: 'Second draft'}});
	textarea.setSelectionRange(9, 9);

	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's1',
						overrideId: 'ov1',
						from: 30,
						children: 'Second',
						nodePath: [0, 0],
					},
					{
						id: 's2',
						overrideId: 'ov2',
						from: 50,
						children: 'Third',
						nodePath: [0, 1],
					},
				]}
				onSelectionRef={(sel) => {
					selectionRef.current = sel;
				}}
			/>,
		);
	});

	const after = document.querySelector('textarea');
	expect(after).not.toBeNull();
	expect(document.activeElement).toBe(after);
	expect(after?.value).toBe('Second draft');
	expect(after?.selectionStart).toBe(9);
	expect(after?.selectionEnd).toBe(9);
	expect(getSelectedMarkerNodePath(selectionRef.current)).toEqual([0, 0]);
});

test('keeps focus when deleted earlier marker had non-static children (#15095)', () => {
	window.remotion_isReadOnlyStudio = false;
	const rendered = render(
		<Harness
			specs={[
				{
					id: 's1',
					overrideId: 'ov1',
					from: 10,
					children: 'Dynamic',
					nodePath: [0, 0],
					commentStatus: 'dynamic',
				},
				{
					id: 's2',
					overrideId: 'ov2',
					from: 30,
					children: 'Second',
					nodePath: [0, 1],
					commentStatus: 'static',
				},
			]}
		/>,
	);

	const textarea = startEditingComment('Second');
	fireEvent.change(textarea, {target: {value: 'Still typing'}});
	textarea.setSelectionRange(5, 5);

	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's1',
						overrideId: 'ov1',
						from: 30,
						children: 'Second',
						nodePath: [0, 0],
						commentStatus: 'dynamic',
					},
				]}
			/>,
		);
	});

	const after = document.querySelector('textarea');
	expect(after).not.toBeNull();
	expect(document.activeElement).toBe(after);
	expect(after?.value).toBe('Still typing');
	expect(after?.selectionStart).toBe(5);
	expect(after?.selectionEnd).toBe(5);
});

test('closes editor instead of hijacking another marker when the edited marker itself is removed', () => {
	window.remotion_isReadOnlyStudio = false;
	const rendered = render(
		<Harness
			specs={[
				{
					id: 's1',
					overrideId: 'ov1',
					from: 10,
					children: 'First',
					nodePath: [0, 0],
				},
				{
					id: 's2',
					overrideId: 'ov2',
					from: 30,
					children: 'Second',
					nodePath: [0, 1],
				},
			]}
		/>,
	);

	startEditingComment('Second');

	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's1',
						overrideId: 'ov1',
						from: 10,
						children: 'First',
						nodePath: [0, 0],
					},
				]}
			/>,
		);
	});

	expect(document.querySelector('textarea')).toBeNull();
});

test('keeps focus, draft text, and caret when an external edit inserts a marker before the edited one (#15095)', () => {
	window.remotion_isReadOnlyStudio = false;
	const selectionRef: {
		current: ReturnType<typeof useTimelineSelection> | null;
	} = {current: null};
	const clearedPaths: number[][] = [];
	const rendered = render(
		<Harness
			specs={[
				{
					id: 's1',
					overrideId: 'ov1',
					from: 30,
					children: 'Existing',
					nodePath: [0, 0],
				},
			]}
			onSelectionRef={(sel) => {
				selectionRef.current = sel;
			}}
			onClearDragOverrides={(nodePath) => {
				clearedPaths.push(nodePath.nodePath as number[]);
			}}
		/>,
	);

	const textarea = startEditingComment('Existing');
	fireEvent.change(textarea, {target: {value: 'Existing draft'}});
	textarea.setSelectionRange(8, 8);

	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's1',
						overrideId: 'ov1',
						from: 10,
						children: 'Inserted',
						nodePath: [0, 0],
					},
					{
						id: 's2',
						overrideId: 'ov2',
						from: 30,
						children: 'Existing',
						nodePath: [0, 1],
					},
				]}
				onSelectionRef={(sel) => {
					selectionRef.current = sel;
				}}
				onClearDragOverrides={(nodePath) => {
					clearedPaths.push(nodePath.nodePath as number[]);
				}}
			/>,
		);
	});

	const after = document.querySelector('textarea');
	expect(after).not.toBeNull();
	expect(document.activeElement).toBe(after);
	expect(after?.value).toBe('Existing draft');
	expect(after?.selectionStart).toBe(8);
	expect(after?.selectionEnd).toBe(8);
	expect(clearedPaths).toEqual([[0, 0]]);
	expect(getSelectedMarkerNodePath(selectionRef.current)).toEqual([0, 1]);
});

test('keeps focus across consecutive external marker removals (#15095)', () => {
	window.remotion_isReadOnlyStudio = false;
	const selectionRef: {
		current: ReturnType<typeof useTimelineSelection> | null;
	} = {current: null};
	const rendered = render(
		<Harness
			specs={[
				{
					id: 's1',
					overrideId: 'ov1',
					from: 10,
					children: 'One',
					nodePath: [0, 0],
				},
				{
					id: 's2',
					overrideId: 'ov2',
					from: 20,
					children: 'Two',
					nodePath: [0, 1],
				},
				{
					id: 's3',
					overrideId: 'ov3',
					from: 30,
					children: 'Three',
					nodePath: [0, 2],
				},
			]}
			onSelectionRef={(sel) => {
				selectionRef.current = sel;
			}}
		/>,
	);

	const textarea = startEditingComment('Three');
	fireEvent.change(textarea, {target: {value: 'Three part 1'}});
	textarea.setSelectionRange(12, 12);

	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's1',
						overrideId: 'ov1',
						from: 20,
						children: 'Two',
						nodePath: [0, 0],
					},
					{
						id: 's2',
						overrideId: 'ov2',
						from: 30,
						children: 'Three',
						nodePath: [0, 1],
					},
				]}
				onSelectionRef={(sel) => {
					selectionRef.current = sel;
				}}
			/>,
		);
	});

	const mid = document.querySelector('textarea');
	expect(document.activeElement).toBe(mid);
	fireEvent.change(mid!, {target: {value: 'Three part 1 + 2'}});
	mid!.setSelectionRange(16, 16);

	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's1',
						overrideId: 'ov1',
						from: 30,
						children: 'Three',
						nodePath: [0, 0],
					},
				]}
				onSelectionRef={(sel) => {
					selectionRef.current = sel;
				}}
			/>,
		);
	});

	const after = document.querySelector('textarea');
	expect(after).not.toBeNull();
	expect(document.activeElement).toBe(after);
	expect(after?.value).toBe('Three part 1 + 2');
	expect(after?.selectionStart).toBe(16);
	expect(after?.selectionEnd).toBe(16);
	expect(getSelectedMarkerNodePath(selectionRef.current)).toEqual([0, 0]);
});

test('follows a keyed marker whose nodePath shifts during an external edit (#15095)', () => {
	window.remotion_isReadOnlyStudio = false;
	const selectionRef: {
		current: ReturnType<typeof useTimelineSelection> | null;
	} = {current: null};
	const rendered = render(
		<Harness
			specs={[
				{
					id: 's1',
					overrideId: 'ov1',
					from: 10,
					children: 'First',
					nodePath: [0, 0],
				},
				{
					id: 's2',
					overrideId: 'ov2',
					from: 30,
					children: 'Second',
					nodePath: [0, 1],
				},
			]}
			onSelectionRef={(sel) => {
				selectionRef.current = sel;
			}}
		/>,
	);

	const textarea = startEditingComment('Second');
	fireEvent.change(textarea, {target: {value: 'Keyed draft'}});
	textarea.setSelectionRange(5, 5);

	// Keyed <Marker key="second"> keeps its React instance id ('s2') while its
	// nodePath shifts from [0, 1] to [0, 0].
	act(() => {
		rendered.rerender(
			<Harness
				specs={[
					{
						id: 's2',
						overrideId: 'ov2',
						from: 30,
						children: 'Second',
						nodePath: [0, 0],
					},
				]}
				onSelectionRef={(sel) => {
					selectionRef.current = sel;
				}}
			/>,
		);
	});

	const after = document.querySelector('textarea');
	expect(after).not.toBeNull();
	expect(document.activeElement).toBe(after);
	expect(after?.value).toBe('Keyed draft');
	expect(after?.selectionStart).toBe(5);
	expect(after?.selectionEnd).toBe(5);
	expect(getSelectedMarkerNodePath(selectionRef.current)).toEqual([0, 0]);
});
