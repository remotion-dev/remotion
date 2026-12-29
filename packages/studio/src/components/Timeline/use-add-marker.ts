import type {InsertCompositionElementRequest} from '@remotion/studio-shared';
import {useCallback, useContext, useMemo} from 'react';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {targetInsertedElement} from '../../helpers/inserted-element-selection';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {useIsStill} from '../../helpers/is-current-selected-still';
import {
	loadCompositionComponentInfo,
	useCachedCompositionComponentInfo,
} from '../../helpers/open-in-editor';
import {EditorPanelContext} from '../../state/editor-panels';
import {callApi} from '../call-api';
import {showNotification} from '../Notifications/NotificationCenter';
import {
	acknowledgeDrawnMarker,
	addPendingMarker,
	removePendingMarker,
	type PendingMarker,
} from './pending-markers';
import {getOriginalLocationFromStack} from './TimelineStack/get-stack';
import {useResolvedStack} from './use-resolved-stack';

export const useAddMarker = () => {
	const {compositions, canvasContent} = useContext(
		Internals.CompositionManager,
	);
	const tabId = useContext(EditorPanelContext)?.selected?.tabId ?? null;
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const isStill = useIsStill();
	const browserStudioOperations = getBrowserStudioOperations();
	const compositionId =
		canvasContent?.type === 'composition' ? canvasContent.compositionId : null;
	const composition = useMemo(
		() => compositions.find((c) => c.id === compositionId) ?? null,
		[compositions, compositionId],
	);
	const resolvedLocation = useResolvedStack(composition?.stack ?? null);
	const knownCompositionFile =
		resolvedLocation?.source ??
		(compositionId && browserStudioOperations
			? browserStudioOperations.getCompositionFile(compositionId)
			: null);
	const componentInfo = useCachedCompositionComponentInfo({
		compositionFile: knownCompositionFile,
		compositionId,
	});

	const canShowAddMarker =
		compositionId !== null &&
		!isStill &&
		(browserStudioOperations !== null || isStudioInteractivityEnabled());
	const canEditSource =
		browserStudioOperations !== null || previewServerState.type === 'connected';
	const canAddMarker =
		canShowAddMarker &&
		canEditSource &&
		componentInfo?.canAddSequence !== false;

	const addMarker = useCallback(
		async ({
			from,
			durationInFrames,
			name,
			children,
			color,
			rulerPreviewId,
		}: {
			readonly from: number;
			readonly durationInFrames: number;
			readonly name: string | null;
			readonly children: string | null;
			readonly color: string | null;
			readonly rulerPreviewId: number | null;
		}): Promise<{success: true} | {success: false; reason: string}> => {
			let pending: PendingMarker | null = null;
			try {
				if (compositionId === null) {
					throw new Error('Select a composition before adding a marker.');
				}

				if (isStill) {
					throw new Error('A still has no timeline to place markers on.');
				}

				if (!canShowAddMarker || !canEditSource) {
					throw new Error('Studio source editing is unavailable.');
				}

				pending = {
					tabId,
					markerId: String(Math.random()),
					rulerPreviewId,
					compositionId,
					from,
					durationInFrames,
					name,
					children,
					color,
					existingMarkerIds: new Set(
						sequencesRef.current.flatMap((sequence) =>
							sequence.marker ? [sequence.id] : [],
						),
					),
				};
				addPendingMarker(pending);

				const compositionFile =
					knownCompositionFile ??
					(composition?.stack
						? (await getOriginalLocationFromStack(composition.stack))?.source
						: null);
				if (!compositionFile) {
					throw new Error(
						'Could not find the source file for this composition.',
					);
				}

				const info = await loadCompositionComponentInfo({
					compositionFile,
					compositionId,
				});
				if (!info.canAddSequence) {
					throw new Error(
						'This composition does not support adding elements in Studio. Edit its source code instead.',
					);
				}

				const request: InsertCompositionElementRequest = {
					track: null,
					compositionFile,
					compositionId,
					from,
					element: {
						type: 'marker',
						durationInFrames,
						name,
						children,
						color,
						position: null,
					},
				};
				const result = await targetInsertedElement(
					browserStudioOperations
						? browserStudioOperations.insertCompositionElement(request)
						: callApi('/api/insert-composition-element', request),
					tabId,
				);
				if (!result.success) {
					throw new Error(result.reason);
				}

				if (rulerPreviewId !== null) {
					acknowledgeDrawnMarker(pending, result.insertedNodePath);
				}

				return {success: true};
			} catch (err) {
				if (pending !== null) {
					removePendingMarker(pending);
				}

				const reason = `Could not add marker: ${(err as Error).message}`;
				showNotification(reason, 4000);
				return {success: false, reason};
			}
		},
		[
			browserStudioOperations,
			canEditSource,
			canShowAddMarker,
			composition,
			compositionId,
			isStill,
			knownCompositionFile,
			sequencesRef,
			tabId,
		],
	);

	return {canShowAddMarker, canAddMarker, addMarker};
};
