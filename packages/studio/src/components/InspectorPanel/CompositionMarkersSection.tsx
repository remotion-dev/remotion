import {getEditorMarkers} from '@remotion/sdk';
import React, {useContext, useMemo, useRef} from 'react';
import {seek} from '../../api/seek';
import {LIGHT_TEXT, WHITE_ALPHA_25} from '../../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {isCompositionStill} from '../../helpers/is-composition-still';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';
import {CaretDown} from '../../icons/caret';
import {MarkerIcon} from '../../icons/marker';
import {renderFrame} from '../../state/render-frame';
import {ActionTooltip, ClippedTextTooltip} from '../ActionTooltip';
import {ContextMenu} from '../ContextMenu';
import {InlineAction} from '../InlineAction';
import {COMPACT_CONTROL_ROW_HEIGHT} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {getCopyValueMenuItem} from '../Timeline/get-copy-value-menu-item';
import {getCurrentFrame} from '../Timeline/imperative-state';
import {
	getMarkerInsertions,
	getMarkersWithPending,
	subscribeToPendingMarkers,
} from '../Timeline/pending-markers';
import {
	ensureFrameIsInViewport,
	isCursorInViewport,
} from '../Timeline/timeline-scroll-logic';
import {
	getTimelineSelectionKey,
	useCurrentTimelineSelectionStateAsRef,
	useTimelineSelectionCanSelect,
	type TimelineSelection,
} from '../Timeline/TimelineSelection';
import {TimelineTickFormatContext} from '../Timeline/TimelineTickFormatProvider';
import {useAddMarker} from '../Timeline/use-add-marker';
import {useMarkerContextMenu} from '../Timeline/use-marker-context-menu';
import {useTimelineModel} from '../Timeline/use-timeline-model';
import {CollapsibleInspectorSection} from './CollapsibleInspectorSection';
import {
	InspectorQuickAction,
	InspectorQuickActionsSection,
	inspectorActionIconStyle,
} from './common';

const markerRow: React.CSSProperties = {
	alignItems: 'flex-start',
	height: 'auto',
	minHeight: COMPACT_CONTROL_ROW_HEIGHT,
	paddingBlock: 5,
};

const markerLabel: React.CSSProperties = {
	display: 'flex',
	gap: 8,
	font: 'inherit',
};

const markerText: React.CSSProperties = {
	display: '-webkit-box',
	WebkitBoxOrient: 'vertical',
	flex: 1,
	font: 'inherit',
	minWidth: 0,
	overflow: 'hidden',
	overflowWrap: 'anywhere',
	whiteSpace: 'pre-line',
};

const timecode: React.CSSProperties = {
	fontFamily: 'sans-serif',
	fontSize: 12,
	fontVariantNumeric: 'tabular-nums',
	lineHeight: '18px',
	opacity: 0.8,
};

const useInspectorMarkers = () => {
	const {calculation, videoConfig} = useTimelineModel();
	const insertions = useSyncExternalStore(
		subscribeToPendingMarkers,
		getMarkerInsertions,
		getMarkerInsertions,
	);
	const selectionRef = useCurrentTimelineSelectionStateAsRef();
	const canSelect = useTimelineSelectionCanSelect();
	const {showFrames} = useContext(TimelineTickFormatContext);

	return useMemo(() => {
		if (!videoConfig || isCompositionStill(videoConfig)) return [];
		const {durationInFrames, fps} = videoConfig;
		const format = (frame: number) =>
			showFrames ? `${Math.round(frame)}f` : renderFrame(frame, fps);
		const goTo = (position: number) => {
			const frame = Math.max(
				0,
				Math.min(Math.round(position), durationInFrames - 1),
			);
			seek(frame);
			if (!isCursorInViewport({frame, durationInFrames})) {
				ensureFrameIsInViewport({frame, durationInFrames, direction: 'center'});
			}
		};

		return getMarkersWithPending(
			videoConfig.id,
			getEditorMarkers(calculation.tracks),
			insertions,
		).map((marker) => {
			const {track, from} = marker;
			const nodePathInfo = track?.nodePathInfo;
			const selection =
				canSelect && nodePathInfo
					? {type: 'marker' as const, nodePathInfo}
					: null;
			const end =
				marker.track === null
					? from + marker.durationInFrames - 1
					: marker.endFrame;
			const isRange = marker.durationInFrames > 1;
			const canSeek = end >= 0 && from < durationInFrames;
			return {
				...marker,
				selection,
				time: isRange ? `${format(from)} – ${format(end)}` : format(from),
				goToStart: canSeek ? () => goTo(from) : null,
				goToEnd: canSeek && isRange ? () => goTo(end) : null,
				select: () => {
					if (selection) selectionRef.current.selectItems([selection]);
					if (canSeek) goTo(from);
				},
			};
		});
	}, [
		calculation.tracks,
		canSelect,
		insertions,
		selectionRef,
		showFrames,
		videoConfig,
	]);
};

