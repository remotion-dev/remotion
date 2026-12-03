import {barrelDistortion} from '@remotion/effects/barrel-distortion';
import {bevelAlpha} from '@remotion/effects/bevel-alpha';
import {blur} from '@remotion/effects/blur';
import {brightness} from '@remotion/effects/brightness';
import {burlap} from '@remotion/effects/burlap';
import {checkerboard} from '@remotion/effects/checkerboard';
import {chromaticAberration} from '@remotion/effects/chromatic-aberration';
import {colorCorrection} from '@remotion/effects/color-correction';
import {colorKey} from '@remotion/effects/color-key';
import {contourLines} from '@remotion/effects/contour-lines';
import {contrast} from '@remotion/effects/contrast';
import {cornerPin} from '@remotion/effects/corner-pin';
import {curves} from '@remotion/effects/curves';
import {cylinder} from '@remotion/effects/cylinder';
import {dotGrid} from '@remotion/effects/dot-grid';
import {dropShadow} from '@remotion/effects/drop-shadow';
import {duotone} from '@remotion/effects/duotone';
import {emboss} from '@remotion/effects/emboss';
import {evolve} from '@remotion/effects/evolve';
import {exposure} from '@remotion/effects/exposure';
import {filmBurn} from '@remotion/effects/film-burn';
import {fisheye} from '@remotion/effects/fisheye';
import {flannel} from '@remotion/effects/flannel';
import {fractalNoise} from '@remotion/effects/fractal-noise';
import {glow} from '@remotion/effects/glow';
import {grayscale} from '@remotion/effects/grayscale';
import {gridlines} from '@remotion/effects/gridlines';
import {halftone} from '@remotion/effects/halftone';
import {halftoneLinearGradient} from '@remotion/effects/halftone-linear-gradient';
import {hue} from '@remotion/effects/hue';
import {invert} from '@remotion/effects/invert';
import {irisWipe} from '@remotion/effects/iris-wipe';
import {lensBlur} from '@remotion/effects/lens-blur';
import {levels} from '@remotion/effects/levels';
import {lightLeak} from '@remotion/effects/light-leak';
import {lightTrail} from '@remotion/effects/light-trail';
import {lightning} from '@remotion/effects/lightning';
import {linearGradient} from '@remotion/effects/linear-gradient';
import {linearGradientTint} from '@remotion/effects/linear-gradient-tint';
import {linearProgressiveBlur} from '@remotion/effects/linear-progressive-blur';
import {linearProgressivePixelate} from '@remotion/effects/linear-progressive-pixelate';
import {lines} from '@remotion/effects/lines';
import {liquidContours} from '@remotion/effects/liquid-contours';
import {longShadows} from '@remotion/effects/long-shadows';
import {lut} from '@remotion/effects/lut';
import {magnify} from '@remotion/effects/magnify';
import {mirror} from '@remotion/effects/mirror';
import {noise} from '@remotion/effects/noise';
import {noiseDisplacement} from '@remotion/effects/noise-displacement';
import {outline} from '@remotion/effects/outline';
import {pageTurn} from '@remotion/effects/page-turn';
import {paper} from '@remotion/effects/paper';
import {pattern} from '@remotion/effects/pattern';
import {pixelDissolve} from '@remotion/effects/pixel-dissolve';
import {pixelate} from '@remotion/effects/pixelate';
import {radialProgressiveBlur} from '@remotion/effects/radial-progressive-blur';
import {radialProgressivePixelate} from '@remotion/effects/radial-progressive-pixelate';
import {radialWipe} from '@remotion/effects/radial-wipe';
import {rainFall} from '@remotion/effects/rain-fall';
import {regionBlur} from '@remotion/effects/region-blur';
import {repeatingLinearGradient} from '@remotion/effects/repeating-linear-gradient';
import {rings} from '@remotion/effects/rings';
import {roughenEdges} from '@remotion/effects/roughen-edges';
import {saturation} from '@remotion/effects/saturation';
import {scale} from '@remotion/effects/scale';
import {scanlines} from '@remotion/effects/scanlines';
import {shadowsHighlights} from '@remotion/effects/shadows-highlights';
import {shatter} from '@remotion/effects/shatter';
import {shine} from '@remotion/effects/shine';
import {shrinkwrap} from '@remotion/effects/shrinkwrap';
import {skew} from '@remotion/effects/skew';
import {snowFall} from '@remotion/effects/snow-fall';
import {speckle} from '@remotion/effects/speckle';
import {sphere} from '@remotion/effects/sphere';
import {starburst} from '@remotion/effects/starburst';
import {tear} from '@remotion/effects/tear';
import {thermalVision} from '@remotion/effects/thermal-vision';
import {tile} from '@remotion/effects/tile';
import {tint} from '@remotion/effects/tint';
import {uvTranslate, xyTranslate} from '@remotion/effects/translate';
import {turbulentDisplace} from '@remotion/effects/turbulent-displace';
import {tvSignalOff} from '@remotion/effects/tv-signal-off';
import {venetianBlinds} from '@remotion/effects/venetian-blinds';
import {vibrance} from '@remotion/effects/vibrance';
import {vignette} from '@remotion/effects/vignette';
import {wave} from '@remotion/effects/wave';
import {waves} from '@remotion/effects/waves';
import {whiteBalance} from '@remotion/effects/white-balance';
import {whiteNoise} from '@remotion/effects/white-noise';
import {zigzag} from '@remotion/effects/zigzag';
import {zoomBlur} from '@remotion/effects/zoom-blur';
import {EffectsBarrelDistortionPreview} from '../effects/effects-barrel-distortion-preview';
import {EffectsBevelAlphaPreview} from '../effects/effects-bevel-alpha-preview';
import {EffectsBlurPreview} from '../effects/effects-blur-preview';
import {EffectsBrightnessPreview} from '../effects/effects-brightness-preview';
import {EffectsBurlapPreview} from '../effects/effects-burlap-preview';
import {EffectsCheckerboardPreview} from '../effects/effects-checkerboard-preview';
import {EffectsChromaticAberrationPreview} from '../effects/effects-chromatic-aberration-preview';
import {EffectsColorCorrectionPreview} from '../effects/effects-color-correction-preview';
import {EffectsColorKeyPreview} from '../effects/effects-color-key-preview';
import {EffectsContourLinesPreview} from '../effects/effects-contour-lines-preview';
import {EffectsContrastPreview} from '../effects/effects-contrast-preview';
import {EffectsCornerPinPreview} from '../effects/effects-corner-pin-preview';
import {EffectsCurvesPreview} from '../effects/effects-curves-preview';
import {EffectsCylinderPreview} from '../effects/effects-cylinder-preview';
import {EffectsDotGridPreview} from '../effects/effects-dot-grid-preview';
import {EffectsDropShadowPreview} from '../effects/effects-drop-shadow-preview';
import {EffectsDuotonePreview} from '../effects/effects-duotone-preview';
import {EffectsEmbossPreview} from '../effects/effects-emboss-preview';
import {EffectsEvolvePreview} from '../effects/effects-evolve-preview';
import {EffectsExposurePreview} from '../effects/effects-exposure-preview';
import {EffectsFilmBurnPreview} from '../effects/effects-film-burn-preview';
import {EffectsFisheyePreview} from '../effects/effects-fisheye-preview';
import {EffectsFlannelPreview} from '../effects/effects-flannel-preview';
import {EffectsFractalNoisePreview} from '../effects/effects-fractal-noise-preview';
import {EffectsGlowPreview} from '../effects/effects-glow-preview';
import {EffectsGrayscalePreview} from '../effects/effects-grayscale-preview';
import {EffectsGridlinesPreview} from '../effects/effects-gridlines-preview';
import {EffectsHalftoneLinearGradientPreview} from '../effects/effects-halftone-linear-gradient-preview';
import {EffectsHalftonePreview} from '../effects/effects-halftone-preview';
import {EffectsHuePreview} from '../effects/effects-hue-preview';
import {EffectsInvertPreview} from '../effects/effects-invert-preview';
import {EffectsIrisWipePreview} from '../effects/effects-iris-wipe-preview';
import {EffectsLensBlurPreview} from '../effects/effects-lens-blur-preview';
import {EffectsLevelsPreview} from '../effects/effects-levels-preview';
import {EffectsLightLeakPreview} from '../effects/effects-light-leak-preview';
import {
	EffectsLightTrailPreview,
	LIGHT_TRAIL_PREVIEW_PARAMS,
} from '../effects/effects-light-trail-preview';
import {EffectsLightningPreview} from '../effects/effects-lightning-preview';
import {EffectsLinearGradientPreview} from '../effects/effects-linear-gradient-preview';
import {EffectsLinearGradientTintPreview} from '../effects/effects-linear-gradient-tint-preview';
import {EffectsLinearProgressiveBlurPreview} from '../effects/effects-linear-progressive-blur-preview';
import {EffectsLinearProgressivePixelatePreview} from '../effects/effects-linear-progressive-pixelate-preview';
import {EffectsLinesPreview} from '../effects/effects-lines-preview';
import {EffectsLiquidContoursPreview} from '../effects/effects-liquid-contours-preview';
import {
	EffectsLongShadowsPreview,
	LONG_SHADOWS_PREVIEW_PARAMS,
} from '../effects/effects-long-shadows-preview';
import {
	EffectsLutPreview,
	LUT_PREVIEW_CONTENT,
} from '../effects/effects-lut-preview';
import {EffectsMagnifyPreview} from '../effects/effects-magnify-preview';
import {EffectsMirrorPreview} from '../effects/effects-mirror-preview';
import {
	EffectsNoiseDisplacementPreview,
	NOISE_DISPLACEMENT_PREVIEW_PARAMS,
} from '../effects/effects-noise-displacement-preview';
import {EffectsNoisePreview} from '../effects/effects-noise-preview';
import {EffectsOutlinePreview} from '../effects/effects-outline-preview';
import {EffectsPageTurnPreview} from '../effects/effects-page-turn-preview';
import {
	EffectsPaletteMapPreview,
	paletteMap,
} from '../effects/effects-palette-map-preview';
import {
	EffectsPaperPreview,
	PAPER_PREVIEW_PARAMS,
} from '../effects/effects-paper-preview';
import {EffectsPatternPreview} from '../effects/effects-pattern-preview';
import {EffectsPixelDissolvePreview} from '../effects/effects-pixel-dissolve-preview';
import {EffectsPixelatePreview} from '../effects/effects-pixelate-preview';
import {
	EffectsRadialProgressiveBlurPreview,
	RADIAL_PROGRESSIVE_BLUR_PREVIEW_PARAMS,
} from '../effects/effects-radial-progressive-blur-preview';
import {EffectsRadialProgressivePixelatePreview} from '../effects/effects-radial-progressive-pixelate-preview';
import {EffectsRadialWipePreview} from '../effects/effects-radial-wipe-preview';
import {EffectsRainFallPreview} from '../effects/effects-rain-fall-preview';
import {EffectsRegionBlurPreview} from '../effects/effects-region-blur-preview';
import {EffectsRepeatingLinearGradientPreview} from '../effects/effects-repeating-linear-gradient-preview';
import {EffectsRingsPreview} from '../effects/effects-rings-preview';
import {EffectsRoughenEdgesPreview} from '../effects/effects-roughen-edges-preview';
import {EffectsSaturationPreview} from '../effects/effects-saturation-preview';
import {EffectsScalePreview} from '../effects/effects-scale-preview';
import {EffectsScanlinesPreview} from '../effects/effects-scanlines-preview';
import {EffectsShadowsHighlightsPreview} from '../effects/effects-shadows-highlights-preview';
import {EffectsShatterPreview} from '../effects/effects-shatter-preview';
import {EffectsShinePreview} from '../effects/effects-shine-preview';
import {
	EffectsShrinkwrapPreview,
	SHRINKWRAP_PREVIEW_PARAMS,
} from '../effects/effects-shrinkwrap-preview';
import {EffectsSkewPreview} from '../effects/effects-skew-preview';
import {EffectsSnowFallPreview} from '../effects/effects-snow-fall-preview';
import {EffectsSpecklePreview} from '../effects/effects-speckle-preview';
import {EffectsSpherePreview} from '../effects/effects-sphere-preview';
import {
	EffectsStarburstPreview,
	STARBURST_PREVIEW_PARAMS,
} from '../effects/effects-starburst-preview';
import {EffectsTearPreview} from '../effects/effects-tear-preview';
import {EffectsThermalVisionPreview} from '../effects/effects-thermal-vision-preview';
import {EffectsTilePreview} from '../effects/effects-tile-preview';
import {EffectsTintPreview} from '../effects/effects-tint-preview';
import {
	EffectsUvTranslatePreview,
	EffectsXyTranslatePreview,
} from '../effects/effects-translate-preview';
import {EffectsTurbulentDisplacePreview} from '../effects/effects-turbulent-displace-preview';
import {EffectsTvSignalOffPreview} from '../effects/effects-tv-signal-off-preview';
import {EffectsVenetianBlindsPreview} from '../effects/effects-venetian-blinds-preview';
import {EffectsVibrancePreview} from '../effects/effects-vibrance-preview';
import {EffectsVignettePreview} from '../effects/effects-vignette-preview';
import {EffectsWavePreview} from '../effects/effects-wave-preview';
import {EffectsWavesPreview} from '../effects/effects-waves-preview';
import {EffectsWhiteBalancePreview} from '../effects/effects-white-balance-preview';
import {EffectsWhiteNoisePreview} from '../effects/effects-white-noise-preview';
import {EffectsZigzagPreview} from '../effects/effects-zigzag-preview';
import {EffectsZoomBlurPreview} from '../effects/effects-zoom-blur-preview';
import type {EffectsDemoType} from './types';

