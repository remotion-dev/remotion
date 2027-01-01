import type {Instruction} from '@remotion/paths';
import React, {useMemo} from 'react';
import {version} from 'react-dom';
import {
	HtmlInCanvas,
	Freeze,
	Sequence,
	Internals,
	type EffectsProp,
	type EffectsOutputSize,
	type HtmlInCanvasPixelDensity,
	type HtmlInCanvasProps,
	type InteractiveBaseProps,
	type InteractivePremountProps,
	type SequenceControls,
} from 'remotion';
import {doesReactSupportTransformOriginProperty} from '../utils/does-react-support-canary';

type ShapeSequenceProps = InteractiveBaseProps &
	InteractivePremountProps & {
		readonly controls?: SequenceControls;
	};

const HtmlInCanvasWithPrivateProps = HtmlInCanvas as React.ComponentType<
	HtmlInCanvasProps & {
		readonly controls?: SequenceControls;
		readonly ref?: React.Ref<HTMLCanvasElement>;
	}
>;

export type AllShapesProps = Omit<
	React.SVGProps<SVGPathElement>,
	'width' | 'height' | 'd' | 'hidden' | 'name'
> &
	ShapeSequenceProps & {
		readonly debug?: boolean;
		readonly effects?: EffectsProp;
		readonly effectsOutputSize?: EffectsOutputSize;
		readonly pathStyle?: React.CSSProperties;
		readonly pixelDensity?: HtmlInCanvasPixelDensity;
	};

const RenderSvgWithTiming = ({
	premountFor,
	postmountFor,
	styleWhilePremounted,
	styleWhilePostmounted,
	from,
	trimBefore,
	playbackRate,
	loop,
	loopBehavior,
	freeze,
	hidden,
	showInTimeline,
	controls,
	durationInFrames,
	name,
	defaultName,
	documentationLink,
	memoizedEffectDefinitions,
	content,
	actualStyle,
}: ShapeSequenceProps & {
	readonly defaultName: string;
	readonly documentationLink: string;
	readonly content: React.ReactElement<Pick<AllShapesProps, 'style'>>;
	readonly actualStyle: React.CSSProperties;
	readonly memoizedEffectDefinitions: ReturnType<
		typeof Internals.useMemoizedEffectDefinitions
	>;
}) => {
	const {
		effectivePremountFor,
		effectivePostmountFor,
		freezeFrame,
		isPremountingOrPostmounting,
		premountingActive,
		postmountingActive,
		premountingStyle,
	} = Internals.usePremounting({
		from: from ?? 0,
		durationInFrames: Internals.resolveSequenceDuration({
			durationInFrames,
			playbackRate,
			loop,
		}),
		premountFor: premountFor ?? null,
		postmountFor: postmountFor ?? null,
		style: actualStyle,
		styleWhilePremounted: styleWhilePremounted ?? null,
		styleWhilePostmounted: styleWhilePostmounted ?? null,
		hideWhilePremounted: 'opacity',
	});
	return (
		<Freeze frame={freezeFrame} active={isPremountingOrPostmounting}>
			<Sequence
				layout="none"
				from={from}
				trimBefore={trimBefore}
				playbackRate={playbackRate}
				loop={loop}
				loopBehavior={loopBehavior}
				freeze={freeze}
				hidden={hidden}
				showInTimeline={showInTimeline}
				controls={controls}
				_remotionInternalEffects={memoizedEffectDefinitions}
				durationInFrames={durationInFrames}
				name={name ?? defaultName}
				documentationLink={documentationLink}
				_remotionInternalPremountDisplay={effectivePremountFor || null}
				_remotionInternalPostmountDisplay={effectivePostmountFor || null}
				_remotionInternalIsPremounting={premountingActive}
				_remotionInternalIsPostmounting={postmountingActive}
			>
				{React.cloneElement(content, {style: premountingStyle ?? undefined})}
			</Sequence>
		</Freeze>
	);
};

