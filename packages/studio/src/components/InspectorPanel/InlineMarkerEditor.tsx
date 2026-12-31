import type {EditorMarker} from '@remotion/sdk';
import React, {useContext, useLayoutEffect, useRef} from 'react';
import {Internals} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {LIGHT_TEXT, TRANSPARENT} from '../../helpers/colors';
import {getExternalSourceRevision} from '../../helpers/external-source-changes';
import {noop} from '../../helpers/noop';
import {ActivePanelContext} from '../../state/editor-panels';
import {Button} from '../Button';
import {INSPECTOR_CONTROL_PADDING} from '../InspectorPanelLayout';
import {RemTextarea} from '../NewComposition/RemTextarea';
import {showNotification} from '../Notifications/NotificationCenter';
import {updateSequencePropsSubscription} from '../sequence-props-api';
import {saveSequencePropsWithResult} from '../Timeline/save-sequence-prop';
import {useTimelineSelection} from '../Timeline/TimelineSelection';
import {useSequencePropPreview} from '../Timeline/use-sequence-prop-preview';

export const markerCommentTextStyle: React.CSSProperties = {
	fontFamily: 'sans-serif',
	fontSize: 13,
	lineHeight: '18px',
};

const commentStyle: React.CSSProperties = {
	...markerCommentTextStyle,
	backgroundColor: TRANSPARENT,
	borderStyle: 'none',
	borderWidth: 0,
	boxShadow: 'none',
	cursor: 'text',
	padding: 0,
	minHeight: 18,
	maxHeight: 160,
	minWidth: 0,
	overflowY: 'auto',
	fieldSizing: 'content',
};

export const MARKER_COMMENT_PLACEHOLDER = 'Add a comment';

const recoverDraft = (value: string, reason: string) => {
	const notification = showNotification(
		<div
			style={{
				...markerCommentTextStyle,
				pointerEvents: 'auto',
				width: 340,
				display: 'flex',
				flexDirection: 'column',
				gap: 6,
			}}
		>
			<div style={{...markerCommentTextStyle, fontWeight: 600}}>
				Could not save comment
			</div>
			<div style={{...markerCommentTextStyle, color: LIGHT_TEXT}}>
				This can happen if the marker changes or is deleted, the server
				disconnects, or the file is read-only.
			</div>
			Copy your draft, then reopen or recreate the marker and paste it in.
			<RemTextarea
				aria-label="Unsaved comment"
				indentWithTab={false}
				readOnly
				small
				status="ok"
				defaultValue={value}
				onFocus={(event) => event.currentTarget.select()}
			/>
			<div style={{display: 'flex', alignItems: 'baseline', gap: 8}}>
				<details
					style={{
						...markerCommentTextStyle,
						flex: 1,
						color: LIGHT_TEXT,
						overflowWrap: 'anywhere',
						maxHeight: 120,
						overflowY: 'auto',
					}}
				>
					<summary style={{...markerCommentTextStyle, cursor: 'default'}}>
						Error details
					</summary>
					{reason}
				</details>
				<Button size="compact" onClick={() => notification.dismiss()}>
					Dismiss
				</Button>
			</div>
		</div>,
		null,
	);
};

