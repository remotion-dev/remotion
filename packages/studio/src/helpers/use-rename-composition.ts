import type {SymbolicatedStackFrame} from '@remotion/studio-shared';
import {useCallback, useContext, useMemo} from 'react';
import type {_InternalTypes} from 'remotion';
import {Internals} from 'remotion';
import {renameComposition as renameCompositionApi} from '../components/RenderQueue/actions';
import {renameCompositionInCollapsedLayerChildren} from '../components/Timeline/TimelineLayerChildren';
import type {Guide} from '../state/editor-guides';
import {
	EditorShowGuidesRefContext,
	loadGuidesList,
	persistGuidesList,
} from '../state/editor-guides';
import {SetTimelineInOutContext} from '../state/in-out';
import {MovePreviewSizeContext} from '../state/preview-size';
import {TimelineZoomImperativeContext} from '../state/timeline-zoom';
import {moveRecordKey} from './move-record-key';
import {slugifyName} from './slugify-name';
import {getRoute, pushUrl} from './url-state';
import {validateCompositionName} from './validate-new-comp-data';

export const useRenameComposition = ({
	compositions,
	currentId,
	newId,
}: {
	compositions: _InternalTypes['AnyComposition'][];
	currentId: string;
	newId: string;
}) => {
	const getValidationMessage = useCallback(
		(value: string) => {
			const slug = slugifyName(value);
			if (slug === currentId) {
				return null;
			}

			return slug
				? validateCompositionName(slug, compositions)
				: 'Enter an ID containing letters or numbers.';
		},
		[compositions, currentId],
	);

	const compositionId = slugifyName(newId);
	const validationMessage = useMemo(() => {
		return getValidationMessage(newId);
	}, [getValidationMessage, newId]);

	const valid = validationMessage === null && currentId !== compositionId;

	const movePreviewSize = useContext(MovePreviewSizeContext);
	const {moveZoom} = useContext(TimelineZoomImperativeContext);
	const {setInAndOutFrames} = useContext(SetTimelineInOutContext);
	const setFrameWithoutSeek = Internals.useTimelineSetFrameWithoutSeek();
	const guideStateRef = useContext(EditorShowGuidesRefContext);

	const renameComposition = useCallback(
		async ({
			newCompositionId,
			signal,
			symbolicatedStack,
		}: {
			newCompositionId: string;
			signal: AbortSignal;
			symbolicatedStack: SymbolicatedStackFrame | null;
		}) => {
			const nextCompositionId = slugifyName(newCompositionId);
			const result = await renameCompositionApi(
				{
					idToRename: currentId,
					newId: nextCompositionId,
					symbolicatedStack,
					undoRedoNavigation: {
						undoRoute: getRoute(),
						redoRoute: `/${nextCompositionId}`,
					},
				},
				signal,
			);

			if (result.success) {
				// The renamed composition keeps what Studio remembers about it.
				movePreviewSize({
					from: {type: 'composition', compositionId: currentId},
					to: {type: 'composition', compositionId: nextCompositionId},
				});
				moveZoom(currentId, nextCompositionId);
				setInAndOutFrames((prev) =>
					moveRecordKey(prev, currentId, nextCompositionId),
				);
				setFrameWithoutSeek((prev) => {
					const next = moveRecordKey(prev, currentId, nextCompositionId);
					Internals.persistCurrentFrame(next);
					return next;
				});
				const renameInGuides = (guides: Guide[]) =>
					guides.map((guide) =>
						guide.compositionId === currentId
							? {...guide, compositionId: nextCompositionId}
							: guide,
					);
				guideStateRef?.current.setGuidesList(renameInGuides);
				persistGuidesList(renameInGuides(loadGuidesList()));
				renameCompositionInCollapsedLayerChildren(currentId, nextCompositionId);
				pushUrl(`/${nextCompositionId}`);
			}

			return result;
		},
		[
			currentId,
			guideStateRef,
			movePreviewSize,
			moveZoom,
			setFrameWithoutSeek,
			setInAndOutFrames,
		],
	);

	return {
		compositionId,
		getValidationMessage,
		renameComposition,
		valid,
		validationMessage,
	};
};