export const RenderSvg = ({
	pathRef,
	defaultName,
	documentationLink,
	width,
	height,
	path,
	style,
	pathStyle,
	transformOrigin,
	debug,
	effects = [],
	effectsOutputSize,
	instructions,
	pixelDensity,
	durationInFrames,
	from,
	premountFor,
	postmountFor,
	styleWhilePremounted,
	styleWhilePostmounted,
	trimBefore,
	playbackRate,
	loop,
	loopBehavior,
	freeze,
	hidden,
	name,
	showInTimeline,
	controls,
	...props
}: {
	readonly pathRef: React.Ref<SVGPathElement>;
	readonly defaultName: string;
	readonly documentationLink: string;
	readonly width: number;
	readonly height: number;
	readonly path: string;
	readonly instructions: Instruction[];
	readonly transformOrigin: string;
} & Omit<AllShapesProps, 'ref'>) => {
	const actualStyle = useMemo((): React.CSSProperties => {
		return {
			overflow: 'visible',
			...(style ?? {}),
		};
	}, [style]);

	const actualPathStyle = useMemo((): React.CSSProperties => {
		return {
			transformBox: 'fill-box',
			...(pathStyle ?? {}),
		};
	}, [pathStyle]);

	const memoizedEffectDefinitions =
		Internals.useMemoizedEffectDefinitions(effects);
	const videoConfig = Internals.useUnsafeVideoConfig();

	const reactSupportsTransformOrigin =
		doesReactSupportTransformOriginProperty(version);

	const svg = (
		<svg
			width={width}
			height={height}
			viewBox={`0 0 ${width} ${height}`}
			xmlns="http://www.w3.org/2000/svg"
			style={
				effects.length === 0 || !videoConfig
					? actualStyle
					: {overflow: 'visible'}
			}
		>
			<path
				{...(reactSupportsTransformOrigin
					? {
							transformOrigin,
						}
					: {
							'transform-origin': transformOrigin,
						})}
				d={path}
				style={actualPathStyle}
				{...props}
				ref={pathRef}
			/>
			{debug
				? instructions.map((i, index) => {
						if (i.type === 'C') {
							const prevInstruction =
								index === 0
									? instructions[instructions.length - 1]
									: instructions[index - 1];
							if (
								prevInstruction.type === 'V' ||
								prevInstruction.type === 'H' ||
								prevInstruction.type === 'a' ||
								prevInstruction.type === 'Z' ||
								prevInstruction.type === 't' ||
								prevInstruction.type === 'q' ||
								prevInstruction.type === 'l' ||
								prevInstruction.type === 'c' ||
								prevInstruction.type === 'm' ||
								prevInstruction.type === 'h' ||
								prevInstruction.type === 's' ||
								prevInstruction.type === 'v'
							) {
								return null;
							}

							const prevX = prevInstruction.x;
							const prevY = prevInstruction.y;
							return (
								// eslint-disable-next-line react/no-array-index-key
								<React.Fragment key={index}>
									<path
										d={`M ${prevX} ${prevY} ${i.cp1x} ${i.cp1y}`}
										strokeWidth={2}
										stroke="rgba(0, 0, 0, 0.4)"
									/>
									<path
										d={`M ${i.x} ${i.y} ${i.cp2x} ${i.cp2y}`}
										strokeWidth={2}
										stroke="rgba(0, 0, 0, 0.4)"
									/>
									<circle
										cx={i.cp1x}
										cy={i.cp1y}
										r={3}
										fill="white"
										strokeWidth={2}
										stroke="black"
									/>
									<circle
										cx={i.cp2x}
										cy={i.cp2y}
										r={3}
										strokeWidth={2}
										fill="white"
										stroke="black"
									/>
								</React.Fragment>
							);
						}

						return null;
					})
				: null}
		</svg>
	);

	const content =
		effects.length === 0 ? (
			svg
		) : (
			<HtmlInCanvasWithPrivateProps
				width={Math.ceil(width)}
				height={Math.ceil(height)}
				effects={effects}
				effectsOutputSize={effectsOutputSize}
				pixelDensity={pixelDensity}
				showInTimeline={false}
				style={actualStyle}
				controls={controls}
			>
				{svg}
			</HtmlInCanvasWithPrivateProps>
		);

	if (!videoConfig) {
		return svg;
	}

	return (
		<RenderSvgWithTiming
			premountFor={premountFor}
			postmountFor={postmountFor}
			styleWhilePremounted={styleWhilePremounted}
			styleWhilePostmounted={styleWhilePostmounted}
			from={from}
			trimBefore={trimBefore}
			playbackRate={playbackRate}
			loop={loop}
			loopBehavior={loopBehavior}
			freeze={freeze}
			hidden={hidden}
			showInTimeline={showInTimeline}
			controls={controls}
			durationInFrames={durationInFrames}
			name={name}
			defaultName={defaultName}
			documentationLink={documentationLink}
			memoizedEffectDefinitions={memoizedEffectDefinitions}
			content={content}
			actualStyle={actualStyle}
		/>
	);
};