export const InlineMarkerEditor: React.FC<{
	readonly track: EditorMarker['track'] | null;
	readonly comment: string | null;
}> = ({track, comment}) => {
	const {selectItems, stepBackSelection, getSnapshot} = useTimelineSelection();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const propStatuses = useContext(Internals.VisualModePropStatusesRefContext);
	const active = useContext(ActivePanelContext);
	const {takePreview} = useSequencePropPreview();
	const input = useRef<HTMLTextAreaElement>(null);
	const clearOnFailure = useRef<() => void>(noop);
	const latest = useRef({track, previewServerState, takePreview});
	useLayoutEffect(() => {
		latest.current = {track, previewServerState, takePreview};
	}, [track, previewServerState, takePreview]);

	const wasActive = useRef(active);
	useLayoutEffect(() => {
		const lostFocus = wasActive.current && !active;
		wasActive.current = active;
		if (lostFocus) stepBackSelection(false);
		if (active) {
			input.current?.scrollIntoView({block: 'nearest'});
			input.current?.focus();
			input.current?.select();
		}
	}, [active, stepBackSelection]);

	useLayoutEffect(() => {
		const element = input.current;
		const file =
			latest.current.track?.nodePathInfo?.sequenceSubscriptionKey.absolutePath;
		const initialRevision = file ? getExternalSourceRevision(file) : null;
		const save = async (value: string) => {
			const {track: target, previewServerState: connection} = latest.current;
			const nodePath = target?.nodePathInfo?.sequenceSubscriptionKey;
			const controls = target?.sequence.controls;
			const marker = target?.sequence.marker;
			if (
				!nodePath ||
				!controls ||
				!marker ||
				connection.type !== 'connected'
			) {
				throw new Error('The original marker is unavailable.');
			}

			const {absolutePath, sequenceKeys, effectKeys} = nodePath;
			const {clientId} = connection;
			const revision = getExternalSourceRevision(absolutePath);
			if (revision !== initialRevision) {
				const result = await updateSequencePropsSubscription({
					subscription: {
						clientId,
						fileName: absolutePath,
						nodePath,
						sequenceKeys,
						assetKeys: [],
						effectKeys,
					},
					effects: effectKeys,
				});
				const props = result.success
					? Internals.evaluateSourcePropStatuses(
							result.status.props,
							nodePath.videoConfigValues,
						)
					: null;
				if (
					!result.success ||
					getExternalSourceRevision(absolutePath) !== revision ||
					Internals.makeSequencePropsSubscriptionKey(result.nodePath) !==
						Internals.makeSequencePropsSubscriptionKey(nodePath) ||
					props?.children?.status !== 'static' ||
					(props.children.codeValue ?? '') !== (comment ?? '') ||
					(props.from?.status === 'static' &&
						props.from.codeValue !== target.localStart) ||
					(props.durationInFrames?.status === 'static' &&
						(props.durationInFrames.codeValue ?? 1) !==
							marker.durationInFrames) ||
					(props.name?.status === 'static' &&
						(props.name.codeValue ?? '') !== target.sequence.displayName) ||
					(props.color?.status === 'static' &&
						(props.color.codeValue ?? Internals.DEFAULT_MARKER_COLOR) !==
							marker.color)
				)
					throw new Error('The marker changed while you were editing.');
			}

			const preview = latest.current.takePreview();
			preview.setDragOverrides(
				nodePath,
				'children',
				Internals.makeStaticDragOverride(value),
			);
			try {
				const response = await saveSequencePropsWithResult({
					changes: [
						{
							fileName: absolutePath,
							nodePath,
							fieldKey: 'children',
							value,
							defaultValue: null,
							schema: controls.schema,
						},
					],
					effectChanges: null,
					addedKeyframes: null,
					movedKeyframes: null,
					setPropStatuses: propStatuses.current[
						Internals.makeSequencePropsSubscriptionKey(nodePath)
					]
						? preview.setPropStatuses
						: noop,
					clientId,
					actionLabel: 'Comment Change',
				});
				if (!response?.canUpdate)
					throw new Error('The marker is no longer editable.');
				preview.acknowledge(response);
			} catch (error) {
				preview.fail();
				throw error;
			}
		};

		return () => {
			if (!element || element.value === (comment ?? '')) return;
			const {value} = element;
			const clearSelection = clearOnFailure.current;
			save(value).catch((error) => {
				clearSelection();
				recoverDraft(
					value,
					error instanceof Error ? error.message : String(error),
				);
			});
		};
	}, [comment, propStatuses]);

	return (
		<div
			className="__remotion-marker-comment"
			style={{
				display: 'flex',
				paddingInline: INSPECTOR_CONTROL_PADDING,
				paddingBottom: INSPECTOR_CONTROL_PADDING,
			}}
		>
			<RemTextarea
				ref={input}
				aria-label="Comment"
				indentWithTab={false}
				small
				status="ok"
				placeholder={MARKER_COMMENT_PLACEHOLDER}
				style={commentStyle}
				defaultValue={comment ?? ''}
				onDoubleClick={(event) => event.stopPropagation()}
				onBlur={() => {
					if (getSnapshot().selectedItems[0]?.type === 'marker-prop')
						stepBackSelection(false);
				}}
				onKeyDownCapture={(event) => {
					if (
						event.nativeEvent.isComposing ||
						event.nativeEvent.keyCode === 229
					) {
						event.stopPropagation();

						return;
					}

					if (event.key !== 'Enter' && event.key !== 'Escape') return;
					event.stopPropagation();
					if (event.key === 'Enter' && (event.shiftKey || event.altKey)) return;
					event.preventDefault();
					if (event.key === 'Escape') event.currentTarget.value = comment ?? '';
					const marker = track?.nodePathInfo
						? {type: 'marker' as const, nodePathInfo: track.nodePathInfo}
						: null;
					clearOnFailure.current = () => {
						if (marker && getSnapshot().selectedItems[0] === marker)
							selectItems([]);
					};

					selectItems(marker ? [marker] : [], {revealInInspector: true});
				}}
			/>
		</div>
	);
};
