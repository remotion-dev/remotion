import type {EditorMarker} from '@remotion/sdk';
import React, {useContext, useLayoutEffect, useRef} from 'react';
import {Internals} from 'remotion';
import {TRANSPARENT, WHITE} from '../../helpers/colors';
import {ActivePanelContext} from '../../state/editor-panels';
import {INSPECTOR_CONTROL_PADDING} from '../InspectorPanelLayout';
import {requestFocusInspectorField} from '../Timeline/focus-inspector-field';
import {
	useTimelineSelection,
	type TimelineSelection,
} from '../Timeline/TimelineSelection';
import {
	useStaticSequencePropValue,
	type StaticSequencePropValueProps,
} from '../Timeline/TimelineSequencePropItem';
import {TimelineTextContentField} from '../Timeline/TimelineTextContentField';
import {useTimelineExpandedTree} from '../Timeline/use-timeline-expanded-tree';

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
	readonly selection: Extract<TimelineSelection, {type: 'marker-prop'}>;
	readonly onKeyboardDismiss: () => void;
}> = ({track, selection, onKeyboardDismiss}) => {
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
	const {stepBackSelection} = useTimelineSelection();
	const status = commentStatus?.status;
	const active = useContext(ActivePanelContext);
	const wasActive = useRef(active);

	useLayoutEffect(() => {
		const lostFocus = wasActive.current && !active;
		wasActive.current = active;
		if (lostFocus || (status && status !== 'static')) {
			stepBackSelection(false);
			return;
		}

		if (!active || !status) return;
		requestFocusInspectorField({
			fieldKey: selection.key,
			nodePath,
			block: 'nearest',
		});
	}, [active, nodePath, selection, status, stepBackSelection]);

	const {controls: markerControls} = sequence;
	if (!markerControls) return null;

	const comment = tree.find(
		(node) => node.kind === 'field' && node.field?.key === 'children',
	);

	const returnToMarker = () => {
		onKeyboardDismiss();
		stepBackSelection(false);
	};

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
				returnToMarker();
			}}
			onKeyDown={(event) => {
				if (
					event.target instanceof HTMLTextAreaElement &&
					event.key === 'Escape'
				) {
					event.preventDefault();
					event.stopPropagation();
					returnToMarker();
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
						...markerCommentTextStyle,
						color: WHITE,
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
