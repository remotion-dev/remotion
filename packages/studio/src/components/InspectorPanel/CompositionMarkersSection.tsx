import {getEditorMarkers} from '@remotion/sdk';
import React, {useContext, useLayoutEffect, useMemo, useRef} from 'react';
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
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../../helpers/hoverable';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {isCompositionStill} from '../../helpers/is-composition-still';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';
import {EllipsisIcon} from '../../icons/ellipsis';
import {MarkerIcon} from '../../icons/marker';
import {renderFrame} from '../../state/render-frame';
import {ActionTooltip, ClippedTextTooltip} from '../ActionTooltip';
import {ContextMenu} from '../ContextMenu';
import {InlineDropdown} from '../InlineDropdown';
import {
	INSPECTOR_CONTROL_MARGIN,
	INSPECTOR_CONTROL_PADDING,
} from '../InspectorPanelLayout';
import {COMPACT_CONTROL_ROW_HEIGHT} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {getCurrentFrame} from '../Timeline/imperative-state';
import {
	getMarkerInsertions,
	getMarkersWithPending,
	subscribeToPendingMarkers,
} from '../Timeline/pending-markers';
import {PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR} from '../Timeline/should-clear-selection-on-pointer-down';
import {
	getTimelineSelectionInteraction,
	getTimelineSelectionKey,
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
	getMarkerTimes,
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
	padding: 0,
	color: 'inherit',
	width: '100%',
	textAlign: 'left',
};

const markerText: React.CSSProperties = {
	display: '-webkit-box',
	WebkitBoxOrient: 'vertical',
	fontFamily: 'sans-serif',
	fontSize: 13,
	lineHeight: '18px',
	marginInline: INSPECTOR_CONTROL_PADDING,
	marginBottom: INSPECTOR_CONTROL_PADDING,
	overflow: 'hidden',
	overflowWrap: 'anywhere',
	whiteSpace: 'pre-wrap',
};

const getCommentCaret = (
	event: React.MouseEvent<HTMLButtonElement>,
	text: HTMLSpanElement | null,
	comment: string | null,
) => {
	if (!comment) return 0;
	if (!text || event.target !== text) return comment.length;

	const {clientX, clientY} = event;
	const position = document.caretPositionFromPoint?.(clientX, clientY);
	if (position?.offsetNode === text.firstChild) return position.offset;

	const range = document.caretRangeFromPoint?.(clientX, clientY);
	return range?.startContainer === text.firstChild
		? range.startOffset
		: comment.length;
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
};

const useInspectorMarkers = () => {
	const {calculation, videoConfig} = useTimelineModel();
	const insertions = useSyncExternalStore(
		subscribeToPendingMarkers,
		getMarkerInsertions,
		getMarkerInsertions,
	);
	const canSelect = useTimelineSelectionCanSelect();
	const {showFrames} = useContext(TimelineTickFormatContext);

	return useMemo(() => {
		if (!videoConfig || isCompositionStill(videoConfig)) return [];
		const {durationInFrames, fps} = videoConfig;
		const format = (frame: number) =>
			showFrames ? `${Math.round(frame)}f` : renderFrame(frame, fps);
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
			const times = getMarkerTimes(
				marker.track === null
					? {...marker, endFrame: from + marker.durationInFrames - 1}
					: marker,
				durationInFrames,
			);
			return {
				...marker,
				index,
				selection,
				time: times.map(({position}) => format(position)).join(' – '),
				goToStart: times[0].goTo,
			};
		});
	}, [calculation.tracks, canSelect, insertions, showFrames, videoConfig]);
};

