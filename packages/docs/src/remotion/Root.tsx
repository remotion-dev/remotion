import {experts} from '@remotion/promo-pages/dist/experts/experts-data.js';
import {CreateVideoInternals} from 'create-video';
import React from 'react';
import {Composition, Folder, Still} from 'remotion';
import {CylinderTextDemo} from '../../components/demos/CylinderTextDemo';
import {MotionBlurHtmlInCanvasLiveDemo} from '../../components/demos/MotionBlurDemo';
import {TransitionMotionBlurLiveDemo} from '../../components/demos/TransitionMotionBlurDemo';
import {EffectsBarrelDistortionPreview} from '../../components/effects/effects-barrel-distortion-preview';
import {
	EffectsBevelAlphaPreview,
	BevelAlphaDemo,
	BevelAlphaTextSource,
} from '../../components/effects/effects-bevel-alpha-preview';
import {EffectsBlurPreview} from '../../components/effects/effects-blur-preview';
import {EffectsBrightnessPreview} from '../../components/effects/effects-brightness-preview';
import {EffectsBurlapPreview} from '../../components/effects/effects-burlap-preview';
import {EffectsCheckerboardPreview} from '../../components/effects/effects-checkerboard-preview';
import {EffectsChromaticAberrationPreview} from '../../components/effects/effects-chromatic-aberration-preview';
import {EffectsColorCorrectionPreview} from '../../components/effects/effects-color-correction-preview';
import {EffectsColorKeyPreview} from '../../components/effects/effects-color-key-preview';
import {EffectsContourLinesPreview} from '../../components/effects/effects-contour-lines-preview';
import {EffectsContrastPreview} from '../../components/effects/effects-contrast-preview';
import {EffectsCornerPinPreview} from '../../components/effects/effects-corner-pin-preview';
import {EffectsCurvesPreview} from '../../components/effects/effects-curves-preview';
import {
	CylinderTextSource,
	EffectsCylinderPreview,
} from '../../components/effects/effects-cylinder-preview';
import {EffectsDotGridPreview} from '../../components/effects/effects-dot-grid-preview';
import {EffectsDropShadowPreview} from '../../components/effects/effects-drop-shadow-preview';
import {EffectsDuotonePreview} from '../../components/effects/effects-duotone-preview';
import {EffectsEmbossPreview} from '../../components/effects/effects-emboss-preview';
import {EffectsEvolvePreview} from '../../components/effects/effects-evolve-preview';
import {EffectsExposurePreview} from '../../components/effects/effects-exposure-preview';
import {EffectsFilmBurnPreview} from '../../components/effects/effects-film-burn-preview';
import {EffectsFisheyePreview} from '../../components/effects/effects-fisheye-preview';
import {EffectsFlannelPreview} from '../../components/effects/effects-flannel-preview';
import {
	EffectsFractalNoisePreview,
	FractalNoiseDemo,
} from '../../components/effects/effects-fractal-noise-preview';
import {EffectsGlowPreview} from '../../components/effects/effects-glow-preview';
import {EffectsGrayscalePreview} from '../../components/effects/effects-grayscale-preview';
import {EffectsGridlinesPreview} from '../../components/effects/effects-gridlines-preview';
import {EffectsHalftoneLinearGradientPreview} from '../../components/effects/effects-halftone-linear-gradient-preview';
import {EffectsHalftonePreview} from '../../components/effects/effects-halftone-preview';
import {EffectsHuePreview} from '../../components/effects/effects-hue-preview';
import {EffectsInvertPreview} from '../../components/effects/effects-invert-preview';
import {EffectsIrisWipePreview} from '../../components/effects/effects-iris-wipe-preview';
import {
	EffectsLensBlurPreview,
	LensBlurDemo,
} from '../../components/effects/effects-lens-blur-preview';
import {EffectsLevelsPreview} from '../../components/effects/effects-levels-preview';
import {EffectsLightLeakPreview} from '../../components/effects/effects-light-leak-preview';
import {
	EffectsLightTrailPreview,
	LIGHT_TRAIL_PREVIEW_PARAMS,
	LightTrailTextSource,
} from '../../components/effects/effects-light-trail-preview';
import {EffectsLightningPreview} from '../../components/effects/effects-lightning-preview';
import {EffectsLinearGradientPreview} from '../../components/effects/effects-linear-gradient-preview';
import {EffectsLinearGradientTintPreview} from '../../components/effects/effects-linear-gradient-tint-preview';
import {EffectsLinearProgressiveBlurPreview} from '../../components/effects/effects-linear-progressive-blur-preview';
import {
	EffectsLinearProgressivePixelatePreview,
	LINEAR_PROGRESSIVE_PIXELATE_PREVIEW_PARAMS,
} from '../../components/effects/effects-linear-progressive-pixelate-preview';
import {EffectsLinesPreview} from '../../components/effects/effects-lines-preview';
import {EffectsLiquidContoursPreview} from '../../components/effects/effects-liquid-contours-preview';
import {
	EffectsLongShadowsPreview,
	LongShadowsTextSource,
	LONG_SHADOWS_PREVIEW_PARAMS,
} from '../../components/effects/effects-long-shadows-preview';
import {
	EffectsLutPreview,
	LUT_PREVIEW_CONTENT,
} from '../../components/effects/effects-lut-preview';
import {EffectsMagnifyPreview} from '../../components/effects/effects-magnify-preview';
import {EffectsMirrorPreview} from '../../components/effects/effects-mirror-preview';
import {
	EffectsNoiseDisplacementPreview,
	NOISE_DISPLACEMENT_PREVIEW_PARAMS,
	NoiseDisplacementTextSource,
} from '../../components/effects/effects-noise-displacement-preview';
import {EffectsNoisePreview} from '../../components/effects/effects-noise-preview';
import {EffectsOutlinePreview} from '../../components/effects/effects-outline-preview';
import {
	EffectsPageTurnPreview,
	PageTurnScene,
} from '../../components/effects/effects-page-turn-preview';
import {
	EffectsPaperPreview,
	PAPER_PREVIEW_PARAMS,
} from '../../components/effects/effects-paper-preview';
import {EffectsPatternPreview} from '../../components/effects/effects-pattern-preview';
import {EffectsPixelDissolvePreview} from '../../components/effects/effects-pixel-dissolve-preview';
import {EffectsPixelatePreview} from '../../components/effects/effects-pixelate-preview';
import {
	EffectsRadialProgressiveBlurPreview,
	RADIAL_PROGRESSIVE_BLUR_PREVIEW_PARAMS,
} from '../../components/effects/effects-radial-progressive-blur-preview';
import {
	EffectsRadialProgressivePixelatePreview,
	RADIAL_PROGRESSIVE_PIXELATE_PREVIEW_PARAMS,
} from '../../components/effects/effects-radial-progressive-pixelate-preview';
import {EffectsRadialWipePreview} from '../../components/effects/effects-radial-wipe-preview';
import {
	EffectsRainFallPreview,
	RAIN_FALL_PREVIEW_PARAMS,
} from '../../components/effects/effects-rain-fall-preview';
import {EffectsRegionBlurPreview} from '../../components/effects/effects-region-blur-preview';
import {EffectsRepeatingLinearGradientPreview} from '../../components/effects/effects-repeating-linear-gradient-preview';
import {EffectsRingsPreview} from '../../components/effects/effects-rings-preview';
import {
	EffectsRoughenEdgesPreview,
	ROUGHEN_EDGES_PREVIEW_PARAMS,
	RoughenEdgesTextSource,
} from '../../components/effects/effects-roughen-edges-preview';
import {EffectsSaturationPreview} from '../../components/effects/effects-saturation-preview';
import {EffectsScalePreview} from '../../components/effects/effects-scale-preview';
import {EffectsScanlinesPreview} from '../../components/effects/effects-scanlines-preview';
import {EffectsShadowsHighlightsPreview} from '../../components/effects/effects-shadows-highlights-preview';
import {EffectsShatterPreview} from '../../components/effects/effects-shatter-preview';
import {EffectsShinePreview} from '../../components/effects/effects-shine-preview';
import {
	EffectsShrinkwrapPreview,
	SHRINKWRAP_PREVIEW_PARAMS,
} from '../../components/effects/effects-shrinkwrap-preview';
import {EffectsSkewPreview} from '../../components/effects/effects-skew-preview';
import {
	EffectsSnowFallPreview,
	SNOW_FALL_PREVIEW_PARAMS,
} from '../../components/effects/effects-snow-fall-preview';
import {EffectsSpecklePreview} from '../../components/effects/effects-speckle-preview';
import {
	EffectsSpherePreview,
	SpinningGlobeDemo,
} from '../../components/effects/effects-sphere-preview';
import {
	EffectsStarburstPreview,
	STARBURST_PREVIEW_PARAMS,
} from '../../components/effects/effects-starburst-preview';
import {EffectsTearPreview} from '../../components/effects/effects-tear-preview';
import {EffectsThermalVisionPreview} from '../../components/effects/effects-thermal-vision-preview';
import {EffectsTilePreview} from '../../components/effects/effects-tile-preview';
import {EffectsTintPreview} from '../../components/effects/effects-tint-preview';
import {
	EffectsUvTranslatePreview,
	EffectsXyTranslatePreview,
} from '../../components/effects/effects-translate-preview';
import {
	EffectsTurbulentDisplacePreview,
	TurbulentDisplaceDemo,
	TurbulentDisplaceTextSource,
} from '../../components/effects/effects-turbulent-displace-preview';
import {EffectsTvSignalOffPreview} from '../../components/effects/effects-tv-signal-off-preview';
import {EffectsVenetianBlindsPreview} from '../../components/effects/effects-venetian-blinds-preview';
import {EffectsVibrancePreview} from '../../components/effects/effects-vibrance-preview';
import {EffectsVignettePreview} from '../../components/effects/effects-vignette-preview';
import {EffectsWavePreview} from '../../components/effects/effects-wave-preview';
import {EffectsWavesPreview} from '../../components/effects/effects-waves-preview';
import {EffectsWhiteBalancePreview} from '../../components/effects/effects-white-balance-preview';
import {EffectsWhiteNoisePreview} from '../../components/effects/effects-white-noise-preview';
import {EffectsZigzagPreview} from '../../components/effects/effects-zigzag-preview';
import {EffectsZoomBlurPreview} from '../../components/effects/effects-zoom-blur-preview';
import {elementDefinitions} from '../components/Elements/element-definitions';
import {getElementCompositionId} from '../components/Elements/element-utils';
import {
	ElementAssetComposition,
	getElementPreviewDimensions,
} from '../components/Elements/ElementPreviewComposition';
import {articles} from '../data/articles';
import {AllTemplates} from './AllTemplates';
import {Article} from './Article';
import {ElementPlayground} from './element-playground/ElementPlayground';
import {ElementsOgImage} from './ElementsOgImage';
import {Expert} from './Expert';
import {TemplateComp} from './Template';

