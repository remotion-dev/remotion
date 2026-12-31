import {
	EditorInternals,
	getEditorMarkers,
	getEditorSequenceSourceLocation,
} from '@remotion/sdk';
import React, {
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
} from 'react';
import {Internals, type CanUpdateSequencePropsResponse} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {
	LIGHT_TEXT,
	TIMELINE_BACKGROUND_COLOR,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_50,
} from '../../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVER_GROUP_CLASS_NAME,
	HOVER_GROUP_REVEAL_KEEP_SPACE_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../../helpers/hoverable';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {isCompositionStill} from '../../helpers/is-composition-still';
import {useKeybinding} from '../../helpers/use-keybinding';
import {EllipsisIcon} from '../../icons/ellipsis';
import {MarkerIcon} from '../../icons/marker';
import {useZIndex} from '../../state/z-index';
import {ActionTooltip, ClippedTextTooltip} from '../ActionTooltip';
import {ContextMenu} from '../ContextMenu';
import {InlineDropdown} from '../InlineDropdown';
import {
	INSPECTOR_CONTROL_MARGIN,
	INSPECTOR_CONTROL_PADDING,
} from '../InspectorPanelLayout';
import {COMPACT_CONTROL_ROW_HEIGHT} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {
	formatMarkerTimes,
	getMarkerNavigation,
} from '../Timeline/marker-navigation';
import {
	getMarkersWithPending,
	usePendingMarkerInsertions,
} from '../Timeline/pending-markers';
import {PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR} from '../Timeline/should-clear-selection-on-pointer-down';
import {useTimelineRefs} from '../Timeline/timeline-refs';
import {
	getTimelineSelectionInteraction,
	getTimelineSelectionKey,
	isTimelineSelectionModifierEvent,
	TIMELINE_HOVER_BACKGROUND,
	TIMELINE_SELECTED_BACKGROUND,
	TimelineSelectionOrderProvider,
	useTimelineMarkerSelection,
	useTimelineSelection,
	useTimelineSelectionCanSelect,
} from '../Timeline/TimelineSelection';
import type {InlineTextSession} from '../Timeline/TimelineTextContentField';
import {TimelineTickFormatContext} from '../Timeline/TimelineTickFormatProvider';
import {useAddMarker} from '../Timeline/use-add-marker';
import {
	getMarkerSectionMenuItems,
	useMarkerContextMenu,
} from '../Timeline/use-marker-context-menu';
import {useTimelineModel} from '../Timeline/use-timeline-model';
import {CollapsibleInspectorSectionHeader} from './CollapsibleInspectorSectionHeader';
import {
	InspectorQuickAction,
	InspectorQuickActionsSection,
	InspectorSection,
	inspectorActionIconContainerStyle,
} from './common';
import {
	InlineMarkerEditor,
	MARKER_COMMENT_PLACEHOLDER,
	markerCommentTextStyle,
} from './InlineMarkerEditor';
import {sectionHeaderActionIcon, sectionHeaderActionStyle} from './styles';
import {useInspectorSectionExpanded} from './use-inspector-section-expanded';

