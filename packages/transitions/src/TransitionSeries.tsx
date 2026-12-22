import type {FC, PropsWithChildren} from 'react';
import React, {useCallback, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {
	AbsoluteFillLayout,
	CanUpdateSequencePropStatusEasing,
	LayoutAndStyle,
	SequenceControls,
	SequenceProps,
	SequencePropsWithoutDuration,
	InteractivitySchema,
} from 'remotion';
import {
	Internals,
	Interactive,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	WrapInEnteringProgressContext,
	WrapInExitingProgressContext,
} from './context.js';
import {
	findDanglingConnectors,
	type TransitionSeriesChildKind,
} from './find-dangling-connectors.js';
import {flattenChildren} from './flatten-children.js';
import {resolveMotionBlurPresentation} from './motion-blur.js';
import {slide} from './presentations/slide.js';
import {linearTiming, linearTimingOptions} from './timings/linear-timing.js';
import type {
	TransitionSeriesOverlayProps,
	TransitionSeriesTransitionProps,
} from './types.js';
import {validateDurationInFrames} from './validate.js';

const {SequenceWithoutSchema, TrackWithoutSchema} = Internals;

type ResolvedTransitionSeriesTransitionProps<
	PresentationProps extends Record<string, unknown>,
> = TransitionSeriesTransitionProps<PresentationProps> & {
	readonly controls: SequenceControls | null | undefined;
};

type InternalTransitionSeriesTransitionProps<
	PresentationProps extends Record<string, unknown>,
> = ResolvedTransitionSeriesTransitionProps<PresentationProps> & {
	readonly easing: CanUpdateSequencePropStatusEasing | null;
	readonly durationInFrames: number;
	readonly _remotionInternalRender:
		| ((
				props: ResolvedTransitionSeriesTransitionProps<PresentationProps>,
		  ) => React.ReactNode)
		| null;
};

const TransitionSeriesTransitionInner = <
	PresentationProps extends Record<string, unknown>,
>({
	_remotionInternalRender = null,
	durationInFrames,
	easing,
	...props
}: InternalTransitionSeriesTransitionProps<PresentationProps>) => {
	const timing = useMemo(() => {
		const options = linearTimingOptions.get(props.timing);
		if (!options || (durationInFrames === options.durationInFrames && !easing))
			return props.timing;
		return linearTiming({
			durationInFrames,
			easing: easing
				? Internals.easingToFn({easing, forceSpringAllowTail: null})
				: options.easing,
		});
	}, [props.timing, durationInFrames, easing]);

	return _remotionInternalRender?.({...props, timing}) ?? null;
};

type TransitionSeriesTransitionComponent = <
	PresentationProps extends Record<string, unknown>,
>(
	props: TransitionSeriesTransitionProps<PresentationProps>,
) => React.ReactNode;

const transitionSeriesTransitionSchema = {
	durationInFrames: {
		...Internals.sequenceTimingSchema.durationInFrames,
		description: 'Duration in frames',
		integer: true,
	},
	easing: {
		type: 'transition-easing',
		default: {type: 'linear'},
		description: 'Easing',
		keyframable: false,
	},
	motionBlur: {type: 'hidden'},
} satisfies InteractivitySchema;

const TransitionSeriesTransition = Interactive.withSchema({
	Component: TransitionSeriesTransitionInner as unknown as React.ComponentType<
		TransitionSeriesTransitionProps<Record<string, unknown>> & {
			readonly controls: SequenceControls | undefined;
		}
	>,
	componentName: '<TransitionSeries.Transition>',
	componentIdentity: 'dev.remotion.transitions.TransitionSeries.Transition',
	schema: transitionSeriesTransitionSchema,
	supportsEffects: false,
}) as TransitionSeriesTransitionComponent;

type ResolvedTransitionSeriesOverlayProps = TransitionSeriesOverlayProps & {
	readonly controls: SequenceControls | null | undefined;
};

type InternalTransitionSeriesOverlayProps =
	ResolvedTransitionSeriesOverlayProps & {
		readonly _remotionInternalRender:
			| ((props: ResolvedTransitionSeriesOverlayProps) => React.ReactNode)
			| null;
	};

const SeriesOverlayInner: FC<InternalTransitionSeriesOverlayProps> = ({
	_remotionInternalRender = null,
	...props
}) => {
	if (_remotionInternalRender) {
		return _remotionInternalRender(props);
	}

	return null;
};

const transitionSeriesOverlaySchema = {
	hidden: Internals.sequenceSchema.hidden,
} satisfies InteractivitySchema;

const SeriesOverlay = Interactive.withSchema({
	Component: SeriesOverlayInner as unknown as React.ComponentType<
		TransitionSeriesOverlayProps & {
			readonly controls: SequenceControls | undefined;
		}
	>,
	componentName: '<TransitionSeries.Overlay>',
	componentIdentity: 'dev.remotion.transitions.TransitionSeries.Overlay',
	schema: transitionSeriesOverlaySchema,
	supportsEffects: false,
}) as FC<TransitionSeriesOverlayProps>;

type LayoutBasedProps =
	true extends typeof NoReactInternals.ENABLE_V5_BREAKING_CHANGES
		? AbsoluteFillLayout
		: LayoutAndStyle;

type SeriesSequenceProps = PropsWithChildren<
	{
		readonly durationInFrames: number;
		readonly offset?: number;
		readonly className?: string;
	} & LayoutBasedProps &
		Omit<
			SequencePropsWithoutDuration,
			// Series determines the start frame and does not support looping.
			| 'from'
			| 'loop'
			| 'loopBehavior'
			| 'documentationLink'
			| `_remotionInternal${string}`
			// Preserve the version-specific layout props above.
			| keyof AbsoluteFillLayout
		>
>;

type ResolvedSeriesSequenceProps = SeriesSequenceProps & {
	readonly controls: SequenceControls | null | undefined;
};

type InternalSeriesSequenceProps = ResolvedSeriesSequenceProps & {
	readonly _remotionInternalRender:
		| ((props: ResolvedSeriesSequenceProps) => React.ReactNode)
		| null;
};

const transitionSeriesSequenceSchema = {
	durationInFrames: Internals.durationInFramesField,
	name: Internals.sequenceSchema.name,
	hidden: Internals.sequenceSchema.hidden,
	showInTimeline: Internals.sequenceSchema.showInTimeline,
	freeze: Internals.freezeField,
	trimBefore: Internals.sequenceSchema.trimBefore,
	playbackRate: Internals.sequenceSchema.playbackRate,
	layout: Internals.sequenceSchema.layout,
} as const satisfies InteractivitySchema;

const SeriesSequenceInner: FC<InternalSeriesSequenceProps> = ({
	offset = 0,
	className = '',
	_remotionInternalRender = null,
	...props
}) => {
	if (_remotionInternalRender) {
		return _remotionInternalRender({
			...props,
			offset,
			className: className || undefined,
		});
	}

	// eslint-disable-next-line react/jsx-no-useless-fragment
	return <>{props.children}</>;
};

const SeriesSequence = Interactive.withSchema({
	Component: SeriesSequenceInner as unknown as React.ComponentType<
		SeriesSequenceProps & {
			readonly controls: SequenceControls | undefined;
		}
	>,
	componentName: '<TransitionSeries.Sequence>',
	componentIdentity: 'dev.remotion.transitions.TransitionSeries.Sequence',
	schema: transitionSeriesSequenceSchema,
	supportsEffects: false,
}) as FC<SeriesSequenceProps>;

const transitionSeriesSchema = {
	...Internals.sequenceSchema,
	...Internals.sequenceTimingSchema,
} as const satisfies InteractivitySchema;

type TransitionType<PresentationProps extends Record<string, unknown>> = {
	props: TransitionSeriesTransitionProps<PresentationProps>;
	type: typeof TransitionSeriesTransition;
};

type OverlayType = {
	props: TransitionSeriesOverlayProps;
	type: typeof SeriesOverlay;
};

type TypeChild<PresentationProps extends Record<string, unknown>> =
	| {
			props: SeriesSequenceProps;
			type: typeof SeriesSequence;
	  }
	| TransitionType<PresentationProps>
	| OverlayType
	| string;

export type DrawFunction = (
	prevImage: OffscreenCanvas | null,
	nextImage: OffscreenCanvas | null,
	progress: number,
) => void;

type TransitionImageAndProgress = {
	elementImage: OffscreenCanvas | null;
	progress: number | null;
	draw: DrawFunction | null;
};

type ImageMap = Record<number, TransitionImageAndProgress>;

const TransitionSeriesChildren: FC<{readonly children: React.ReactNode}> = ({
	children,
}) => {
	const {fps, durationInFrames: parentDuration} = useVideoConfig();
	const parent = React.useContext(Internals.SequenceContext);
	const frame = useCurrentFrame();

	const prevImageRef = useRef<ImageMap>({});
	const nextImageRef = useRef<ImageMap>({});

	const pendingDeletions = Internals.usePendingSequenceDeletions();
	const flattedChildren = useMemo(() => {
		const flattened = flattenChildren(children);
		const deleted = flattened.map((child) =>
			Internals.OptimisticSequenceDeletion.isElementDeleted(
				child,
				pendingDeletions,
			),
		);
		// A deleted sequence takes the transitions or overlays that would be left
		// dangling along, like the source codemod does. Otherwise two of them
		// would sit next to each other until the source file is reloaded.
		const kinds = flattened.map((child): TransitionSeriesChildKind => {
			if (!React.isValidElement(child)) {
				return 'other';
			}

			if (child.type === SeriesSequence) {
				return 'sequence';
			}

			if (
				child.type === TransitionSeriesTransition ||
				child.type === SeriesOverlay
			) {
				return 'connector';
			}

			return 'other';
		});
		if (kinds.some((kind, i) => kind === 'sequence' && deleted[i])) {
			for (const i of findDanglingConnectors({kinds, deleted})) {
				deleted[i] = true;
			}
		}

		return flattened.filter((_, i) => !deleted[i]);
	}, [children, pendingDeletions]);
	const hasOverlay = flattedChildren.some(
		(child) => React.isValidElement(child) && child.type === SeriesOverlay,
	);
	const [overlayContainer, setOverlayContainer] =
		useState<HTMLDivElement | null>(null);

	const drawIfSynced = useCallback((index: number) => {
		const prevImage = prevImageRef?.current?.[index];
		const nextImage = nextImageRef?.current?.[index];
		if (!nextImage?.elementImage && prevImage?.elementImage) {
			nextImage?.draw?.(null, null, 0);
			prevImage?.draw?.(prevImage?.elementImage ?? null, null, 0);
			return;
		}

		if (!prevImage?.elementImage && nextImage?.elementImage) {
			prevImage?.draw?.(null, null, 0);
			nextImage?.draw?.(null, nextImage?.elementImage ?? null, 0);
			return;
		}

		if (
			(prevImage && nextImage && prevImage.progress === nextImage.progress) ||
			!prevImage?.elementImage ||
			!nextImage?.elementImage
		) {
			prevImage?.draw?.(
				prevImage?.elementImage ?? null,
				nextImage?.elementImage ?? null,
				prevImage?.progress ?? nextImage?.progress ?? 0,
			);
			nextImage?.draw?.(null, null, 0);
		}
	}, []);

	const onNextElementImage = useCallback(
		(
			elementImage: OffscreenCanvas | null,
			progress: number | null,
			draw: DrawFunction | null,
			index: number,
		) => {
			prevImageRef.current[index] = {elementImage, progress, draw};

			drawIfSynced(index);
		},
		[drawIfSynced],
	);

	const onPrevElementImage = useCallback(
		(
			elementImage: OffscreenCanvas | null,
			progress: number | null,
			draw: DrawFunction | null,
			index: number,
		) => {
			nextImageRef.current[index] = {elementImage, progress, draw};

			drawIfSynced(index);
		},
		[drawIfSynced],
	);

	const childrenValue = useMemo(() => {
		type OverlayRender = {
			readonly overlayFrom: number;
			readonly durationInFrames: number;
			readonly overlayOffset: number;
			readonly halfDuration: number;
			readonly children: React.ReactNode;
			readonly index: number;
			readonly controls: SequenceControls | null | undefined;
			readonly hidden: boolean | undefined;
			readonly premountFor: number | undefined;
			readonly postmountFor: number | undefined;
			readonly styleWhilePremounted: React.CSSProperties | undefined;
			readonly styleWhilePostmounted: React.CSSProperties | undefined;
		};
		const renderOverlay = (info: OverlayRender) => (
			<SequenceWithoutSchema
				key={`overlay-${info.index}`}
				from={Math.round(info.overlayFrom)}
				durationInFrames={info.durationInFrames}
				name="<TS.Overlay>"
				_remotionInternalTimelineTrack={{
					role: 'overlay',
					seriesOffset: null,
				}}
				documentationLink="https://www.remotion.dev/docs/transitions/transitionseries"
				controls={info.controls ?? undefined}
				hidden={info.hidden}
				layout="absolute-fill"
				premountFor={info.premountFor}
				postmountFor={info.postmountFor}
				styleWhilePremounted={info.styleWhilePremounted}
				styleWhilePostmounted={info.styleWhilePostmounted}
			>
				{info.children}
			</SequenceWithoutSchema>
		);

		type RenderState = {
			readonly index: number;
			readonly transitionOffsets: number;
			readonly startFrame: number;
			readonly overlayRenders: readonly OverlayRender[];
			readonly sequenceDurations: readonly number[];
			readonly pendingOverlayValidation: boolean;
		};

		type TransitionProps = ResolvedTransitionSeriesTransitionProps<
			Record<string, unknown>
		>;

		const renderChildren = (
			state: RenderState,
			prev: TransitionProps | null,
			next: TransitionProps | null,
		): React.ReactNode => {
			const {
				index: i,
				transitionOffsets,
				startFrame,
				overlayRenders,
				sequenceDurations,
				pendingOverlayValidation,
			} = state;

			if (i === flattedChildren.length) {
				return overlayContainer === null
					? overlayRenders.map(renderOverlay)
					: null;
			}

			const child = flattedChildren[i];
			const current = child as unknown as TypeChild<Record<string, unknown>>;
			const isCurrentTransition =
				typeof current !== 'string' &&
				current.type === TransitionSeriesTransition &&
				!prev;
			const transition = isCurrentTransition
				? child
				: typeof current !== 'string' &&
					  current.type === SeriesSequence &&
					  !next
					? flattedChildren[i + 1]
					: null;
			if (
				React.isValidElement<
					InternalTransitionSeriesTransitionProps<Record<string, unknown>>
				>(transition) &&
				transition.type === TransitionSeriesTransition
			) {
				// Resolve timing before the outgoing clip so both clips and the
				// marker share the same value during a Studio edit.
				return React.cloneElement(transition, {
					durationInFrames: transition.props.timing.getDurationInFrames({fps}),
					_remotionInternalRender: (resolved) =>
						isCurrentTransition
							? renderChildren(state, resolved, null)
							: renderChildren(state, prev, resolved),
				});
			}

			const renderNext = (overrides: Partial<RenderState> = {}) => {
				return renderChildren(
					{...state, ...overrides, index: i + 1},
					typeof current !== 'string' &&
						current.type === TransitionSeriesTransition
						? prev
						: next,
					null,
				);
			};

			if (typeof current === 'string') {
				// Don't throw if it's just some accidential whitespace
				if (current.trim() === '') {
					return renderNext();
				}

				throw new TypeError(
					`The <TransitionSeries /> component only accepts a list of <TransitionSeries.Sequence /> components as its children, but you passed a string "${current}"`,
				);
			}

			const hasPrev = flattedChildren[i - 1] as TypeChild<
				Record<string, unknown>
			>;
			const nextPrev = flattedChildren[i + 1] as TypeChild<
				Record<string, unknown>
			>;

			const prevIsTransition =
				typeof hasPrev === 'string' || typeof hasPrev === 'undefined'
					? false
					: hasPrev.type === TransitionSeriesTransition;

			const prevIsOverlay =
				typeof hasPrev === 'string' || typeof hasPrev === 'undefined'
					? false
					: hasPrev.type === SeriesOverlay;

			// Handle overlay
			if (current.type === SeriesOverlay) {
				// Validate: two overlays in a row
				if (prevIsOverlay) {
					throw new TypeError(
						`A <TransitionSeries.Overlay /> component must not be followed by another <TransitionSeries.Overlay /> component (nth children = ${
							i - 1
						} and ${i})`,
					);
				}

				// Validate: overlay next to transition
				if (prevIsTransition) {
					throw new TypeError(
						`A <TransitionSeries.Transition /> component must not be followed by a <TransitionSeries.Overlay /> component (nth children = ${
							i - 1
						} and ${i})`,
					);
				}

				const nextIsTransition =
					typeof nextPrev === 'string' || typeof nextPrev === 'undefined'
						? false
						: nextPrev.type === TransitionSeriesTransition;
				if (nextIsTransition) {
					throw new TypeError(
						`A <TransitionSeries.Overlay /> component must not be followed by a <TransitionSeries.Transition /> component (nth children = ${i} and ${
							i + 1
						})`,
					);
				}

				const castedOverlay = current as React.ReactElement<
					InternalTransitionSeriesOverlayProps,
					typeof SeriesOverlay
				>;

				return React.cloneElement(castedOverlay, {
					_remotionInternalRender: (overlayProps) => {
						validateDurationInFrames(overlayProps.durationInFrames, {
							component: `of a <TransitionSeries.Overlay /> component`,
							allowFloats: false,
						});

						const overlayOffset = overlayProps.offset ?? 0;
						if (Number.isNaN(overlayOffset)) {
							throw new TypeError(
								`The "offset" property of a <TransitionSeries.Overlay /> must not be NaN, but got NaN.`,
							);
						}

						if (!Number.isFinite(overlayOffset)) {
							throw new TypeError(
								`The "offset" property of a <TransitionSeries.Overlay /> must be finite, but got ${overlayOffset}.`,
							);
						}

						if (overlayOffset % 1 !== 0) {
							throw new TypeError(
								`The "offset" property of a <TransitionSeries.Overlay /> must be an integer, but got ${overlayOffset}.`,
							);
						}

						// Find the previous sequence (the cut point is at startFrame + transitionOffsets)
						const cutPoint = startFrame + transitionOffsets;
						const halfDuration = overlayProps.durationInFrames / 2;
						const overlayFrom = cutPoint - halfDuration + overlayOffset;

						if (overlayFrom < 0) {
							throw new TypeError(
								`A <TransitionSeries.Overlay /> extends before frame 0. The overlay starts at frame ${overlayFrom}. Reduce the duration or adjust the offset.`,
							);
						}

						// Validate: overlay must not exceed the previous sequence duration
						const prevSeqIdx = sequenceDurations.length - 1;
						if (prevSeqIdx >= 0) {
							const overlayStartInPrev = halfDuration - overlayOffset;
							if (overlayStartInPrev > sequenceDurations[prevSeqIdx]) {
								throw new TypeError(
									`A <TransitionSeries.Overlay /> extends beyond the previous sequence. The overlay needs ${overlayStartInPrev} frames before the cut, but the previous sequence is only ${sequenceDurations[prevSeqIdx]} frames long.`,
								);
							}
						}

						// Store overlay info to validate the other side once the next
						// sequence has resolved its interactive props.
						const overlayRender: OverlayRender = {
							overlayFrom,
							durationInFrames: overlayProps.durationInFrames,
							overlayOffset,
							halfDuration,
							children: overlayProps.children,
							index: i,
							controls: overlayProps.controls,
							hidden: overlayProps.hidden,
							premountFor: overlayProps.premountFor,
							postmountFor: overlayProps.postmountFor,
							styleWhilePremounted: overlayProps.styleWhilePremounted,
							styleWhilePostmounted: overlayProps.styleWhilePostmounted,
						};

						const rest = renderNext({
							overlayRenders: [...overlayRenders, overlayRender],
							pendingOverlayValidation: true,
						});
						// Register the overlay in source order while keeping its DOM at the end.
						return overlayContainer === null ? (
							rest
						) : (
							<>
								{createPortal(
									renderOverlay(overlayRender),
									overlayContainer,
									`overlay-${i}`,
								)}
								{rest}
							</>
						);
					},
				});
			}

			if (current.type === TransitionSeriesTransition) {
				if (prevIsTransition) {
					throw new TypeError(
						`A <TransitionSeries.Transition /> component must not be followed by another <TransitionSeries.Transition /> component (nth children = ${
							i - 1
						} and ${i})`,
					);
				}

				if (prevIsOverlay) {
					throw new TypeError(
						`A <TransitionSeries.Overlay /> component must not be followed by a <TransitionSeries.Transition /> component (nth children = ${
							i - 1
						} and ${i})`,
					);
				}

				if (!prev) throw new Error('Expected a resolved transition.');
				if (
					prev.motionBlur &&
					(typeof hasPrev !== 'object' ||
						hasPrev.type !== SeriesSequence ||
						typeof nextPrev !== 'object' ||
						nextPrev.type !== SeriesSequence)
				) {
					throw new TypeError(
						'motionBlur requires a TransitionSeries.Sequence on both sides of the transition.',
					);
				}

				const transitionDuration = prev.timing.getDurationInFrames({fps});
				const transitionFrom =
					startFrame + transitionOffsets - transitionDuration;

				return (
					<>
						{transitionDuration > 0 ? (
							<SequenceWithoutSchema
								from={transitionFrom}
								durationInFrames={transitionDuration}
								name="<TS.Transition>"
								_remotionInternalTimelineTrack={{
									role: 'transition',
									seriesOffset: null,
								}}
								documentationLink="https://www.remotion.dev/docs/transitions/transitionseries"
								controls={prev.controls ?? undefined}
								layout="none"
							/>
						) : null}
						{renderNext()}
					</>
				);
			}

			if (current.type !== SeriesSequence) {
				throw new TypeError(
					`The <TransitionSeries /> component only accepts a list of <TransitionSeries.Sequence />, <TransitionSeries.Transition />, and <TransitionSeries.Overlay /> components as its children, but got ${current} instead`,
				);
			}

			const castedChildAgain = current as React.ReactElement<
				InternalSeriesSequenceProps,
				typeof SeriesSequence
			>;

			return React.cloneElement(castedChildAgain, {
				_remotionInternalRender: (resolvedProps) => {
					const durationInFramesProp = resolvedProps.durationInFrames;

					if ((resolvedProps as {readonly loop?: boolean}).loop) {
						throw new Error(
							'<TransitionSeries.Sequence> does not accept `loop`. Put a looping <Sequence> inside the <TransitionSeries.Sequence> instead.',
						);
					}

					const debugInfo = `index = ${i}, duration = ${durationInFramesProp}`;
					const {
						durationInFrames,
						children: sequenceChildren,
						offset: offsetProp,
						controls,
						from: _from,
						...passedProps
					} = resolvedProps as InternalSeriesSequenceProps & {from: never};
					const propsForSequence = {
						...passedProps,
						_remotionInternalTimelineTrack: {
							role: 'clip' as const,
							seriesOffset: offsetProp ?? 0,
						},
						_remotionInternalSingleChildren: sequenceChildren,
					};
					validateDurationInFrames(durationInFramesProp, {
						component: `of a <TransitionSeries.Sequence /> component`,
						allowFloats: true,
					});
					const offset = offsetProp ?? 0;
					if (Number.isNaN(offset)) {
						throw new TypeError(
							`The "offset" property of a <TransitionSeries.Sequence /> must not be NaN, but got NaN (${debugInfo}).`,
						);
					}

					if (!Number.isFinite(offset)) {
						throw new TypeError(
							`The "offset" property of a <TransitionSeries.Sequence /> must be finite, but got ${offset} (${debugInfo}).`,
						);
					}

					if (offset % 1 !== 0) {
						throw new TypeError(
							`The "offset" property of a <TransitionSeries.Sequence /> must be finite, but got ${offset} (${debugInfo}).`,
						);
					}

					let resolvedTransitionOffsets = transitionOffsets;
					let resolvedStartFrame = startFrame;
					let resolvedPendingOverlayValidation = pendingOverlayValidation;
					const currentStartFrame = resolvedStartFrame + offset;

					let duration = 0;

					if (prev) {
						duration = prev.timing.getDurationInFrames({
							fps,
						});
						resolvedTransitionOffsets -= duration;
					}

					let actualStartFrame = currentStartFrame + resolvedTransitionOffsets;

					const outputDuration = Internals.getPlaybackDuration(
						resolvedProps.playbackRate ?? 1,
						durationInFramesProp,
						() =>
							(parent?.getLocalFrameEnd(Infinity) ?? parentDuration) +
							Math.max(0, -actualStartFrame),
					);
					const timelineDurationInFrames = Number.isFinite(outputDuration)
						? outputDuration
						: (parent?.getLocalFrameEnd(Infinity) ?? parentDuration) + 1;
					resolvedStartFrame += timelineDurationInFrames + offset;

					// Handle the case where the first item is a transition
					if (actualStartFrame < 0) {
						resolvedStartFrame -= actualStartFrame;
						actualStartFrame = 0;
					}

					// Track resolved durations so later sequences and overlay validation use
					// the live Studio override instead of the original JSX value.
					const nextSequenceDurations = [
						...sequenceDurations,
						timelineDurationInFrames,
					];

					// Validate: check if a preceding overlay extends beyond this sequence
					if (resolvedPendingOverlayValidation) {
						resolvedPendingOverlayValidation = false;
						const lastOverlay = overlayRenders[overlayRenders.length - 1];
						if (!lastOverlay) {
							throw new Error('Expected an overlay to validate');
						}

						const framesAfterCut =
							lastOverlay.halfDuration + lastOverlay.overlayOffset;
						if (framesAfterCut > timelineDurationInFrames) {
							throw new TypeError(
								`A <TransitionSeries.Overlay /> extends beyond the next sequence. The overlay needs ${framesAfterCut} frames after the cut, but the next sequence is only ${timelineDurationInFrames} frames long.`,
							);
						}
					}

					const renderSequenceAndRest = (sequence: React.ReactNode) => {
						return (
							<>
								{sequence}
								{renderNext({
									transitionOffsets: resolvedTransitionOffsets,
									startFrame: resolvedStartFrame,
									sequenceDurations: nextSequenceDurations,
									pendingOverlayValidation: resolvedPendingOverlayValidation,
								})}
							</>
						);
					};

					const nextProgress = next
						? next.timing.getProgress({
								frame:
									frame -
									actualStartFrame -
									timelineDurationInFrames +
									next.timing.getDurationInFrames({fps}),
								fps,
							})
						: null;

					const prevProgress = prev
						? prev.timing.getProgress({
								frame: frame - actualStartFrame,
								fps,
							})
						: null;

					if (
						next &&
						timelineDurationInFrames < next.timing.getDurationInFrames({fps})
					) {
						throw new Error(
							`The duration of a <TransitionSeries.Sequence /> must not be shorter than the duration of the next <TransitionSeries.Transition />. The transition is ${next.timing.getDurationInFrames(
								{fps},
							)} frames long, but the sequence is only ${timelineDurationInFrames} frames long (${debugInfo})`,
						);
					}

					if (
						prev &&
						timelineDurationInFrames < prev.timing.getDurationInFrames({fps})
					) {
						throw new Error(
							`The duration of a <TransitionSeries.Sequence /> must not be shorter than the duration of the previous <TransitionSeries.Transition />. The transition is ${prev.timing.getDurationInFrames(
								{fps},
							)} frames long, but the sequence is only ${timelineDurationInFrames} frames long (${debugInfo})`,
						);
					}

					if (next && prev && nextProgress !== null && prevProgress !== null) {
						if (
							(prev.motionBlur || next.motionBlur) &&
							prev.timing.getDurationInFrames({fps}) +
								next.timing.getDurationInFrames({fps}) >
								timelineDurationInFrames
						) {
							throw new TypeError(
								'motionBlur does not support overlapping transitions. Increase the middle sequence duration or shorten its transitions.',
							);
						}

						const nextPresentation = resolveMotionBlurPresentation({
							presentation: next.presentation ?? slide(),
							motionBlur: next.motionBlur ?? null,
							timing: next.timing,
							frame:
								frame -
								actualStartFrame -
								timelineDurationInFrames +
								next.timing.getDurationInFrames({fps}),
							fps,
						});
						const prevPresentation = resolveMotionBlurPresentation({
							presentation: prev.presentation ?? slide(),
							motionBlur: prev.motionBlur ?? null,
							timing: prev.timing,
							frame: frame - actualStartFrame,
							fps,
						});

						const UppercaseNextPresentation = nextPresentation.component;
						const UppercasePrevPresentation = prevPresentation.component;
						const separateCanvases =
							Boolean(prev.motionBlur) || Boolean(next.motionBlur);
						const previousTransitionFinished =
							frame - actualStartFrame >=
							prev.timing.getDurationInFrames({fps});

						return renderSequenceAndRest(
							<SequenceWithoutSchema
								key={i}
								from={actualStartFrame}
								durationInFrames={durationInFramesProp}
								{...propsForSequence}
								name={passedProps.name || '<TS.Sequence>'}
								documentationLink="https://www.remotion.dev/docs/transitions/transitionseries"
								controls={controls ?? undefined}
							>
								<UppercaseNextPresentation
									passedProps={nextPresentation.props ?? {}}
									presentationDirection="exiting"
									presentationProgress={nextProgress}
									presentationDurationInFrames={next.timing.getDurationInFrames(
										{fps},
									)}
									onElementImage={(elementImage, draw) => {
										onPrevElementImage(elementImage, nextProgress, draw, i + 1);
									}}
									onUnmount={() => {
										onPrevElementImage(null, null, null, i + 1);
									}}
									bothEnteringAndExiting={!separateCanvases}
								>
									<WrapInExitingProgressContext
										presentationProgress={nextProgress}
									>
										<UppercasePrevPresentation
											passedProps={prevPresentation.props ?? {}}
											presentationDirection="entering"
											presentationProgress={prevProgress}
											presentationDurationInFrames={prev.timing.getDurationInFrames(
												{fps},
											)}
											onElementImage={(elementImage, draw) => {
												if (separateCanvases) {
													onNextElementImage(
														elementImage,
														prevProgress,
														draw,
														i - 1,
													);
													return;
												}

												// Both transitions share an output canvas. Draw the active one last.
												if (previousTransitionFinished) {
													onNextElementImage(
														elementImage,
														prevProgress,
														draw,
														i - 1,
													);
												}

												onPrevElementImage(
													elementImage,
													nextProgress,
													draw,
													i + 1,
												);
												if (!previousTransitionFinished) {
													onNextElementImage(
														elementImage,
														prevProgress,
														draw,
														i - 1,
													);
												}
											}}
											onUnmount={() => {
												if (!separateCanvases) {
													onPrevElementImage(null, null, null, i + 1);
												}

												onNextElementImage(null, null, null, i - 1);
											}}
											bothEnteringAndExiting={!separateCanvases}
										>
											<WrapInEnteringProgressContext
												presentationProgress={prevProgress}
											>
												{sequenceChildren}
											</WrapInEnteringProgressContext>
										</UppercasePrevPresentation>
									</WrapInExitingProgressContext>
								</UppercaseNextPresentation>
							</SequenceWithoutSchema>,
						);
					}

					if (prevProgress !== null && prev) {
						const prevPresentation = resolveMotionBlurPresentation({
							presentation: prev.presentation ?? slide(),
							motionBlur: prev.motionBlur ?? null,
							timing: prev.timing,
							frame: frame - actualStartFrame,
							fps,
						});

						const UppercasePrevPresentation = prevPresentation.component;

						return renderSequenceAndRest(
							<SequenceWithoutSchema
								key={i}
								from={actualStartFrame}
								durationInFrames={durationInFramesProp}
								{...propsForSequence}
								name={passedProps.name || '<TS.Sequence>'}
								documentationLink="https://www.remotion.dev/docs/transitions/transitionseries"
								controls={controls ?? undefined}
							>
								<UppercasePrevPresentation
									passedProps={prevPresentation.props ?? {}}
									presentationDirection="entering"
									presentationProgress={prevProgress}
									presentationDurationInFrames={prev.timing.getDurationInFrames(
										{fps},
									)}
									onElementImage={(elementImage, draw) =>
										onNextElementImage(elementImage, prevProgress, draw, i - 1)
									}
									onUnmount={() => {
										onNextElementImage(null, null, null, i - 1);
									}}
									bothEnteringAndExiting={false}
								>
									<WrapInEnteringProgressContext
										presentationProgress={prevProgress}
									>
										{sequenceChildren}
									</WrapInEnteringProgressContext>
								</UppercasePrevPresentation>
							</SequenceWithoutSchema>,
						);
					}

					if (nextProgress !== null && next) {
						const nextPresentation = resolveMotionBlurPresentation({
							presentation: next.presentation ?? slide(),
							motionBlur: next.motionBlur ?? null,
							timing: next.timing,
							frame:
								frame -
								actualStartFrame -
								timelineDurationInFrames +
								next.timing.getDurationInFrames({fps}),
							fps,
						});

						const UppercaseNextPresentation = nextPresentation.component;

						return renderSequenceAndRest(
							<SequenceWithoutSchema
								key={i}
								from={actualStartFrame}
								durationInFrames={durationInFramesProp}
								{...propsForSequence}
								name={passedProps.name || '<TS.Sequence>'}
								documentationLink="https://www.remotion.dev/docs/transitions/transitionseries"
								controls={controls ?? undefined}
							>
								<UppercaseNextPresentation
									passedProps={nextPresentation.props ?? {}}
									presentationDirection="exiting"
									presentationProgress={nextProgress}
									presentationDurationInFrames={next.timing.getDurationInFrames(
										{fps},
									)}
									onElementImage={(elementImage, draw) =>
										onPrevElementImage(elementImage, nextProgress, draw, i + 1)
									}
									onUnmount={() => {
										onPrevElementImage(null, null, null, i + 1);
									}}
									bothEnteringAndExiting={false}
								>
									<WrapInExitingProgressContext
										presentationProgress={nextProgress}
									>
										{sequenceChildren}
									</WrapInExitingProgressContext>
								</UppercaseNextPresentation>
							</SequenceWithoutSchema>,
						);
					}

					return renderSequenceAndRest(
						<SequenceWithoutSchema
							key={i}
							from={actualStartFrame}
							durationInFrames={durationInFramesProp}
							{...propsForSequence}
							name={passedProps.name || '<TS.Sequence>'}
							documentationLink="https://www.remotion.dev/docs/transitions/transitionseries"
							controls={controls ?? undefined}
						>
							{sequenceChildren}
						</SequenceWithoutSchema>,
					);
				},
			});
		};

		return renderChildren(
			{
				index: 0,
				transitionOffsets: 0,
				startFrame: 0,
				overlayRenders: [],
				sequenceDurations: [],
				pendingOverlayValidation: false,
			},
			null,
			null,
		);
	}, [
		flattedChildren,
		parentDuration,
		parent,
		fps,
		frame,
		onPrevElementImage,
		onNextElementImage,
		overlayContainer,
	]);

	return (
		<>
			{childrenValue}
			{hasOverlay ? (
				<div ref={setOverlayContainer} style={{display: 'contents'}} />
			) : null}
		</>
	);
};

type TransitionSeriesProps = Omit<
	SequenceProps,
	keyof AbsoluteFillLayout | 'documentationLink'
> &
	LayoutAndStyle;

/*
 * @description Manages a series of transitions and sequences for advanced animation controls in Remotion projects, handling cases with varying timings and presentations.
 * @see [Documentation](https://www.remotion.dev/docs/transitions/transitionseries)
 */
const TransitionSeriesInner: FC<TransitionSeriesProps> = (props) => {
	const {
		children,
		name,
		layout: passedLayout,
		controls,
	} = props as TransitionSeriesProps & {
		readonly controls: SequenceControls | null;
	};
	const displayName = name ?? '<TransitionSeries>';
	const layout = passedLayout ?? 'absolute-fill';
	const trackProps =
		props.layout === 'none'
			? props
			: {...props, layout: props.layout ?? ('absolute-fill' as const)};
	if (
		NoReactInternals.ENABLE_V5_BREAKING_CHANGES &&
		layout !== 'absolute-fill'
	) {
		throw new TypeError(
			`The "layout" prop of <TransitionSeries /> is not supported anymore in v5. TransitionSeries' must be absolutely positioned.`,
		);
	}

	return (
		<TrackWithoutSchema
			documentationLink="https://www.remotion.dev/docs/transitions/transitionseries"
			{...trackProps}
			name={displayName}
			controls={controls ?? undefined}
		>
			<TransitionSeriesChildren>{children}</TransitionSeriesChildren>
		</TrackWithoutSchema>
	);
};

const TransitionSeries = Interactive.withSchema({
	Component: TransitionSeriesInner,
	componentName: '<TransitionSeries>',
	componentIdentity: 'dev.remotion.transitions.TransitionSeries',
	schema: transitionSeriesSchema,
	supportsEffects: false,
}) as FC<TransitionSeriesProps> & {
	Sequence: typeof SeriesSequence;
	Transition: typeof TransitionSeriesTransition;
	Overlay: typeof SeriesOverlay;
};

TransitionSeries.Sequence = SeriesSequence;
TransitionSeries.Transition = TransitionSeriesTransition;
TransitionSeries.Overlay = SeriesOverlay;

export {TransitionSeries};
