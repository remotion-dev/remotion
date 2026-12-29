import type {EditorMarker} from '@remotion/sdk';
import React, {useLayoutEffect} from 'react';
import {Internals} from 'remotion';
import {TRANSPARENT, WHITE} from '../../helpers/colors';
import {INSPECTOR_CONTROL_PADDING} from '../InspectorPanelLayout';
import {requestFocusInspectorField} from '../Timeline/focus-inspector-field';
import {
	getTimelineSelectionKey,
	useTimelineSelection,
	type TimelineSelection,
} from '../Timeline/TimelineSelection';
import {
	useStaticSequencePropValue,
	type StaticSequencePropValueProps,
} from '../Timeline/TimelineSequencePropItem';
import {TimelineTextContentField} from '../Timeline/TimelineTextContentField';
import {useTimelineExpandedTree} from '../Timeline/use-timeline-expanded-tree';

const commentStyle: React.CSSProperties = {
	backgroundColor: TRANSPARENT,
	borderStyle: 'none',
	borderWidth: 0,
	boxShadow: 'none',
	fontSize: 13,
	lineHeight: '18px',
	padding: 0,
	minHeight: 18,
};

export const MARKER_COMMENT_PLACEHOLDER = 'Add a comment';
const commentAppearance = {
	style: commentStyle,
	placeholder: MARKER_COMMENT_PLACEHOLDER,
};

const MarkerComment: React.FC<StaticSequencePropValueProps> = (props) => {
	const value = useStaticSequencePropValue(props);
	return (
		<TimelineTextContentField
			{...value}
			nodePath={props.nodePath}
			appearance={commentAppearance}
		/>
	);
};

export const InlineMarkerEditor: React.FC<{
	readonly track: EditorMarker['track'];
	readonly selection: Extract<TimelineSelection, {type: 'marker'}>;
	readonly pendingCaret: React.RefObject<number | null>;
	readonly onDone: () => void;
}> = ({track, selection, pendingCaret, onDone}) => {
	const {sequence} = track;
	const {nodePathInfo} = selection;
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const {tree, propStatuses} = useTimelineExpandedTree({
		sequence,
		nodePathInfo,
		includeTextContent: true,
		includeSourceControls: true,
		includeInspectorOnlyFields: true,
	});
	const commentStatus = Internals.getPropStatusesCtx(
		propStatuses,
		nodePath,
	)?.children;
	const {inspectorRevealRequest, consumeInspectorRevealRequest} =
		useTimelineSelection();

	useLayoutEffect(() => {
		const reveal =
			inspectorRevealRequest &&
			getTimelineSelectionKey(inspectorRevealRequest.item) ===
				getTimelineSelectionKey(selection);
		if (!commentStatus || (!reveal && pendingCaret.current === null)) return;
		if (
			commentStatus.status !== 'static' ||
			requestFocusInspectorField({
				fieldKey: 'children',
				nodePath,
				caretPosition: pendingCaret.current,
			})
		) {
			pendingCaret.current = null;
			if (reveal) consumeInspectorRevealRequest(inspectorRevealRequest.token);
		}
	}, [
		consumeInspectorRevealRequest,
		inspectorRevealRequest,
		nodePath,
		pendingCaret,
		selection,
		commentStatus,
	]);

	const {controls: markerControls} = sequence;
	if (!markerControls) return null;

	const comment = tree.find(
		(node) => node.kind === 'field' && node.field?.key === 'children',
	);

	return (
		<div
			className="__remotion-marker-comment"
			style={{
				display: 'flex',
				paddingInline: INSPECTOR_CONTROL_PADDING,
				paddingBottom: INSPECTOR_CONTROL_PADDING,
			}}
			onKeyDownCapture={(event) => {
				if (!(event.target instanceof HTMLTextAreaElement)) return;
				if (
					event.nativeEvent.isComposing ||
					event.nativeEvent.keyCode === 229
				) {
					event.stopPropagation();
					return;
				}

				if (event.key !== 'Enter') return;
				event.stopPropagation();
				if (event.shiftKey || event.altKey) return;

				event.preventDefault();
				onDone();
			}}
			onKeyDown={(event) => {
				if (
					event.target instanceof HTMLTextAreaElement &&
					event.key === 'Escape'
				) {
					event.preventDefault();
					event.stopPropagation();
					onDone();
				}
			}}
		>
			{comment?.kind === 'field' &&
			comment.field &&
			commentStatus?.status === 'static' ? (
				<MarkerComment
					field={{...comment.field, description: 'Comment'}}
					fileName={nodePath.absolutePath}
					nodePath={nodePath}
					schema={markerControls.schema}
					propStatus={commentStatus}
				/>
			) : (
				<div
					style={{
						color: WHITE,
						fontFamily: 'sans-serif',
						fontSize: 13,
						lineHeight: '18px',
						whiteSpace: 'pre-wrap',
						overflowWrap: 'anywhere',
					}}
				>
					{sequence.marker?.children ?? sequence.displayName}
				</div>
			)}
		</div>
	);
};