const DEFAULT_EFFECT_COLORS = ['#dff4ff', '#7cc6ff'] as const;
const DEFAULT_THERMAL_PALETTE = [
	'#020617',
	'#1238ff',
	'#00a6ff',
	'#00c853',
	'#d6f542',
	'#ffb000',
	'#ff2f00',
	'#ffffff',
] as const;

export const RemotionRoot: React.FC = () => {
	return (
		<>
			<Composition
				id="transition-motion-blur-demo"
				component={TransitionMotionBlurLiveDemo}
				defaultProps={{shutterAngle: 1000}}
				durationInFrames={640}
				fps={120}
				width={540}
				height={280}
			/>
			<Composition
				id="motion-blur-html-in-canvas-demo"
				component={MotionBlurHtmlInCanvasLiveDemo}
				durationInFrames={240}
				fps={30}
				width={960}
				height={540}
			/>
			<Folder name="elements">
				<Composition
					id="elements-install-playground"
					component={ElementPlayground}
					durationInFrames={300}
					fps={30}
					width={1920}
					height={1080}
				/>
				{elementDefinitions.map((definition) => {
					const dimensions = getElementPreviewDimensions(definition);

					return (
						<Composition
							key={definition.slug}
							component={ElementAssetComposition}
							defaultProps={{slug: definition.slug}}
							durationInFrames={definition.durationInFrames}
							fps={definition.fps}
							height={dimensions.height}
							id={getElementCompositionId(definition.slug)}
							width={dimensions.width}
						/>
					);
				})}
			</Folder>
			<Folder name="experts">
				{experts.map((e) => {
					return (
						<Still
							key={e.slug}
							component={Expert}
							defaultProps={{
								expertId: e.slug,
							}}
							height={630}
							width={1200}
							id={`experts-${e.slug}`}
						/>
					);
				})}
			</Folder>
			<Still
				component={ElementsOgImage}
				height={630}
				width={1200}
				id="elements-og-image"
			/>
			<Folder name="articles">
				{articles.map((e) => {
					return (
						<Still
							key={e.compId}
							component={Article}
							defaultProps={{
								articleRelativePath: e.relativePath,
							}}
							height={630}
							width={1200}
							id={e.compId}
						/>
					);
				})}
			</Folder>
			<Folder name="templates">
				{CreateVideoInternals.FEATURED_TEMPLATES.map((e) => {
					return (
						<Still
							key={e.cliId}
							component={TemplateComp}
							defaultProps={{
								templateId: e.cliId,
							}}
							height={630}
							width={1200}
							id={`template-${e.cliId}`}
						/>
					);
				})}
			</Folder>
			<Folder name="effect-previews">
				<Still
					id="effects-page-turn-preview"
					component={EffectsPageTurnPreview}
					width={1280}
					height={720}
					defaultProps={{
						foldPosition: [0.57, 0.6],
						foldDirection: 300,
						foldRadius: 85,
						lightDirection: -45,
						render: 'both',
						backPageOpacity: 0.25,
						paperColor: '#ffffff',
					}}
				/>
				<Composition
					id="page-turn-demo"
					component={PageTurnScene}
					defaultProps={{style: {backgroundColor: '#182033'}}}
					width={1280}
					height={720}
					fps={30}
					durationInFrames={180}
				/>
				<Still
					id="effects-sphere-preview"
					component={EffectsSpherePreview}
					width={1280}
					height={720}
					defaultProps={{
						radius: 300,
						rotationX: 0,
						rotationY: -20,
						rotationZ: 0,
						position: [0.5, 0.5],
						render: 'both',
						shading: 0.35,
					}}
				/>
				<Composition
					id="sphere-globe"
					component={SpinningGlobeDemo}
					width={1280}
					height={720}
					fps={30}
					durationInFrames={240}
				/>
				<Composition
					id="cylinder-text"
					component={CylinderTextDemo}
					width={1280}
					height={720}
					fps={30}
					durationInFrames={180}
				/>
				<Still
					id="effects-cylinder-text"
					component={CylinderTextSource}
					width={1280}
					height={720}
				/>
				<Still
					id="effects-cylinder-preview"
					component={EffectsCylinderPreview}
					width={1280}
					height={720}
					defaultProps={{
						radius: 340,
						rotation: 30,
						rotationX: 52,
						rotationY: 0,
						rotationZ: -18,
						position: [0.5, 0.5],
						render: 'both',
						shading: 0.35,
					}}
				/>
				<Still
					id="effects-brightness-preview"
					component={EffectsBrightnessPreview}
					width={1280}
					height={720}
					defaultProps={{amount: 0.25}}
				/>
				<Still
					id="effects-burlap-preview"
					component={EffectsBurlapPreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 0.75,
						size: 4,
						roughness: 0.85,
						seed: 1,
						color: '#3b2818',
					}}
				/>
				<Still
					id="effects-flannel-preview"
					component={EffectsFlannelPreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 0.82,
						size: 96,
						softness: 0.18,
						baseColor: '#c92f3d',
						stripeColor: '#241015',
					}}
				/>
				<Still
					id="effects-emboss-preview"
					component={EffectsEmbossPreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 0.85,
						size: 38,
						lineWidth: 11,
						depth: 0.85,
						angle: 0,
						lightAngle: 135,
						offset: 0,
					}}
				/>
				<Still
					id="effects-color-correction-preview"
					component={EffectsColorCorrectionPreview}
					width={1280}
					height={720}
					defaultProps={{
						exposure: 0.35,
						contrast: 1.2,
						pivot: 0.45,
						shadows: 0.4,
						highlights: -0.3,
						whites: 0.2,
						blacks: -0.1,
						temperature: 0.15,
						tint: 0.05,
						saturation: 1.1,
						vibrance: 0.35,
					}}
				/>
				<Still
					id="effects-contrast-preview"
					component={EffectsContrastPreview}
					width={1280}
					height={720}
					defaultProps={{amount: 1.5}}
				/>
				<Still
					id="effects-curves-preview"
					component={EffectsCurvesPreview}
					width={1280}
					height={720}
					defaultProps={{
						points: [
							[0, 0],
							[0.25, 0.12],
							[0.75, 0.88],
							[1, 1],
						],
						channel: 'rgb',
						interpolation: 'smooth',
						amount: 1,
					}}
				/>
				<Still
					id="effects-color-key-preview"
					component={EffectsColorKeyPreview}
					width={1280}
					height={720}
					defaultProps={{
						keyColor: '#00ff00',
						similarity: 0.45,
						smoothness: 0.08,
						spillSuppression: 0.25,
					}}
				/>
				<Still
					id="effects-outline-preview"
					component={EffectsOutlinePreview}
					width={1280}
					height={720}
					defaultProps={{
						width: 8,
						edgeSimplification: 0,
						color: '#ffffff',
						opacity: 1,
						outlineOnly: false,
					}}
				/>
				<Still
					id="effects-duotone-preview"
					component={EffectsDuotonePreview}
					width={1280}
					height={720}
					defaultProps={{
						darkColor: 'black',
						lightColor: 'white',
						threshold: 0.18,
					}}
				/>
				<Still
					id="effects-evolve-preview"
					component={EffectsEvolvePreview}
					width={1280}
					height={720}
					defaultProps={{
						progress: 0.5,
						direction: 'angle',
						angle: 60,
						featherUnit: 'pixels',
						featherPixels: 60,
						feather: 0.1,
					}}
				/>
				<Still
					id="effects-bevel-alpha-text-source"
					component={BevelAlphaTextSource}
					width={1280}
					height={720}
				/>
				<Still
					id="effects-bevel-alpha-preview"
					component={EffectsBevelAlphaPreview}
					width={1280}
					height={720}
					defaultProps={{
						edgeThickness: 14,
						lightAngle: -60,
						lightColor: 'white',
						lightIntensity: 0.9,
					}}
				/>
				<Composition
					id="bevel-alpha-demo"
					component={BevelAlphaDemo}
					width={1280}
					height={720}
					fps={30}
					durationInFrames={120}
				/>
				<Still
					id="effects-lens-blur-preview"
					component={EffectsLensBlurPreview}
					width={1280}
					height={720}
					defaultProps={{
						radius: 16,
						irisShape: 'hexagon',
						irisRoundness: 0,
						irisRotation: 0,
						irisAspectRatio: 1,
						highlightGain: 0.5,
						highlightThreshold: 0.8,
						highlightSaturation: 1,
						repeatEdgePixels: true,
						samples: 512,
						linearLight: false,
					}}
				/>
				<Composition
					id="lens-blur-demo"
					component={LensBlurDemo}
					width={1280}
					height={720}
					fps={30}
					durationInFrames={120}
				/>
				<Still
					id="effects-turbulent-displace-text-source"
					component={TurbulentDisplaceTextSource}
					width={1280}
					height={720}
				/>
				<Still
					id="effects-turbulent-displace-preview"
					component={EffectsTurbulentDisplacePreview}
					width={1280}
					height={720}
					defaultProps={{
						displacement: 'turbulent',
						amount: 120,
						size: 150,
						offset: [0.5, 0.5],
						complexity: 2,
						evolution: 90,
						cycleEvolution: false,
						cycle: 1,
						seed: 0,
						pinning: 'all',
					}}
				/>
				<Composition
					id="turbulent-displace-demo"
					component={TurbulentDisplaceDemo}
					width={1280}
					height={720}
					fps={30}
					durationInFrames={120}
				/>

				<Still
					id="effects-fractal-noise-preview"
					component={EffectsFractalNoisePreview}
					width={1280}
					height={720}
					defaultProps={{
						fractalType: 'basic',
						noiseType: 'soft-linear',
						scale: 300,
						complexity: 6,
						evolution: 0,
						contrast: 2,
						brightness: 0,
						offsetX: 0,
						offsetY: 0,
						subInfluence: 0.7,
						subScaling: 0.56,
						cycleEvolution: false,
						cycle: 1,
						seed: 0,
						invert: false,
						amount: 1,
					}}
				/>
				<Composition
					id="fractal-noise-demo"
					component={FractalNoiseDemo}
					width={1280}
					height={720}
					fps={30}
					durationInFrames={180}
				/>
				<Still
					id="effects-exposure-preview"
					component={EffectsExposurePreview}
					width={1280}
					height={720}
					defaultProps={{stops: 1}}
				/>
				<Still
					id="effects-levels-preview"
					component={EffectsLevelsPreview}
					width={1280}
					height={720}
					defaultProps={{
						blackPoint: 0.1,
						whitePoint: 0.9,
						gamma: 1.4,
						outputBlack: 0.03,
						outputWhite: 0.95,
						channel: 'rgb',
					}}
				/>
				<Still
					id="effects-lut-preview"
					component={EffectsLutPreview}
					width={1280}
					height={720}
					defaultProps={{content: LUT_PREVIEW_CONTENT}}
				/>
				<Still
					id="effects-shadows-highlights-preview"
					component={EffectsShadowsHighlightsPreview}
					width={1280}
					height={720}
					defaultProps={{shadows: 0.8, highlights: -0.5}}
				/>
				<Still
					id="effects-white-balance-preview"
					component={EffectsWhiteBalancePreview}
					width={1280}
					height={720}
					defaultProps={{temperature: 0.8, tint: 0.2}}
				/>
				<Still
					id="effects-vibrance-preview"
					component={EffectsVibrancePreview}
					width={1280}
					height={720}
					defaultProps={{amount: 0.8}}
				/>
				<Still
					id="effects-tear-preview"
					component={EffectsTearPreview}
					width={1280}
					height={720}
					defaultProps={{
						progress: 0.75,
						rotation: 20,
						jaggedness: 20,
						angle: 0,
					}}
				/>
				<Still
					id="effects-venetian-blinds-preview"
					component={EffectsVenetianBlindsPreview}
					width={1280}
					height={720}
					defaultProps={{
						progress: 0.58,
						direction: 'vertical',
						slats: 14,
					}}
				/>
				<Still
					id="effects-rain-fall-preview"
					component={EffectsRainFallPreview}
					width={1280}
					height={720}
					defaultProps={RAIN_FALL_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-snow-fall-preview"
					component={EffectsSnowFallPreview}
					width={1280}
					height={720}
					defaultProps={SNOW_FALL_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-film-burn-preview"
					component={EffectsFilmBurnPreview}
					width={1280}
					height={720}
					defaultProps={{
						progress: 0.4,
						center: [0.5, 0.5],
						seed: 0,
					}}
				/>
				<Still
					id="effects-radial-wipe-preview"
					component={EffectsRadialWipePreview}
					width={1280}
					height={720}
					defaultProps={{
						progress: 0.3,
						startAngle: 0,
						center: [0.5, 0.5],
						direction: 'clockwise',
						feather: 8,
					}}
				/>
				<Still
					id="effects-iris-wipe-preview"
					component={EffectsIrisWipePreview}
					width={1280}
					height={720}
					defaultProps={{
						center: [0.5, 0.5],
						points: 5,
						outerRadius: 300,
						useInnerRadius: true,
						innerRadius: 140,
						rotation: 0,
						feather: 12,
					}}
				/>
				<Still
					id="effects-long-shadows-text-source"
					component={LongShadowsTextSource}
					width={1280}
					height={720}
				/>
				<Still
					id="effects-long-shadows-preview"
					component={EffectsLongShadowsPreview}
					width={1280}
					height={720}
					defaultProps={LONG_SHADOWS_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-drop-shadow-preview"
					component={EffectsDropShadowPreview}
					width={1280}
					height={720}
					defaultProps={{
						radius: 24,
						offsetX: 28,
						offsetY: 28,
						opacity: 0.65,
						color: '#000000',
					}}
				/>
				<Still
					id="effects-glow-preview"
					component={EffectsGlowPreview}
					width={1280}
					height={720}
					defaultProps={{
						radius: 28,
						intensity: 1.8,
						threshold: 0.25,
						color: '#00d8ff',
					}}
				/>
				<Still
					id="effects-grayscale-preview"
					component={EffectsGrayscalePreview}
					width={1280}
					height={720}
					defaultProps={{amount: 1}}
				/>
				<Still
					id="effects-hue-preview"
					component={EffectsHuePreview}
					width={1280}
					height={720}
					defaultProps={{degrees: 120}}
				/>
				<Still
					id="effects-invert-preview"
					component={EffectsInvertPreview}
					width={1280}
					height={720}
					defaultProps={{amount: 1}}
				/>
				<Still
					id="effects-saturation-preview"
					component={EffectsSaturationPreview}
					width={1280}
					height={720}
					defaultProps={{amount: 1.8}}
				/>
				<Still
					id="effects-tint-preview"
					component={EffectsTintPreview}
					width={1280}
					height={720}
					defaultProps={{color: '#1ec8ff', amount: 0.7}}
				/>
				<Still
					id="effects-thermal-vision-preview"
					component={EffectsThermalVisionPreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 1,
						palette: DEFAULT_THERMAL_PALETTE,
					}}
				/>
				<Still
					id="effects-vignette-preview"
					component={EffectsVignettePreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 0.75,
						radius: 0.68,
						feather: 0.35,
						roundness: 1,
						mode: 'color',
						color: '#000000',
						center: [0.5, 0.5],
					}}
				/>
				<Still
					id="effects-mirror-preview"
					component={EffectsMirrorPreview}
					width={1280}
					height={720}
					defaultProps={{direction: 'horizontal', position: 0.5, invert: false}}
				/>
				<Still
					id="effects-scale-preview"
					component={EffectsScalePreview}
					width={1280}
					height={720}
					defaultProps={{scale: 0.8, horizontal: true, vertical: true}}
				/>
				<Still
					id="effects-tile-preview"
					component={EffectsTilePreview}
					width={1280}
					height={720}
					defaultProps={{horizontal: true, vertical: true}}
				/>
				<Still
					id="effects-xy-translate-preview"
					component={EffectsXyTranslatePreview}
					width={1280}
					height={720}
					defaultProps={{x: 180, y: 90}}
				/>
				<Still
					id="effects-uv-translate-preview"
					component={EffectsUvTranslatePreview}
					width={1280}
					height={720}
					defaultProps={{u: 0.15, v: 0.125}}
				/>
				<Still
					id="effects-barrel-distortion-preview"
					component={EffectsBarrelDistortionPreview}
					width={1280}
					height={720}
					defaultProps={{amount: 0.28}}
				/>
				<Still
					id="effects-lightning-preview"
					component={EffectsLightningPreview}
					width={1280}
					height={720}
					defaultProps={{}}
				/>
				<Still
					id="effects-magnify-preview"
					component={EffectsMagnifyPreview}
					width={1280}
					height={720}
					defaultProps={{size: 180, magnification: 200, scaling: 'soft'}}
				/>
				<Still
					id="effects-fisheye-preview"
					component={EffectsFisheyePreview}
					width={1280}
					height={720}
					defaultProps={{
						fieldOfView: 2.5,
						radius: 1.2,
						zoom: 1,
						center: [0.5, 0.5],
					}}
				/>
				<Still
					id="effects-corner-pin-preview"
					component={EffectsCornerPinPreview}
					width={1280}
					height={720}
					defaultProps={{
						topLeft: [0.08, 0.12],
						topRight: [0.92, 0.04],
						bottomRight: [0.86, 0.9],
						bottomLeft: [0.14, 0.96],
					}}
				/>
				<Still
					id="effects-chromatic-aberration-preview"
					component={EffectsChromaticAberrationPreview}
					width={1280}
					height={720}
					defaultProps={{amount: 12, angle: 0}}
				/>
				<Still
					id="effects-blur-preview"
					component={EffectsBlurPreview}
					width={1280}
					height={720}
					defaultProps={{radius: 40, horizontal: true, vertical: true}}
				/>
				<Still
					id="effects-linear-progressive-blur-preview"
					component={EffectsLinearProgressiveBlurPreview}
					width={1280}
					height={720}
					defaultProps={{
						start: [0, 0.5],
						end: [1, 0.5],
						startBlur: 0,
						endBlur: 50,
					}}
				/>
				<Still
					id="effects-linear-progressive-pixelate-preview"
					component={EffectsLinearProgressivePixelatePreview}
					width={1280}
					height={720}
					defaultProps={LINEAR_PROGRESSIVE_PIXELATE_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-linear-gradient-preview"
					component={EffectsLinearGradientPreview}
					width={1280}
					height={720}
					defaultProps={{
						start: [0, 0.5],
						end: [1, 0.5],
						startColor: '#0b84f3',
						endColor: '#ff5c8a',
					}}
				/>
				<Still
					id="effects-repeating-linear-gradient-preview"
					component={EffectsRepeatingLinearGradientPreview}
					width={1280}
					height={720}
					defaultProps={{}}
				/>
				<Still
					id="effects-linear-gradient-tint-preview"
					component={EffectsLinearGradientTintPreview}
					width={1280}
					height={720}
					defaultProps={{
						start: [0, 0.5],
						end: [1, 0.5],
						startColor: '#0b84f3',
						endColor: '#ff5c8a',
						amount: 0.75,
					}}
				/>
				<Still
					id="effects-radial-progressive-blur-preview"
					component={EffectsRadialProgressiveBlurPreview}
					width={1280}
					height={720}
					defaultProps={RADIAL_PROGRESSIVE_BLUR_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-region-blur-preview"
					component={EffectsRegionBlurPreview}
					width={1280}
					height={720}
					defaultProps={{
						topLeft: [0.28, 0.18],
						bottomRight: [0.72, 0.82],
						blurRadius: 60,
						feather: 8,
						roundness: 0.5,
					}}
				/>
				<Still
					id="effects-radial-progressive-pixelate-preview"
					component={EffectsRadialProgressivePixelatePreview}
					width={1280}
					height={720}
					defaultProps={RADIAL_PROGRESSIVE_PIXELATE_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-light-trail-text-source"
					component={LightTrailTextSource}
					width={1920}
					height={1080}
				/>
				<Still
					id="effects-light-trail-preview"
					component={EffectsLightTrailPreview}
					width={1280}
					height={720}
					defaultProps={LIGHT_TRAIL_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-zoom-blur-preview"
					component={EffectsZoomBlurPreview}
					width={1280}
					height={720}
					defaultProps={{amount: 160, center: [0.08, 0.5], samples: 48}}
				/>
				<Still
					id="effects-wave-preview"
					component={EffectsWavePreview}
					width={1280}
					height={720}
					defaultProps={{
						phase: 1.2,
						amplitude: 50,
						wavelength: 200,
						direction: 'horizontal',
					}}
				/>
				<Still
					id="effects-halftone-preview"
					component={EffectsHalftonePreview}
					width={1280}
					height={720}
					defaultProps={{
						shape: 'circle',
						dotSize: 8,
						dotSpacing: 7,
						rotation: 12,
						colorMode: 'solid',
						dotColor: '#0B84F3',
						invert: false,
					}}
				/>
				<Still
					id="effects-pixelate-preview"
					component={EffectsPixelatePreview}
					width={1280}
					height={720}
					defaultProps={{
						blockSize: 10,
					}}
				/>
				<Still
					id="effects-pixel-dissolve-preview"
					component={EffectsPixelDissolvePreview}
					width={1280}
					height={720}
					defaultProps={{
						progress: 0.4,
						columns: 12,
						rows: 12,
						seed: 0,
						feather: 0.15,
					}}
				/>
				<Still
					id="effects-pattern-preview"
					component={EffectsPatternPreview}
					width={1280}
					height={720}
					defaultProps={{
						scale: 0.16,
						cropLeft: 0,
						cropTop: 0,
						cropRight: 0,
						cropBottom: 0,
						gapX: 16,
						gapY: 16,
						offsetU: 0,
						offsetV: 0,
						rowOffset: 88,
						rowOffsetEvery: 0,
						columnOffset: 0,
						columnOffsetEvery: 0,
						origin: [0, 0],
						wrap: true,
					}}
				/>
				<Still
					id="effects-halftone-linear-gradient-preview"
					component={EffectsHalftoneLinearGradientPreview}
					width={1280}
					height={720}
					defaultProps={{
						firstStopDotSize: 0,
						secondStopDotSize: 40,
						firstStopPosition: [0, 0.5],
						secondStopPosition: [1, 0.5],
						gridSize: 24,
						colorMode: 'solid',
						dotColor: '#0b84f3',
					}}
				/>
				<Still
					id="effects-gridlines-preview"
					component={EffectsGridlinesPreview}
					width={1280}
					height={720}
					defaultProps={{
						gridSize: 72,
						lineWidth: 3,
						lineColor: '#ffffff',
						backgroundColor: 'transparent',
						rotation: 0,
						rotationX: 0,
						rotationY: 0,
						perspective: 0,
						offsetX: 0,
						offsetY: 0,
					}}
				/>
				<Still
					id="effects-dot-grid-preview"
					component={EffectsDotGridPreview}
					width={1280}
					height={720}
					defaultProps={{
						dotSize: 16,
						gridSize: 20,
						invert: false,
					}}
				/>
				<Still
					id="effects-noise-preview"
					component={EffectsNoisePreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 0.25,
						seed: 0,
						premultiply: false,
					}}
				/>
				<Still
					id="effects-noise-displacement-text-source"
					component={NoiseDisplacementTextSource}
					width={1920}
					height={1080}
				/>
				<Still
					id="effects-noise-displacement-preview"
					component={EffectsNoiseDisplacementPreview}
					width={1280}
					height={720}
					defaultProps={NOISE_DISPLACEMENT_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-paper-preview"
					component={EffectsPaperPreview}
					width={1280}
					height={720}
					defaultProps={PAPER_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-roughen-edges-text-source"
					component={RoughenEdgesTextSource}
					width={1280}
					height={720}
				/>
				<Still
					id="effects-roughen-edges-preview"
					component={EffectsRoughenEdgesPreview}
					width={1280}
					height={720}
					defaultProps={ROUGHEN_EDGES_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-white-noise-preview"
					component={EffectsWhiteNoisePreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 1,
						seed: 0,
					}}
				/>
				<Still
					id="effects-tv-signal-off-preview"
					component={EffectsTvSignalOffPreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 1,
					}}
				/>
				<Still
					id="effects-scanlines-preview"
					component={EffectsScanlinesPreview}
					width={1280}
					height={720}
					defaultProps={{
						amount: 0.6,
						spacing: 8,
						thickness: 2,
						offset: 0,
						premultiply: false,
					}}
				/>
				<Still
					id="effects-lines-preview"
					component={EffectsLinesPreview}
					width={1280}
					height={720}
					defaultProps={{
						colors: DEFAULT_EFFECT_COLORS,
						direction: 'horizontal',
						thickness: 40,
						gap: 0,
						angle: 20,
						offset: 0,
					}}
				/>
				<Still
					id="effects-checkerboard-preview"
					component={EffectsCheckerboardPreview}
					width={1280}
					height={720}
					defaultProps={{
						colors: DEFAULT_EFFECT_COLORS,
						cellSize: 80,
						gap: 0,
						angle: 15,
						offsetX: 0,
						offsetY: 0,
					}}
				/>
				<Still
					id="effects-contour-lines-preview"
					component={EffectsContourLinesPreview}
					width={1280}
					height={720}
					defaultProps={{
						lineColor: '#ffffff',
						lineWidth: 1.1,
						spacing: 36,
						scale: 220,
						complexity: 0.7,
						smoothness: 0.75,
						seed: 2,
						offsetX: 0,
						offsetY: 0,
						opacity: 0.65,
						maskToSourceAlpha: false,
					}}
				/>
				<Still
					id="effects-liquid-contours-preview"
					component={EffectsLiquidContoursPreview}
					width={1280}
					height={720}
					defaultProps={{
						firstColor: '#ff1a0a',
						secondColor: '#050505',
						spacing: 62,
						scale: 300,
						complexity: 0,
						smoothness: 1,
						seed: 4,
						offsetX: 13.4,
						offsetY: 0,
						phase: 3.23,
					}}
				/>
				<Still
					id="effects-rings-preview"
					component={EffectsRingsPreview}
					width={1280}
					height={720}
					defaultProps={{
						colors: DEFAULT_EFFECT_COLORS,
						center: [0.5, 0.5],
						thickness: 40,
						gap: 0,
						offset: 0,
					}}
				/>
				<Still
					id="effects-waves-preview"
					component={EffectsWavesPreview}
					width={1280}
					height={720}
					defaultProps={{
						colors: DEFAULT_EFFECT_COLORS,
						direction: 'horizontal',
						thickness: 40,
						gap: 0,
						angle: 0,
						offset: 0,
						amplitude: 24,
						wavelength: 160,
						phase: 45,
					}}
				/>
				<Still
					id="effects-zigzag-preview"
					component={EffectsZigzagPreview}
					width={1280}
					height={720}
					defaultProps={{
						colors: DEFAULT_EFFECT_COLORS,
						direction: 'horizontal',
						thickness: 40,
						gap: 0,
						angle: 0,
						offset: 0,
						amplitude: 40,
						wavelength: 160,
					}}
				/>
				<Still
					id="effects-shatter-preview"
					component={EffectsShatterPreview}
					width={1280}
					height={720}
					defaultProps={{
						time: 0.5,
						pattern: 'bricks',
						repetitions: 10,
						direction: 0,
						origin: [0.5, 0.5],
						center: [0.5, 0.5],
						radius: 0.4,
						depth: 0.1,
						strength: 5,
						rotationSpeed: 0.2,
						randomness: 0.1,
						viscosity: 0.1,
						massVariance: 0.3,
						gravity: 3,
						seed: 0,
						extrusionDepth: 0.05,
					}}
				/>
				<Still
					id="effects-shine-preview"
					component={EffectsShinePreview}
					width={1280}
					height={720}
					defaultProps={{
						progress: 0.5,
						angle: 30,
						haloSigma: 200,
						coreSigma: 65,
						haloIntensity: 0.3,
						coreIntensity: 0.4,
					}}
				/>
				<Still
					id="effects-skew-preview"
					component={EffectsSkewPreview}
					width={1280}
					height={720}
					defaultProps={{x: 24, y: 0, origin: [0.25, 0.5]}}
				/>
				<Still
					id="effects-shrinkwrap-preview"
					component={EffectsShrinkwrapPreview}
					width={1280}
					height={720}
					defaultProps={SHRINKWRAP_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-speckle-preview"
					component={EffectsSpecklePreview}
					width={1280}
					height={720}
					defaultProps={{density: 0.14, size: 4, randomness: 1}}
				/>
				<Still
					id="effects-starburst-preview"
					component={EffectsStarburstPreview}
					width={1280}
					height={720}
					defaultProps={STARBURST_PREVIEW_PARAMS}
				/>
				<Still
					id="effects-light-leak-preview"
					component={EffectsLightLeakPreview}
					width={1280}
					height={720}
					defaultProps={{seed: 0, hueShift: 0, progress: 0.5}}
				/>
			</Folder>
			<Still
				component={AllTemplates}
				width={1200}
				height={630}
				id="template-all"
			/>
		</>
	);
};
