import type {
	CompositionRename,
	SymbolicatedStackFrame,
} from '@remotion/studio-shared';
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
import {ActivePanelContext, EditorPanelsContext} from '../state/editor-panels';
import {SetTimelineInOutContext} from '../state/in-out';
import {MovePreviewSizeContext} from '../state/preview-size';
import {TimelineZoomImperativeContext} from '../state/timeline-zoom';
import {moveRecordKey} from './move-record-key';
import {slugifyName} from './slugify-name';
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

	const {dispatch} = useContext(EditorPanelsContext);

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
			if (nextCompositionId === currentId) {
				return {success: true as const, nodePathMutation: null};
			}

			const rename: CompositionRename = {
				type: 'rename-composition',
				from: currentId,
				to: nextCompositionId,
			};
			dispatch(rename);
			try {
				const result = await renameCompositionApi(
					{
						idToRename: currentId,
						newId: nextCompositionId,
						symbolicatedStack,
						undoRedoNavigation: {
							undoRoute: {
								type: 'rename-composition',
								from: nextCompositionId,
								to: currentId,
							},
							redoRoute: rename,
						},
					},
					signal,
				);

				if (!result.success) dispatch({type: 'cancel-rename', rename});
				return result;
			} catch (error) {
				dispatch({type: 'cancel-rename', rename});
				throw error;
			}
		},
		[currentId, dispatch],
	);

	return {
		compositionId,
		getValidationMessage,
		renameComposition,
		valid,
		validationMessage,
	};
};

export const useApplyCompositionRename = () => {
	const active = useContext(ActivePanelContext);
	const movePreviewSize = useContext(MovePreviewSizeContext);
	const {moveZoom} = useContext(TimelineZoomImperativeContext);
	const {setInAndOutFrames} = useContext(SetTimelineInOutContext);
	const setFrameWithoutSeek = Internals.useTimelineSetFrameWithoutSeek();
	const guideStateRef = useContext(EditorShowGuidesRefContext);

	return useCallback(
		({from, to}: CompositionRename) => {
			moveZoom(from, to);
			setInAndOutFrames((prev) => moveRecordKey(prev, from, to));
			setFrameWithoutSeek((prev) => {
				const next = moveRecordKey(prev, from, to);
				if (active) Internals.persistCurrentFrame(next);
				return next;
			});
			if (!active) return;
			movePreviewSize({
				from: {type: 'composition', compositionId: from},
				to: {type: 'composition', compositionId: to},
			});
			const renameInGuides = (guides: Guide[]) =>
				guides.map((guide) =>
					guide.compositionId === from ? {...guide, compositionId: to} : guide,
				);
			guideStateRef?.current.setGuidesList(renameInGuides);
			persistGuidesList(renameInGuides(loadGuidesList()));
			renameCompositionInCollapsedLayerChildren(from, to);
		},
		[
			active,
			guideStateRef,
			movePreviewSize,
			moveZoom,
			setFrameWithoutSeek,
			setInAndOutFrames,
		],
	);
};
