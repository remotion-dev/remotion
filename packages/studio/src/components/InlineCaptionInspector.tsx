import type {Caption} from '@remotion/captions';
import type {CaptionPatch} from '@remotion/studio-shared';
import React, {
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from 'react';
import type {
	SequencePropsSubscriptionKey,
	SequenceRegistrationControls,
} from 'remotion';
import {Internals} from 'remotion';
import type {CodePosition} from '../error-overlay/react-overlay/utils/get-source-map';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {CaptionInspector} from './CaptionInspector';
import {CaptionPlayheadHighlight} from './CaptionPlayheadHighlight';
import {
	saveInlineCaptionPatches,
	saveSequenceProps,
} from './Timeline/save-sequence-prop';

const serializeCaptions = (captions: Caption[]): string => {
	return JSON.stringify(captions);
};

const getCaptionPatches = ({
	previous,
	next,
	deletedIndex,
}: {
	previous: Caption[];
	next: Caption[];
	deletedIndex: number | null;
}): CaptionPatch[] | null => {
	if (deletedIndex !== null) {
		const before = previous[deletedIndex];
		if (!before || previous.length !== next.length + 1) {
			return null;
		}

		return [
			{
				index: deletedIndex,
				before: {...before, pageBreakAfter: before.pageBreakAfter ?? null},
				changes: {},
				insertAfter: null,
				delete: true,
			},
		];
	}

	if (previous.length !== next.length && previous.length + 1 !== next.length) {
		return null;
	}

	if (previous.length + 1 === next.length) {
		for (const [index, before] of previous.entries()) {
			if (
				serializeCaptions(previous.slice(0, index)) !==
					serializeCaptions(next.slice(0, index)) ||
				serializeCaptions(previous.slice(index + 1)) !==
					serializeCaptions(next.slice(index + 2))
			) {
				continue;
			}

			const after = next[index];
			const inserted = next[index + 1];
			if (!after || !inserted) {
				return null;
			}

			const changes: CaptionPatch['changes'] = {};
			if (before.text !== after.text) {
				changes.text = after.text;
			}

			if (before.startMs !== after.startMs) {
				changes.startMs = after.startMs;
			}

			if (before.endMs !== after.endMs) {
				changes.endMs = after.endMs;
			}

			if (before.timestampMs !== after.timestampMs) {
				changes.timestampMs = after.timestampMs;
			}

			if (before.confidence !== after.confidence) {
				changes.confidence = after.confidence;
			}

			if (Boolean(before.pageBreakAfter) !== Boolean(after.pageBreakAfter)) {
				changes.pageBreakAfter = Boolean(after.pageBreakAfter);
			}

			return [
				{
					index,
					before: {
						...before,
						pageBreakAfter: before.pageBreakAfter ?? null,
					},
					changes,
					insertAfter: {
						...inserted,
						pageBreakAfter: inserted.pageBreakAfter ?? null,
					},
				},
			];
		}

		return null;
	}

	const patches: CaptionPatch[] = [];
	for (const [index, before] of previous.entries()) {
		const after = next[index];
		if (!after) {
			return null;
		}

		const changes: CaptionPatch['changes'] = {};
		if (before.text !== after.text) {
			changes.text = after.text;
		}

		if (Boolean(before.pageBreakAfter) !== Boolean(after.pageBreakAfter)) {
			changes.pageBreakAfter = Boolean(after.pageBreakAfter);
		}

		if (Object.keys(changes).length > 0) {
			patches.push({
				index,
				before: {
					...before,
					pageBreakAfter: before.pageBreakAfter ?? null,
				},
				changes,
				insertAfter: null,
			});
		}
	}

	return patches;
};

export const InlineCaptionInspector: React.FC<{
	readonly captions: Caption[];
	readonly controls: SequenceRegistrationControls;
	readonly expanded: boolean;
	readonly getSequenceFrame: () => number;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly onCaptionsRendered: () => void;
	readonly onInitialCaptionScrollRef: React.RefObject<(() => void) | null>;
	readonly onToggle: () => void;
	readonly readOnlyStudio: boolean;
	readonly validatedLocation: CodePosition;
}> = ({
	captions,
	controls,
	expanded,
	getSequenceFrame,
	nodePath,
	onCaptionsRendered,
	onInitialCaptionScrollRef,
	onToggle,
	readOnlyStudio,
	validatedLocation,
}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const {setPropStatuses, setDragOverrides, clearDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const captionStatus = Internals.getPropStatusesCtx(
		propStatuses,
		nodePath,
	)?.captions;
	const clientId =
		previewServerState.type === 'connected'
			? previewServerState.clientId
			: null;
	const canSave =
		!readOnlyStudio && clientId !== null && captionStatus?.status === 'static';
	const [draftCaptions, setDraftCaptions] = useState(captions);
	const containerRef = useRef<HTMLDivElement>(null);
	const savedCaptions = useRef(captions);
	const signature = serializeCaptions(captions);
	const lastSignature = useRef(signature);

	useEffect(() => {
		if (lastSignature.current === signature) {
			return;
		}

		lastSignature.current = signature;
		savedCaptions.current = captions;
		setDraftCaptions(captions);
		clearDragOverrides(nodePath);
	}, [captions, clearDragOverrides, nodePath, signature]);

	useEffect(() => {
		if (expanded) {
			onCaptionsRendered();
		}
	}, [draftCaptions, expanded, onCaptionsRendered]);

	const updateCaptions = useCallback(
		(nextCaptions: Caption[]) => {
			setDraftCaptions(nextCaptions);
			setDragOverrides(
				nodePath,
				'captions',
				Internals.makeStaticDragOverride(nextCaptions),
			);
		},
		[nodePath, setDragOverrides],
	);

	const cancelCaptions = useCallback(() => {
		setDraftCaptions(savedCaptions.current);
		clearDragOverrides(nodePath);
	}, [clearDragOverrides, nodePath]);

	const saveCaptions = useCallback(
		(nextCaptions: Caption[], deletedIndex: number | null) => {
			const patches = getCaptionPatches({
				previous: savedCaptions.current,
				next: nextCaptions,
				deletedIndex,
			});
			setDraftCaptions(nextCaptions);

			if (
				!canSave ||
				clientId === null ||
				patches === null ||
				patches.length === 0
			) {
				clearDragOverrides(nodePath);
				return;
			}

			savedCaptions.current = nextCaptions;
			saveInlineCaptionPatches({
				fileName: validatedLocation.source,
				nodePath,
				schema: controls.schema,
				patches,
				nextCaptions,
				setPropStatuses,
				clientId,
				actionLabel: deletedIndex === null ? 'Caption Edit' : 'Caption Delete',
			});
			clearDragOverrides(nodePath);
		},
		[
			canSave,
			clearDragOverrides,
			clientId,
			controls.schema,
			nodePath,
			setPropStatuses,
			validatedLocation.source,
		],
	);

	const replaceCaptions = useCallback(
		(nextCaptions: Caption[]) => {
			if (!canSave || clientId === null) {
				return;
			}

			setDraftCaptions(nextCaptions);
			setDragOverrides(
				nodePath,
				'captions',
				Internals.makeStaticDragOverride(nextCaptions),
			);
			savedCaptions.current = nextCaptions;
			saveSequenceProps({
				changes: [
					{
						fileName: validatedLocation.source,
						nodePath,
						fieldKey: 'captions',
						value: nextCaptions,
						defaultValue: null,
						schema: controls.schema,
					},
				],
				effectChanges: null,
				addedKeyframes: null,
				movedKeyframes: null,
				setPropStatuses,
				clientId,
				actionLabel: 'Caption Import',
			});
			clearDragOverrides(nodePath);
		},
		[
			canSave,
			clearDragOverrides,
			clientId,
			controls.schema,
			nodePath,
			setDragOverrides,
			setPropStatuses,
			validatedLocation.source,
		],
	);

	const readOnlyTitle = readOnlyStudio
		? 'Caption editing is unavailable in read-only Studio'
		: clientId === null
			? 'Caption editing requires a Studio server connection'
			: captionStatus?.status === 'computed'
				? 'Captions must be a direct inline JSX array to edit them'
				: 'Captions are not ready for editing';

	return (
		<div ref={containerRef}>
			<CaptionInspector
				captions={draftCaptions}
				expanded={expanded}
				onTextChange={updateCaptions}
				onTextSave={saveCaptions}
				onTextCancel={cancelCaptions}
				onToggle={onToggle}
				readOnly={!canSave}
				readOnlyTitle={canSave ? null : readOnlyTitle}
				onReplaceCaptions={canSave ? replaceCaptions : null}
			/>
			{expanded ? (
				<CaptionPlayheadHighlight
					captions={draftCaptions}
					containerRef={containerRef}
					getSequenceFrame={getSequenceFrame}
					onInitialCaptionScrollRef={onInitialCaptionScrollRef}
				/>
			) : null}
		</div>
	);
};
