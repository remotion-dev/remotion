import type {EditorMarker} from '@remotion/sdk';
import React, {useLayoutEffect} from 'react';
import {Internals} from 'remotion';
import {WHITE} from '../../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {Checkmark} from '../../icons/Checkmark';
import {EllipsisIcon} from '../../icons/ellipsis';
import {ActionTooltip} from '../ActionTooltip';
import {ContextMenu} from '../ContextMenu';
import {InlineAction} from '../InlineAction';
import {InlineDropdown} from '../InlineDropdown';
import {INSPECTOR_CONTROL_PADDING} from '../InspectorPanelLayout';
import {
	formatKeyboardShortcut,
	formatKeyboardShortcutForAria,
	keyboardEventMatchesShortcut,
} from '../keyboard-shortcuts';
import {COMPACT_CONTROL_ROW_HEIGHT} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {requestFocusInspectorField} from '../Timeline/focus-inspector-field';
import {
	getTimelineSelectionKey,
	useTimelineSelection,
	type TimelineSelection,
} from '../Timeline/TimelineSelection';
import {StaticSequencePropValue} from '../Timeline/TimelineSequencePropItem';
import {useTimelineExpandedTree} from '../Timeline/use-timeline-expanded-tree';

const doneShortcut = {key: 'Enter', commandOrControl: true};

const header: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	minHeight: COMPACT_CONTROL_ROW_HEIGHT,
	paddingInline: INSPECTOR_CONTROL_PADDING,
	gap: 8,
};

const actions: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	marginLeft: 'auto',
	flexShrink: 0,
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
	const statuses = Internals.getPropStatusesCtx(propStatuses, nodePath);
	const {inspectorRevealRequest, consumeInspectorRevealRequest} =
		useTimelineSelection();

	useLayoutEffect(() => {
		if (
			!inspectorRevealRequest ||
			getTimelineSelectionKey(inspectorRevealRequest.item) !==
				getTimelineSelectionKey(selection) ||
			!statuses?.children
		)
			return;
		if (
			statuses.children.status !== 'static' ||
			requestFocusInspectorField({fieldKey: 'children', nodePath})
		) {
			consumeInspectorRevealRequest(inspectorRevealRequest.token);
		}
	}, [
		consumeInspectorRevealRequest,
		inspectorRevealRequest,
		nodePath,
		selection,
		statuses,
	]);

	const {controls: markerControls} = sequence;
	if (!markerControls) return null;

	const renderField = (key: 'children' | 'color') => {
		const node = tree.find((n) => n.kind === 'field' && n.field?.key === key);
		const status = statuses?.[key];
		if (node?.kind !== 'field' || !node.field || status?.status !== 'static') {
			return null;
		}

		return (
			<StaticSequencePropValue
				field={
					key === 'children'
						? {...node.field, description: 'Comment'}
						: node.field
				}
				fileName={nodePath.absolutePath}
				nodePath={nodePath}
				schema={markerControls.schema}
				propStatus={status}
			/>
		);
	};

	return (
		<>
			<ContextMenu getItems={getItems} style={header}>
				{children}
				<div style={actions}>
					{renderField('color')}
					<InlineDropdown
						placement="cursor"
						renderAction={(c) => (
							<EllipsisIcon fill={c} svgProps={{style: {height: 12}}} />
						)}
						getItems={getItems}
						variant={null}
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						aria-label="Marker actions"
					/>
					<ActionTooltip
						label="Done"
						shortcut={formatKeyboardShortcut(doneShortcut).join('+')}
						delay={500}
						dismissOnClick
					>
						<InlineAction
							aria-label="Done"
							aria-keyshortcuts={formatKeyboardShortcutForAria(doneShortcut)}
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							variant={null}
							onClick={onDone}
							renderAction={() => <Checkmark size={12} />}
						/>
					</ActionTooltip>
				</div>
			</ContextMenu>
			<div
				style={{
					display: 'flex',
					paddingInline: INSPECTOR_CONTROL_PADDING,
					paddingBottom: 6,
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
				{renderField('children') ?? (
					<div
						style={{
							color: WHITE,
							fontFamily: 'sans-serif',
							fontSize: 12,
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
