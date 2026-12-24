import {
	areTimelineKeyframeEasingsEqual,
	editorKeyframeEasingPresets,
	getTimelineKeyframeEasingFields,
	getTimelineKeyframeEasingFunction,
	getTimelineKeyframeEasingToWrite,
	timelineKeyframeEasingLimits,
	type EditorKeyframeEasingPreset,
	type TimelineKeyframeEasingFields,
} from '@remotion/sdk';
import {HOLD_KEYFRAME_EASING} from '@remotion/studio-shared';
import React, {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {InteractivitySchemaField} from 'remotion';
import {Easing, Internals} from 'remotion';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {
	BLACK_ALPHA_60,
	INPUT_BACKGROUND,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_12,
	WHITE_ALPHA_35,
	WHITE_ALPHA_72,
} from '../../helpers/colors';
import {startEscapeCancelableCapturedPointerSession} from '../../helpers/escape-cancelable-pointer-session';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {Checkbox} from '../Checkbox';
import {INSPECTOR_PANEL_HORIZONTAL_PADDING} from '../InspectorPanelLayout';
import {InputDragger} from '../NewComposition/InputDragger';
import type {SegmentedControlItem} from '../SegmentedControl';
import {SegmentedControl} from '../SegmentedControl';
import {clamp} from '../selected-outline-geometry';
import {UvCoordinateHandle} from '../UvCoordinateHandle';
import {PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR} from './should-clear-selection-on-pointer-down';
import {formatTimelineFieldValueForDisplay} from './timeline-field-display-utils';
import {roundToDecimalPlaces} from './timeline-field-utils';
import type {TimelineSelection} from './TimelineSelection';
import type {
	SelectedEasingUpdate,
	TimelineEasingValue,
} from './update-selected-easing';
import {
	getSelectedEasingUpdates,
	makeEasingDragOverride,
	updateSelectedTimelineEasings,
} from './update-selected-easing';
import {useSequencePropPreview} from './use-sequence-prop-preview';

type CubicBezierTuple = TimelineKeyframeEasingFields['bezier'];
type SpringEasing = TimelineKeyframeEasingFields['spring'];
type SpringNumberKey = keyof typeof timelineKeyframeEasingLimits.spring;
type HandleIndex = 0 | 1;
type Coordinate = 'x' | 'y';

const {min: Y_MIN, max: Y_MAX} = timelineKeyframeEasingLimits.bezier.y;
const SPRING_LIMITS = timelineKeyframeEasingLimits.spring;

const serializeBezier = ([x1, y1, x2, y2]: CubicBezierTuple) =>
	getTimelineKeyframeEasingToWrite({type: 'bezier', x1, y1, x2, y2});
type EasingGraphLabels = {
	readonly start: string;
	readonly end: string;
};

const SVG_WIDTH = 560;
const SVG_HEIGHT = 320;
const PLOT_LEFT = 12;
const PLOT_TOP = 0;
const PLOT_WIDTH = SVG_WIDTH - PLOT_LEFT * 2;
const PLOT_HEIGHT = SVG_HEIGHT;
const DEFAULT_EASING_GRAPH_LABELS: EasingGraphLabels = {
	start: '0',
	end: '1',
};
const EASING_GRAPH_GUIDE_COLOR = WHITE_ALPHA_12;
const EASING_GRAPH_LABEL_FONT_SIZE = 15;
const EASING_GRAPH_LABEL_HEIGHT = 20;
const EASING_GRAPH_LABEL_HORIZONTAL_PADDING = 4;
const EASING_GRAPH_LABEL_MAX_WIDTH = PLOT_WIDTH / 2;
const PRESET_PREVIEW_WIDTH = 48;
const PRESET_PREVIEW_HEIGHT = 30;
const PRESET_PREVIEW_PADDING = 5;
const PRESET_PREVIEW_Y_MIN = -0.35;
const PRESET_PREVIEW_Y_MAX = 1.45;

const inlineContainer: React.CSSProperties = {
	minWidth: 0,
	outline: 'none',
	paddingBottom: 12,
	width: '100%',
};

const segmentedControlWrapper: React.CSSProperties = {
	display: 'flex',
	justifyContent: 'flex-start',
	marginTop: 8,
	padding: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px`,
};

const presetButtonsWrapper: React.CSSProperties = {
	border: `1px solid ${BLACK_ALPHA_60}`,
	borderRadius: 4,
	boxSizing: 'border-box',
	display: 'grid',
	gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
	margin: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px 8px`,
	overflow: 'hidden',
};

const inspectorPresetButtonsWrapper: React.CSSProperties = {
	...presetButtonsWrapper,
	margin: `8px ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px 0`,
};

const presetButtonBase: React.CSSProperties = {
	alignItems: 'center',
	backgroundColor: TRANSPARENT,
	border: 'none',
	display: 'inline-flex',
	height: 34,
	justifyContent: 'center',
	padding: 0,
	width: '100%',
};

const presetPreviewSvgStyle: React.CSSProperties = {
	display: 'block',
};

const coordinatesGridBase: React.CSSProperties = {
	display: 'grid',
	gap: 10,
	marginTop: 12,
};

const coordinateRow: React.CSSProperties = {
	gap: 4,
};

const coordinateLabel: React.CSSProperties = {
	fontSize: 13,
	color: WHITE_ALPHA_72,
	paddingLeft: 6,
};

const coordinateInputWrapper: React.CSSProperties = {
	height: 34,
	display: 'flex',
	alignItems: 'center',
};

const checkboxWrapper: React.CSSProperties = {
	...coordinateInputWrapper,
	paddingLeft: 6,
};

const numberInputStyle: React.CSSProperties = {
	backgroundColor: INPUT_BACKGROUND,
	borderRadius: 4,
	width: '100%',
};

const graphWrapperStyle: React.CSSProperties = {
	marginTop: 12,
	padding: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px`,
};

const graphPlotStyle: React.CSSProperties = {
	position: 'relative',
};

const svgStyle: React.CSSProperties = {
	aspectRatio: `${SVG_WIDTH} / ${SVG_HEIGHT}`,
	display: 'block',
	height: 'auto',
	overflow: 'visible',
	padding: 1,
	width: '100%',
};

const formatNumber = (value: number | string) => {
	const numericValue = Number(value);
	if (!Number.isFinite(numericValue)) {
		return String(value);
	}

	return String(
		roundToDecimalPlaces(
			numericValue,
			timelineKeyframeEasingLimits.bezier.decimalPlaces,
		),
	);
};

const formatNumberWithDecimalPlaces =
	(decimalPlaces: number) => (value: number | string) => {
		const numericValue = Number(value);
		if (!Number.isFinite(numericValue)) {
			return String(value);
		}

		return String(roundToDecimalPlaces(numericValue, decimalPlaces));
	};

const springFormatters: Record<
	SpringNumberKey,
	(value: number | string) => string
> = {
	damping: formatNumberWithDecimalPlaces(SPRING_LIMITS.damping.decimalPlaces),
	durationRestThreshold: formatNumberWithDecimalPlaces(
		SPRING_LIMITS.durationRestThreshold.decimalPlaces,
	),
	mass: formatNumberWithDecimalPlaces(SPRING_LIMITS.mass.decimalPlaces),
	stiffness: formatNumberWithDecimalPlaces(
		SPRING_LIMITS.stiffness.decimalPlaces,
	),
};

const getBuiltInVisualStyleFieldSchema = (
	fieldKey: string,
): InteractivitySchemaField | undefined => {
	const transformSchema = Internals.transformSchema as Record<
		string,
		InteractivitySchemaField
	>;
	const directField = transformSchema[fieldKey];
	if (directField) {
		return directField;
	}

	return transformSchema[
		fieldKey.startsWith('style.') ? fieldKey : `style.${fieldKey}`
	];
};

const getEasingGraphFieldSchema = (
	update: SelectedEasingUpdate,
): InteractivitySchemaField | undefined => {
	return (
		update.schema[update.fieldKey] ??
		getBuiltInVisualStyleFieldSchema(update.fieldKey)
	);
};

const formatEasingGraphLabel = (
	value: unknown,
	update: SelectedEasingUpdate,
): string =>
	formatTimelineFieldValueForDisplay({
		fieldSchema: getEasingGraphFieldSchema(update),
		value,
	});

const getEasingGraphLabelsFromUpdate = (
	update: SelectedEasingUpdate,
): EasingGraphLabels | null => {
	const startKeyframe = update.propStatus.keyframes[update.segmentIndex];
	const endKeyframe = update.propStatus.keyframes[update.segmentIndex + 1];

	if (!startKeyframe || !endKeyframe) {
		return null;
	}

	return {
		start: formatEasingGraphLabel(startKeyframe.value, update),
		end: formatEasingGraphLabel(endKeyframe.value, update),
	};
};

const areEasingGraphLabelsEqual = (
	first: EasingGraphLabels,
	second: EasingGraphLabels,
) => first.start === second.start && first.end === second.end;

const getEasingGraphLabels = (
	updates: readonly SelectedEasingUpdate[],
): EasingGraphLabels => {
	const firstLabels =
		updates.length === 0 ? null : getEasingGraphLabelsFromUpdate(updates[0]);

	if (firstLabels === null) {
		return DEFAULT_EASING_GRAPH_LABELS;
	}

	return updates.every((update) => {
		const labels = getEasingGraphLabelsFromUpdate(update);
		return labels !== null && areEasingGraphLabelsEqual(labels, firstLabels);
	})
		? firstLabels
		: DEFAULT_EASING_GRAPH_LABELS;
};

const xToSvg = (value: number) => PLOT_LEFT + value * PLOT_WIDTH;
const yToSvg = (value: number) =>
	PLOT_TOP + ((Y_MAX - value) / (Y_MAX - Y_MIN)) * PLOT_HEIGHT;
const presetPreviewXToSvg = (value: number) =>
	PRESET_PREVIEW_PADDING +
	value * (PRESET_PREVIEW_WIDTH - PRESET_PREVIEW_PADDING * 2);
const presetPreviewYToSvg = (value: number) =>
	PRESET_PREVIEW_PADDING +
	((PRESET_PREVIEW_Y_MAX - value) /
		(PRESET_PREVIEW_Y_MAX - PRESET_PREVIEW_Y_MIN)) *
		(PRESET_PREVIEW_HEIGHT - PRESET_PREVIEW_PADDING * 2);

const getPresetPreviewPath = (easing: TimelineEasingValue) => {
	if (easing.type === 'step1') {
		const startX = presetPreviewXToSvg(0);
		const endX = presetPreviewXToSvg(1);
		const startY = presetPreviewYToSvg(0);
		const endY = presetPreviewYToSvg(1);
		return `M ${startX} ${startY} L ${endX} ${startY} L ${endX} ${endY}`;
	}

	const easingFunction = getTimelineKeyframeEasingFunction(easing);
	const samples = 36;
	const points: string[] = [];

	for (let i = 0; i <= samples; i++) {
		const progress = i / samples;
		const x = presetPreviewXToSvg(progress);
		const y = presetPreviewYToSvg(
			clamp(
				easingFunction(progress),
				PRESET_PREVIEW_Y_MIN,
				PRESET_PREVIEW_Y_MAX,
			),
		);
		points.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
	}

	return points.join(' ');
};

export const EasingPresetPreview: React.FC<{
	readonly color: string;
	readonly easing: TimelineEasingValue;
	readonly height?: number;
	readonly nonScalingStroke?: boolean;
	readonly strokeWidth?: number;
	readonly width?: number;
}> = ({
	color,
	easing,
	height = PRESET_PREVIEW_HEIGHT,
	nonScalingStroke = false,
	strokeWidth = 2,
	width = PRESET_PREVIEW_WIDTH,
}) => {
	const path = useMemo(() => getPresetPreviewPath(easing), [easing]);

	return (
		<svg
			width={width}
			height={height}
			viewBox={`0 0 ${PRESET_PREVIEW_WIDTH} ${PRESET_PREVIEW_HEIGHT}`}
			style={presetPreviewSvgStyle}
			aria-hidden="true"
			focusable={false}
		>
			<path
				d={path}
				fill="none"
				stroke={color}
				strokeWidth={strokeWidth}
				strokeLinecap="round"
				strokeLinejoin="round"
				vectorEffect={nonScalingStroke ? 'non-scaling-stroke' : undefined}
			/>
		</svg>
	);
};

const pointFromBezier = (bezier: CubicBezierTuple, handle: HandleIndex) => {
	const x = handle === 0 ? bezier[0] : bezier[2];
	const y = handle === 0 ? bezier[1] : bezier[3];
	return {
		x: xToSvg(clamp(x, 0, 1)),
		y: yToSvg(clamp(y, Y_MIN, Y_MAX)),
	};
};

const getEasingGraphLabelWidth = (label: string) => {
	return clamp(
		label.length * EASING_GRAPH_LABEL_FONT_SIZE * 0.6 +
			EASING_GRAPH_LABEL_HORIZONTAL_PADDING * 2,
		24,
		EASING_GRAPH_LABEL_MAX_WIDTH,
	);
};

const getEasingGraphLabelStyle = (
	textAlign: 'left' | 'right',
): React.CSSProperties => ({
	alignItems: 'center',
	backgroundColor: TRANSPARENT,
	color: LIGHT_TEXT,
	display: 'flex',
	fontSize: EASING_GRAPH_LABEL_FONT_SIZE,
	height: '100%',
	justifyContent: textAlign === 'left' ? 'flex-start' : 'flex-end',
	lineHeight: `${EASING_GRAPH_LABEL_HEIGHT}px`,
	overflow: 'hidden',
	padding: `0 ${EASING_GRAPH_LABEL_HORIZONTAL_PADDING}px`,
	textAlign,
	textOverflow: 'ellipsis',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
});

const EasingGraphContainer: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => (
	<div
		className="__remotion-easing-graph"
		style={graphWrapperStyle}
		{...{[PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR]: 'true'}}
	>
		<div style={graphPlotStyle}>{children}</div>
	</div>
);

const EasingGraphScaffold: React.FC<{
	readonly labels: EasingGraphLabels;
}> = ({labels}) => {
	const yZero = yToSvg(0);
	const yOne = yToSvg(1);
	const bottomLabelWidth = getEasingGraphLabelWidth(labels.start);
	const topLabelWidth = getEasingGraphLabelWidth(labels.end);
	const topLabelX = PLOT_LEFT - EASING_GRAPH_LABEL_HORIZONTAL_PADDING;
	const bottomLabelX =
		PLOT_LEFT +
		PLOT_WIDTH -
		bottomLabelWidth +
		EASING_GRAPH_LABEL_HORIZONTAL_PADDING;

	return (
		<>
			<line
				x1={PLOT_LEFT}
				y1={yZero}
				x2={bottomLabelX}
				y2={yZero}
				stroke={EASING_GRAPH_GUIDE_COLOR}
				strokeWidth={1}
			/>
			<line
				x1={topLabelX + topLabelWidth}
				y1={yOne}
				x2={PLOT_LEFT + PLOT_WIDTH}
				y2={yOne}
				stroke={EASING_GRAPH_GUIDE_COLOR}
				strokeWidth={1}
			/>
			<foreignObject
				x={topLabelX}
				y={yOne - EASING_GRAPH_LABEL_HEIGHT / 2}
				width={topLabelWidth}
				height={EASING_GRAPH_LABEL_HEIGHT}
			>
				<div
					role="group"
					style={getEasingGraphLabelStyle('left')}
					aria-label={labels.end}
				>
					{labels.end}
				</div>
			</foreignObject>
			<foreignObject
				x={bottomLabelX}
				y={yZero - EASING_GRAPH_LABEL_HEIGHT / 2}
				width={bottomLabelWidth}
				height={EASING_GRAPH_LABEL_HEIGHT}
			>
				<div
					role="group"
					style={getEasingGraphLabelStyle('right')}
					aria-label={labels.start}
				>
					{labels.start}
				</div>
			</foreignObject>
		</>
	);
};

const EasingPresetButton: React.FC<{
	readonly currentEasing: TimelineEasingValue;
	readonly disabled: boolean;
	readonly onClick: (easing: TimelineEasingValue) => void;
	readonly preset: EditorKeyframeEasingPreset;
}> = ({currentEasing, disabled, onClick, preset}) => {
	const selected = areTimelineKeyframeEasingsEqual({
		first: currentEasing,
		second: preset.easing,
	});
	const [hovered, setHovered] = useState(false);
	const onPointerEnter = useCallback(() => {
		setHovered(true);
	}, []);
	const onPointerLeave = useCallback(() => {
		setHovered(false);
	}, []);
	const style = useMemo(
		(): React.CSSProperties => ({
			...presetButtonBase,
			backgroundColor: selected ? INPUT_BACKGROUND : TRANSPARENT,
			cursor: 'default',
			opacity: disabled ? 0.45 : 1,
		}),
		[disabled, selected],
	);
	const handleClick = useCallback(() => {
		onClick(preset.easing);
	}, [onClick, preset.easing]);

	return (
		<button
			type="button"
			style={style}
			aria-label={`Apply ${preset.label} easing`}
			disabled={disabled}
			onClick={handleClick}
			onPointerEnter={onPointerEnter}
			onPointerLeave={onPointerLeave}
		>
			<EasingPresetPreview
				color={selected || hovered ? WHITE : LIGHT_TEXT}
				easing={preset.easing}
			/>
		</button>
	);
};

export type EasingEditorState = {
	initialEasing: TimelineEasingValue;
	selections: TimelineSelection[];
};

export const EasingCurveEditor: React.FC<{
	readonly initialEasing: TimelineEasingValue;
	readonly graphLabels: EasingGraphLabels | null;
	readonly renderHeader:
		| ((items: SegmentedControlItem[]) => React.ReactNode)
		| null;
	readonly applyLiveEasing: (easing: TimelineEasingValue) => void;
	readonly commitEasing: (easing: TimelineEasingValue) => void;
	readonly cancelPreview: () => void;
}> = ({
	initialEasing,
	graphLabels,
	renderHeader,
	applyLiveEasing,
	commitEasing,
	cancelPreview,
}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const svgRef = useRef<SVGSVGElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const [selectedHandle, setSelectedHandle] = useState<HandleIndex | null>(
		null,
	);
	const [mode, setModeState] = useState(
		() => getTimelineKeyframeEasingFields(initialEasing).mode,
	);
	const [bezier, setBezier] = useState(
		() => getTimelineKeyframeEasingFields(initialEasing).bezier,
	);
	const [spring, setSpring] = useState(
		() => getTimelineKeyframeEasingFields(initialEasing).spring,
	);
	const initialBezier = useMemo(
		() => getTimelineKeyframeEasingFields(initialEasing).bezier,
		[initialEasing],
	);
	const bezierRef = useRef(bezier);
	const springRef = useRef(spring);
	const stopPointerSession = useRef<(() => void) | null>(null);

	const setMode = useCallback(
		(nextMode: TimelineKeyframeEasingFields['mode']) => {
			setModeState(nextMode);
			if (nextMode !== 'bezier') {
				setSelectedHandle(null);
			}
		},
		[],
	);

	useEffect(() => {
		const {
			mode: nextMode,
			bezier: nextBezier,
			spring: nextSpring,
		} = getTimelineKeyframeEasingFields(initialEasing);
		bezierRef.current = nextBezier;
		springRef.current = nextSpring;
		setMode(nextMode);
		setBezier(nextBezier);
		setSpring(nextSpring);
	}, [setMode, initialEasing]);

	const setBezierAndPreview = useCallback(
		(nextBezier: CubicBezierTuple) => {
			bezierRef.current = nextBezier;
			setBezier(nextBezier);
			return applyLiveEasing(serializeBezier(nextBezier));
		},
		[applyLiveEasing],
	);

	const setSpringAndPreview = useCallback(
		(nextSpring: SpringEasing) => {
			const sanitized = getTimelineKeyframeEasingFields(nextSpring).spring;
			springRef.current = sanitized;
			setSpring(sanitized);
			return applyLiveEasing(getTimelineKeyframeEasingToWrite(sanitized));
		},
		[applyLiveEasing],
	);

	const setCoordinate = useCallback(
		(
			handle: HandleIndex,
			coordinate: Coordinate,
			value: number,
			commit: boolean,
		) => {
			const next = [...bezierRef.current] as CubicBezierTuple;
			const index =
				handle === 0
					? coordinate === 'x'
						? 0
						: 1
					: coordinate === 'x'
						? 2
						: 3;
			next[index] =
				value === next[index]
					? value
					: coordinate === 'x'
						? clamp(value, 0, 1)
						: clamp(value, Y_MIN, Y_MAX);
			setBezierAndPreview(next);

			if (commit) {
				commitEasing(serializeBezier(next));
			}
		},
		[commitEasing, setBezierAndPreview],
	);

	const setSpringNumber = useCallback(
		(key: SpringNumberKey, value: number, commit: boolean) => {
			const next = {
				...springRef.current,
				[key]: value,
			};
			setSpringAndPreview(next);

			if (commit) {
				commitEasing(getTimelineKeyframeEasingToWrite(next));
			}
		},
		[commitEasing, setSpringAndPreview],
	);

	const cancelNumberChange = useCallback(() => {
		const {bezier: committedBezier, spring: committedSpring} =
			getTimelineKeyframeEasingFields(initialEasing);
		bezierRef.current = committedBezier;
		springRef.current = committedSpring;
		setBezier(committedBezier);
		setSpring(committedSpring);
		cancelPreview();
	}, [cancelPreview, initialEasing]);

	const setOvershootClamping = useCallback(() => {
		const next = {
			...springRef.current,
			overshootClamping: !springRef.current.overshootClamping,
		};
		setSpringAndPreview(next);
		commitEasing(getTimelineKeyframeEasingToWrite(next));
	}, [commitEasing, setSpringAndPreview]);

	const setAllowTail = useCallback(() => {
		const next = {
			...springRef.current,
			allowTail: !(springRef.current.allowTail ?? false),
		};
		setSpringAndPreview(next);
		commitEasing(getTimelineKeyframeEasingToWrite(next));
	}, [commitEasing, setSpringAndPreview]);

	const switchMode = useCallback(
		(nextMode: TimelineKeyframeEasingFields['mode']) => {
			setMode(nextMode);
			if (mode === nextMode || previewServerState.type !== 'connected') {
				return;
			}

			const easing =
				nextMode === 'spring'
					? getTimelineKeyframeEasingToWrite(springRef.current)
					: nextMode === 'hold'
						? HOLD_KEYFRAME_EASING
						: serializeBezier(bezierRef.current);
			applyLiveEasing(easing);
			commitEasing(easing);
		},
		[applyLiveEasing, commitEasing, mode, previewServerState.type, setMode],
	);

	const applyPreset = useCallback(
		(easing: TimelineEasingValue) => {
			if (previewServerState.type !== 'connected') {
				return;
			}

			const fields = getTimelineKeyframeEasingFields(easing);
			if (fields.mode === 'spring') {
				setMode('spring');
				setSpringAndPreview(fields.spring);
				commitEasing(getTimelineKeyframeEasingToWrite(fields.spring));
				return;
			}

			if (easing.type === 'step1') {
				setMode('hold');
				applyLiveEasing(HOLD_KEYFRAME_EASING);
				commitEasing(HOLD_KEYFRAME_EASING);
				return;
			}

			setMode('bezier');
			setBezierAndPreview(fields.bezier);
			commitEasing(serializeBezier(fields.bezier));
		},
		[
			applyLiveEasing,
			commitEasing,
			previewServerState.type,
			setBezierAndPreview,
			setMode,
			setSpringAndPreview,
		],
	);

	const getValueFromPointer = useCallback(
		(event: {clientX: number; clientY: number}) => {
			const svg = svgRef.current;
			if (!svg) {
				return null;
			}

			const rect = svg.getBoundingClientRect();
			const svgX = ((event.clientX - rect.left) / rect.width) * SVG_WIDTH;
			const svgY = ((event.clientY - rect.top) / rect.height) * SVG_HEIGHT;
			const x = clamp((svgX - PLOT_LEFT) / PLOT_WIDTH, 0, 1);
			const y = clamp(
				Y_MAX - ((svgY - PLOT_TOP) / PLOT_HEIGHT) * (Y_MAX - Y_MIN),
				Y_MIN,
				Y_MAX,
			);

			return {x, y};
		},
		[],
	);

	const updateHandleFromPointer = useCallback(
		(handle: HandleIndex, event: {clientX: number; clientY: number}) => {
			const value = getValueFromPointer(event);
			if (!value) {
				return;
			}

			const next = [...bezierRef.current] as CubicBezierTuple;
			if (handle === 0) {
				next[0] = value.x;
				next[1] = value.y;
			} else {
				next[2] = value.x;
				next[3] = value.y;
			}

			setBezierAndPreview(next);
		},
		[getValueFromPointer, setBezierAndPreview],
	);

	const onHandlePointerDown = useCallback(
		(handle: HandleIndex, event: React.PointerEvent<SVGCircleElement>) => {
			if (previewServerState.type !== 'connected') {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			stopPointerSession.current?.();
			setSelectedHandle(handle);
			containerRef.current?.focus({preventScroll: true});
			const bezierBeforeDrag = [...bezierRef.current] as CubicBezierTuple;
			updateHandleFromPointer(handle, event);
			stopPointerSession.current = startEscapeCancelableCapturedPointerSession({
				event,
				captureTarget: event.currentTarget,
				onMove: (moveEvent) => {
					updateHandleFromPointer(handle, moveEvent);
				},
				onEnd: (reason, endEvent) => {
					stopPointerSession.current = null;
					if (isPointerSessionRelease(reason, endEvent)) {
						commitEasing(serializeBezier(bezierRef.current));
					} else {
						setSelectedHandle(null);
						cancelPreview();
						bezierRef.current = bezierBeforeDrag;
						setBezier(bezierBeforeDrag);
					}
				},
			});
		},
		[
			cancelPreview,
			commitEasing,
			previewServerState.type,
			updateHandleFromPointer,
		],
	);

	useEffect(() => {
		return () => {
			stopPointerSession.current?.();
			cancelPreview();
		};
	}, [cancelPreview]);

	useEffect(() => {
		if (selectedHandle === null) {
			return;
		}

		const onPointerDown = (event: PointerEvent) => {
			if (
				event.target instanceof Element &&
				event.target.closest('[data-easing-handle]')
			) {
				return;
			}

			setSelectedHandle(null);
		};

		window.addEventListener('pointerdown', onPointerDown, true);
		return () => {
			window.removeEventListener('pointerdown', onPointerDown, true);
		};
	}, [selectedHandle]);

	const onKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (event.key !== 'Escape' || selectedHandle === null) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			setSelectedHandle(null);
		},
		[selectedHandle],
	);

	const startPoint = useMemo(() => ({x: xToSvg(0), y: yToSvg(0)}), []);
	const endPoint = useMemo(() => ({x: xToSvg(1), y: yToSvg(1)}), []);
	const firstHandle = useMemo(() => pointFromBezier(bezier, 0), [bezier]);
	const secondHandle = useMemo(() => pointFromBezier(bezier, 1), [bezier]);
	const bezierPath = useMemo(() => {
		return `M ${startPoint.x} ${startPoint.y} C ${firstHandle.x} ${firstHandle.y}, ${secondHandle.x} ${secondHandle.y}, ${endPoint.x} ${endPoint.y}`;
	}, [endPoint, firstHandle, secondHandle, startPoint]);
	const springPath = useMemo(() => {
		const easing = Easing.spring({
			allowTail: spring.allowTail ?? undefined,
			damping: spring.damping,
			durationRestThreshold: spring.durationRestThreshold ?? undefined,
			mass: spring.mass,
			overshootClamping: spring.overshootClamping,
			stiffness: spring.stiffness,
		});
		const samples = 80;
		const points: string[] = [];
		for (let i = 0; i <= samples; i++) {
			const t = i / samples;
			const x = xToSvg(t);
			const y = yToSvg(clamp(easing(t), Y_MIN, Y_MAX));
			points.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
		}

		return points.join(' ');
	}, [spring]);
	const holdPath = useMemo(
		() =>
			`M ${startPoint.x} ${startPoint.y} L ${endPoint.x} ${startPoint.y} L ${endPoint.x} ${endPoint.y}`,
		[endPoint, startPoint],
	);

	const disabled = previewServerState.type !== 'connected';
	const currentEasing = useMemo(() => {
		if (mode === 'spring') {
			return getTimelineKeyframeEasingToWrite(spring);
		}

		return mode === 'hold' ? HOLD_KEYFRAME_EASING : serializeBezier(bezier);
	}, [bezier, mode, spring]);
	const modeItems = useMemo((): SegmentedControlItem[] => {
		return [
			{
				key: 'bezier',
				label: 'Bézier',
				onClick: () => switchMode('bezier'),
				selected: mode === 'bezier',
			},
			{
				key: 'spring',
				label: 'Spring',
				onClick: () => switchMode('spring'),
				selected: mode === 'spring',
			},
			{
				key: 'hold',
				label: 'Hold',
				onClick: () => switchMode('hold'),
				selected: mode === 'hold',
			},
		];
	}, [mode, switchMode]);
	const coordinatesGrid = useMemo(
		(): React.CSSProperties => ({
			...coordinatesGridBase,
			gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
			padding: '0 12px',
		}),
		[],
	);
	const modeSwitcher = (
		<div style={segmentedControlWrapper}>
			<SegmentedControl items={modeItems} needsWrapping={false} />
		</div>
	);

	return (
		<div
			ref={containerRef}
			style={inlineContainer}
			tabIndex={-1}
			onKeyDown={onKeyDown}
		>
			{renderHeader ? renderHeader(modeItems) : null}
			<div
				style={
					renderHeader ? inspectorPresetButtonsWrapper : presetButtonsWrapper
				}
			>
				{editorKeyframeEasingPresets.map((preset) => (
					<EasingPresetButton
						key={preset.id}
						currentEasing={currentEasing}
						disabled={disabled}
						onClick={applyPreset}
						preset={preset}
					/>
				))}
			</div>
			{mode === 'bezier' ? (
				<>
					<EasingGraphContainer>
						<svg
							ref={svgRef}
							width={SVG_WIDTH}
							height={SVG_HEIGHT}
							viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
							style={svgStyle}
							aria-label="Bézier curve editor"
						>
							<EasingGraphScaffold
								labels={graphLabels ?? DEFAULT_EASING_GRAPH_LABELS}
							/>
							<line
								x1={startPoint.x}
								y1={startPoint.y}
								x2={firstHandle.x}
								y2={firstHandle.y}
								stroke={WHITE_ALPHA_35}
								strokeWidth={1}
							/>
							<line
								x1={endPoint.x}
								y1={endPoint.y}
								x2={secondHandle.x}
								y2={secondHandle.y}
								stroke={WHITE_ALPHA_35}
								strokeWidth={1}
							/>
							<path
								d={bezierPath}
								fill="none"
								stroke={LIGHT_TEXT}
								strokeWidth={2}
								vectorEffect="non-scaling-stroke"
							/>
						</svg>
						{([firstHandle, secondHandle] as const).map((point, index) => {
							const handle = index as HandleIndex;
							return (
								<svg
									key={handle}
									width={18}
									height={18}
									viewBox="0 0 18 18"
									aria-label={`Bézier control point ${handle + 1}`}
									data-easing-handle
									style={{
										position: 'absolute',
										left: `${(point.x / SVG_WIDTH) * 100}%`,
										top: `${(point.y / SVG_HEIGHT) * 100}%`,
										transform: 'translate(-50%, -50%)',
										overflow: 'visible',
									}}
								>
									<UvCoordinateHandle
										x={9}
										y={9}
										selected={selectedHandle === handle}
										onPointerDown={
											disabled
												? null
												: (event) => onHandlePointerDown(handle, event)
										}
									/>
								</svg>
							);
						})}
					</EasingGraphContainer>
					{modeSwitcher}
					<div style={coordinatesGrid}>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>X1</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="X1"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={bezier[0]}
									status="ok"
									onValueChange={(value) => setCoordinate(0, 'x', value, false)}
									onValueChangeEnd={(value) =>
										setCoordinate(0, 'x', value, true)
									}
									onTextChange={() => undefined}
									min={0}
									max={1}
									step={0.01}
									formatter={formatNumber}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									disabled={disabled}
								/>
							</div>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Y1</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="Y1"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={bezier[1]}
									status="ok"
									onValueChange={(value) => setCoordinate(0, 'y', value, false)}
									onValueChangeEnd={(value) =>
										setCoordinate(0, 'y', value, true)
									}
									onTextChange={() => undefined}
									min={Math.min(Y_MIN, initialBezier[1])}
									max={Math.max(Y_MAX, initialBezier[1])}
									step={0.01}
									formatter={formatNumber}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									disabled={disabled}
								/>
							</div>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>X2</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="X2"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={bezier[2]}
									status="ok"
									onValueChange={(value) => setCoordinate(1, 'x', value, false)}
									onValueChangeEnd={(value) =>
										setCoordinate(1, 'x', value, true)
									}
									onTextChange={() => undefined}
									min={0}
									max={1}
									step={0.01}
									formatter={formatNumber}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									disabled={disabled}
								/>
							</div>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Y2</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="Y2"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={bezier[3]}
									status="ok"
									onValueChange={(value) => setCoordinate(1, 'y', value, false)}
									onValueChangeEnd={(value) =>
										setCoordinate(1, 'y', value, true)
									}
									onTextChange={() => undefined}
									min={Math.min(Y_MIN, initialBezier[3])}
									max={Math.max(Y_MAX, initialBezier[3])}
									step={0.01}
									formatter={formatNumber}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									disabled={disabled}
								/>
							</div>
						</div>
					</div>
				</>
			) : mode === 'spring' ? (
				<>
					<EasingGraphContainer>
						<svg
							width={SVG_WIDTH}
							height={SVG_HEIGHT}
							viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
							style={svgStyle}
							aria-label="Spring easing curve"
						>
							<EasingGraphScaffold
								labels={graphLabels ?? DEFAULT_EASING_GRAPH_LABELS}
							/>
							<path
								d={springPath}
								fill="none"
								stroke={LIGHT_TEXT}
								strokeWidth={2}
								vectorEffect="non-scaling-stroke"
							/>
						</svg>
					</EasingGraphContainer>
					{modeSwitcher}
					<div style={coordinatesGrid}>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Damping</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="Damping"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={spring.damping}
									status="ok"
									onValueChange={(value) =>
										setSpringNumber('damping', value, false)
									}
									onValueChangeEnd={(value) =>
										setSpringNumber('damping', value, true)
									}
									onTextChange={() => undefined}
									min={SPRING_LIMITS.damping.min}
									max={SPRING_LIMITS.damping.max}
									step={SPRING_LIMITS.damping.step}
									formatter={springFormatters.damping}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									dragDecimalPlaces={SPRING_LIMITS.damping.decimalPlaces}
									disabled={disabled}
								/>
							</div>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Mass</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="Mass"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={spring.mass}
									status="ok"
									onValueChange={(value) =>
										setSpringNumber('mass', value, false)
									}
									onValueChangeEnd={(value) =>
										setSpringNumber('mass', value, true)
									}
									onTextChange={() => undefined}
									min={SPRING_LIMITS.mass.min}
									max={SPRING_LIMITS.mass.max}
									step={SPRING_LIMITS.mass.step}
									formatter={springFormatters.mass}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									dragDecimalPlaces={SPRING_LIMITS.mass.decimalPlaces}
									disabled={disabled}
								/>
							</div>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Stiffness</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="Stiffness"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={spring.stiffness}
									status="ok"
									onValueChange={(value) =>
										setSpringNumber('stiffness', value, false)
									}
									onValueChangeEnd={(value) =>
										setSpringNumber('stiffness', value, true)
									}
									onTextChange={() => undefined}
									min={SPRING_LIMITS.stiffness.min}
									max={SPRING_LIMITS.stiffness.max}
									step={SPRING_LIMITS.stiffness.step}
									formatter={springFormatters.stiffness}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									dragDecimalPlaces={SPRING_LIMITS.stiffness.decimalPlaces}
									disabled={disabled}
								/>
							</div>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Rest threshold</div>
							<div style={coordinateInputWrapper}>
								<InputDragger
									name="Rest threshold"
									onValueChangeCancel={cancelNumberChange}
									type="number"
									value={
										spring.durationRestThreshold ??
										SPRING_LIMITS.durationRestThreshold.default
									}
									status="ok"
									onValueChange={(value) =>
										setSpringNumber('durationRestThreshold', value, false)
									}
									onValueChangeEnd={(value) =>
										setSpringNumber('durationRestThreshold', value, true)
									}
									onTextChange={() => undefined}
									min={SPRING_LIMITS.durationRestThreshold.min}
									max={SPRING_LIMITS.durationRestThreshold.max}
									step={SPRING_LIMITS.durationRestThreshold.step}
									formatter={springFormatters.durationRestThreshold}
									rightAlign={false}
									style={numberInputStyle}
									snapToStep={false}
									dragDecimalPlaces={
										SPRING_LIMITS.durationRestThreshold.decimalPlaces
									}
									disabled={disabled}
								/>
							</div>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Clamp overshoot</div>
							<label style={checkboxWrapper} aria-label="Clamp overshoot">
								<Checkbox
									checked={spring.overshootClamping}
									onChange={setOvershootClamping}
									name="spring-overshoot-clamping"
									disabled={disabled}
									variant="small"
								/>
							</label>
						</div>
						<div style={coordinateRow}>
							<div style={coordinateLabel}>Allow tail</div>
							<label style={checkboxWrapper} aria-label="Allow tail">
								<Checkbox
									checked={spring.allowTail ?? false}
									onChange={setAllowTail}
									name="spring-allow-tail"
									disabled={disabled}
									variant="small"
								/>
							</label>
						</div>
					</div>
				</>
			) : (
				<>
					<EasingGraphContainer>
						<svg
							width={SVG_WIDTH}
							height={SVG_HEIGHT}
							viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
							style={svgStyle}
							aria-label="Hold easing curve"
						>
							<EasingGraphScaffold
								labels={graphLabels ?? DEFAULT_EASING_GRAPH_LABELS}
							/>
							<path
								d={holdPath}
								fill="none"
								stroke={LIGHT_TEXT}
								strokeWidth={2}
								vectorEffect="non-scaling-stroke"
							/>
						</svg>
					</EasingGraphContainer>
					{modeSwitcher}
				</>
			)}
		</div>
	);
};

const EasingEditorUnmemoized: React.FC<{
	readonly state: EasingEditorState;
	readonly easingUpdate: SelectedEasingUpdate;
	readonly renderHeader?: (
		modeItems: SegmentedControlItem[],
	) => React.ReactNode;
}> = ({state, easingUpdate, renderHeader}) => {
	const calculateTimeline = useTimelineCalculator();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const setters = useContext(Internals.VisualModeSettersContext);
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	const {getPreview, cancelPreview} = useSequencePropPreview();
	const {overrideIdToNodePathMappings} = useContext(
		Internals.OverrideIdsToNodePathsGettersContext,
	);
	const getCurrentEasingUpdates = useCallback(() => {
		return getSelectedEasingUpdates({
			selections: state.selections,
			tracks: calculateTimeline({
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: overrideIdToNodePathMappings,
			}).tracks,
			propStatuses: propStatusesRef.current,
		});
	}, [
		calculateTimeline,
		overrideIdToNodePathMappings,
		propStatusesRef,
		sequencesRef,
		state.selections,
	]);

	const applyLiveEasing = useCallback(
		(easing: TimelineEasingValue) => {
			const preview = getPreview();
			for (const update of getCurrentEasingUpdates()) {
				const value = makeEasingDragOverride({update, easing});
				if (value === null) continue;
				const {nodePath, fieldKey} = update;
				if (update.type === 'sequence') {
					preview.setDragOverrides(nodePath, fieldKey, value);
				} else {
					preview.setEffectDragOverridesBatch(
						[{nodePath, effectIndex: update.effectIndex, key: fieldKey, value}],
						setters.updateEffectDragOverridesBatch,
					);
				}
			}
		},
		[getCurrentEasingUpdates, getPreview, setters],
	);

	const commitEasing = useCallback(
		(easing: TimelineEasingValue) => {
			const updates = getCurrentEasingUpdates();
			if (
				previewServerState.type === 'connected' &&
				updates.some(
					(update) =>
						!areTimelineKeyframeEasingsEqual({
							first: update.currentEasing,
							second: easing,
						}),
				)
			) {
				updateSelectedTimelineEasings({
					updates,
					setters,
					getSnapshot,
					clientId: previewServerState.clientId,
					easing,
				})?.catch(() => undefined);
			}

			cancelPreview();
		},
		[
			cancelPreview,
			getCurrentEasingUpdates,
			getSnapshot,
			previewServerState,
			setters,
		],
	);

	return (
		<EasingCurveEditor
			initialEasing={state.initialEasing}
			graphLabels={getEasingGraphLabels([easingUpdate])}
			renderHeader={renderHeader ?? null}
			applyLiveEasing={applyLiveEasing}
			commitEasing={commitEasing}
			cancelPreview={cancelPreview}
		/>
	);
};

export const EasingEditor = React.memo(EasingEditorUnmemoized);