const row: React.CSSProperties = {
	marginInline: INSPECTOR_CONTROL_MARGIN,
	borderRadius: 4,
	minWidth: 0,
	...hoverableStyle({
		idleBackground: TRANSPARENT,
		hoverBackground: TIMELINE_HOVER_BACKGROUND,
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
};

const selectedRow: React.CSSProperties = {
	...row,
	backgroundColor: TIMELINE_SELECTED_BACKGROUND,
	color: WHITE,
};

const header: React.CSSProperties = {
	gridArea: '1 / 1',
	alignSelf: 'start',
	zIndex: 1,
	pointerEvents: 'none',
	display: 'flex',
	alignItems: 'center',
	minHeight: COMPACT_CONTROL_ROW_HEIGHT,
	paddingInline: INSPECTOR_CONTROL_PADDING,
	gap: 8,
};

const markerButton: React.CSSProperties = {
	background: TRANSPARENT,
	border: 'none',
	borderRadius: 4,
	cursor: 'default',
	display: 'block',
	margin: 0,
	padding: `${COMPACT_CONTROL_ROW_HEIGHT}px 0 0`,
	color: 'inherit',
	width: '100%',
	textAlign: 'left',
};

const markerText: React.CSSProperties = {
	...markerCommentTextStyle,
	display: '-webkit-box',
	WebkitBoxOrient: 'vertical',
	color: 'inherit',
	cursor: 'default',
	marginInline: INSPECTOR_CONTROL_PADDING,
	marginBottom: INSPECTOR_CONTROL_PADDING,
	overflow: 'hidden',
	overflowWrap: 'anywhere',
	whiteSpace: 'pre-wrap',
};

const iconContainer: React.CSSProperties = {
	...inspectorActionIconContainerStyle,
	height: COMPACT_CONTROL_ROW_HEIGHT,
	width: 24,
	marginInline: -3,
};

const timecode: React.CSSProperties = {
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	fontSize: 12,
	fontVariantNumeric: 'tabular-nums',
	lineHeight: '18px',
	marginRight: 'auto',
	userSelect: 'none',
	WebkitUserSelect: 'none',
};

const useInspectorMarkers = () => {
	const {calculation, videoConfig} = useTimelineModel();
	const insertions = usePendingMarkerInsertions();
	const timelineRefs = useTimelineRefs();
	const canSelect = useTimelineSelectionCanSelect();
	const {showFrames} = useContext(TimelineTickFormatContext);

	return useMemo(() => {
		if (!videoConfig || isCompositionStill(videoConfig)) return [];
		const {durationInFrames, fps} = videoConfig;
		return getMarkersWithPending(
			videoConfig.id,
			getEditorMarkers(calculation.tracks),
			insertions,
		).map((marker, index) => {
			const {track, from} = marker;
			const nodePathInfo = track?.nodePathInfo;
			const selection =
				canSelect && nodePathInfo
					? {type: 'marker' as const, nodePathInfo}
					: null;
			const times = getMarkerNavigation(
				marker.track === null
					? {...marker, endFrame: from + marker.durationInFrames - 1}
					: marker,
				durationInFrames,
				timelineRefs,
			);
			return {
				...marker,
				index,
				selection,
				buttonRef: React.createRef<HTMLButtonElement>(),
				time: formatMarkerTimes(times, fps, showFrames),
				goToStart: times[0].goTo,
			};
		});
	}, [
		calculation.tracks,
		canSelect,
		insertions,
		showFrames,
		timelineRefs,
		videoConfig,
	]);
};

const MarkerRow: React.FC<{
	readonly marker: ReturnType<typeof useInspectorMarkers>[number];
	readonly session: InlineTextSession | null;
	readonly getMarkerMenuItems: ReturnType<typeof useMarkerContextMenu>;
	readonly canEdit: boolean;
}> = React.memo(({marker, getMarkerMenuItems, canEdit, session}) => {
	const {
		buttonRef,
		track,
		children: comment,
		name,
		color,
		selection,
		time,
		goToStart,
	} = marker;
	const {selected, selectedMarkers, commentSelection, onSelect, selectItem} =
		useTimelineMarkerSelection(selection?.nodePathInfo ?? null);
	const {tabIndex} = useZIndex();
	const rowRef = useRef<HTMLDivElement>(null);
	const textRef = useRef<HTMLSpanElement>(null);
	const labelRef = useRef<HTMLSpanElement>(null);
	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const single = selected && selectedMarkers.length === 1;
	const canEditMarker =
		canEdit && selection !== null && Boolean(track?.sequence.controls);
	const canEditComment =
		canEditMarker &&
		Internals.getPropStatusesCtx(
			propStatuses,
			selection.nodePathInfo.sequenceSubscriptionKey,
		)?.children?.status === 'static';
	const editing =
		canEditMarker && commentSelection !== null && session !== null;
	const content = comment ?? name;
	const text = content ?? MARKER_COMMENT_PLACEHOLDER;
	const rowStyle = selected && !commentSelection ? selectedRow : row;

	useLayoutEffect(() => {
		if (single) {
			rowRef.current?.scrollIntoView({block: 'nearest'});
		}
	}, [single, editing, marker.index]);

	const getMenu = (menuType: 'inspector' | 'color'): ComboboxValue[] => {
		if (!track) return [];
		if ((!selected || commentSelection) && selection) {
			onSelect({mode: 'replace'});
		}

		const items = selected ? selectedMarkers : selection ? [selection] : [];
		return getMarkerMenuItems({items, track, menuType});
	};

	const getInspectorMenu = () => getMenu('inspector');

	const glyph = (
		<MarkerIcon
			edge="point"
			fill={color}
			stroke={selected ? WHITE : TIMELINE_BACKGROUND_COLOR}
		/>
	);
	const markerHeader = (
		<div style={editing ? {...header, pointerEvents: 'auto'} : header}>
			<span style={iconContainer}>
				{canEditMarker ? (
					<ActionTooltip
						label="Change marker color"
						shortcut={null}
						delay={500}
						dismissOnClick
					>
						<InlineDropdown
							placement="cursor"
							renderAction={() => glyph}
							getItems={() => getMenu('color')}
							variant={null}
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							aria-haspopup="menu"
							aria-label="Change marker color"
							aria-description={text + ' at ' + time}
						/>
					</ActionTooltip>
				) : (
					glyph
				)}
			</span>
			<span style={timecode}>{time}</span>
			{canEditMarker ? (
				<div
					className={
						single ? undefined : HOVER_GROUP_REVEAL_KEEP_SPACE_CLASS_NAME
					}
				>
					<InlineDropdown
						placement="cursor"
						style={sectionHeaderActionStyle}
						renderAction={(iconColor) => (
							<EllipsisIcon
								fill={iconColor}
								svgProps={{style: sectionHeaderActionIcon}}
							/>
						)}
						getItems={getInspectorMenu}
						variant={null}
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						aria-label="Marker actions"
						aria-description={text + ' at ' + time}
						aria-haspopup="menu"
					/>
				</div>
			) : null}
		</div>
	);

	return (
		<div
			ref={rowRef}
			role="group"
			aria-label={`Marker at ${time}`}
			aria-busy={track === null}
			{...{[PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR]: 'true'}}
			className={selected ? '__remotion-selected-marker' : HOVERABLE_CLASS_NAME}
			style={track === null ? {...rowStyle, opacity: 0.6} : rowStyle}
		>
			<ContextMenu
				getItems={getInspectorMenu}
				className={HOVER_GROUP_CLASS_NAME}
				style={{color: 'inherit', display: 'grid'}}
			>
				{markerHeader}
				{editing ? null : (
					<ClippedTextTooltip
						label={text}
						overflowTarget={textRef}
						delay={500}
						dismissOnClick
						shortcut={null}
						triggerStyle={{
							display: 'block',
							color: 'inherit',
							gridArea: '1 / 1',
							minWidth: 0,
						}}
					>
						<button
							ref={buttonRef}
							type="button"
							tabIndex={tabIndex}
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							aria-pressed={selected}
							aria-label={`Select marker at ${time}, ${text}`}
							disabled={!selection}
							onClick={(event) => {
								const interaction = getTimelineSelectionInteraction(event);
								if (interaction.mode === 'replace') {
									goToStart?.();
									if (
										canEditComment &&
										(event.target === labelRef.current || event.detail === 0)
									) {
										selectItem({
											type: 'marker-prop',
											key: 'children',
											nodePathInfo: selection.nodePathInfo,
										});
										return;
									}

									event.currentTarget.focus({preventScroll: true});
								}

								onSelect(interaction);
							}}
							style={markerButton}
						>
							<span
								ref={textRef}
								style={{
									...markerText,
									WebkitLineClamp: single ? 'unset' : 3,
								}}
							>
								<span
									ref={labelRef}
									style={{
										...markerCommentTextStyle,
										color: content === null ? WHITE_ALPHA_50 : 'inherit',
										cursor: canEditComment ? 'text' : 'default',
									}}
								>
									{text}
								</span>
							</span>
						</button>
					</ClippedTextTooltip>
				)}
			</ContextMenu>
			{editing && track ? (
				<InlineMarkerEditor
					track={track}
					session={session}
					selection={commentSelection}
				/>
			) : null}
		</div>
	);
});

type InspectorMarker = ReturnType<typeof useInspectorMarkers>[number];

type EditedMarkerSnapshot = {
	readonly editRevision: number;
	readonly nodePathKey: string;
	readonly absolutePath: string;
	readonly markerId: string;
	readonly signature: string;
	readonly propStatus: CanUpdateSequencePropsResponse | null;
};

type PreviousMarkerEntry = {
	readonly nodePathKey: string;
	readonly absolutePath: string;
	readonly signature: string;
};

const getMarkerNodePathKey = (marker: InspectorMarker): string | null => {
	const key = marker.selection?.nodePathInfo.sequenceSubscriptionKey;
	return key ? Internals.makeSequencePropsSubscriptionKey(key) : null;
};

const getMarkerAbsolutePath = (marker: InspectorMarker): string | null => {
	const key = marker.selection?.nodePathInfo.sequenceSubscriptionKey;
	if (key) return key.absolutePath;
	if (!marker.track) return null;
	return getEditorSequenceSourceLocation(marker.track)?.fileName ?? null;
};

// Build identity strictly from raw JSX runtime values so status-first commits
// and live drag overrides never corrupt marker matching.
const getMarkerRuntimeSignature = (marker: InspectorMarker): string | null => {
	if (!marker.track) return null;
	const runtime = marker.track.sequence.controls?.runtimeValues.getSnapshot();
	const from =
		runtime && typeof runtime.from === 'number' ? runtime.from : marker.from;
	const durationInFrames =
		runtime && typeof runtime.durationInFrames === 'number'
			? runtime.durationInFrames
			: marker.durationInFrames;
	const name =
		runtime && 'name' in runtime
			? typeof runtime.name === 'string'
				? runtime.name
				: null
			: marker.name;
	const sourceComment =
		runtime && 'children' in runtime
			? typeof runtime.children === 'string'
				? runtime.children
				: null
			: marker.children;
	const color =
		runtime && typeof runtime.color === 'string' ? runtime.color : marker.color;
	return JSON.stringify([from, durationInFrames, name, sourceComment, color]);
};

export const CompositionMarkersSection: React.FC = React.memo(() => {
	const {getCurrentFrame} = useTimelineRefs();
	const {canShowAddMarker, canAddMarker, addMarker} = useAddMarker();
	const markers = useInspectorMarkers();
	const getMarkerMenuItems = useMarkerContextMenu();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const visualModeSetters = useContext(Internals.VisualModeSettersContext);
	const canEdit =
		previewServerState.type === 'connected' && isStudioInteractivityEnabled();
	const {
		selectedItems,
		getSnapshot,
		getPanelSelectionRevision,
		selectItems,
		isSelected,
		remapSelectionNodePaths,
		clearSelection,
		inspectorRevealRequest,
		consumeInspectorRevealRequest,
	} = useTimelineSelection();
	const keybindings = useKeybinding();
	const [expanded, setExpanded] = useInspectorSectionExpanded(
		'composition-markers',
	);
	const selection = selectedItems.find(EditorInternals.isMarkerSelection);
	const editRevision =
		selection?.type === 'marker-prop' ? getPanelSelectionRevision() : null;
	const selectedCommentNodePath =
		selection?.type === 'marker-prop'
			? selection.nodePathInfo.sequenceSubscriptionKey
			: null;
	const selectedCommentNodePathKey = selectedCommentNodePath
		? Internals.makeSequencePropsSubscriptionKey(selectedCommentNodePath)
		: null;
	const editedMarkerRef = useRef<EditedMarkerSnapshot | null>(null);
	const previousMarkersRef = useRef<readonly PreviousMarkerEntry[]>([]);
	const pendingRemapRef = useRef<{
		readonly editRevision: number;
		readonly fromKey: string;
	} | null>(null);

	let remappedMarker: InspectorMarker | null = null;
	let waitingForNodePath = false;
	let editedMarkerRemoved = false;
	const editedMarker = editedMarkerRef.current;
	if (
		editRevision !== null &&
		selectedCommentNodePathKey !== null &&
		editedMarker !== null &&
		editedMarker.editRevision === editRevision &&
		editedMarker.nodePathKey === selectedCommentNodePathKey
	) {
		const markerAtSelectedPath =
			markers.find(
				(marker) => getMarkerNodePathKey(marker) === selectedCommentNodePathKey,
			) ?? null;
		const selectedPathSignature = markerAtSelectedPath
			? getMarkerRuntimeSignature(markerAtSelectedPath)
			: null;
		const stayedAtSamePath =
			markerAtSelectedPath !== null &&
			selectedPathSignature === editedMarker.signature;
		if (!stayedAtSamePath) {
			const previousMarkerKeys = new Set(
				previousMarkersRef.current.map(
					(entry) => `${entry.nodePathKey}\0${entry.signature}`,
				),
			);
			const sameInstance =
				markers.find((marker) => {
					const key = getMarkerNodePathKey(marker);
					return (
						key !== null &&
						key !== selectedCommentNodePathKey &&
						getMarkerAbsolutePath(marker) === editedMarker.absolutePath &&
						marker.markerId === editedMarker.markerId
					);
				}) ?? null;
			if (sameInstance !== null) {
				remappedMarker = sameInstance;
			} else {
				const candidates = markers.filter((marker) => {
					const key = getMarkerNodePathKey(marker);
					if (key === null || key === selectedCommentNodePathKey) return false;
					if (getMarkerAbsolutePath(marker) !== editedMarker.absolutePath) {
						return false;
					}

					const signature = getMarkerRuntimeSignature(marker);
					return (
						signature === editedMarker.signature &&
						!previousMarkerKeys.has(`${key}\0${signature}`)
					);
				});
				if (candidates.length === 1) {
					remappedMarker = candidates[0];
				} else if (candidates.length === 0) {
					const pendingCandidates = markers.filter((marker) => {
						if (getMarkerNodePathKey(marker) !== null) return false;
						const absPath = getMarkerAbsolutePath(marker);
						if (absPath !== null && absPath !== editedMarker.absolutePath) {
							return false;
						}

						return (
							marker.markerId === editedMarker.markerId ||
							getMarkerRuntimeSignature(marker) === editedMarker.signature
						);
					});
					if (pendingCandidates.length === 1) {
						waitingForNodePath = true;
					} else if (
						markerAtSelectedPath === null ||
						(selectedPathSignature !== null &&
							previousMarkersRef.current.some(
								(entry) =>
									entry.absolutePath === editedMarker.absolutePath &&
									entry.nodePathKey !== selectedCommentNodePathKey &&
									entry.signature === selectedPathSignature,
							))
					) {
						editedMarkerRemoved = true;
					}
				}
			}
		}
	}

	const suspendInlineEditor =
		remappedMarker !== null || waitingForNodePath || editedMarkerRemoved;

	pendingRemapRef.current =
		suspendInlineEditor &&
		editRevision !== null &&
		selectedCommentNodePathKey !== null
			? {editRevision, fromKey: selectedCommentNodePathKey}
			: null;

	const session = useMemo((): InlineTextSession | null => {
		if (editRevision === null) return null;
		return {
			draft: null,
			isRemapping: (path) => {
				const pathKey = Internals.makeSequencePropsSubscriptionKey(path);
				if (
					pendingRemapRef.current?.editRevision === editRevision &&
					pendingRemapRef.current.fromKey === pathKey
				) {
					return true;
				}

				const current = getSnapshot().selectedItems[0];
				return (
					current?.type === 'marker-prop' &&
					editRevision === getPanelSelectionRevision() &&
					Internals.makeSequencePropsSubscriptionKey(
						current.nodePathInfo.sequenceSubscriptionKey,
					) !== pathKey
				);
			},
		};
	}, [getSnapshot, getPanelSelectionRevision, editRevision]);

	useLayoutEffect(() => {
		const currentMarkerEntries: PreviousMarkerEntry[] = [];
		for (const marker of markers) {
			const nodePathKey = getMarkerNodePathKey(marker);
			const absolutePath = getMarkerAbsolutePath(marker);
			const signature = getMarkerRuntimeSignature(marker);
			if (nodePathKey !== null && absolutePath !== null && signature !== null) {
				currentMarkerEntries.push({nodePathKey, absolutePath, signature});
			}
		}

		if (waitingForNodePath && selectedCommentNodePath !== null) {
			visualModeSetters.clearDragOverrides(selectedCommentNodePath);
			pendingRemapRef.current = null;
			return;
		}

		if (editedMarkerRemoved && selectedCommentNodePath !== null) {
			visualModeSetters.clearDragOverrides(selectedCommentNodePath);
			editedMarkerRef.current = null;
			previousMarkersRef.current = currentMarkerEntries;
			pendingRemapRef.current = null;
			clearSelection();
			return;
		}

		if (
			remappedMarker !== null &&
			remappedMarker.selection !== null &&
			selectedCommentNodePath !== null &&
			selectedCommentNodePathKey !== null &&
			editRevision !== null
		) {
			const newKey =
				remappedMarker.selection.nodePathInfo.sequenceSubscriptionKey;
			const newKeyStr = Internals.makeSequencePropsSubscriptionKey(newKey);
			const newSignature = getMarkerRuntimeSignature(remappedMarker);
			const previousPropStatus = editedMarkerRef.current?.propStatus ?? null;
			const current = getSnapshot().selectedItems[0];
			if (
				current?.type === 'marker-prop' &&
				Internals.makeSequencePropsSubscriptionKey(
					current.nodePathInfo.sequenceSubscriptionKey,
				) === selectedCommentNodePathKey
			) {
				if (previousPropStatus !== null) {
					visualModeSetters.setPropStatuses(newKey, () => previousPropStatus);
				}

				visualModeSetters.clearDragOverrides(selectedCommentNodePath);
				remapSelectionNodePaths([
					{
						mutationId: `marker-comment-remap-${editRevision}`,
						timelineSelection: null,
						files: [
							{
								absolutePath: selectedCommentNodePath.absolutePath,
								remappings: [
									{
										oldNodePath: selectedCommentNodePath.nodePath,
										newNodePath: newKey.nodePath,
									},
								],
							},
						],
					},
				]);
			}

			editedMarkerRef.current =
				newSignature !== null
					? {
							editRevision,
							nodePathKey: newKeyStr,
							absolutePath: newKey.absolutePath,
							markerId: remappedMarker.markerId,
							signature: newSignature,
							propStatus: previousPropStatus,
						}
					: null;
			previousMarkersRef.current = currentMarkerEntries;
			pendingRemapRef.current = null;
			return;
		}

		if (
			editRevision === null ||
			selectedCommentNodePath === null ||
			selectedCommentNodePathKey === null
		) {
			editedMarkerRef.current = null;
		} else {
			const selectedMarker =
				markers.find(
					(marker) =>
						getMarkerNodePathKey(marker) === selectedCommentNodePathKey,
				) ?? null;
			const signature = selectedMarker
				? getMarkerRuntimeSignature(selectedMarker)
				: null;
			const existing = editedMarkerRef.current;
			const preserveExistingPropStatus =
				existing !== null &&
				existing.editRevision === editRevision &&
				existing.nodePathKey === selectedCommentNodePathKey &&
				existing.signature === signature &&
				existing.propStatus !== null;
			editedMarkerRef.current =
				selectedMarker !== null && signature !== null
					? {
							editRevision,
							nodePathKey: selectedCommentNodePathKey,
							absolutePath: selectedCommentNodePath.absolutePath,
							markerId: selectedMarker.markerId,
							signature,
							propStatus: preserveExistingPropStatus
								? existing.propStatus
								: (propStatusesRef.current[selectedCommentNodePathKey] ?? null),
						}
					: null;
		}

		previousMarkersRef.current = currentMarkerEntries;
	}, [
		clearSelection,
		editRevision,
		editedMarkerRemoved,
		getSnapshot,
		markers,
		propStatusesRef,
		remapSelectionNodePaths,
		remappedMarker,
		selectedCommentNodePath,
		selectedCommentNodePathKey,
		visualModeSetters,
		waitingForNodePath,
	]);
	const selectedKey = selection ? getTimelineSelectionKey(selection) : null;
	const canNavigate =
		expanded && selectedItems.length === 1 && selection?.type === 'marker';
	const lastSelection = useRef<string | null>(null);
	useLayoutEffect(() => {
		if (selectedKey && !expanded && lastSelection.current !== selectedKey) {
			setExpanded(true);
		}

		lastSelection.current = selectedKey;
	}, [selectedKey, expanded, setExpanded]);

	const focusedMarker = useRef<HTMLButtonElement | null>(null);
	useLayoutEffect(() => {
		const previous = focusedMarker.current;
		const reveal = inspectorRevealRequest?.item.type === 'marker';
		const keepFocus =
			previous &&
			(document.activeElement === previous ||
				(!previous.isConnected && document.activeElement === document.body));
		if (!canNavigate || (!reveal && !keepFocus)) {
			focusedMarker.current = null;
			return;
		}

		const selected = markers.find(
			(marker) => marker.selection && isSelected(marker.selection),
		);
		if (!selected?.buttonRef.current) return;

		focusedMarker.current = selected.buttonRef.current;
		focusedMarker.current.focus({preventScroll: true});
		if (reveal) consumeInspectorRevealRequest(inspectorRevealRequest.token);
	}, [
		canNavigate,
		markers,
		isSelected,
		inspectorRevealRequest,
		consumeInspectorRevealRequest,
	]);

	useEffect(() => {
		if (!canNavigate) return;

		const selectable = markers.filter((marker) => marker.selection !== null);
		const index = selectable.findIndex(
			(marker) => marker.selection && isSelected(marker.selection),
		);
		if (index === -1) return;

		const bindings = ['ArrowUp', 'ArrowDown'].map((key) =>
			keybindings.registerKeybinding({
				event: 'keydown',
				key,
				commandCtrlKey: false,
				preventDefault: false,
				triggerIfInputFieldFocused: false,
				keepRegisteredWhenNotHighestContext: false,
				callback: (event) => {
					if (
						event.defaultPrevented ||
						event.altKey ||
						isTimelineSelectionModifierEvent(event)
					) {
						return;
					}

					event.preventDefault();
					const next = selectable[index + (key === 'ArrowDown' ? 1 : -1)];
					if (!next?.selection) return;

					next.goToStart?.();
					selectItems([next.selection], {revealInInspector: true});
				},
			}),
		);

		return () => {
			for (const binding of bindings) binding.unregister();
		};
	}, [canNavigate, isSelected, keybindings, markers, selectItems]);

	if (!canShowAddMarker && markers.length === 0) return null;

	return (
		<InspectorSection
			expanded={expanded}
			headerRef={null}
			header={
				<ContextMenu getItems={getMarkerSectionMenuItems}>
					<CollapsibleInspectorSectionHeader
						action={null}
						expanded={expanded}
						label="Markers"
						onToggle={() => setExpanded(!expanded)}
					/>
				</ContextMenu>
			}
		>
			<InspectorQuickActionsSection>
				<TimelineSelectionOrderProvider
					items={markers.flatMap((marker) => marker.selection ?? [])}
				>
					{markers.map((marker) => (
						<MarkerRow
							key={marker.markerId}
							marker={marker}
							session={
								!suspendInlineEditor &&
								session &&
								marker.selection &&
								isSelected(marker.selection)
									? session
									: null
							}
							getMarkerMenuItems={getMarkerMenuItems}
							canEdit={canEdit}
						/>
					))}
				</TimelineSelectionOrderProvider>
				{canShowAddMarker ? (
					<InspectorQuickAction
						disabled={!canAddMarker}
						onClick={() =>
							addMarker({
								rulerPreviewId: null,
								from: getCurrentFrame(),
								durationInFrames: 1,
								name: null,
								children: null,
								color: null,
							})
						}
						renderIcon={(color) => (
							<MarkerIcon edge="point" fill="none" stroke={color} />
						)}
					>
						Add marker
					</InspectorQuickAction>
				) : null}
			</InspectorQuickActionsSection>
		</InspectorSection>
	);
});
