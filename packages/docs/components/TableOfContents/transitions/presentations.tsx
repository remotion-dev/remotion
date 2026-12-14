import {linearTiming} from '@remotion/transitions';
import {clockWipe} from '@remotion/transitions/clock-wipe';
import {cube} from '@remotion/transitions/cube';
import {fade} from '@remotion/transitions/fade';
import {flip} from '@remotion/transitions/flip';
import {iris} from '@remotion/transitions/iris';
import {none} from '@remotion/transitions/none';
import {pushCut} from '@remotion/transitions/push-cut';
import {slide} from '@remotion/transitions/slide';
import {wipe} from '@remotion/transitions/wipe';
import React from 'react';
import {PresentationPreview} from '../../transitions/previews';
import {TocVideoPreview} from '../../transitions/toc-video-preview';
import {Grid} from '../Grid';
import {HtmlInCanvasLabel} from '../html-in-canvas-label';
import {TOCItem} from '../TOCItem';

const row: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	justifyContent: 'space-between',
};

export const presentationCompositionWidth = 540;
export const presentationCompositionHeight = 280;

export const presentations: {
	readonly slug: string;
	readonly name: string;
	readonly description: string;
	readonly htmlInCanvas: boolean;
	readonly preview: () => React.ReactNode;
}[] = [
	{
		slug: 'blur-slide',
		name: 'blurSlide()',
		description: 'Whip both scenes sideways with a motion blur',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/blur-slide-transition-thumb-9b90dfb12cd2.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'book-flip',
		name: 'bookFlip()',
		description: 'Turn the scenes like a shaded book page',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/book-flip-transition-thumb-966ac30e1168.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'clock-wipe',
		name: 'clockWipe()',
		description: 'Reveal the new scene in a circular movement',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={clockWipe({
					width: presentationCompositionWidth,
					height: presentationCompositionHeight,
				})}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'crosswarp',
		name: 'crosswarp()',
		description: 'Warp both scenes across the x-axis and blend them',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/crosswarp-transition-thumb-ec248ee158de.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'cross-zoom',
		name: 'crossZoom()',
		description: 'Zoom both scenes through a moving center and blur',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/cross-zoom-transition-thumb-0fb53f63a2d3.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'cube',
		name: 'cube()',
		description: 'Rotate both scenes with 3D perspective',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={cube({
					direction: 'from-left',
				})}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'dissolve',
		name: 'dissolve()',
		description: 'Burn through the previous scene with a glowing edge',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/dissolve-transition-thumb-fa3919ebed8b.mp4"
				stillTimeInSeconds={0.7}
			/>
		),
	},
	{
		slug: 'dreamy-zoom',
		name: 'dreamyZoom()',
		description: 'Zoom through a white flash with gentle rotation',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/dreamy-zoom-transition-thumb-3c2e69b6bce5.mp4"
				stillTimeInSeconds={0.8}
			/>
		),
	},
	{
		slug: 'fade',
		name: 'fade()',
		description: 'Animate the opacity of the scenes',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={fade()}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'film-burn',
		name: 'filmBurn()',
		description: 'Burn through scenes with procedural glow and blur',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/film-burn-transition-thumb-d6f84f680ff4.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'flip',
		name: 'flip()',
		description: 'Rotate the previous scene',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={flip()}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={0.3}
			/>
		),
	},
	{
		slug: 'iris',
		name: 'iris()',
		description: 'Reveal the scene through a circular mask from center',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={iris({
					width: presentationCompositionWidth,
					height: presentationCompositionHeight,
				})}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'linear-blur',
		name: 'linearBlur()',
		description: 'Blend scenes with a directional multi-sample blur',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/linear-blur-transition-thumb-b2edd9637fe4.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'none',
		name: 'none()',
		description: 'Have no visual effect.',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={none({})}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'push-cut',
		name: 'pushCut()',
		description: 'Punch into a hard cut with a brief flash',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={pushCut()}
				firstSceneDurationInFrames={35}
				secondSceneDurationInFrames={36}
				transition={linearTiming({durationInFrames: 11})}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'ripple',
		name: 'ripple()',
		description: 'Ripple the outgoing scene with a sinusoidal wave',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/ripple-transition-thumb-814461b8df34.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'slide',
		name: 'slide()',
		description: 'Slide in and push out the previous scene',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={slide()}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'swap',
		name: 'swap()',
		description: 'Swap scenes with perspective and reflections',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/swap-transition-thumb-549ff743a7bb.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'wipe',
		name: 'wipe()',
		description: 'Slide over the previous scene',
		htmlInCanvas: false,
		preview: () => (
			<PresentationPreview
				durationRestThreshold={0.001}
				effect={wipe()}
				firstSceneDurationInFrames={null}
				secondSceneDurationInFrames={null}
				transition={null}
				stillProgress={null}
			/>
		),
	},
	{
		slug: 'zoom-blur',
		name: 'zoomBlur()',
		description: 'Zoom and rotate scenes with a radial blur',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/zoom-blur-transition-thumb-7fa3b54d6b6c.mp4"
				stillTimeInSeconds={0.5}
			/>
		),
	},
	{
		slug: 'zoom-in-out',
		name: 'zoomInOut()',
		description: 'Zoom one scene in, crossfade, zoom the next out',
		htmlInCanvas: true,
		preview: () => (
			<TocVideoPreview
				src="https://remotion.media/transitions/previews/zoom-in-out-transition-thumb-07677a07825e.mp4"
				stillTimeInSeconds={0.35}
			/>
		),
	},
];

export const Presentations: React.FC<{
	readonly apisOnly: boolean;
}> = ({apisOnly}) => {
	return (
		<Grid>
			{apisOnly ? null : (
				<TOCItem link="/docs/transitions/presentations">
					<strong>{'Overview'}</strong>
					<div>List of available presentations</div>
				</TOCItem>
			)}
			{apisOnly ? null : (
				<TOCItem link="/docs/transitions/presentations/custom">
					<strong>Custom presentations</strong>
					<div>Implement your own effect</div>
				</TOCItem>
			)}
			{presentations.map(({slug, name, description, htmlInCanvas, preview}) => (
				<TOCItem key={slug} link={`/docs/transitions/presentations/${slug}`}>
					<div style={row}>
						{preview()}
						<div style={{flex: 1, marginLeft: 10}}>
							<strong>
								<code>{name}</code>
							</strong>
							{htmlInCanvas ? <HtmlInCanvasLabel /> : null}
							<div>{description}</div>
						</div>
					</div>
				</TOCItem>
			))}
		</Grid>
	);
};
