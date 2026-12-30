import {getEditorMarkers, type EditorMarker} from '@remotion/sdk';
import React, {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {seek} from '../../api/seek';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {WHITE} from '../../helpers/colors';
import {
	getDefaultOpenInTarget,
	getGitSourceName,
	openGitSource,
} from '../../helpers/get-git-menu-item';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {noop} from '../../helpers/noop';
import {openOriginalPositionInEditor} from '../../helpers/open-in-editor';
import {renderFrame} from '../../state/render-frame';
import {getPrimaryKeyboardShortcutLabel} from '../keyboard-shortcuts';
import type {ComboboxValue, SelectionItem} from '../NewComposition/ComboBox';
import {showNotification} from '../Notifications/NotificationCenter';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {useEditorOpening} from '../use-default-editor-info';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {getCopyValueMenuItem} from './get-copy-value-menu-item';
import {getMarkersContextForAgents} from './get-sequences-context-for-agents';
import {
	saveSequencePropsWithResult,
	type SaveSequencePropChange,
} from './save-sequence-prop';
import {useTimelineRefs, type TimelineRefs} from './timeline-refs';
import {
	useCurrentTimelineSelectionStateAsRef,
	type TimelineSelection,
} from './TimelineSelection';
import {getOriginalLocationFromStack} from './TimelineStack/get-stack';
import {TimelineTickFormatContext} from './TimelineTickFormatProvider';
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
	display: 'inline-block',
	width: 11.2,
	height: 11.2,
	borderRadius: '50%',
};

const action = (
	id: string,
	label: string,
	onClick: () => void,
): SelectionItem => ({
	type: 'item',
	id,
	value: id,
	label,
	onClick,
	keyHint: null,
	leftItem: null,
	quickSwitcherLabel: null,
	subMenu: null,
});

export const getMarkerSectionMenuItems = () => [
	action('about-markers', 'About Markers', () => {
		window.open(
			'https://www.remotion.dev/docs/studio/markers',
			'_blank',
			'noopener,noreferrer',
		);
	}),
];

type MarkerTiming = Pick<
	EditorMarker,
	'from' | 'endFrame' | 'durationInFrames'
>;

const getMarkerTimes = ({from, endFrame, durationInFrames}: MarkerTiming) =>
	durationInFrames > 1
		? [
				{id: 'go-to-start', label: 'Go to start', position: from},
				{id: 'go-to-end', label: 'Go to end', position: endFrame},
			]
		: [{id: 'go-to-marker', label: 'Go to marker', position: from}];

export const formatMarkerTimes = (
	times: ReturnType<typeof getMarkerTimes>,
	fps: number,
	showFrames: boolean,
) =>
	times
		.map(({position}) =>
			showFrames ? `${Math.round(position)}f` : renderFrame(position, fps),
		)
		.join(' – ');

export const getMarkerNavigation = (
	marker: MarkerTiming,
	compositionDuration: number,
	{isCursorInViewport, ensureFrameIsInViewport}: TimelineRefs,
) => {
	const canSeek = marker.endFrame >= 0 && marker.from < compositionDuration;
	return getMarkerTimes(marker).map((time) => ({
		...time,
		goTo: canSeek
			? () => {
					const frame = Math.max(
						0,
						Math.min(Math.round(time.position), compositionDuration - 1),
					);
					seek(frame);
					if (
						!isCursorInViewport({frame, durationInFrames: compositionDuration})
					) {
						ensureFrameIsInViewport({
							frame,
							durationInFrames: compositionDuration,
							direction: 'center',
						});
					}
				}
			: null,
	}));
};

