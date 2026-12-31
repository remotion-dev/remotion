import {EditorInternals, getEditorMarkers} from '@remotion/sdk';
import React, {
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
} from 'react';
import {Internals} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {
	LIGHT_TEXT,
	TIMELINE_BACKGROUND_COLOR,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_50,
} from '../../helpers/colors';
import {getExternalSourceRevision} from '../../helpers/external-source-changes';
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
	type DetachedMarkerEdit,
	InlineMarkerEditor,
	MARKER_COMMENT_PLACEHOLDER,
	markerCommentTextStyle,
} from './InlineMarkerEditor';
import {sectionHeaderActionIcon, sectionHeaderActionStyle} from './styles';
import {
	UnsavedMarkerComment,
	useUnsavedMarkerComments,
} from './UnsavedMarkerComment';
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
	const drafts = useUnsavedMarkerComments(videoConfig?.id ?? null);
	const timelineRefs = useTimelineRefs();
	const canSelect = useTimelineSelectionCanSelect();
	const {showFrames} = useContext(TimelineTickFormatContext);

	const markers = useMemo(() => {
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
			const timedMarker =
				marker.track === null
					? {...marker, endFrame: from + marker.durationInFrames - 1}
					: marker;
			const times = getMarkerNavigation(
				timedMarker,
				durationInFrames,
				timelineRefs,
			);
			return {
				...timedMarker,
				compositionId: videoConfig.id,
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

	return {markers, drafts, compositionId: videoConfig?.id};
};

type InspectorMarker = ReturnType<
	typeof useInspectorMarkers
>['markers'][number];

const matchesMarker = (marker: InspectorMarker, original: InspectorMarker) =>
	marker.selection?.nodePathInfo.sequenceSubscriptionKey.absolutePath ===
		original.selection?.nodePathInfo.sequenceSubscriptionKey.absolutePath &&
	marker.track?.localStart === original.track?.localStart &&
	marker.durationInFrames === original.durationInFrames &&
	marker.name === original.name &&
	marker.children === original.children &&
	marker.color === original.color;

const MarkerRow: React.FC<{
	readonly marker: InspectorMarker;
	readonly rowIndex: number;
	readonly editing: boolean;
	readonly detached: DetachedMarkerEdit | null;
	readonly getMarkerMenuItems: ReturnType<typeof useMarkerContextMenu>;
	readonly canEdit: boolean;
}> = React.memo((props) => {
	const {marker, rowIndex, getMarkerMenuItems, canEdit, editing, detached} =
		props;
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
	const content = comment ?? name;
	const text = content ?? MARKER_COMMENT_PLACEHOLDER;
	const rowStyle = selected && !commentSelection ? selectedRow : row;

	useLayoutEffect(() => {
		if (single) {
			rowRef.current?.scrollIntoView({block: 'nearest'});
		}
	}, [single, editing, rowIndex]);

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
			{editing ? (
				<InlineMarkerEditor
					track={track}
					comment={comment}
					compositionId={marker.compositionId}
					detached={detached}
				/>
			) : null}
		</div>
	);
});

export const CompositionMarkersSection: React.FC = React.memo(() => {
	const {getCurrentFrame} = useTimelineRefs();
	const {canShowAddMarker, canAddMarker, addMarker} = useAddMarker();
	const {markers, drafts, compositionId} = useInspectorMarkers();
	const getMarkerMenuItems = useMarkerContextMenu();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const canEdit =
		previewServerState.type === 'connected' && isStudioInteractivityEnabled();
	const {
		selectedItems,
		getSnapshot,
		getPanelSelectionRevision,
		selectItems,
		isSelected,
		inspectorRevealRequest,
		consumeInspectorRevealRequest,
	} = useTimelineSelection();
	const keybindings = useKeybinding();
	const [expanded, setExpanded] = useInspectorSectionExpanded(
		'composition-markers',
	);
	const selection = selectedItems.find(EditorInternals.isMarkerSelection);
	const revision = getPanelSelectionRevision();
	const [remappedRow, setRemappedRow] = React.useState<{
		readonly markerId: string;
		readonly key: string;
	} | null>(null);
	const [edit, setEdit] = React.useState<{
		readonly key: string;
		readonly waitingForMatch: boolean;
		readonly revision: number;
		readonly markerCount: number;
		readonly marker: InspectorMarker;
		readonly unique: boolean;
		readonly sourceRevision: number;
	} | null>(null);
	if (
		edit?.revision !== revision ||
		edit.marker.compositionId !== compositionId
	) {
		const marker =
			selection?.type === 'marker-prop'
				? markers.find((item) => item.selection && isSelected(item.selection))
				: null;
		if (canEdit && marker?.track?.sequence.controls && marker.selection) {
			setEdit({
				revision,
				key:
					remappedRow?.markerId === marker.markerId
						? remappedRow.key
						: marker.markerId,
				waitingForMatch: false,
				markerCount: markers.length,
				marker,
				unique:
					markers.filter((item) => matchesMarker(item, marker)).length === 1,
				sourceRevision: getExternalSourceRevision(
					marker.selection.nodePathInfo.sequenceSubscriptionKey.absolutePath,
				),
			});
		} else if (edit) {
			setEdit(null);
		}
	}

	let rows = markers;
	let detached: DetachedMarkerEdit | null = null;
	let editingRow: InspectorMarker | null = null;
	if (edit && edit.marker.selection) {
		const matches =
			selection?.type === 'marker-prop' || edit.waitingForMatch
				? markers.filter((item) => matchesMarker(item, edit.marker))
				: [];
		if (edit.unique && matches.length === 1) {
			editingRow = matches[0];
		} else if (
			getExternalSourceRevision(
				edit.marker.selection.nodePathInfo.sequenceSubscriptionKey.absolutePath,
			) === edit.sourceRevision
		) {
			editingRow =
				matches.find((item) => item.selection && isSelected(item.selection)) ??
				null;
		}

		if (!editingRow) {
			editingRow = {...edit.marker, selection: null, track: null};
			rows = markers.slice();
			rows.splice(edit.marker.index, 0, editingRow);
			const {from, endFrame, name, color} = edit.marker;
			const durationInFrames = endFrame - from + 1;
			detached = {
				finish: () => setEdit(null),
				marker:
					edit.unique &&
					markers.length < edit.markerCount &&
					Number.isInteger(from) &&
					from >= 0 &&
					Number.isInteger(durationInFrames) &&
					durationInFrames > 0
						? {from, durationInFrames, name, color}
						: null,
			};
		}
	}

	useLayoutEffect(() => {
		if (
			!edit ||
			!editingRow ||
			getPanelSelectionRevision() !== edit.revision ||
			getSnapshot().selectedItems[0] !== selection
		)
			return;
		if (editingRow.selection) {
			if (isSelected(editingRow.selection)) return;
			selectItems([
				{
					type: 'marker-prop',
					key: 'children',
					nodePathInfo: editingRow.selection.nodePathInfo,
				},
			]);
		} else {
			if (!selection) return;
			selectItems([]);
		}

		setEdit({
			...edit,
			revision: getPanelSelectionRevision(),
			waitingForMatch: !editingRow.selection,
		});
	}, [
		edit,
		editingRow,
		selection,
		isSelected,
		selectItems,
		getSnapshot,
		getPanelSelectionRevision,
	]);

	if (edit && editingRow && !detached) {
		if (edit.key === editingRow.markerId) {
			if (remappedRow) setRemappedRow(null);
		} else if (
			remappedRow?.markerId !== editingRow.markerId ||
			remappedRow.key !== edit.key
		) {
			setRemappedRow({
				markerId: editingRow.markerId,
				key: edit.key,
			});
		}
	}

	const preservedRow =
		editingRow ??
		(remappedRow &&
			markers.find((item) => item.markerId === remappedRow.markerId));
	const preservedKey = edit?.key ?? remappedRow?.key;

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

	const headerRef = useRef<HTMLDivElement>(null);
	const lastDraftCount = useRef(drafts.length);
	useLayoutEffect(() => {
		if (drafts.length > lastDraftCount.current && !selection) {
			headerRef.current?.scrollIntoView({block: 'nearest'});
		}

		lastDraftCount.current = drafts.length;
	}, [drafts.length, selection]);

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

	if (!canShowAddMarker && rows.length === 0 && drafts.length === 0)
		return null;

	return (
		<InspectorSection
			expanded={expanded}
			headerRef={headerRef}
			header={
				<ContextMenu getItems={getMarkerSectionMenuItems}>
					<CollapsibleInspectorSectionHeader
						action={
							!expanded && drafts.length > 0 ? (
								<span style={timecode}>{drafts.length} unsaved</span>
							) : null
						}
						expanded={expanded}
						label="Markers"
						onToggle={() => setExpanded(!expanded)}
					/>
				</ContextMenu>
			}
		>
			<InspectorQuickActionsSection>
				{drafts.map((draft) => {
					const {marker} = draft;
					return (
						<UnsavedMarkerComment
							key={draft.id}
							draft={draft}
							onRecreate={
								marker &&
								canAddMarker &&
								!markers.some((item) => item.from === marker.from)
									? () =>
											addMarker({
												...marker,
												children: draft.value,
												rulerPreviewId: null,
											})
									: null
							}
						/>
					);
				})}
				<TimelineSelectionOrderProvider
					items={markers.flatMap((marker) => marker.selection ?? [])}
				>
					{rows.map((marker, index) => (
						<MarkerRow
							key={
								marker === preservedRow
									? preservedKey
									: marker.markerId === preservedKey
										? `replaced-${marker.markerId}`
										: marker.markerId
							}
							marker={marker}
							rowIndex={drafts.length + index}
							editing={marker === editingRow}
							detached={marker === editingRow ? detached : null}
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