const MarkerRow: React.FC<{
	readonly marker: ReturnType<typeof useInspectorMarkers>[number];
	readonly getMarkerMenuItems: ReturnType<typeof useMarkerContextMenu>;
	readonly canEdit: boolean;
}> = React.memo(({marker, getMarkerMenuItems, canEdit}) => {
	const {
		track,
		children: comment,
		name,
		color,
		selection,
		time,
		goToStart,
	} = marker;
	const {selected, selectedItems, onSelect, selectItem, clearSelection} =
		useTimelineMarkerSelection(selection?.nodePathInfo ?? null);
	const rowRef = useRef<HTMLDivElement>(null);
	const markerButtonRef = useRef<HTMLButtonElement>(null);
	const focusAfterDone = useRef(false);
	const pendingCaret = useRef<number | null>(null);
	const textRef = useRef<HTMLSpanElement>(null);
	const single = selected && selectedItems.length === 1;
	const showControls =
		selected && canEdit && track?.sequence.controls && selection;
	const editing = single && showControls;
	const content = comment ?? name ?? (track === null ? 'Adding marker…' : null);
	const text = content ?? MARKER_COMMENT_PLACEHOLDER;

	useLayoutEffect(() => {
		if (single) {
			rowRef.current?.scrollIntoView({block: 'nearest'});
			return;
		}

		pendingCaret.current = null;
		if (focusAfterDone.current) {
			focusAfterDone.current = false;
			markerButtonRef.current?.focus({preventScroll: true});
		}
	}, [single, marker.index]);

	const done = () => {
		focusAfterDone.current = true;
		clearSelection();
	};

	const getMenu = (menuType: 'inspector' | 'color'): ComboboxValue[] => {
		if (!track) return [];
		const items = selected
			? selectedItems.filter((item) => item.type === 'marker')
			: selection
				? [selection]
				: [];
		return getMarkerMenuItems({items, track, menuType});
	};

	const getItems = () => {
		if (!selected && selection) {
			onSelect({mode: 'replace'});
		}

		return getMenu('inspector');
	};

	const glyph = (
		<MarkerIcon
			edge="point"
			fill={color}
			stroke={selected ? WHITE : TIMELINE_BACKGROUND_COLOR}
		/>
	);
	const markerHeader = (
		<span style={header}>
			<span style={iconContainer}>
				{showControls ? (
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
			{editing ? (
				<InlineDropdown
					placement="cursor"
					style={sectionHeaderActionStyle}
					renderAction={(iconColor) => (
						<EllipsisIcon
							fill={iconColor}
							svgProps={{style: sectionHeaderActionIcon}}
						/>
					)}
					getItems={getItems}
					variant={null}
					className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
					aria-label="Marker actions"
					aria-haspopup="menu"
				/>
			) : null}
		</span>
	);

	return (
		<div
			ref={rowRef}
			role="group"
			aria-label={`Marker at ${time}`}
			{...{[PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR]: 'true'}}
			className={selected ? undefined : HOVERABLE_CLASS_NAME}
			style={selected ? selectedRow : row}
		>
			<ContextMenu getItems={getItems} style={{color: 'inherit'}}>
				{showControls ? markerHeader : null}
				{editing ? null : (
					<ClippedTextTooltip
						label={text}
						overflowTarget={textRef}
						delay={500}
						dismissOnClick
						shortcut={null}
						triggerStyle={{display: 'block', color: 'inherit'}}
					>
						<button
							ref={markerButtonRef}
							type="button"
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							aria-pressed={selected}
							aria-label={`Select marker at ${time}, ${text}`}
							disabled={!selection}
							onClick={(event) => {
								const interaction = getTimelineSelectionInteraction(event);
								if (interaction.mode === 'replace') {
									goToStart?.();
									if (event.detail === 0 && selection && canEdit) {
										selectItem(selection, interaction, [], {
											revealInInspector: true,
										});
										return;
									}

									if (selection && canEdit) {
										pendingCaret.current = getCommentCaret(
											event,
											textRef.current,
											comment,
										);
									}
								}

								onSelect(interaction);
							}}
							style={markerButton}
						>
							{showControls ? null : markerHeader}
							<span
								ref={textRef}
								style={{
									...markerText,
									WebkitLineClamp: single ? 'unset' : 3,
									color: content === null ? WHITE_ALPHA_50 : 'inherit',
								}}
							>
								{text}
							</span>
						</button>
					</ClippedTextTooltip>
				)}
			</ContextMenu>
			{editing ? (
				<InlineMarkerEditor
					track={track}
					selection={selection}
					pendingCaret={pendingCaret}
					onDone={done}
				/>
			) : null}
		</div>
	);
});

export const CompositionMarkersSection: React.FC = React.memo(() => {
	const {canShowAddMarker, canAddMarker, addMarker} = useAddMarker();
	const markers = useInspectorMarkers();
	const getMarkerMenuItems = useMarkerContextMenu();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const canEdit =
		previewServerState.type === 'connected' && isStudioInteractivityEnabled();
	const {selectedItems, inspectorRevealRequest} = useTimelineSelection();
	const [expanded, setExpanded] = useInspectorSectionExpanded(
		'composition-markers',
	);
	const selection = selectedItems.find((item) => item.type === 'marker');
	const selectedKey = selection ? getTimelineSelectionKey(selection) : null;
	const lastSelection = useRef<string | null>(null);
	useLayoutEffect(() => {
		if (
			selectedKey &&
			!expanded &&
			(lastSelection.current !== selectedKey ||
				inspectorRevealRequest?.item.type === 'marker')
		)
			setExpanded(true);
		lastSelection.current = selectedKey;
	}, [selectedKey, expanded, setExpanded, inspectorRevealRequest]);

	if (!canShowAddMarker && markers.length === 0) return null;

	return (
		<InspectorSection
			expanded={expanded}
			headerRef={null}
			header={
				<CollapsibleInspectorSectionHeader
					action={null}
					expanded={expanded}
					label="Markers"
					onToggle={() => setExpanded(!expanded)}
				/>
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
