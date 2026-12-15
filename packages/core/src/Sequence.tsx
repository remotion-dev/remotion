import React, {
	createContext,
	forwardRef,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {AbsoluteFillElement} from './AbsoluteFillElement.js';
import {
	getLoopCallbackOffset,
	type LoopVolumeCurveBehavior,
} from './audio/use-audio-frame.js';
import {
	withCommittedMetadata,
	type CommittedMetadata,
} from './committed-metadata.js';
import {
	getSingleChildComponent,
	getSingleChildProps,
} from './component-identity.js';
import type {
	AnimatedImageInTimeline,
	SequenceControls,
	SequenceRegistrationControls,
	TSequence,
} from './CompositionManager.js';
import {DefaultPremountContext} from './DefaultPremountContext.js';
import type {EffectDefinition} from './effects/effect-types.js';
import {getStackForControls} from './enable-sequence-stack-traces.js';
import {Freeze, useIsInsideNonPremountFreeze} from './freeze.js';
import {getSequenceBoundaryTolerance} from './get-sequence-boundary-tolerance.js';
import {
	sequenceSchema,
	sequenceSchemaWithoutFrom,
} from './interactivity-schema.js';
import {LoopContext, type LoopContextType} from './loop/loop-context.js';
import {
	createFrameMapping,
	getLoopIteration,
	getPlaybackPosition,
	getPlaybackState,
	getPlaybackDuration,
	type PlaybackRate,
} from './playback-rate.js';
import {resolveSequenceDuration} from './resolve-sequence-duration.js';
import type {RuntimeValueStore} from './runtime-value-store.js';
import {
	SequenceActivityContext,
	SequenceActivityDormantContext,
	SequenceActivitySuspensionContext,
} from './sequence-activity-context.js';
import {
	getSequenceCropClipPath,
	resolveSequenceCrop,
	validateSequenceCrop,
} from './sequence-crop.js';
import {
	SequenceOutlineContext,
	SequenceOutlineInternals,
} from './sequence-outline.js';
import {
	SequenceActivityBoundary,
	SequenceActivityContent,
} from './SequenceActivityBoundary.js';
import {useSequenceActivityAdmission} from './SequenceActivityBudget.js';
import type {SequenceContextType} from './SequenceContext.js';
import {SequenceContext} from './SequenceContext.js';
import {SequenceRegistrationContext} from './SequenceManager.js';
import {IsInsideSeriesContext} from './series/is-inside-series.js';
import {useTimelinePosition} from './timeline-position-state.js';
import {
	TimelineTrackContext,
	type TimelineTrackItem,
} from './timeline-track-context.js';
import type {BasicMediaInTimelineReturnType} from './use-media-in-timeline.js';
import {usePremounting} from './use-premounting.js';
import {useRemotionEnvironment} from './use-remotion-environment.js';
import {useSequenceRegistration} from './use-sequence-registration.js';
import {useVideoConfig} from './use-video-config.js';
import {useVideo} from './use-video.js';
import {withInteractivitySchema} from './with-interactivity-schema.js';

const SeriesContentVisibilityContext = createContext(true);
const SequenceContextProvider = withCommittedMetadata(SequenceContext.Provider);

const EMPTY_EFFECTS: readonly EffectDefinition<unknown>[] = [];
type EffectDefinitionsWithRuntimeValues =
	readonly EffectDefinition<unknown>[] & {
		readonly runtimeValues: readonly RuntimeValueStore[];
	};

export type AbsoluteFillLayout = {
	layout?: 'absolute-fill';
	premountFor?: number;
	postmountFor?: number;
	style?: React.CSSProperties;
	styleWhilePremounted?: React.CSSProperties;
	styleWhilePostmounted?: React.CSSProperties;
	className?: string;
};

export type LayoutAndStyle =
	| AbsoluteFillLayout
	| {
			layout: 'none';
	  };

export type SequencePropsWithoutDuration = {
	readonly children?: React.ReactNode;
	readonly width?: number;
	readonly height?: number;
	readonly cropLeft?: number;
	readonly cropRight?: number;
	readonly cropTop?: number;
	readonly cropBottom?: number;
	readonly from?: number;
	readonly trimBefore?: number;
	readonly playbackRate?: PlaybackRate;
	readonly loopBehavior?: LoopVolumeCurveBehavior;
	readonly loop?: boolean;
	readonly freeze?: number | null;
	readonly name?: string;
	/** URL opened by the documentation button in the Studio inspector. */
	readonly documentationLink?: string;
	readonly showInTimeline?: boolean;
	readonly hidden?: boolean;
	readonly controls?: SequenceControls;
	readonly _remotionInternalEffects?: readonly EffectDefinition<unknown>[];
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalTimelineTrack?: Pick<
		TimelineTrackItem,
		'role' | 'seriesOffset'
	>;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalLoopDisplay?:
		| TSequence['loopDisplay']
		| {readonly times: number};
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalPremountDisplay?: number | null;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalPostmountDisplay?: number | null;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalStack?: string;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalSingleChildComponent?: unknown;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalSingleChildren?: React.ReactNode;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalIsPremounting?: boolean;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalIsPostmounting?: boolean;
	/**
	 * @deprecated For internal use only.
	 */
	readonly _remotionInternalIsMedia?:
		| {
				type: 'video' | 'audio';
				data: BasicMediaInTimelineReturnType;
				loopVolumeCurveBehavior: LoopVolumeCurveBehavior;
		  }
		| {
				type: 'image';
				src: string;
				animated: AnimatedImageInTimeline | null;
		  };
	/**
	 * @deprecated This prop has no effect. Remotion Studio discovers selection outlines automatically.
	 */
	readonly outlineRef?: React.RefObject<Element | null> | null;
	/** The element to measure for this sequence's selection outline in Studio. */
	readonly refForOutline?: React.RefObject<Element | null> | null;
} & LayoutAndStyle;

export type SequenceProps = {
	readonly durationInFrames?: number;
} & SequencePropsWithoutDuration;

// Bind explicit arguments instead of capturing render variables. Extracted hooks
// can be inlined by minifiers and retain children through their shared scope.
const getSequenceRegistration = (sequence: TSequence): TSequence => {
	return sequence;
};

const getSequenceStack = (stack: string | null): string | null => {
	return stack;
};

const getSequenceCurrentFrame = (ref: React.RefObject<number>): number => {
	return ref.current;
};

const setSequenceWrapperRef = (
	ref: React.ForwardedRef<HTMLDivElement>,
	wrapperRef: React.RefObject<HTMLDivElement | null>,
	node: HTMLDivElement | null,
) => {
	wrapperRef.current = node;
	if (typeof ref === 'function') {
		ref(node);
	} else if (ref) {
		ref.current = node;
	}
};

type SequenceTiming = {
	readonly effectiveDurationInFrames: number;
	readonly actualDurationInFrames: number;
	readonly loopPeriod: number | null;
	readonly loopIteration: number;
	readonly contentVisible: boolean;
	readonly inheritedFrozenFrame: number | null;
	readonly currentFrameRef: React.RefObject<number>;
};

// Bound instead of a closure: a closure created during render shares its scope
// with the other closures of that render and would retain the first children.
const getSingleChildPropsFromRef = (
	childrenRef: React.RefObject<React.ReactNode>,
) => getSingleChildProps(childrenRef.current);

const getAvailableFrames = (
	parent: SequenceContextType | null,
	duration: number,
	from: number,
	throughFrame = Infinity,
) =>
	Math.max(
		0,
		(parent?.getLocalFrameEnd(throughFrame) ??
			Math.min(duration, throughFrame)) - from,
	);

// Create lazy clocks outside the render scope so they cannot keep replaced
// children alive. A seek only needs the prefix up to the current frame.
const createSequenceContext = ({
	context,
	parent,
	loopDuration,
	from,
	trimBefore,
	loopBehavior,
	times,
	availableFrames,
	playbackRate,
	trim,
	end,
}: {
	context: Omit<
		SequenceContextType,
		'getLocalFrameEnd' | 'loopDuration' | 'getLoopWindow'
	>;
	parent: SequenceContextType | null;
	loopDuration: number | null;
	from: number;
	trimBefore: number;
	loopBehavior: LoopVolumeCurveBehavior;
	times: number;
	availableFrames: (throughFrame: number) => number;
	playbackRate: PlaybackRate;
	trim: number;
	end: number;
}): SequenceContextType => {
	const endAt = (available: number, offset: number) => {
		const length = getPlaybackDuration(playbackRate, end - offset, available);
		return Number.isFinite(length) && length <= available
			? end
			: offset + getPlaybackPosition(playbackRate, available);
	};

	const getLoopWindow = (frame: number, throughFrame: number) => {
		// A video frame may straddle a parent reset. Resolve the new
		// pass from timing props alone, without mounting the next tree.
		const inherited = parent?.getLoopWindow?.(frame, throughFrame);
		if (parent?.getLoopWindow && !inherited) return null;
		const origin = parent?.absoluteFrom ?? 0;
		const rate = parent?.playbackRate ?? 1;
		const parentClock = inherited?.mapping ??
			parent?.frameMapping ?? {
				toLocal: (t: number) => (t - origin) * rate,
				toComposition: (t: number) => origin + t / rate,
				ranges: (startFrame: number, endFrame: number) => [
					{
						from: startFrame,
						end: endFrame,
						source: (startFrame - origin) * rate,
						rate,
					},
				],
			};
		const first = inherited?.first ?? -(parent?.cumulatedNegativeFrom ?? 0);
		const limit =
			inherited?.end ?? parent?.getLocalFrameEnd(throughFrame) ?? throughFrame;
		let start = from;
		let offset = trimBefore;
		let iteration = inherited?.iteration ?? 0;
		if (loopDuration !== null) {
			const elapsed = Math.max(0, parentClock.toLocal(frame) - from);
			const state = getPlaybackState({
				frame: elapsed,
				playbackRate,
				startsAt: 0,
				loopDuration,
				behavior: loopBehavior,
			});
			iteration = getLoopIteration(state, loopDuration);
			if (iteration >= times) return null;
			if (loopBehavior === 'extend') offset -= iteration * loopDuration;
			else start += elapsed - state.callbackFrame;
		}

		const available = limit - start;
		if (available <= 0) return null;
		const mapping = createFrameMapping({
			parent: parentClock,
			parentOrigin: origin,
			parentRate: rate,
			from: start,
			trimBefore,
			playbackRate,
			maxFrames: available,
			loop:
				loopDuration !== null && loopBehavior === 'extend'
					? {duration: loopDuration, behavior: loopBehavior, iteration}
					: null,
		})!;
		const localEnd = endAt(available, offset);
		if (mapping.toLocal(frame) >= localEnd) return null;
		return {
			mapping,
			first: Math.max(
				trimBefore,
				offset + getPlaybackPosition(playbackRate, Math.max(0, first - start)),
			),
			end: localEnd,
			iteration,
		};
	};

	let localFrameEnd: number | null = null;
	let lastThroughFrame = Infinity;
	return {
		...context,
		get loopDuration() {
			if (loopDuration !== null) return loopDuration;
			const pass = parent?.loopDuration;
			return pass === null || pass === undefined
				? null
				: getPlaybackPosition(playbackRate, pass);
		},
		getLoopWindow:
			loopDuration !== null || parent?.getLoopWindow ? getLoopWindow : null,
		getLocalFrameEnd(throughFrame) {
			if (localFrameEnd === null || lastThroughFrame !== throughFrame) {
				const available = availableFrames(throughFrame);
				lastThroughFrame = throughFrame;
				localFrameEnd = endAt(available, trim);
			}

			return localFrameEnd;
		},
	};
};

const RegularSequenceContentRefForwardingFunction: React.ForwardRefRenderFunction<
	HTMLDivElement,
	SequenceProps & {readonly timing: SequenceTiming}
> = (
	{
		timing,
		from = 0,
		trimBefore = 0,
		playbackRate = 1,
		loop = false,
		loopBehavior = 'repeat',
		freeze,
		durationInFrames,
		children,
		name,
		height,
		width,
		showInTimeline = true,
		hidden = false,
		controls,
		refForOutline: outlineOverride = null,
		_remotionInternalEffects,
		_remotionInternalTimelineTrack: timelineTrackItem,
		_remotionInternalLoopDisplay: loopDisplay,
		_remotionInternalStack: stack,
		_remotionInternalSingleChildComponent: childComponentOverride,
		_remotionInternalSingleChildren: authoredChildrenOverride,
		documentationLink,
		_remotionInternalPremountDisplay: premountDisplay,
		_remotionInternalPostmountDisplay: postmountDisplay,
		_remotionInternalIsMedia: isMedia,
		cropLeft,
		cropRight,
		cropTop,
		cropBottom,
		...other
	},
	ref,
) => {
	const {layout = 'absolute-fill'} = other;

	const [id] = useState(() => String(Math.random()));
	const parentSequence = useContext(SequenceContext);
	const parentLoop = useContext(LoopContext);
	const activityRequested = useContext(SequenceActivityContext);
	const parentDormant = useContext(SequenceActivityDormantContext);
	const activitySuspended = useContext(SequenceActivitySuspensionContext);
	const hadActivity = useRef(false);
	const env = useRemotionEnvironment();
	const activityEnabled = activityRequested && env.isStudio && !env.isRendering;
	const timelineTrack = useContext(TimelineTrackContext);
	const timelineTrackRole = timelineTrackItem?.role ?? 'clip';
	const seriesOffset = timelineTrackItem?.seriesOffset ?? null;
	const parentPlaybackRate = parentSequence?.playbackRate ?? 1;
	const constantRate = typeof playbackRate === 'number' ? playbackRate : 1;
	const cumulativePlaybackRate = parentPlaybackRate * constantRate;
	const cumulatedFrom = parentSequence
		? parentSequence.cumulatedFrom + parentSequence.relativeFrom
		: 0;
	if (layout !== 'absolute-fill' && layout !== 'none') {
		throw new TypeError(
			`The layout prop of <Sequence /> expects either "absolute-fill" or "none", but you passed: ${layout}`,
		);
	}

	const cropProps = {cropLeft, cropRight, cropTop, cropBottom};
	const hasCropProp = Object.values(cropProps).some(
		(value) => value !== undefined,
	);

	if (layout === 'none' && hasCropProp) {
		throw new TypeError(
			'The cropLeft, cropRight, cropTop and cropBottom props of <Sequence /> are only supported with layout="absolute-fill".',
		);
	}

	validateSequenceCrop(cropProps);
	const {
		left: resolvedCropLeft,
		right: resolvedCropRight,
		top: resolvedCropTop,
		bottom: resolvedCropBottom,
	} = resolveSequenceCrop(cropProps);
	// @ts-expect-error
	if (layout === 'none' && typeof other.style !== 'undefined') {
		throw new TypeError(
			'If layout="none", you may not pass a style. Passed: ' +
				// @ts-expect-error
				JSON.stringify(other.style),
		);
	}

	const {
		effectiveDurationInFrames,
		actualDurationInFrames,
		loopPeriod,
		loopIteration,
		contentVisible,
		inheritedFrozenFrame,
		currentFrameRef,
	} = timing;

	const videoConfig = useVideoConfig();
	const authoredDuration = durationInFrames ?? Infinity;
	const isOpenEnded = authoredDuration === Infinity;
	const contentDurationInFrames = isOpenEnded
		? videoConfig.durationInFrames
		: authoredDuration;
	if (typeof contentDurationInFrames !== 'number') {
		throw new TypeError(
			`You passed to durationInFrames an argument of type ${typeof contentDurationInFrames}, but it must be a number.`,
		);
	}

	if (contentDurationInFrames <= 0) {
		throw new TypeError(
			`durationInFrames must be positive, but got ${contentDurationInFrames}`,
		);
	}

	if (typeof from !== 'number') {
		throw new TypeError(
			`You passed to the "from" props of your <Sequence> an argument of type ${typeof from}, but it must be a number.`,
		);
	}

	if (!Number.isFinite(from)) {
		throw new TypeError(
			`The "from" prop of a sequence must be finite, but got ${from}.`,
		);
	}

	if (typeof trimBefore !== 'number') {
		throw new TypeError(
			`You passed to the "trimBefore" prop of your <Sequence> an argument of type ${typeof trimBefore}, but it must be a number.`,
		);
	}

	if (trimBefore < 0) {
		throw new TypeError(
			`The "trimBefore" prop of <Sequence /> must be greater than or equal to 0, but got ${trimBefore}.`,
		);
	}

	if (Number.isNaN(trimBefore)) {
		throw new TypeError(
			'The "trimBefore" prop of <Sequence /> must be a real number, but it is NaN.',
		);
	}

	if (!Number.isFinite(trimBefore)) {
		throw new TypeError(
			`The "trimBefore" prop of <Sequence /> must be finite, but it is ${trimBefore}.`,
		);
	}

	if (typeof loop !== 'boolean') {
		throw new TypeError(
			`The "loop" prop of <Sequence /> must be a boolean, but is of type ${typeof loop}.`,
		);
	}

	if (loop && !Number.isFinite(durationInFrames)) {
		throw new Error(
			'The "loop" prop of <Sequence /> requires a finite "durationInFrames" prop, because a <Sequence /> has no intrinsic duration.',
		);
	}

	if (typeof freeze !== 'undefined' && freeze !== null) {
		if (typeof freeze !== 'number') {
			throw new TypeError(
				`The "freeze" prop of <Sequence /> must be a number, but is of type ${typeof freeze}.`,
			);
		}

		if (Number.isNaN(freeze)) {
			throw new TypeError(
				`The "freeze" prop of <Sequence /> must be a real number, but it is NaN.`,
			);
		}

		if (!Number.isFinite(freeze)) {
			throw new TypeError(
				`The "freeze" prop of <Sequence /> must be finite, but it is ${freeze}.`,
			);
		}
	}

	const extend =
		loop && loopBehavior === 'extend' && typeof playbackRate === 'function';
	const sourceOffset =
		extend && loopIteration > 0 ? loopIteration * authoredDuration : 0;
	const loopOffset = extend
		? getPlaybackDuration(
				playbackRate,
				sourceOffset,
				getAvailableFrames.bind(
					null,
					parentSequence,
					videoConfig.durationInFrames,
					from,
				),
			)
		: loopPeriod === null
			? 0
			: loopIteration * loopPeriod;
	const clockFrom = from + loopOffset;
	const effectiveRelativeFrom = clockFrom - trimBefore / constantRate;
	const parentMapping = parentSequence?.frameMapping ?? null;
	const parentDuration = videoConfig.durationInFrames;
	const rampFrom = extend ? from : clockFrom;
	const rampTrim = trimBefore - sourceOffset;
	const availableFrames = useMemo(
		() =>
			getAvailableFrames.bind(null, parentSequence, parentDuration, rampFrom),
		[parentSequence, parentDuration, rampFrom],
	);
	const frameMapping = useMemo(
		() =>
			createFrameMapping({
				parent: parentMapping,
				parentOrigin: cumulatedFrom,
				parentRate: parentPlaybackRate,
				from: rampFrom,
				trimBefore,
				playbackRate,
				maxFrames: availableFrames,
				loop: extend
					? {
							duration: authoredDuration,
							behavior: loopBehavior,
							iteration: loopIteration,
						}
					: null,
			}),
		[
			playbackRate,
			parentMapping,
			cumulatedFrom,
			parentPlaybackRate,
			trimBefore,
			extend,
			authoredDuration,
			loopBehavior,
			loopIteration,
			rampFrom,
			availableFrames,
		],
	);
	const relativeFrom = frameMapping
		? frameMapping.toComposition(0) - cumulatedFrom
		: effectiveRelativeFrom / parentPlaybackRate;
	const absoluteFrom = (parentSequence?.absoluteFrom ?? 0) + relativeFrom;
	const sequenceRegistrationEnabled = useContext(SequenceRegistrationContext);
	const canvasOutlinesEnabled = useContext(SequenceOutlineContext);
	const shouldDiscoverOutline = env.isStudio || canvasOutlinesEnabled;
	const automaticOutlineRef = useMemo(
		() =>
			shouldDiscoverOutline && layout === 'none' && outlineOverride === null
				? SequenceOutlineInternals.createRef()
				: null,
		[shouldDiscoverOutline, layout, outlineOverride],
	);
	const wrapperRefForOutline = useRef<HTMLDivElement | null>(null);
	const refForOutline =
		outlineOverride ??
		(layout === 'none' ? automaticOutlineRef : wrapperRefForOutline);

	const premounting = useMemo(() => {
		// || is intentional, ?? would not trigger on `false`
		return (
			parentSequence?.premounting ||
			Boolean(other._remotionInternalIsPremounting)
		);
	}, [other._remotionInternalIsPremounting, parentSequence?.premounting]);

	const postmounting = useMemo(() => {
		// || is intentional, ?? would not trigger on `false`
		return (
			parentSequence?.postmounting ||
			Boolean(other._remotionInternalIsPostmounting)
		);
	}, [other._remotionInternalIsPostmounting, parentSequence?.postmounting]);

	// `cumulatedNegativeFrom` answers: "How many frames of this media have
	// already elapsed before the first visible frame of this sequence?"
	//
	// This is intentionally based on the effective sequence start, not on adding
	// all negative `from` values. See the asset-calculation tests for:
	// - "Should calculate startFrom correctly with negative offset (Html5Audio)"
	// - "same as above, but with <Sequence from={0}> inbetween"
	// - "same as above, but a positive child offset cancels part of the negative parent offset"
	//
	// In particular, <Sequence from={-20}><Sequence from={10}> should have a
	// 10-frame pre-roll, because the positive child offset cancels part of the
	// negative parent offset. But <Sequence from={10}><Sequence from={-5}>
	// should still trim 5 frames from the media once the parent starts.
	const currentSequenceStart = cumulatedFrom + relativeFrom;
	const parentSequenceStart = parentSequence
		? parentSequence.cumulatedFrom + parentSequence.relativeFrom
		: 0;
	const parentFirstFrame =
		parentMapping && parentSequence
			? parentMapping.toComposition(-parentSequence.cumulatedNegativeFrom)
			: parentSequence
				? parentSequenceStart -
					parentSequence.cumulatedNegativeFrom / parentPlaybackRate
				: 0;
	const firstFrame = Math.max(
		0,
		parentFirstFrame,
		parentMapping
			? parentMapping.toComposition(clockFrom)
			: cumulatedFrom + clockFrom / parentPlaybackRate,
	);
	const cumulatedNegativeFrom = frameMapping
		? -frameMapping.toLocal(firstFrame)
		: (currentSequenceStart - firstFrame) * cumulativePlaybackRate;

	const times =
		loopDisplay && 'times' in loopDisplay ? loopDisplay.times : Infinity;
	// Media needs the exclusive end in its local clock, including any trim.
	const contextValue = useMemo((): SequenceContextType => {
		return createSequenceContext({
			context: {
				playbackRate: cumulativePlaybackRate,
				absoluteFrom,
				cumulatedFrom,
				relativeFrom,
				cumulatedNegativeFrom,
				durationInFrames: contentDurationInFrames,
				frameMapping,
				parentFrom: parentSequence?.relativeFrom ?? 0,
				id,
				height: height ?? parentSequence?.height ?? null,
				width: width ?? parentSequence?.width ?? null,
				premounting,
				postmounting,
				premountDisplay: premountDisplay ?? null,
				postmountDisplay: postmountDisplay ?? null,
			},
			parent: parentSequence,
			loopDuration: loop ? authoredDuration : null,
			from,
			trimBefore,
			loopBehavior,
			times,
			availableFrames,
			playbackRate,
			trim: rampTrim,
			end: trimBefore + authoredDuration,
		});
	}, [
		cumulatedFrom,
		absoluteFrom,
		relativeFrom,
		cumulativePlaybackRate,
		contentDurationInFrames,
		frameMapping,
		loop,
		from,
		loopBehavior,
		times,
		availableFrames,
		trimBefore,
		authoredDuration,
		playbackRate,
		rampTrim,
		parentSequence,
		id,
		height,
		width,
		premounting,
		postmounting,
		premountDisplay,
		postmountDisplay,
		cumulatedNegativeFrom,
	]);

	const loopContextValue = useMemo((): LoopContextType | null => {
		if (!loop) {
			return null;
		}

		return {
			iteration: loopIteration,
			durationInFrames: contentDurationInFrames,
		};
	}, [contentDurationInFrames, loopIteration, loop]);

	const resolvedLoopDisplay = useMemo((): TSequence['loopDisplay'] => {
		if (loopDisplay && !('times' in loopDisplay)) return loopDisplay;
		if (loopPeriod === null) return undefined;

		return {
			numberOfTimes: actualDurationInFrames / loopPeriod,
			startOffset: 0,
			durationInFrames: loopPeriod,
			sourceDurationInFrames: authoredDuration,
		};
	}, [actualDurationInFrames, authoredDuration, loopDisplay, loopPeriod]);

	const timelineClipName = useMemo(() => {
		return name ?? '';
	}, [name]);

	const resolvedDocumentationLink =
		documentationLink ?? 'https://www.remotion.dev/docs/sequence';

	const isInsideSeries = useContext(IsInsideSeriesContext);

	const authoredChildren =
		authoredChildrenOverride === undefined
			? children
			: authoredChildrenOverride;
	const singleChildComponent = useMemo(
		() =>
			childComponentOverride === undefined
				? getSingleChildComponent(authoredChildren)
				: childComponentOverride,
		[authoredChildren, childComponentOverride],
	);
	const childrenRef = useRef(authoredChildren);
	useLayoutEffect(() => {
		childrenRef.current = authoredChildren;
	}, [authoredChildren]);
	const getRegisteredSingleChildProps = useMemo(
		() =>
			childComponentOverride === undefined
				? getSingleChildPropsFromRef.bind(null, childrenRef)
				: null,
		[childComponentOverride],
	);
	const registrationStack = controls
		? (getStackForControls(controls) ?? stack ?? null)
		: (stack ?? null);
	const getStack = useMemo(
		() => getSequenceStack.bind(null, registrationStack),
		[registrationStack],
	);
	const registeredFrozenFrame = typeof freeze === 'number' ? freeze : null;
	const getCurrentFrame = useMemo(
		() => getSequenceCurrentFrame.bind(null, currentFrameRef),
		[currentFrameRef],
	);
	const registeredTrimBefore = trimBefore === 0 ? null : trimBefore;
	const parentCumulatedNegativeFrom =
		parentSequence?.cumulatedNegativeFrom ?? 0;
	const startMediaFrom =
		isMedia && isMedia.type !== 'image'
			? isMedia.data.startMediaFrom +
				parentCumulatedNegativeFrom -
				cumulatedNegativeFrom
			: null;
	const mediaFrameAtSequenceZero =
		isMedia && isMedia.type !== 'image'
			? isMedia.data.startMediaFrom + parentCumulatedNegativeFrom
			: null;
	const mediaFreezeFrame =
		registeredFrozenFrame ??
		(contentVisible && !parentDormant && !premounting && !postmounting
			? inheritedFrozenFrame
			: null);
	const frozenMediaFrame =
		isMedia &&
		isMedia.type !== 'image' &&
		mediaFrameAtSequenceZero !== null &&
		mediaFreezeFrame !== null
			? mediaFrameAtSequenceZero +
				getPlaybackState({
					playbackRate: isMedia.data.playbackRate,
					frame: mediaFreezeFrame,
					startsAt:
						cumulatedNegativeFrom +
						getLoopCallbackOffset(
							isMedia.loopVolumeCurveBehavior,
							parentLoop,
							contextValue,
						),
					loopDuration: resolvedLoopDisplay?.sourceDurationInFrames ?? null,
					behavior: isMedia.loopVolumeCurveBehavior,
				}).sourceFrame
			: null;
	const controlsSchema = controls?.schema;
	const controlsRuntimeValues = controls?.runtimeValues;
	const controlsOverrideId = controls?.overrideId;
	const controlsSupportsEffects = controls?.supportsEffects;
	const controlsComponentIdentity = controls?.componentIdentity;
	const controlsComponentName = controls?.componentName;
	const controlsVideoConfigValues = controls?.videoConfigValues;
	const canInferDuration =
		(controlsComponentIdentity === 'dev.remotion.remotion.Series' ||
			controlsComponentIdentity ===
				'dev.remotion.transitions.TransitionSeries') &&
		!loop &&
		registeredFrozenFrame === null &&
		inheritedFrozenFrame === null &&
		!hidden;
	const autoDuration = canInferDuration && durationInFrames === undefined;
	const isSeriesChild =
		controlsComponentIdentity === 'dev.remotion.remotion.Series.Sequence' ||
		controlsComponentIdentity ===
			'dev.remotion.transitions.TransitionSeries.Sequence' ||
		controlsComponentIdentity ===
			'dev.remotion.transitions.TransitionSeries.Transition' ||
		controlsComponentIdentity ===
			'dev.remotion.transitions.TransitionSeries.Overlay';
	const effectRuntimeValues = useMemo(
		() =>
			(
				_remotionInternalEffects as
					| EffectDefinitionsWithRuntimeValues
					| undefined
			)?.runtimeValues ?? null,
		[_remotionInternalEffects],
	);
	const registrationControls =
		useMemo((): SequenceRegistrationControls | null => {
			if (
				controlsSchema === undefined ||
				controlsRuntimeValues === undefined ||
				controlsOverrideId === undefined ||
				controlsSupportsEffects === undefined ||
				controlsComponentIdentity === undefined ||
				controlsComponentName === undefined ||
				controlsVideoConfigValues === undefined
			) {
				return null;
			}

			return {
				schema: controlsSchema,
				runtimeValues: controlsRuntimeValues,
				overrideId: controlsOverrideId,
				supportsEffects: controlsSupportsEffects,
				componentIdentity: controlsComponentIdentity,
				componentName: controlsComponentName,
				videoConfigValues: controlsVideoConfigValues,
			};
		}, [
			controlsComponentIdentity,
			controlsComponentName,
			controlsVideoConfigValues,
			controlsOverrideId,
			controlsRuntimeValues,
			controlsSchema,
			controlsSupportsEffects,
		]);

	const sequenceForRegistration = useMemo((): TSequence => {
		const media = isMedia && isMedia.type !== 'image' ? isMedia : null;
		const rate = media ? media.data.playbackRate : playbackRate;
		const playbackRateCurve =
			typeof rate === 'function'
				? {rate, behavior: media?.loopVolumeCurveBehavior ?? loopBehavior}
				: null;
		const trackRegistration = timelineTrack
			? {
					timelineTrack: {
						...timelineTrack,
						role: timelineTrackRole,
						seriesOffset,
					},
				}
			: {};
		if (isMedia) {
			if (isMedia.type === 'image') {
				return {
					...trackRegistration,
					sequencePlaybackRate: constantRate,
					playbackRateCurve,
					type: 'image',
					controls: registrationControls,
					effects: _remotionInternalEffects ?? EMPTY_EFFECTS,
					effectRuntimeValues,
					displayName: timelineClipName,
					documentationLink: resolvedDocumentationLink,
					duration: actualDurationInFrames,
					from,
					trimBefore: registeredTrimBefore,
					id,
					loopDisplay: resolvedLoopDisplay,
					parent: parentSequence?.id ?? null,
					postmountDisplay: postmountDisplay ?? null,
					premountDisplay: premountDisplay ?? null,
					showInTimeline,
					timelineOrder: null,
					src: isMedia.src,
					animated: isMedia.animated,
					getStack,
					getCurrentFrame,
					marker: null,
					refForOutline: refForOutline ?? null,
					isInsideSeries,
					frozenFrame: registeredFrozenFrame,
					singleChildComponent: singleChildComponent ?? null,
					getSingleChildProps: getRegisteredSingleChildProps,
				};
			}

			return {
				...trackRegistration,
				type: isMedia.type,
				loopVolumeCurveBehavior: isMedia.loopVolumeCurveBehavior,
				sequencePlaybackRate: constantRate,
				playbackRateCurve,
				controls: registrationControls,
				effects: _remotionInternalEffects ?? EMPTY_EFFECTS,
				effectRuntimeValues,
				displayName: timelineClipName,
				documentationLink: resolvedDocumentationLink,
				duration: actualDurationInFrames,
				from,
				trimBefore: registeredTrimBefore,
				id,
				loopDisplay: resolvedLoopDisplay,
				parent: parentSequence?.id ?? null,
				playbackRate:
					typeof isMedia.data.playbackRate === 'number'
						? isMedia.data.playbackRate
						: 1,
				postmountDisplay: postmountDisplay ?? null,
				premountDisplay: premountDisplay ?? null,
				showInTimeline,
				timelineOrder: null,
				src: isMedia.data.src,
				getStack,
				getCurrentFrame,
				startMediaFrom: startMediaFrom ?? isMedia.data.startMediaFrom,
				mediaFrameAtSequenceZero,
				muted: isMedia.data.muted,
				marker: null,
				refForOutline: refForOutline ?? null,
				isInsideSeries,
				frozenFrame: registeredFrozenFrame,
				frozenMediaFrame,
				singleChildComponent: singleChildComponent ?? null,
				getSingleChildProps: getRegisteredSingleChildProps,
			};
		}

		return {
			...trackRegistration,
			from,
			sequencePlaybackRate: constantRate,
			playbackRateCurve,
			trimBefore: registeredTrimBefore,
			duration: actualDurationInFrames,
			...(autoDuration ? {autoDuration: true} : {}),
			...(canInferDuration ? {canInferDuration: true} : {}),
			...(isSeriesChild ? {unclippedDuration: effectiveDurationInFrames} : {}),
			id,
			displayName: timelineClipName,
			documentationLink: resolvedDocumentationLink,
			parent: parentSequence?.id ?? null,
			type: 'sequence',
			showInTimeline,
			timelineOrder: null,
			loopDisplay: resolvedLoopDisplay,
			getStack,
			getCurrentFrame,
			premountDisplay: premountDisplay ?? null,
			postmountDisplay: postmountDisplay ?? null,
			controls: registrationControls,
			effects: _remotionInternalEffects ?? EMPTY_EFFECTS,
			effectRuntimeValues,
			marker: null,
			refForOutline: refForOutline ?? null,
			isInsideSeries,
			frozenFrame: registeredFrozenFrame,
			singleChildComponent: singleChildComponent ?? null,
			getSingleChildProps: getRegisteredSingleChildProps,
		};
	}, [
		id,
		timelineTrack,
		timelineTrackRole,
		seriesOffset,
		getCurrentFrame,
		getStack,
		timelineClipName,
		constantRate,
		loopBehavior,
		playbackRate,
		parentSequence?.id,
		actualDurationInFrames,
		autoDuration,
		canInferDuration,
		isSeriesChild,
		effectiveDurationInFrames,
		from,
		registeredTrimBefore,
		showInTimeline,
		resolvedLoopDisplay,
		premountDisplay,
		postmountDisplay,
		registrationControls,
		_remotionInternalEffects,
		effectRuntimeValues,
		isMedia,
		resolvedDocumentationLink,
		refForOutline,
		isInsideSeries,
		registeredFrozenFrame,
		startMediaFrom,
		mediaFrameAtSequenceZero,
		frozenMediaFrame,
		singleChildComponent,
		getRegisteredSingleChildProps,
	]);
	const getSequenceForRegistration = useMemo(
		() => getSequenceRegistration.bind(null, sequenceForRegistration),
		[sequenceForRegistration],
	);
	const registration = useSequenceRegistration({
		getSequence:
			env.isStudio || sequenceRegistrationEnabled
				? getSequenceForRegistration
				: null,
		id,
	});

	const activityDormant = parentDormant || !contentVisible;
	const admitted = useSequenceActivityAdmission(
		activityEnabled && !hidden
			? {
					id,
					parent: parentSequence?.id ?? null,
					compositionId: videoConfig.id,
					from: firstFrame,
					end: parentMapping
						? parentMapping.toComposition(from + actualDurationInFrames)
						: cumulatedFrom +
							(from + actualDurationInFrames) / parentPlaybackRate,
				}
			: null,
	);
	const renderActivity =
		activityEnabled &&
		(!activityDormant ||
			admitted ||
			(activitySuspended && hadActivity.current));
	// A scene visited during playback must keep its children and registrations
	// when it leaves the viewport, even if it was outside the discovery budget.
	const useCommitEffect = React.useInsertionEffect ?? useLayoutEffect;
	useCommitEffect(() => {
		hadActivity.current = renderActivity;
	}, [renderActivity]);
	const content = (activityEnabled ? renderActivity : contentVisible)
		? children
		: null;
	const frozenContent =
		content === null || typeof freeze === 'undefined' || freeze === null ? (
			content
		) : (
			<Freeze frame={freeze}>{content}</Freeze>
		);
	const loopedContent =
		frozenContent === null ? null : (
			<LoopContext.Provider value={loopContextValue ?? parentLoop}>
				{frozenContent}
			</LoopContext.Provider>
		);

	const styleIfThere = other.layout === 'none' ? undefined : other.style;
	const cropClipPath = getSequenceCropClipPath({
		left: resolvedCropLeft,
		right: resolvedCropRight,
		top: resolvedCropTop,
		bottom: resolvedCropBottom,
		style: styleIfThere,
	});

	const sequenceRef = useMemo(
		() => setSequenceWrapperRef.bind(null, ref, wrapperRefForOutline),
		[ref, wrapperRefForOutline],
	);

	const defaultStyle: React.CSSProperties = useMemo(() => {
		return {
			flexDirection: undefined,
			...(width ? {width} : {}),
			...(height ? {height} : {}),
			...(styleIfThere ?? {}),
			...(cropClipPath
				? {
						clipPath: cropClipPath,
					}
				: {}),
		};
	}, [cropClipPath, height, styleIfThere, width]);

	if (ref !== null && layout === 'none') {
		throw new TypeError(
			'It is not supported to pass both a `ref` and `layout="none"` to <Sequence />.',
		);
	}

	const metadata = useMemo<CommittedMetadata | null>(
		() =>
			shouldDiscoverOutline || registration !== null
				? {
						type: 'sequence',
						id,
						value: registration,
						outlineChildrenRef: automaticOutlineRef,
					}
				: null,
		[automaticOutlineRef, id, registration, shouldDiscoverOutline],
	);

	if (hidden) {
		return shouldDiscoverOutline || registration !== null ? (
			<SequenceContextProvider
				value={contextValue}
				_remotionCommitMetadata={metadata}
			>
				{null}
			</SequenceContextProvider>
		) : null;
	}

	// Retain resolved scene registrations so Studio can recover the natural end
	// even when seeking past an explicit wrapper trim. Scene contents stay hidden.
	const retainSeriesRegistration = env.isStudio && canInferDuration;
	const contentForLayout = renderActivity ? (
		<SequenceActivityContent dormant={activityDormant}>
			{loopedContent}
		</SequenceActivityContent>
	) : (
		loopedContent
	);
	const renderedContent =
		loopedContent === null ? (
			retainSeriesRegistration ? (
				children
			) : null
		) : other.layout === 'none' ? (
			contentForLayout
		) : (
			<AbsoluteFillElement
				ref={sequenceRef}
				style={defaultStyle}
				className={other.className}
			>
				{contentForLayout}
			</AbsoluteFillElement>
		);
	const activityContent = renderActivity ? (
		<SequenceActivityBoundary dormant={activityDormant} frame={firstFrame}>
			{renderedContent}
		</SequenceActivityBoundary>
	) : (
		renderedContent
	);
	const sequenceContent = (
		<SequenceContextProvider
			value={contextValue}
			_remotionCommitMetadata={metadata}
		>
			{retainSeriesRegistration ? (
				<SeriesContentVisibilityContext.Provider
					value={renderActivity || contentVisible}
				>
					{activityContent}
				</SeriesContentVisibilityContext.Provider>
			) : (
				activityContent
			)}
		</SequenceContextProvider>
	);
	// Keep the provider mounted when track grouping changes so clip state survives.
	const sequence = (
		<TimelineTrackContext.Provider
			value={
				timelineTrackRole === 'track' ||
				(timelineTrackRole === 'clip' && !showInTimeline)
					? timelineTrack
					: null
			}
		>
			{sequenceContent}
		</TimelineTrackContext.Provider>
	);

	return sequence;
};

const RegularSequenceContent = React.memo(
	forwardRef(RegularSequenceContentRefForwardingFunction),
);

// Commit the clock before the content's registration layout effects. A parent
// layout effect runs after its children and can publish the previous frame.
const SequenceFrameCommit: React.FC<{
	readonly currentFrame: number;
	readonly currentFrameRef: React.RefObject<number>;
}> = ({currentFrame, currentFrameRef}) => {
	useLayoutEffect(() => {
		currentFrameRef.current = currentFrame;
	}, [currentFrame, currentFrameRef]);
	return null;
};

const RegularSequenceRefForwardingFunction: React.ForwardRefRenderFunction<
	HTMLDivElement,
	SequenceProps
> = (props, ref) => {
	const {
		from = 0,
		trimBefore = 0,
		playbackRate = 1,
		loop = false,
		loopBehavior = 'repeat',
		durationInFrames = Infinity,
		freeze,
	} = props;
	const parentSequence = useContext(SequenceContext);
	const parentPlaybackRate = parentSequence?.playbackRate ?? 1;
	const cumulatedFrom = parentSequence
		? parentSequence.cumulatedFrom + parentSequence.relativeFrom
		: 0;
	const activityRequested = useContext(SequenceActivityContext);
	const parentDormant = useContext(SequenceActivityDormantContext);
	const env = useRemotionEnvironment();
	const activityEnabled = activityRequested && env.isStudio && !env.isRendering;
	const seriesContentVisible = useContext(SeriesContentVisibilityContext);
	const videoConfig = useVideoConfig();
	const compositionDurationInFrames =
		useVideo()?.durationInFrames ?? videoConfig.durationInFrames;
	const absoluteFrame = useTimelinePosition();
	const lastPlaybackRate = useRef({
		playbackRate,
		loopBehavior,
		frame: absoluteFrame,
	});
	if (loopBehavior !== 'repeat' && loopBehavior !== 'extend') {
		throw new TypeError(
			'The "loopBehavior" prop must be "repeat" or "extend".',
		);
	}

	if (
		lastPlaybackRate.current.frame !== absoluteFrame &&
		lastPlaybackRate.current.loopBehavior !== loopBehavior
	) {
		throw new Error(
			'The "loopBehavior" prop of <Sequence /> must be constant.',
		);
	}

	if (
		typeof playbackRate !== 'function' &&
		(typeof playbackRate !== 'number' ||
			!Number.isFinite(playbackRate) ||
			playbackRate <= 0)
	) {
		throw new TypeError(
			`The "playbackRate" prop of <Sequence /> must be a positive finite number, but got ${playbackRate}.`,
		);
	}

	if (
		lastPlaybackRate.current.frame !== absoluteFrame &&
		lastPlaybackRate.current.playbackRate !== playbackRate &&
		(typeof playbackRate !== 'function' ||
			typeof lastPlaybackRate.current.playbackRate !== 'function')
	) {
		throw new Error(
			'The "playbackRate" prop of <Sequence /> must be constant when passed as a number. To change speed over time, pass a callback instead.',
		);
	}

	useLayoutEffect(() => {
		lastPlaybackRate.current = {
			playbackRate,
			loopBehavior,
			frame: absoluteFrame,
		};
	}, [absoluteFrame, playbackRate, loopBehavior]);
	const registrationEnabled = useContext(SequenceRegistrationContext);
	const parentMapping = parentSequence?.frameMapping ?? null;
	const frameInParent = parentMapping
		? parentMapping.toLocal(absoluteFrame)
		: (absoluteFrame - cumulatedFrom) * parentPlaybackRate;
	const needsLength = env.isStudio || registrationEnabled;
	const elapsed = Math.max(0, frameInParent - from);
	const available = parentMapping
		? needsLength
			? Math.max(0, parentSequence!.getLocalFrameEnd(Infinity) - from)
			: Infinity
		: Math.max(
				0,
				(compositionDurationInFrames - cumulatedFrom) * parentPlaybackRate -
					from,
			);
	const until = needsLength ? available : elapsed;
	const duration = getPlaybackDuration(playbackRate, durationInFrames, until);
	const extend =
		loop && loopBehavior === 'extend' && typeof playbackRate === 'function';
	const display = props._remotionInternalLoopDisplay;
	const times = display && 'times' in display ? display.times : Infinity;
	// A finite repeat has equal periods. On an extended ramp, invert the
	// total source distance instead, without reading beyond this seek.
	const effectiveDurationInFrames = !loop
		? duration
		: extend
			? getPlaybackDuration(playbackRate, durationInFrames * times, until)
			: duration * times;
	const loopPeriod = loop && Number.isFinite(duration) ? duration : null;
	const actualDurationInFrames = Number.isFinite(effectiveDurationInFrames)
		? effectiveDurationInFrames
		: available;
	const loopState =
		loopPeriod !== null &&
		(!activityEnabled ||
			(!parentDormant &&
				frameInParent >= from &&
				frameInParent < from + actualDurationInFrames))
			? getPlaybackState({
					playbackRate,
					frame: elapsed,
					startsAt: 0,
					loopDuration: durationInFrames,
					behavior: loopBehavior,
				})
			: null;
	const loopIteration =
		loopState && loopPeriod !== null
			? Math.max(
					0,
					Math.min(
						extend
							? Infinity
							: Math.ceil(actualDurationInFrames / loopPeriod) - 1,
						getLoopIteration(loopState, durationInFrames),
					),
				)
			: 0;

	// Use an exclusive end so fractional clocks and frozen subframes remain visible.
	const endThreshold = from + effectiveDurationInFrames;
	const boundaryTolerance = getSequenceBoundaryTolerance({
		absoluteFrame,
		cumulatedFrom,
		from,
		parentPlaybackRate,
		durationInFrames: effectiveDurationInFrames,
	});
	const contentVisible =
		seriesContentVisible &&
		frameInParent - from >= -boundaryTolerance &&
		frameInParent - endThreshold < -boundaryTolerance;

	const loopOffset = loopPeriod === null ? 0 : loopIteration * loopPeriod;
	const currentFrame =
		typeof freeze === 'number'
			? freeze
			: !contentVisible && !needsLength
				? 0
				: loopState && (extend || contentVisible)
					? trimBefore + loopState.sourceFrame
					: trimBefore +
						getPlaybackPosition(
							playbackRate,
							extend
								? elapsed
								: Math.min(
										effectiveDurationInFrames,
										frameInParent - from - loopOffset,
									),
						);
	const inheritedFrozenFrame = useIsInsideNonPremountFreeze()
		? currentFrame
		: null;
	const currentFrameRef = useRef(currentFrame);
	const timing = useMemo(
		(): SequenceTiming => ({
			effectiveDurationInFrames,
			actualDurationInFrames,
			loopPeriod,
			loopIteration,
			contentVisible,
			inheritedFrozenFrame,
			currentFrameRef,
		}),
		[
			effectiveDurationInFrames,
			actualDurationInFrames,
			loopPeriod,
			loopIteration,
			contentVisible,
			inheritedFrozenFrame,
		],
	);
	// The timeline subscriber stays small. Descendants retain their own frame subscriptions,
	// while registration, validation and provider elements only update with timing or props.
	return (
		<React.Fragment>
			<SequenceFrameCommit
				currentFrame={currentFrame}
				currentFrameRef={currentFrameRef}
			/>
			<RegularSequenceContent {...props} ref={ref} timing={timing} />
		</React.Fragment>
	);
};

const RegularSequence = forwardRef(RegularSequenceRefForwardingFunction);

const PremountedSequenceContentRefForwardingFunction: React.ForwardRefRenderFunction<
	HTMLDivElement,
	Extract<SequenceProps, AbsoluteFillLayout> & {
		readonly freezeFrame: number;
		readonly isPremountingOrPostmounting: boolean;
		readonly premountingActive: boolean;
		readonly postmountingActive: boolean;
		readonly premountingStyle: React.CSSProperties | null;
	}
> = (
	{
		freezeFrame,
		isPremountingOrPostmounting,
		premountingActive,
		postmountingActive,
		premountingStyle,
		from = 0,
		durationInFrames,
		premountFor = 0,
		postmountFor = 0,
		style: _style,
		styleWhilePremounted: _styleWhilePremounted,
		styleWhilePostmounted: _styleWhilePostmounted,
		...otherProps
	},
	ref,
) => {
	return (
		<Freeze
			frame={freezeFrame}
			active={isPremountingOrPostmounting}
			_remotionInternalIsPremounting={premountingActive}
		>
			<RegularSequence
				ref={ref}
				from={from}
				durationInFrames={durationInFrames}
				style={premountingStyle ?? undefined}
				_remotionInternalPremountDisplay={premountFor}
				_remotionInternalPostmountDisplay={postmountFor}
				_remotionInternalIsPremounting={premountingActive}
				_remotionInternalIsPostmounting={postmountingActive}
				{...otherProps}
			/>
		</Freeze>
	);
};

const PremountedSequenceContent = React.memo(
	forwardRef(PremountedSequenceContentRefForwardingFunction),
);

const PremountedPostmountedSequenceRefForwardingFunction: React.ForwardRefRenderFunction<
	HTMLDivElement,
	SequenceProps
> = (props, ref) => {
	if (props.layout === 'none') {
		throw new Error(
			'`<Sequence>` with `premountFor` and `postmountFor` props does not support layout="none"',
		);
	}

	const {
		style: passedStyle,
		from = 0,
		durationInFrames,
		premountFor = 0,
		postmountFor = 0,
		styleWhilePremounted,
		styleWhilePostmounted,
		...otherProps
	} = props;

	const {
		freezeFrame,
		isPremountingOrPostmounting,
		postmountingActive,
		premountingActive,
		premountingStyle,
	} = usePremounting({
		from,
		durationInFrames: resolveSequenceDuration({
			durationInFrames,
			playbackRate: otherProps.playbackRate,
			loop: otherProps.loop,
		}),
		premountFor,
		postmountFor,
		style: passedStyle ?? null,
		styleWhilePremounted: styleWhilePremounted ?? null,
		styleWhilePostmounted: styleWhilePostmounted ?? null,
		hideWhilePremounted: 'opacity',
	});

	return (
		<PremountedSequenceContent
			{...props}
			ref={ref}
			freezeFrame={freezeFrame}
			isPremountingOrPostmounting={isPremountingOrPostmounting}
			postmountingActive={postmountingActive}
			premountingActive={premountingActive}
			premountingStyle={premountingStyle}
		/>
	);
};

const PremountedPostmountedSequence = forwardRef(
	PremountedPostmountedSequenceRefForwardingFunction,
);

const SequenceRefForwardingFunction: React.ForwardRefRenderFunction<
	HTMLDivElement,
	SequenceProps
> = (props, ref) => {
	const env = useRemotionEnvironment();
	const {fps} = useVideoConfig();
	const defaultPremountInSeconds = useContext(DefaultPremountContext);
	if (props.layout !== 'none' && !env.isRendering) {
		const effectivePremountFor =
			props.premountFor ?? Math.round(defaultPremountInSeconds * fps);
		if (effectivePremountFor || props.postmountFor) {
			return (
				<PremountedPostmountedSequence
					ref={ref}
					{...props}
					premountFor={effectivePremountFor}
				/>
			);
		}
	}

	return <RegularSequence {...props} ref={ref} />;
};

const SequenceInner = forwardRef(SequenceRefForwardingFunction);
export const SequenceWithoutSchema = SequenceInner;

/*
 * @description A component that time-shifts its children and wraps them in an absolutely positioned <div>.
 * @see [Documentation](https://www.remotion.dev/docs/sequence)
 */
export const Sequence = withInteractivitySchema({
	Component: SequenceInner,
	componentName: '<Sequence>',
	componentIdentity: 'dev.remotion.remotion.Sequence',
	schema: sequenceSchema,
	supportsEffects: false,
});

export const SequenceWithoutFrom = withInteractivitySchema({
	Component: SequenceInner,
	componentName: '<Sequence>',
	componentIdentity: null,
	schema: sequenceSchemaWithoutFrom,
	supportsEffects: false,
});
