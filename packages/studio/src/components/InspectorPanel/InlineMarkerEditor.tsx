import type {EditorMarker} from '@remotion/sdk';
import React, {useLayoutEffect} from 'react';
import {Internals} from 'remotion';
import {LIGHT_TEXT, WHITE} from '../../helpers/colors';
import {requestFocusInspectorField} from '../Timeline/focus-inspector-field';
import {
	getTimelineSelectionKey,
	useTimelineSelection,
	type TimelineSelection,
} from '../Timeline/TimelineSelection';
import {StaticSequencePropValue} from '../Timeline/TimelineSequencePropItem';
import {useTimelineExpandedTree} from '../Timeline/use-timeline-expanded-tree';

const controls: React.CSSProperties = {
	display: 'grid',
	alignItems: 'center',
	gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.25fr) auto',
	gap: 8,
	marginTop: 4,
};

const label: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	gap: 5,
	minWidth: 0,
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	fontSize: 12,
};

export const InlineMarkerEditor: React.FC<{
	readonly track: EditorMarker['track'];
	readonly selection: Extract<TimelineSelection, {type: 'marker'}>;
}> = ({track, selection}) => {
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

	const renderField = (key: string) => {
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

	const color = renderField('color');
	return (
		<div style={{padding: '0 6px 5px'}}>
			{renderField('children') ?? (
				<div
					style={{
						...label,
						color: WHITE,
						whiteSpace: 'pre-wrap',
						overflowWrap: 'anywhere',
					}}
				>
					{sequence.marker?.children ?? sequence.displayName}
				</div>
			)}
			<div style={controls}>
				<div style={label}>From {renderField('from') ?? sequence.from}</div>
				<div style={label}>
					Duration {renderField('durationInFrames') ?? sequence.duration}
				</div>
				{color ? <div style={{marginLeft: 'auto'}}>{color}</div> : null}
			</div>
		</div>
	);
};