export const useMarkerContextMenu = () => {
	const timelineRefs = useTimelineRefs();
	const {showFrames} = useContext(TimelineTickFormatContext);
	const selection = useCurrentTimelineSelectionStateAsRef();
	const deleteTimelineItems = useDeleteTimelineItems();
	const {takePreview} = useSequencePropPreview();
	const calculateTimeline = useTimelineCalculator();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {canOpenInEditor, defaultEditorId, defaultEditorName} =
		useEditorOpening(previewServerState.type === 'connected');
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
			menuType,
		}: {
			readonly menuType: 'inspector' | 'timeline' | 'color';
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
			const {controls, marker} = track.sequence;
			const isRange = (marker?.durationInFrames ?? 1) > 1;
			const single = items.length === 1 ? items[0] : null;
			const canEdit = canEditSource && items.length > 0;
			const saveChanges = async (
				changes: SaveSequencePropChange[],
				actionLabel: string,
				errorLabel: string,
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

			const colorItems: SelectionItem[] = [];
			if (canEdit && controls && colorTargets.length > 0) {
				for (const [label, value] of Object.entries(markerColors)) {
					const selected = colorTargets.every(
						(target) => target.color === value,
					);
					colorItems.push({
						...action(value, label, () =>
							saveChanges(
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
								'Marker Color Change',
								'Could not change marker color',
							),
						),
						leftItem: (
							<span
								style={{
									...swatch,
									backgroundColor: value,
									outline: selected ? `2px solid ${WHITE}` : 'none',
								}}
							/>
						),
					});
				}
			}

			if (menuType === 'color') {
				if (colorItems.length > 0) return colorItems;
				return [
					{
						...action('marker-color-unavailable', 'Color is set in code', noop),
						disabled: true,
					},
				];
			}

			const getRangeConversionChange = (): SaveSequencePropChange | null => {
				if (!controls || !single) return null;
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
				if (
					duration?.status !== 'static' ||
					(duration.codeValue ?? 1) !== marker?.durationInFrames
				)
					return null;
				return {
					fileName: nodePath.absolutePath,
					nodePath,
					fieldKey: 'durationInFrames',
					value: isRange ? 1 : 2,
					defaultValue: '1',
					schema: controls.schema,
				};
			};

			const sourceItems: ComboboxValue[] = [];
			const openIn = getDefaultOpenInTarget({canOpenInEditor});
			const appName =
				openIn === 'editor'
					? defaultEditorName
					: window.remotion_gitSource &&
						getGitSourceName(window.remotion_gitSource);
			if (single && openIn && appName) {
				sourceItems.push(
					action('open-marker-source', 'Open in ' + appName, async () => {
						try {
							const stack = track.sequence.getStack();
							const location =
								stack && (await getOriginalLocationFromStack(stack));
							if (!location)
								throw new Error('Could not find the marker source.');
							if (openIn === 'editor' && defaultEditorId) {
								await openOriginalPositionInEditor(location, defaultEditorId);
							} else {
								openGitSource({folder: false, location});
							}
						} catch (err) {
							showNotification((err as Error).message, 3000);
						}
					}),
				);
			}

			if (items.length > 0) {
				sourceItems.push(
					getCopyContextForAgentsMenuItem({
						contextForAgents: () =>
							getMarkersContextForAgents({
								nodePathInfos: items.map((item) => item.nodePathInfo),
								tracks: calculateTimeline({
									sequences: sequencesRef.current,
									overrideIdsToNodePaths:
										overrideIdToNodePathMappingsRef.current,
								}).tracks,
								formatTime: (entry) =>
									formatMarkerTimes(
										getMarkerTimes(entry),
										timelineRefs.getCurrentFps(),
										showFrames,
									),
							}),
					}),
				);
			}

			const markerItems: ComboboxValue[] = [];
			if (items.length <= 1) {
				const comment = marker?.children;
				if (comment) {
					sourceItems.push({
						...getCopyValueMenuItem({getValue: () => comment}),
						label: 'Copy comment',
					});
				}

				const status =
					single &&
					Internals.getPropStatusesCtx(
						propStatusesRef.current,
						single.nodePathInfo.sequenceSubscriptionKey,
					);
				if (canEdit && single && status?.children?.status === 'static') {
					markerItems.push(
						action(
							'edit-marker-comment',
							comment ? 'Edit comment' : 'Add comment',
							() => {
								selection.current.selectItem({
									type: 'marker-prop',
									key: 'children',
									nodePathInfo: single.nodePathInfo,
								});
							},
						),
					);
				}

				const [current] = getEditorMarkers([track]);
				for (const {id, label, goTo} of getMarkerNavigation(
					current,
					timelineRefs.getCurrentDuration(),
					timelineRefs,
				)) {
					if (goTo) markerItems.push(action(id, label, goTo));
				}
			}

			if (canEdit) {
				if (markerItems.length > 0) {
					markerItems.push({type: 'divider', id: 'edit-marker'});
				}

				markerItems.push({
					...action('marker-colors', 'Color', noop),
					disabled: colorItems.length === 0,
					subMenu: {
						leaveLeftSpace: true,
						preselectIndex: 0,
						items: colorItems,
					},
				});
				if (single) {
					markerItems.push({
						...action(
							'convert-marker',
							isRange ? 'Convert to point' : 'Convert to range',
							() => {
								const change = getRangeConversionChange();
								if (change)
									return saveChanges(
										[change],
										isRange
											? 'Marker-to-Point Conversion'
											: 'Marker-to-Range Conversion',
										isRange
											? 'Could not convert marker to point'
											: 'Could not convert marker to range',
									);
							},
						),
						disabled: getRangeConversionChange() === null,
					});
				}

				markerItems.push(
					{type: 'divider', id: 'delete-marker-divider'},
					{
						...action(
							'delete-marker',
							items.length > 1
								? `Delete ${items.length} markers`
								: menuType === 'inspector'
									? 'Delete marker'
									: 'Delete',
							() => deleteTimelineItems(items),
						),
						keyHint: getPrimaryKeyboardShortcutLabel('deleteSelection'),
					},
				);
			}

			if (sourceItems.length > 0 && markerItems.length > 0) {
				sourceItems.push({type: 'divider', id: 'marker-source-divider'});
			}

			return [...sourceItems, ...markerItems];
		},
		[
			calculateTimeline,
			canEditSource,
			canOpenInEditor,
			defaultEditorId,
			defaultEditorName,
			selection,
			deleteTimelineItems,
			overrideIdToNodePathMappingsRef,
			previewServerState,
			propStatusesRef,
			sequencesRef,
			showFrames,
			takePreview,
			timelineRefs,
		],
	);
};
