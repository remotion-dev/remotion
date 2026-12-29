import type {EditorMarker} from '@remotion/sdk';
import React, {useLayoutEffect} from 'react';
import {Internals} from 'remotion';
import {TRANSPARENT, WHITE} from '../../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {EllipsisIcon} from '../../icons/ellipsis';
import {ContextMenu} from '../ContextMenu';
import {InlineDropdown} from '../InlineDropdown';
import {INSPECTOR_CONTROL_PADDING} from '../InspectorPanelLayout';
import {keyboardEventMatchesShortcut} from '../keyboard-shortcuts';
import {COMPACT_CONTROL_ROW_HEIGHT} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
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
import {sectionHeaderActionIcon, sectionHeaderActionStyle} from './styles';

const doneShortcut = {key: 'Enter', commandOrControl: true};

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

const commentAppearance = {style: commentStyle, placeholder: 'Add a comment…'};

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

const header: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	minHeight: COMPACT_CONTROL_ROW_HEIGHT,
	paddingInline: INSPECTOR_CONTROL_PADDING,
	gap: 8,
};

export const InlineMarkerEditor: React.FC<{
	readonly track: EditorMarker['track'];
	readonly selection: Extract<TimelineSelection, {type: 'marker'}>;
	readonly children: React.ReactNode;
	readonly onDone: () => void;
	readonly getItems: () => ComboboxValue[];
}> = ({track, selection, children, onDone, getItems}) => {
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
		if (
			!inspectorRevealRequest ||
			getTimelineSelectionKey(inspectorRevealRequest.item) !==
				getTimelineSelectionKey(selection) ||
			!commentStatus
		)
			return;
		if (
			commentStatus.status !== 'static' ||
			requestFocusInspectorField({fieldKey: 'children', nodePath})
		) {
			consumeInspectorRevealRequest(inspectorRevealRequest.token);
		}
	}, [
		consumeInspectorRevealRequest,
		inspectorRevealRequest,
		nodePath,
		selection,
		commentStatus,
	]);

	const {controls: markerControls} = sequence;
	if (!markerControls) return null;

	const comment = tree.find(
		(node) => node.kind === 'field' && node.field?.key === 'children',
	);

	return (
		<>
			<ContextMenu getItems={getItems} style={header}>
				{children}
				<InlineDropdown
					placement="cursor"
					style={sectionHeaderActionStyle}
					renderAction={(color) => (
						<EllipsisIcon
							fill={color}
							svgProps={{style: sectionHeaderActionIcon}}
						/>
					)}
					getItems={getItems}
					variant={null}
					className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
					aria-label="Marker actions"
					aria-haspopup="menu"
				/>
			</ContextMenu>
			<div
				className="__remotion-marker-comment"
				style={{
					display: 'flex',
					paddingInline: INSPECTOR_CONTROL_PADDING,
					paddingBottom: INSPECTOR_CONTROL_PADDING,
				}}
				onKeyDownCapture={(event) => {
					if (
						event.target instanceof HTMLTextAreaElement &&
						!event.nativeEvent.isComposing &&
						keyboardEventMatchesShortcut({
							event: event.nativeEvent,
							shortcut: doneShortcut,
						})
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
		</>
	);
};
