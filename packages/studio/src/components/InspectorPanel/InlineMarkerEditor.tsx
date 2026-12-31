import type {EditorMarker} from '@remotion/sdk';
import type {SaveSequencePropSourceEdit} from '@remotion/studio-shared';
import React, {useContext, useLayoutEffect, useRef} from 'react';
import {Internals} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {TRANSPARENT} from '../../helpers/colors';
import {ActivePanelContext} from '../../state/editor-panels';
import {Button} from '../Button';
import {INSPECTOR_CONTROL_PADDING} from '../InspectorPanelLayout';
import {RemTextarea} from '../NewComposition/RemTextarea';
import {showNotification} from '../Notifications/NotificationCenter';
import {registerMarkerCommentOperation} from '../Timeline/marker-comment-state';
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

export type MarkerCommentSession = {
	readonly original: Extract<
		SaveSequencePropSourceEdit,
		{type: 'marker-comment'}
	>;
	value: string;
	start: number;
	end: number;
};

const recoverDraft = (value: string, reason: string) => {
	const notification = showNotification(
		<div style={{pointerEvents: 'auto', width: 320, ...markerCommentTextStyle}}>
			Could not save comment. {reason}
			<RemTextarea
				aria-label="Unsaved comment"
				indentWithTab={false}
				readOnly
				small
				status="error"
				defaultValue={value}
				onFocus={(event) => event.currentTarget.select()}
			/>
			<Button size="compact" onClick={() => notification.dismiss()}>
				Dismiss
			</Button>
		</div>,
		null,
	);
};

export const InlineMarkerEditor: React.FC<{
	readonly track: EditorMarker['track'] | null;
	readonly session: MarkerCommentSession;
}> = ({track, session}) => {
	const {selectItems, stepBackSelection, getSnapshot} = useTimelineSelection();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const active = useContext(ActivePanelContext);
	const {takePreview} = useSequencePropPreview();
	const input = useRef<HTMLTextAreaElement>(null);
	const latest = useRef({track, previewServerState, takePreview});
	useLayoutEffect(() => {
		latest.current = {track, previewServerState, takePreview};
	}, [track, previewServerState, takePreview]);

	const wasActive = useRef(active);
	useLayoutEffect(() => {
		const lostFocus = wasActive.current && !active;
		wasActive.current = active;
		if (lostFocus) stepBackSelection(false);
	}, [active, stepBackSelection]);

	useLayoutEffect(() => {
		const element = input.current;
		if (!active || !element) return;
		element.scrollIntoView({block: 'nearest'});
		element.focus();
		element.setSelectionRange(session.start, session.end);
	}, [active, session]);

	useLayoutEffect(() => {
		const unregister = registerMarkerCommentOperation({
			type: 'editing',
			getNodePath: () =>
				latest.current.track?.nodePathInfo?.sequenceSubscriptionKey ?? null,
		});
		return () => {
			unregister();
			const {value, original} = session;
			if (value === (original.children ?? '')) return;
			const {track: target, previewServerState: connection} = latest.current;
			const nodePath = target?.nodePathInfo?.sequenceSubscriptionKey;
			const controls = target?.sequence.controls;
			if (!nodePath || !controls || connection.type !== 'connected') {
				recoverDraft(value, 'The original marker is unavailable.');
				return;
			}

			const preview = latest.current.takePreview();
			const finish = registerMarkerCommentOperation({
				type: 'saving',
				getNodePath: () => preview.getNodePath(nodePath) ?? nodePath,
			});
			preview.setDragOverrides(
				nodePath,
				'children',
				Internals.makeStaticDragOverride(value),
			);
			saveSequencePropsWithResult({
				changes: [
					{
						fileName: nodePath.absolutePath,
						nodePath,
						fieldKey: 'children',
						value,
						defaultValue: null,
						schema: controls.schema,
						sourceEdit: original,
					},
				],
				effectChanges: null,
				addedKeyframes: null,
				movedKeyframes: null,
				setPropStatuses: preview.setPropStatuses,
				clientId: connection.clientId,
				actionLabel: 'Comment Change',
			})
				.then((response) => {
					if (!response?.canUpdate)
						throw new Error('The marker is no longer editable.');
					preview.acknowledge(response);
				})
				.catch((error) => {
					preview.fail();
					recoverDraft(
						value,
						error instanceof Error ? error.message : String(error),
					);
				})
				.finally(finish);
		};
	}, [session]);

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
				defaultValue={session.value}
				onChange={({currentTarget}) => {
					session.value = currentTarget.value;
				}}
				onSelect={({currentTarget}) => {
					session.start = currentTarget.selectionStart;
					session.end = currentTarget.selectionEnd;
				}}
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
					if (event.key === 'Escape')
						session.value = session.original.children ?? '';
					selectItems(
						track?.nodePathInfo
							? [{type: 'marker', nodePathInfo: track.nodePathInfo}]
							: [],
						{revealInInspector: true},
					);
				}}
			/>
		</div>
	);
};