export const MarkerNavigation: React.FC<{
	readonly selection: Extract<TimelineSelection, {type: 'marker'}>;
}> = ({selection}) => {
	const markers = useInspectorMarkers().filter(
		(marker) => marker.selection !== null,
	);
	const key = getTimelineSelectionKey(selection);
	const index = markers.findIndex(
		(marker) =>
			marker.selection && getTimelineSelectionKey(marker.selection) === key,
	);
	if (index < 0 || markers.length < 2) return null;

	return (
		<div style={{display: 'flex', alignItems: 'center', gap: 2}}>
			<span style={{...timecode, color: LIGHT_TEXT, marginRight: 4}}>
				{index + 1} / {markers.length}
			</span>
			{[-1, 1].map((step) => {
				const marker = markers[index + step];
				const label = step === -1 ? 'Previous marker' : 'Next marker';
				return (
					<ActionTooltip
						key={step}
						label={label}
						shortcut={null}
						delay={500}
						dismissOnClick
					>
						<InlineAction
							aria-label={label}
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							disabled={!marker}
							variant={null}
							style={{
								cursor: 'default',
								transform: step === -1 ? 'rotate(180deg)' : undefined,
							}}
							onClick={() => marker?.select()}
							renderAction={(color) => <CaretDown color={color} />}
						/>
					</ActionTooltip>
				);
			})}
		</div>
	);
};

const MarkerRow: React.FC<{
	readonly marker: ReturnType<typeof useInspectorMarkers>[number];
	readonly getMarkerMenuItems: ReturnType<typeof useMarkerContextMenu>;
}> = React.memo(({marker, getMarkerMenuItems}) => {
	const {
		track,
		name,
		children: comment,
		color,
		selection,
		time,
		goToStart,
		goToEnd,
	} = marker;
	const textRef = useRef<HTMLSpanElement>(null);
	const text =
		comment ?? name ?? (track === null ? 'Adding marker…' : 'Marker');
	const label = name && comment ? name + '\n' + comment : text;

	const getItems = (): ComboboxValue[] => {
		const items: ComboboxValue[] = [];
		for (const [id, itemLabel, onClick] of [
			['go-to-marker', goToEnd ? 'Go to start' : 'Go to marker', goToStart],
			['go-to-marker-end', 'Go to end', goToEnd],
		] as const) {
			if (!onClick) continue;
			items.push({
				type: 'item',
				id,
				value: id,
				label: itemLabel,
				keyHint: null,
				leftItem: null,
				subMenu: null,
				quickSwitcherLabel: null,
				onClick,
			});
		}

		if (comment) {
			items.push({
				...getCopyValueMenuItem({getValue: () => comment}),
				label: 'Copy comment',
			});
		}

		if (selection && track) {
			items.push(...getMarkerMenuItems({items: [selection], track}));
		}

		return items;
	};

	return (
		<ContextMenu getItems={getItems}>
			<ClippedTextTooltip
				label={label}
				overflowTarget={textRef}
				delay={500}
				dismissOnClick
				shortcut={null}
				triggerStyle={{display: 'block'}}
			>
				<InspectorQuickAction
					aria-label={`${selection ? 'Inspect' : 'Go to'} marker at ${time}, ${label}`}
					disabled={track === null || (!selection && !goToStart)}
					onClick={marker.select}
					renderIcon={() => (
						<MarkerIcon
							aria-hidden
							color={WHITE_ALPHA_25}
							fill={color}
							width={15}
							height={15}
						/>
					)}
					style={markerRow}
				>
					<span style={markerLabel}>
						<span
							ref={textRef}
							style={{...markerText, WebkitLineClamp: name && comment ? 3 : 2}}
						>
							{name && comment ? (
								<span
									style={{
										display: 'block',
										font: 'inherit',
										fontWeight: 'bold',
										overflow: 'hidden',
										textOverflow: 'ellipsis',
										whiteSpace: 'nowrap',
									}}
								>
									{name}
								</span>
							) : null}
							{text}
						</span>
						<span style={timecode}>{time}</span>
					</span>
				</InspectorQuickAction>
			</ClippedTextTooltip>
		</ContextMenu>
	);
});

export const CompositionMarkersSection: React.FC = React.memo(() => {
	const {canShowAddMarker, canAddMarker, addMarker} = useAddMarker();
	const markers = useInspectorMarkers();
	const getMarkerMenuItems = useMarkerContextMenu();

	if (!canShowAddMarker && markers.length === 0) return null;

	return (
		<CollapsibleInspectorSection
			bodyPaddingBottom={8}
			collapsible
			label="Markers"
			sectionId="composition-markers"
		>
			<InspectorQuickActionsSection>
				{markers.map((marker) => (
					<MarkerRow
						key={marker.markerId}
						marker={marker}
						getMarkerMenuItems={getMarkerMenuItems}
					/>
				))}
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
							<MarkerIcon color={color} style={inspectorActionIconStyle} />
						)}
					>
						Add marker
					</InspectorQuickAction>
				) : null}
			</InspectorQuickActionsSection>
		</CollapsibleInspectorSection>
	);
});
