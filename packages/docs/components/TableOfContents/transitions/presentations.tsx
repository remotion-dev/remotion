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
import {BlurSlideTocPreview} from '../../transitions/blur-slide-toc-preview';
import {BookFlipTocPreview} from '../../transitions/book-flip-toc-preview';
import {CrossZoomTocPreview} from '../../transitions/cross-zoom-toc-preview';
import {CrosswarpTocPreview} from '../../transitions/crosswarp-toc-preview';
import {DissolveTocPreview} from '../../transitions/dissolve-toc-preview';
import {DreamyZoomTocPreview} from '../../transitions/dreamy-zoom-toc-preview';
import {FilmBurnTocPreview} from '../../transitions/film-burn-toc-preview';
import {LinearBlurTocPreview} from '../../transitions/linear-blur-toc-preview';
import {PresentationPreview} from '../../transitions/previews';
import {RippleTocPreview} from '../../transitions/ripple-toc-preview';
import {SwapTocPreview} from '../../transitions/swap-toc-preview';
import {ZoomBlurTocPreview} from '../../transitions/zoom-blur-toc-preview';
import {ZoomInOutTocPreview} from '../../transitions/zoom-in-out-toc-preview';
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
		preview: () => <BlurSlideTocPreview />,
	},
	{
		slug: 'book-flip',
		name: 'bookFlip()',
		description: 'Turn the scenes like a shaded book page',
		htmlInCanvas: true,
		preview: () => <BookFlipTocPreview />,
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
			/>
		),
	},
	{
		slug: 'crosswarp',
		name: 'crosswarp()',
		description: 'Warp both scenes across the x-axis and blend them',
		htmlInCanvas: true,
		preview: () => <CrosswarpTocPreview />,
	},
	{
		slug: 'cross-zoom',
		name: 'crossZoom()',
		description: 'Zoom both scenes through a moving center and blur',
		htmlInCanvas: true,
		preview: () => <CrossZoomTocPreview />,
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
			/>
		),
	},
	{
		slug: 'dissolve',
		name: 'dissolve()',
		description: 'Burn through the previous scene with a glowing edge',
		htmlInCanvas: true,
		preview: () => <DissolveTocPreview />,
	},
	{
		slug: 'dreamy-zoom',
		name: 'dreamyZoom()',
		description: 'Zoom through a white flash with gentle rotation',
		htmlInCanvas: true,
		preview: () => <DreamyZoomTocPreview />,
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
			/>
		),
	},
	{
		slug: 'film-burn',
		name: 'filmBurn()',
		description: 'Burn through scenes with procedural glow and blur',
		htmlInCanvas: true,
		preview: () => <FilmBurnTocPreview />,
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
			/>
		),
	},
	{
		slug: 'linear-blur',
		name: 'linearBlur()',
		description: 'Blend scenes with a directional multi-sample blur',
		htmlInCanvas: true,
		preview: () => <LinearBlurTocPreview />,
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
			/>
		),
	},
	{
		slug: 'ripple',
		name: 'ripple()',
		description: 'Ripple the outgoing scene with a sinusoidal wave',
		htmlInCanvas: true,
		preview: () => <RippleTocPreview />,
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
			/>
		),
	},
	{
		slug: 'swap',
		name: 'swap()',
		description: 'Swap scenes with perspective and reflections',
		htmlInCanvas: true,
		preview: () => <SwapTocPreview />,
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
			/>
		),
	},
	{
		slug: 'zoom-blur',
		name: 'zoomBlur()',
		description: 'Zoom and rotate scenes with a radial blur',
		htmlInCanvas: true,
		preview: () => <ZoomBlurTocPreview />,
	},
	{
		slug: 'zoom-in-out',
		name: 'zoomInOut()',
		description: 'Zoom one scene in, crossfade, zoom the next out',
		htmlInCanvas: true,
		preview: () => <ZoomInOutTocPreview />,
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