const defaults = {
	compHeight: 720,
	compWidth: 1280,
	durationInFrames: 1,
	fps: 30,
	autoPlay: false,
	controls: false,
	logLevel: 'info',
} as const;

const shrinkwrapDemoSchema = {
	...shrinkwrap().definition.schema,
	phase: {
		...shrinkwrap().definition.schema.phase,
		min: -10,
		max: 10,
	},
} as const;

const cylinderDemoSchema = cylinder().definition.schema;

export const effectsDemos: EffectsDemoType[] = [
	{
		...defaults,
		id: 'effects-lightning',
		effectName: 'lightning',
		effectImportPath: '@remotion/effects/lightning',
		comp: EffectsLightningPreview,
		schema: lightning().definition.schema,
	},
	{
		...defaults,
		id: 'effects-rain-fall',
		effectName: 'rainFall',
		effectImportPath: '@remotion/effects/rain-fall',
		comp: EffectsRainFallPreview,
		schema: rainFall().definition.schema,
	},
	{
		...defaults,
		id: 'effects-snow-fall',
		effectName: 'snowFall',
		effectImportPath: '@remotion/effects/snow-fall',
		comp: EffectsSnowFallPreview,
		schema: snowFall().definition.schema,
	},
	{
		...defaults,
		id: 'effects-bevel-alpha',
		effectName: 'bevelAlpha',
		effectImportPath: '@remotion/effects/bevel-alpha',
		comp: EffectsBevelAlphaPreview,
		schema: bevelAlpha().definition.schema,
	},
	{
		...defaults,
		id: 'effects-lens-blur',
		effectName: 'lensBlur',
		effectImportPath: '@remotion/effects/lens-blur',
		comp: EffectsLensBlurPreview,
		schema: lensBlur().definition.schema,
	},
	{
		...defaults,
		id: 'effects-turbulent-displace',
		effectName: 'turbulentDisplace',
		effectImportPath: '@remotion/effects/turbulent-displace',
		comp: EffectsTurbulentDisplacePreview,
		schema: turbulentDisplace().definition.schema,
	},
	{
		...defaults,
		id: 'effects-fractal-noise',
		effectName: 'fractalNoise',
		effectImportPath: '@remotion/effects/fractal-noise',
		comp: EffectsFractalNoisePreview,
		schema: fractalNoise().definition.schema,
	},
	{
		...defaults,
		id: 'effects-page-turn',
		effectName: 'pageTurn',
		effectImportPath: '@remotion/effects/page-turn',
		comp: EffectsPageTurnPreview,
		schema: pageTurn().definition.schema,
	},
	{
		...defaults,
		id: 'effects-sphere',
		effectName: 'sphere',
		effectImportPath: '@remotion/effects/sphere',
		comp: EffectsSpherePreview,
		schema: sphere().definition.schema,
	},
	{
		...defaults,
		id: 'effects-cylinder',
		effectName: 'cylinder',
		effectImportPath: '@remotion/effects/cylinder',
		comp: EffectsCylinderPreview,
		schema: {
			...cylinderDemoSchema,
			radius: {
				...cylinderDemoSchema.radius,
				type: 'number',
				default: 340,
				hiddenFromList: false,
			},
			rotationX: {
				...cylinderDemoSchema.rotationX,
				type: 'rotation-degrees',
				default: 52,
			},
			rotationZ: {
				...cylinderDemoSchema.rotationZ,
				type: 'rotation-degrees',
				default: -18,
			},
		},
	},
	{
		...defaults,
		id: 'effects-brightness',
		effectName: 'brightness',
		effectImportPath: '@remotion/effects/brightness',
		comp: EffectsBrightnessPreview,
		schema: brightness().definition.schema,
	},
	{
		...defaults,
		id: 'effects-burlap',
		effectName: 'burlap',
		effectImportPath: '@remotion/effects/burlap',
		comp: EffectsBurlapPreview,
		schema: burlap().definition.schema,
	},
	{
		...defaults,
		id: 'effects-flannel',
		effectName: 'flannel',
		effectImportPath: '@remotion/effects/flannel',
		comp: EffectsFlannelPreview,
		schema: flannel().definition.schema,
	},
	{
		...defaults,
		id: 'effects-emboss',
		effectName: 'emboss',
		effectImportPath: '@remotion/effects/emboss',
		comp: EffectsEmbossPreview,
		schema: emboss().definition.schema,
	},
	{
		...defaults,
		id: 'effects-contrast',
		effectName: 'contrast',
		effectImportPath: '@remotion/effects/contrast',
		comp: EffectsContrastPreview,
		schema: contrast().definition.schema,
	},
	{
		...defaults,
		id: 'effects-curves',
		effectName: 'curves',
		effectImportPath: '@remotion/effects/curves',
		comp: EffectsCurvesPreview,
		schema: curves().definition.schema,
	},
	{
		...defaults,
		id: 'effects-color-key',
		effectName: 'colorKey',
		effectImportPath: '@remotion/effects/color-key',
		comp: EffectsColorKeyPreview,
		schema: colorKey().definition.schema,
		durationInFrames: 150,
		autoPlay: true,
		initialValues: {
			similarity: 0.45,
		},
	},
	{
		...defaults,
		id: 'effects-outline',
		effectName: 'outline',
		effectImportPath: '@remotion/effects/outline',
		comp: EffectsOutlinePreview,
		schema: outline().definition.schema,
		durationInFrames: 150,
		autoPlay: true,
	},
	{
		...defaults,
		id: 'effects-color-correction',
		effectName: 'colorCorrection',
		effectImportPath: '@remotion/effects/color-correction',
		comp: EffectsColorCorrectionPreview,
		schema: colorCorrection().definition.schema,
	},
	{
		...defaults,
		id: 'effects-duotone',
		effectName: 'duotone',
		effectImportPath: '@remotion/effects/duotone',
		comp: EffectsDuotonePreview,
		schema: duotone().definition.schema,
	},
	{
		...defaults,
		id: 'effects-evolve',
		effectName: 'evolve',
		effectImportPath: '@remotion/effects/evolve',
		comp: EffectsEvolvePreview,
		schema: evolve().definition.schema,
	},
	{
		...defaults,
		id: 'effects-exposure',
		effectName: 'exposure',
		effectImportPath: '@remotion/effects/exposure',
		comp: EffectsExposurePreview,
		schema: exposure().definition.schema,
	},
	{
		...defaults,
		id: 'effects-white-balance',
		effectName: 'whiteBalance',
		effectImportPath: '@remotion/effects/white-balance',
		comp: EffectsWhiteBalancePreview,
		schema: whiteBalance().definition.schema,
	},
	{
		...defaults,
		id: 'effects-vibrance',
		effectName: 'vibrance',
		effectImportPath: '@remotion/effects/vibrance',
		comp: EffectsVibrancePreview,
		schema: vibrance().definition.schema,
	},
	{
		...defaults,
		id: 'effects-tear',
		effectName: 'tear',
		effectImportPath: '@remotion/effects/tear',
		comp: EffectsTearPreview,
		schema: {
			...tear().definition.schema,
			progress: {...tear().definition.schema.progress, max: 2},
		},
	},
	{
		...defaults,
		id: 'effects-venetian-blinds',
		effectName: 'venetianBlinds',
		effectImportPath: '@remotion/effects/venetian-blinds',
		comp: EffectsVenetianBlindsPreview,
		schema: venetianBlinds().definition.schema,
	},
	{
		...defaults,
		id: 'effects-film-burn',
		effectName: 'filmBurn',
		effectImportPath: '@remotion/effects/film-burn',
		comp: EffectsFilmBurnPreview,
		schema: filmBurn().definition.schema,
	},
	{
		...defaults,
		id: 'effects-radial-wipe',
		effectName: 'radialWipe',
		effectImportPath: '@remotion/effects/radial-wipe',
		comp: EffectsRadialWipePreview,
		schema: radialWipe().definition.schema,
	},
	{
		...defaults,
		id: 'effects-iris-wipe',
		effectName: 'irisWipe',
		effectImportPath: '@remotion/effects/iris-wipe',
		comp: EffectsIrisWipePreview,
		schema: irisWipe().definition.schema,
	},
	{
		...defaults,
		id: 'effects-drop-shadow',
		effectName: 'dropShadow',
		effectImportPath: '@remotion/effects/drop-shadow',
		comp: EffectsDropShadowPreview,
		schema: dropShadow().definition.schema,
	},
	{
		...defaults,
		id: 'effects-long-shadows',
		effectName: 'longShadows',
		effectImportPath: '@remotion/effects/long-shadows',
		comp: EffectsLongShadowsPreview,
		schema: longShadows().definition.schema,
		initialValues: LONG_SHADOWS_PREVIEW_PARAMS,
	},
	{
		...defaults,
		id: 'effects-glow',
		effectName: 'glow',
		effectImportPath: '@remotion/effects/glow',
		comp: EffectsGlowPreview,
		schema: glow().definition.schema,
	},
	{
		...defaults,
		id: 'effects-grayscale',
		effectName: 'grayscale',
		effectImportPath: '@remotion/effects/grayscale',
		comp: EffectsGrayscalePreview,
		schema: grayscale().definition.schema,
	},
	{
		...defaults,
		id: 'effects-hue',
		effectName: 'hue',
		effectImportPath: '@remotion/effects/hue',
		comp: EffectsHuePreview,
		schema: hue().definition.schema,
	},
	{
		...defaults,
		id: 'effects-invert',
		effectName: 'invert',
		effectImportPath: '@remotion/effects/invert',
		comp: EffectsInvertPreview,
		schema: invert().definition.schema,
	},
	{
		...defaults,
		id: 'effects-levels',
		effectName: 'levels',
		effectImportPath: '@remotion/effects/levels',
		comp: EffectsLevelsPreview,
		schema: levels().definition.schema,
	},
	{
		...defaults,
		id: 'effects-lut',
		effectName: 'lut',
		effectImportPath: '@remotion/effects/lut',
		comp: EffectsLutPreview,
		schema: {
			...lut({content: LUT_PREVIEW_CONTENT}).definition.schema,
			content: {type: 'hidden'},
			src: {type: 'hidden'},
		},
		initialValues: {
			content: LUT_PREVIEW_CONTENT,
		},
	},
	{
		...defaults,
		id: 'effects-saturation',
		effectName: 'saturation',
		effectImportPath: '@remotion/effects/saturation',
		comp: EffectsSaturationPreview,
		schema: saturation().definition.schema,
	},
	{
		...defaults,
		id: 'effects-shadows-highlights',
		effectName: 'shadowsHighlights',
		effectImportPath: '@remotion/effects/shadows-highlights',
		comp: EffectsShadowsHighlightsPreview,
		schema: shadowsHighlights().definition.schema,
	},
	{
		...defaults,
		id: 'effects-tint',
		effectName: 'tint',
		effectImportPath: '@remotion/effects/tint',
		comp: EffectsTintPreview,
		schema: tint({color: '#1ec8ff'}).definition.schema,
		initialValues: {
			color: '#1ec8ff',
		},
	},
	{
		...defaults,
		id: 'effects-linear-gradient',
		effectName: 'linearGradient',
		effectImportPath: '@remotion/effects/linear-gradient',
		comp: EffectsLinearGradientPreview,
		schema: linearGradient().definition.schema,
	},
	{
		...defaults,
		id: 'effects-repeating-linear-gradient',
		effectName: 'repeatingLinearGradient',
		effectImportPath: '@remotion/effects/repeating-linear-gradient',
		comp: EffectsRepeatingLinearGradientPreview,
		schema: repeatingLinearGradient().definition.schema,
	},
	{
		...defaults,
		id: 'effects-linear-gradient-tint',
		effectName: 'linearGradientTint',
		effectImportPath: '@remotion/effects/linear-gradient-tint',
		comp: EffectsLinearGradientTintPreview,
		schema: linearGradientTint().definition.schema,
	},
	{
		...defaults,
		id: 'effects-thermal-vision',
		effectName: 'thermalVision',
		effectImportPath: '@remotion/effects/thermal-vision',
		comp: EffectsThermalVisionPreview,
		schema: thermalVision().definition.schema,
	},
	{
		...defaults,
		id: 'effects-shatter',
		effectName: 'shatter',
		effectImportPath: '@remotion/effects/shatter',
		comp: EffectsShatterPreview,
		schema: shatter().definition.schema,
	},
	{
		...defaults,
		id: 'effects-shine',
		effectName: 'shine',
		effectImportPath: '@remotion/effects/shine',
		comp: EffectsShinePreview,
		schema: shine().definition.schema,
	},
	{
		...defaults,
		id: 'effects-skew',
		effectName: 'skew',
		effectImportPath: '@remotion/effects/skew',
		comp: EffectsSkewPreview,
		schema: skew().definition.schema,
	},
	{
		...defaults,
		id: 'effects-shrinkwrap',
		effectName: 'shrinkwrap',
		effectImportPath: '@remotion/effects/shrinkwrap',
		comp: EffectsShrinkwrapPreview,
		schema: shrinkwrapDemoSchema,
		initialValues: SHRINKWRAP_PREVIEW_PARAMS,
	},
	{
		...defaults,
		id: 'effects-speckle',
		effectName: 'speckle',
		effectImportPath: '@remotion/effects/speckle',
		comp: EffectsSpecklePreview,
		schema: speckle().definition.schema,
	},
	{
		...defaults,
		id: 'effects-mirror',
		effectName: 'mirror',
		effectImportPath: '@remotion/effects/mirror',
		comp: EffectsMirrorPreview,
		schema: mirror().definition.schema,
	},
	{
		...defaults,
		id: 'effects-noise',
		effectName: 'noise',
		effectImportPath: '@remotion/effects/noise',
		comp: EffectsNoisePreview,
		schema: noise().definition.schema,
	},
	{
		...defaults,
		id: 'effects-noise-displacement',
		effectName: 'noiseDisplacement',
		effectImportPath: '@remotion/effects/noise-displacement',
		comp: EffectsNoiseDisplacementPreview,
		schema: noiseDisplacement(NOISE_DISPLACEMENT_PREVIEW_PARAMS).definition
			.schema,
		initialValues: NOISE_DISPLACEMENT_PREVIEW_PARAMS,
	},
	{
		...defaults,
		id: 'effects-paper',
		effectName: 'paper',
		effectImportPath: '@remotion/effects/paper',
		comp: EffectsPaperPreview,
		schema: paper().definition.schema,
		initialValues: PAPER_PREVIEW_PARAMS,
	},
	{
		...defaults,
		id: 'effects-roughen-edges',
		effectName: 'roughenEdges',
		effectImportPath: '@remotion/effects/roughen-edges',
		comp: EffectsRoughenEdgesPreview,
		schema: roughenEdges().definition.schema,
	},
	{
		...defaults,
		id: 'effects-white-noise',
		effectName: 'whiteNoise',
		effectImportPath: '@remotion/effects/white-noise',
		comp: EffectsWhiteNoisePreview,
		schema: whiteNoise().definition.schema,
	},
	{
		...defaults,
		id: 'effects-tv-signal-off',
		effectName: 'tvSignalOff',
		effectImportPath: '@remotion/effects/tv-signal-off',
		comp: EffectsTvSignalOffPreview,
		schema: tvSignalOff().definition.schema,
	},
	{
		...defaults,
		id: 'effects-scanlines',
		effectName: 'scanlines',
		effectImportPath: '@remotion/effects/scanlines',
		comp: EffectsScanlinesPreview,
		schema: scanlines().definition.schema,
	},
	{
		...defaults,
		id: 'effects-lines',
		effectName: 'lines',
		effectImportPath: '@remotion/effects/lines',
		comp: EffectsLinesPreview,
		schema: lines().definition.schema,
	},
	{
		...defaults,
		id: 'effects-checkerboard',
		effectName: 'checkerboard',
		effectImportPath: '@remotion/effects/checkerboard',
		comp: EffectsCheckerboardPreview,
		schema: checkerboard().definition.schema,
	},
	{
		...defaults,
		id: 'effects-contour-lines',
		effectName: 'contourLines',
		effectImportPath: '@remotion/effects/contour-lines',
		comp: EffectsContourLinesPreview,
		schema: contourLines().definition.schema,
	},
	{
		...defaults,
		id: 'effects-liquid-contours',
		effectName: 'liquidContours',
		effectImportPath: '@remotion/effects/liquid-contours',
		comp: EffectsLiquidContoursPreview,
		schema: liquidContours().definition.schema,
	},
	{
		...defaults,
		id: 'effects-rings',
		effectName: 'rings',
		effectImportPath: '@remotion/effects/rings',
		comp: EffectsRingsPreview,
		schema: rings().definition.schema,
	},
	{
		...defaults,
		id: 'effects-scale',
		effectName: 'scale',
		effectImportPath: '@remotion/effects/scale',
		comp: EffectsScalePreview,
		schema: scale({scale: 1}).definition.schema,
	},
	{
		...defaults,
		id: 'effects-tile',
		effectName: 'tile',
		effectImportPath: '@remotion/effects/tile',
		comp: EffectsTilePreview,
		schema: tile().definition.schema,
	},
	{
		...defaults,
		id: 'effects-xy-translate',
		effectName: 'xyTranslate',
		effectImportPath: '@remotion/effects/translate',
		comp: EffectsXyTranslatePreview,
		schema: xyTranslate().definition.schema,
	},
	{
		...defaults,
		id: 'effects-uv-translate',
		effectName: 'uvTranslate',
		effectImportPath: '@remotion/effects/translate',
		comp: EffectsUvTranslatePreview,
		schema: uvTranslate().definition.schema,
	},
	{
		...defaults,
		id: 'effects-barrel-distortion',
		effectName: 'barrelDistortion',
		effectImportPath: '@remotion/effects/barrel-distortion',
		comp: EffectsBarrelDistortionPreview,
		schema: barrelDistortion().definition.schema,
	},
	{
		...defaults,
		id: 'effects-magnify',
		effectName: 'magnify',
		effectImportPath: '@remotion/effects/magnify',
		comp: EffectsMagnifyPreview,
		schema: magnify().definition.schema,
	},
	{
		...defaults,
		id: 'effects-fisheye',
		effectName: 'fisheye',
		effectImportPath: '@remotion/effects/fisheye',
		comp: EffectsFisheyePreview,
		schema: fisheye().definition.schema,
	},
	{
		...defaults,
		id: 'effects-corner-pin',
		effectName: 'cornerPin',
		effectImportPath: '@remotion/effects/corner-pin',
		comp: EffectsCornerPinPreview,
		schema: cornerPin().definition.schema,
	},
	{
		...defaults,
		id: 'effects-vignette',
		effectName: 'vignette',
		effectImportPath: '@remotion/effects/vignette',
		comp: EffectsVignettePreview,
		schema: vignette().definition.schema,
	},
	{
		...defaults,
		id: 'effects-blur',
		effectName: 'blur',
		effectImportPath: '@remotion/effects/blur',
		comp: EffectsBlurPreview,
		schema: blur({radius: 40}).definition.schema,
		initialValues: {
			radius: 40,
		},
	},
	{
		...defaults,
		id: 'effects-linear-progressive-blur',
		effectName: 'linearProgressiveBlur',
		effectImportPath: '@remotion/effects/linear-progressive-blur',
		comp: EffectsLinearProgressiveBlurPreview,
		schema: linearProgressiveBlur().definition.schema,
	},
	{
		...defaults,
		id: 'effects-radial-progressive-blur',
		effectName: 'radialProgressiveBlur',
		effectImportPath: '@remotion/effects/radial-progressive-blur',
		comp: EffectsRadialProgressiveBlurPreview,
		schema: radialProgressiveBlur().definition.schema,
		initialValues: RADIAL_PROGRESSIVE_BLUR_PREVIEW_PARAMS,
	},
	{
		...defaults,
		id: 'effects-region-blur',
		effectName: 'regionBlur',
		effectImportPath: '@remotion/effects/region-blur',
		comp: EffectsRegionBlurPreview,
		schema: regionBlur({
			topLeft: [0.28, 0.18],
			bottomRight: [0.72, 0.82],
		}).definition.schema,
		initialValues: {
			topLeft: [0.28, 0.18],
			bottomRight: [0.72, 0.82],
		},
	},
	{
		...defaults,
		id: 'effects-light-trail',
		effectName: 'lightTrail',
		effectImportPath: '@remotion/effects/light-trail',
		comp: EffectsLightTrailPreview,
		schema: lightTrail().definition.schema,
		initialValues: LIGHT_TRAIL_PREVIEW_PARAMS,
	},
	{
		...defaults,
		id: 'effects-zoom-blur',
		effectName: 'zoomBlur',
		effectImportPath: '@remotion/effects/zoom-blur',
		comp: EffectsZoomBlurPreview,
		schema: zoomBlur().definition.schema,
	},
	{
		...defaults,
		id: 'effects-chromatic-aberration',
		effectName: 'chromaticAberration',
		effectImportPath: '@remotion/effects/chromatic-aberration',
		comp: EffectsChromaticAberrationPreview,
		schema: chromaticAberration().definition.schema,
	},
	{
		...defaults,
		id: 'effects-wave',
		effectName: 'wave',
		effectImportPath: '@remotion/effects/wave',
		comp: EffectsWavePreview,
		schema: wave().definition.schema,
	},
	{
		...defaults,
		id: 'effects-waves',
		effectName: 'waves',
		effectImportPath: '@remotion/effects/waves',
		comp: EffectsWavesPreview,
		schema: waves().definition.schema,
	},
	{
		...defaults,
		id: 'effects-zigzag',
		effectName: 'zigzag',
		effectImportPath: '@remotion/effects/zigzag',
		comp: EffectsZigzagPreview,
		schema: zigzag().definition.schema,
	},
	{
		...defaults,
		id: 'effects-halftone',
		effectName: 'halftone',
		effectImportPath: '@remotion/effects/halftone',
		comp: EffectsHalftonePreview,
		schema: halftone().definition.schema,
	},
	{
		...defaults,
		id: 'effects-pixelate',
		effectName: 'pixelate',
		effectImportPath: '@remotion/effects/pixelate',
		comp: EffectsPixelatePreview,
		schema: pixelate().definition.schema,
	},
	{
		...defaults,
		id: 'effects-linear-progressive-pixelate',
		effectName: 'linearProgressivePixelate',
		effectImportPath: '@remotion/effects/linear-progressive-pixelate',
		comp: EffectsLinearProgressivePixelatePreview,
		schema: linearProgressivePixelate().definition.schema,
	},
	{
		...defaults,
		id: 'effects-radial-progressive-pixelate',
		effectName: 'radialProgressivePixelate',
		effectImportPath: '@remotion/effects/radial-progressive-pixelate',
		comp: EffectsRadialProgressivePixelatePreview,
		schema: radialProgressivePixelate().definition.schema,
	},
	{
		...defaults,
		id: 'effects-pixel-dissolve',
		effectName: 'pixelDissolve',
		effectImportPath: '@remotion/effects/pixel-dissolve',
		comp: EffectsPixelDissolvePreview,
		schema: pixelDissolve().definition.schema,
	},
	{
		...defaults,
		id: 'effects-pattern',
		effectName: 'pattern',
		effectImportPath: '@remotion/effects/pattern',
		comp: EffectsPatternPreview,
		schema: pattern().definition.schema,
	},
	{
		...defaults,
		id: 'effects-palette-map',
		effectName: 'paletteMap',
		effectImportPath: './palette-map',
		comp: EffectsPaletteMapPreview,
		schema: paletteMap().definition.schema,
	},
	{
		...defaults,
		id: 'effects-halftone-linear-gradient',
		effectName: 'halftoneLinearGradient',
		effectImportPath: '@remotion/effects/halftone-linear-gradient',
		comp: EffectsHalftoneLinearGradientPreview,
		schema: halftoneLinearGradient().definition.schema,
	},
	{
		...defaults,
		id: 'effects-gridlines',
		effectName: 'gridlines',
		effectImportPath: '@remotion/effects/gridlines',
		comp: EffectsGridlinesPreview,
		schema: gridlines().definition.schema,
	},
	{
		...defaults,
		id: 'effects-dot-grid',
		effectName: 'dotGrid',
		effectImportPath: '@remotion/effects/dot-grid',
		comp: EffectsDotGridPreview,
		schema: dotGrid().definition.schema,
	},
	{
		...defaults,
		id: 'effects-starburst',
		effectName: 'starburst',
		effectImportPath: '@remotion/effects/starburst',
		comp: EffectsStarburstPreview,
		schema: starburst({
			rays: 16,
			colors: ['#dff4ff', '#7cc6ff'],
		}).definition.schema,
		initialValues: STARBURST_PREVIEW_PARAMS,
	},
	{
		...defaults,
		id: 'effects-light-leak',
		effectName: 'lightLeak',
		effectImportPath: '@remotion/effects/light-leak',
		comp: EffectsLightLeakPreview,
		schema: lightLeak().definition.schema,
	},
];
