import {afterEach, expect, test} from 'bun:test';
import {act, cleanup, render} from '@testing-library/react';
import type {ContextType} from 'react';
import {useEffect} from 'react';
import {Internals, type SequenceNodePath} from 'remotion';
import {ExpandedTracksSetterContext} from '../components/ExpandedTracksProvider';
import {
	TimelineSelectionProvider,
	useCurrentTimelineSelectionStateAsRef,
	useTimelineSelection,
	type TimelineSelection,
} from '../components/Timeline/TimelineSelection';
import {useDeleteTimelineItems} from '../components/Timeline/use-delete-timeline-items';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {takePendingSequenceNodePathMutations} from '../helpers/sequence-node-path-mutations';
import {waitForSourceMutationQueue} from '../helpers/source-mutation-queue';
import {KeybindingContextProvider} from '../state/keybindings';

const deletedLayerNodes: {
	absolutePath: string;
	nodePath: SequenceNodePath;
}[] = [
	{absolutePath: '/project/src/Comp.tsx', nodePath: ['body', 0]},
	{absolutePath: '/project/src/Comp.tsx', nodePath: ['body', 1]},
];

afterEach(async () => {
	cleanup();
	await waitForSourceMutationQueue();
	takePendingSequenceNodePathMutations();
	Internals.OptimisticSequenceDeletion.set(
		deletedLayerNodes,
		Number.MAX_SAFE_INTEGER,
		false,
	);
});

const makeLayerSelection = (nodePath: SequenceNodePath): TimelineSelection => ({
	type: 'sequence',
	nodePathInfo: {
		sequenceSubscriptionKey: {
			absolutePath: '/project/src/Comp.tsx',
			nodePath,
			sequenceKeys: ['from', 'durationInFrames'],
			effectKeys: [],
			videoConfigValues: null,
		},
		auxiliaryKeys: [],
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: true,
	},
});

const layerA = makeLayerSelection(['body', 0]);
const layerB = makeLayerSelection(['body', 1]);

const studioServerConnectionContext = {
	previewServerState: {type: 'connected', clientId: 'client'},
	configFileChangeRevision: 0,
	subscribeToEvent: () => () => undefined,
} as never;

const expandedTracksSetter = {
	expandParentTracks: () => undefined,
	toggleTrack: () => undefined,
	migrateExpandedTracksForSubscriptionKey: () => undefined,
} as never;

const visualModeSetters = {
	setDragOverrides: () => undefined,
	updateDragOverrides: () => undefined,
	updateDragOverridesBatch: () => undefined,
	remapDragOverrideFields: () => undefined,
	clearDragOverrides: () => undefined,
	setEffectDragOverrides: () => undefined,
	updateEffectDragOverridesBatch: () => undefined,
	remapEffectDragOverrideFields: () => undefined,
	clearEffectDragOverrides: () => undefined,
	setPropStatuses: () => undefined,
	setPropStatusesBatch: () => undefined,
	remapPropStatuses: () => undefined,
} as unknown as ContextType<typeof Internals.VisualModeSettersContext>;

const deleteNodesSuccessResponse = {
	success: true,
	data: {
		success: true,
		nodePathMutation: {
			mutationId: 'delete-layer',
			timelineSelection: null,
			files: [],
		},
	},
};

type HarnessApi = {
	readonly deleteSelected: () => void;
	readonly select: (item: TimelineSelection) => void;
	readonly getSelectedItems: () => readonly TimelineSelection[];
};

const Harness = ({apiRef}: {readonly apiRef: {current: HarnessApi | null}}) => {
	const deleteTimelineItems = useDeleteTimelineItems();
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const {selectItems} = useTimelineSelection();

	useEffect(() => {
		apiRef.current = {
			deleteSelected: () => deleteTimelineItems(null),
			select: (item) => selectItems([item]),
			getSelectedItems: () => currentSelection.current.selectedItems,
		};
	}, [apiRef, currentSelection, deleteTimelineItems, selectItems]);

	return null;
};

const renderHarness = () => {
	const apiRef: {current: HarnessApi | null} = {current: null};
	render(
		<StudioServerConnectionCtx.Provider value={studioServerConnectionContext}>
			<ExpandedTracksSetterContext.Provider value={expandedTracksSetter}>
				<Internals.VisualModeSettersContext.Provider value={visualModeSetters}>
					<KeybindingContextProvider>
						<TimelineSelectionProvider>
							<Harness apiRef={apiRef} />
						</TimelineSelectionProvider>
					</KeybindingContextProvider>
				</Internals.VisualModeSettersContext.Provider>
			</ExpandedTracksSetterContext.Provider>
		</StudioServerConnectionCtx.Provider>,
	);

	if (apiRef.current === null) {
		throw new Error('Expected deletion harness to mount');
	}

	return apiRef;
};

const withDelayedDeleteNodes = async (
	run: (finishDeletion: () => Promise<void>) => Promise<void>,
) => {
	const previousFetch = globalThis.fetch;
	let resolveFetch: ((value: Response) => void) | null = null;
	let notifyFetchStarted: (() => void) | null = null;
	const fetchStarted = new Promise<void>((resolve) => {
		notifyFetchStarted = resolve;
	});

	globalThis.fetch = (() => {
		notifyFetchStarted?.();
		return new Promise<Response>((resolve) => {
			resolveFetch = resolve;
		});
	}) as unknown as typeof fetch;

	try {
		await run(async () => {
			await fetchStarted;
			if (resolveFetch === null) {
				throw new Error('Expected delete-nodes request to start');
			}

			await act(() => {
				resolveFetch?.({
					json: () => Promise.resolve(deleteNodesSuccessResponse),
				} as Response);
			});
		});
	} finally {
		globalThis.fetch = previousFetch;
	}
};

test('keeps a newly selected layer after an in-flight deletion finishes', async () => {
	const apiRef = renderHarness();

	await withDelayedDeleteNodes(async (finishDeletion) => {
		act(() => {
			apiRef.current?.select(layerA);
		});
		expect(apiRef.current?.getSelectedItems()).toEqual([layerA]);

		act(() => {
			apiRef.current?.deleteSelected();
		});

		act(() => {
			apiRef.current?.select(layerB);
		});
		expect(apiRef.current?.getSelectedItems()).toEqual([layerB]);

		await finishDeletion();

		expect(apiRef.current?.getSelectedItems()).toEqual([layerB]);
	});
});

test('clears selection after deleting the selected layer', async () => {
	const apiRef = renderHarness();

	await withDelayedDeleteNodes(async (finishDeletion) => {
		act(() => {
			apiRef.current?.select(layerA);
		});
		expect(apiRef.current?.getSelectedItems()).toEqual([layerA]);

		act(() => {
			apiRef.current?.deleteSelected();
		});
		expect(apiRef.current?.getSelectedItems()).toEqual([layerA]);

		await finishDeletion();

		expect(apiRef.current?.getSelectedItems()).toEqual([]);
	});
});
