import {useCallback, useContext, useEffect, useRef} from 'react';
import {isGuidePointerUpAClick} from '../../helpers/editor-guide-selection';
import {startEscapeCancelableCapturedPointerSession} from '../../helpers/escape-cancelable-pointer-session';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {CanvasRefsContext} from '../../state/canvas-ref';
import {EditorShowGuidesContext, type Guide} from '../../state/editor-guides';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from '../ForceSpecificCursor';
import {useCommitGuide} from './use-commit-guide';

export const useGuideDrag = ({
	canvasPosition,
	scale,
	compositionId,
}: {
	canvasPosition: {left: number; top: number};
	scale: number;
	compositionId: string;
}) => {
	const {canvasRef} = useContext(CanvasRefsContext);

	const {setGuidesList, setDraggingGuideId, cancelGuidePreview} = useContext(
		EditorShowGuidesContext,
	);
	const commitGuide = useCommitGuide();
	const cancelSession = useRef<(() => void) | null>(null);
	useEffect(() => {
		return () => cancelSession.current?.();
	}, [compositionId]);

	return useCallback(
		(
			event: React.PointerEvent<HTMLElement>,
			guide: Guide,
			onSelect: (() => void) | null,
		) => {
			cancelSession.current?.();
			const pointerDownPosition = {
				guideId: guide.id,
				clientX: event.clientX,
				clientY: event.clientY,
			};
			const isNewGuide = onSelect === null;
			const vertical = guide.orientation === 'vertical';
			const startCoordinate = vertical ? event.clientX : event.clientY;
			const canvasOffset = vertical ? canvasPosition.left : canvasPosition.top;
			let lastPointer = event.nativeEvent;
			let dragged = false;
			let frame: number | null = null;

			const getGuideAtPointer = (pointer: PointerEvent): Guide | null => {
				const bounds = canvasRef.current?.getBoundingClientRect();
				if (
					!bounds ||
					pointer.clientX < bounds.left ||
					pointer.clientX > bounds.right ||
					pointer.clientY < bounds.top ||
					pointer.clientY > bounds.bottom
				) {
					return null;
				}

				const coordinate = vertical ? pointer.clientX : pointer.clientY;
				const canvasOrigin =
					(vertical ? bounds.left : bounds.top) + canvasOffset;
				const position = isNewGuide
					? Math.floor((coordinate - canvasOrigin) / scale)
					: guide.position + Math.round((coordinate - startCoordinate) / scale);
				return {...guide, show: true, position};
			};

			const isClick = (pointer: PointerEvent) =>
				isGuidePointerUpAClick({
					pointerDownPosition,
					guideId: guide.id,
					clientX: pointer.clientX,
					clientY: pointer.clientY,
				});

			if (isNewGuide) {
				setGuidesList((guides) => [...guides, guide]);
			}

			setDraggingGuideId(() => guide.id);
			forceSpecificCursor(vertical ? 'ew-resize' : 'ns-resize');
			cancelSession.current = startEscapeCancelableCapturedPointerSession({
				event: event.nativeEvent,
				captureTarget: event.currentTarget,
				onMove: (pointer) => {
					lastPointer = pointer;
					if (!dragged && isClick(pointer)) return;
					dragged = true;
					if (frame !== null) cancelAnimationFrame(frame);
					frame = requestAnimationFrame(() => {
						frame = null;
						const next = getGuideAtPointer(pointer);
						setGuidesList((guides) =>
							guides.map((item) =>
								item.id === guide.id ? (next ?? {...item, show: false}) : item,
							),
						);
					});
				},
				onEnd: (reason, pointer) => {
					if (frame !== null) cancelAnimationFrame(frame);
					cancelSession.current = null;
					setDraggingGuideId(() => null);
					stopForcingSpecificCursor();
					if (!isPointerSessionRelease(reason, pointer)) {
						cancelGuidePreview(guide.id);
						return;
					}

					const release =
						reason === 'lostpointercapture' ? lastPointer : pointer;
					if (!dragged && isClick(release)) {
						if (onSelect) onSelect();
						else cancelGuidePreview(guide.id);
						return;
					}

					commitGuide({
						guideId: guide.id,
						guide: getGuideAtPointer(release),
						select: false,
					});
				},
			});
		},
		[
			canvasPosition,
			cancelGuidePreview,
			commitGuide,
			scale,
			setDraggingGuideId,
			setGuidesList,
			canvasRef,
		],
	);
};
