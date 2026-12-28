import type {EditorMarker} from '@remotion/sdk';
import React, {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {BLACK} from '../../helpers/colors';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {noop} from '../../helpers/noop';
import {Checkmark} from '../../icons/Checkmark';
import {getPrimaryKeyboardShortcutLabel} from '../keyboard-shortcuts';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {showNotification} from '../Notifications/NotificationCenter';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {getSequencesContextForAgents} from './get-sequences-context-for-agents';
import {
	saveSequencePropsWithResult,
	type SaveSequencePropChange,
} from './save-sequence-prop';
import type {TimelineSelection} from './TimelineSelection';
import {useDeleteTimelineItems} from './use-delete-timeline-items';
import {useSequencePropPreview} from './use-sequence-prop-preview';

const markerColors = {
	Red: '#ff453a',
	Orange: '#ff9f0a',
	Yellow: '#ffd60a',
	Green: '#32d74b',
	Cyan: '#64d2ff',
	Blue: Internals.DEFAULT_MARKER_COLOR,
	Purple: '#bf5af2',
	Pink: '#ff375f',
};
const swatch: React.CSSProperties = {
	display: 'inline-flex',
	alignItems: 'center',
	justifyContent: 'center',
	width: 11.2,
	height: 11.2,
	borderRadius: '50%',
	color: BLACK,
};

export const useMarkerContextMenu = () => {
	const deleteTimelineItems = useDeleteTimelineItems();
	const {takePreview} = useSequencePropPreview();
	const calculateTimeline = useTimelineCalculator();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const canEditSource =
		previewServerState.type === 'connected' && isStudioInteractivityEnabled();

	return useCallback(
		({
			items,
			track,
		}: {
			readonly items: readonly Extract<TimelineSelection, {type: 'marker'}>[];
			readonly track: EditorMarker['track'];
		}): ComboboxValue[] => {
			const paths = new Map(
				items.map(({nodePathInfo}) => {
					const path = nodePathInfo.sequenceSubscriptionKey;
					return [Internals.makeSequencePropsSubscriptionKey(path), path];
				}),
			);
			const getColorTargets = () => {
				const targets = [];
				for (const [key, nodePath] of paths) {
					const status = propStatusesRef.current[key];
					const colorProp = status?.canUpdate ? status.props.color : null;
					if (colorProp?.status !== 'static') return [];
					targets.push({
						nodePath,
						color: colorProp.codeValue ?? Internals.DEFAULT_MARKER_COLOR,
					});
				}

				return targets;
			};

			const colorTargets = getColorTargets();
			const {controls} = track.sequence;
			const saveChanges = async (
				changes: SaveSequencePropChange[],
				actionLabel: string,
			) => {
				if (
					!canEditSource ||
					previewServerState.type !== 'connected' ||
					changes.length === 0
				)
					return;
				const preview = takePreview();
				for (const change of changes) {
					preview.setDragOverrides(
						change.nodePath,
						change.fieldKey,
						Internals.makeStaticDragOverride(change.value),
					);
				}

				const errorLabel = `Could not ${actionLabel.toLowerCase()}`;
				try {
					const response = await saveSequencePropsWithResult({
						changes,
						effectChanges: null,
						addedKeyframes: null,
						movedKeyframes: null,
						setPropStatuses: preview.setPropStatuses,
						clientId: previewServerState.clientId,
						actionLabel,
					});
					preview.acknowledge(response);
					if (response && !response.canUpdate) {
						showNotification(`${errorLabel}.`, 3000);
					}
				} catch (error) {
					preview.fail();
					showNotification(
						`${errorLabel}: ${error instanceof Error ? error.message : String(error)}`,
						3000,
					);
				}
			};

			const getRangeConversionChange = (): SaveSequencePropChange | null => {
				if (!controls) return null;
				const nodePath =
					overrideIdToNodePathMappingsRef.current[controls.overrideId];
				if (!nodePath) return null;
				const status =
					propStatusesRef.current[
						Internals.makeSequencePropsSubscriptionKey(nodePath)
					];
				const duration = status?.canUpdate
					? status.props.durationInFrames
					: null;
				if (duration?.status !== 'static' || (duration.codeValue ?? 1) !== 1)
					return null;
				return {
					fileName: nodePath.absolutePath,
					nodePath,
					fieldKey: 'durationInFrames',
					value: 2,
					defaultValue: '1',
					schema: controls.schema,
				};
			};

			return [
				getCopyContextForAgentsMenuItem({
					contextForAgents: () =>
						getSequencesContextForAgents({
							nodePathInfos: items.map((item) => item.nodePathInfo),
							tracks: calculateTimeline({
								sequences: sequencesRef.current,
								overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
							}).tracks,
						}),
				}),
				{
					type: 'divider',
					id: 'copy-context-for-agents-divider',
				},
				{
					type: 'item',
					id: 'marker-colors',
					value: 'marker-colors',
					label: 'Color',
					keyHint: null,
					quickSwitcherLabel: null,
					disabled: !canEditSource || !controls || colorTargets.length === 0,
					leftItem: null,
					onClick: noop,
					subMenu: {
						leaveLeftSpace: true,
						preselectIndex: 0,
						items: Object.entries(markerColors).map(([label, value]) => ({
							type: 'item',
							id: value,
							value,
							label,
							keyHint: null,
							quickSwitcherLabel: null,
							subMenu: null,
							leftItem: (
								<span style={{...swatch, backgroundColor: value}}>
									{colorTargets.length > 0 &&
									colorTargets.every((target) => target.color === value) ? (
										<Checkmark size={8} />
									) : null}
								</span>
							),
							onClick: () => {
								if (!controls) return;
								return saveChanges(
									getColorTargets()
										.filter((target) => target.color !== value)
										.map(({nodePath}) => ({
											fileName: nodePath.absolutePath,
											nodePath,
											fieldKey: 'color',
											value,
											defaultValue: JSON.stringify(
												Internals.DEFAULT_MARKER_COLOR,
											),
											schema: controls.schema,
										})),
									'Change marker color',
								);
							},
						})),
					},
				},
				...(track.sequence.marker?.durationInFrames === 1
					? [
							{
								type: 'item' as const,
								id: 'convert-marker-to-range',
								value: 'convert-marker-to-range',
								label: 'Convert to range',
								keyHint: null,
								leftItem: null,
								quickSwitcherLabel: null,
								subMenu: null,
								disabled: !canEditSource || getRangeConversionChange() === null,
								onClick: () => {
									const change = getRangeConversionChange();
									if (change)
										return saveChanges([change], 'Convert marker to range');
								},
							},
						]
					: []),
				{
					type: 'item',
					id: 'delete-marker',
					value: 'delete-marker',
					label: items.length > 1 ? `Delete ${items.length} markers` : 'Delete',
					keyHint: getPrimaryKeyboardShortcutLabel('deleteSelection'),
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: null,
					disabled: !canEditSource,
					onClick: () => deleteTimelineItems(items),
				},
			];
		},
		[
			calculateTimeline,
			canEditSource,
			deleteTimelineItems,
			overrideIdToNodePathMappingsRef,
			previewServerState,
			propStatusesRef,
			sequencesRef,
			takePreview,
		],
	);
};
