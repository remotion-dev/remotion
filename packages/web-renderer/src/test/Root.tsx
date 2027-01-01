// bun run studio
import React from 'react';
import {Composition, Folder} from 'remotion';
import {accumulatedTransforms} from './fixtures/accumulated-transforms';
import {ancestorSelector} from './fixtures/ancestor-selector';
import {
	backdropFilter,
	borderedBackdrop,
	shadowedBackdrop,
	scaledBackdrop,
	backdropCaption,
	colorBackdropCases,
} from './fixtures/backdrop-filter';
import {backfaceVisibilityMask} from './fixtures/backface-visibility-mask';
import {backgroundBlendMode} from './fixtures/background-blend-mode';
import {backgroundColor} from './fixtures/background-color';
import {
	backgroundImageMissingFilter,
	missingFilterBackgroundEffects,
} from './fixtures/background-image-missing-filter';
import {
	pixelatedBackgroundSampler,
	pixelatedBackgroundSamplerControl,
} from './fixtures/background-image-pixelated-sampler-lifetime';
import {backgroundImageSet} from './fixtures/background-image-set';
import {
	spaceTextMaskTransparent,
	spaceTextMaskWhite,
} from './fixtures/background-image-space-text-mask';
import {
	backgroundImageSvg,
	maskImageSvg,
} from './fixtures/background-image-svg';
import {backgroundImageUrl} from './fixtures/background-image-url';
import {backgroundImageContain} from './fixtures/background-image-url-contain';
import {
	backgroundImagePixelated,
	backgroundImagePixelatedContexts,
} from './fixtures/background-image-url-pixelated';
import {backgroundImageRound} from './fixtures/background-image-url-round';
import {backgroundImageSpace} from './fixtures/background-image-url-space';
import {border} from './fixtures/border';
import {borderIndividualSides} from './fixtures/border-individual-sides';
import {borderRadius, nativeRoundedClipping} from './fixtures/border-radius';
import {borderRadiusClamped} from './fixtures/border-radius-clamped';
import {borderRadiusDifferent} from './fixtures/border-radius-different';
import {borderRadiusElliptical} from './fixtures/border-radius-elliptical';
import {borderRadiusNested} from './fixtures/border-radius-nested';
import {borderRadiusNestedOverflowHidden} from './fixtures/border-radius-nested-overflow-hidden';
import {borderRadiusNone} from './fixtures/border-radius-none';
import {borderRadiusPercentage} from './fixtures/border-radius-percentage';
import {borderRadiusPill} from './fixtures/border-radius-pill';
import {borderRadiusSimple} from './fixtures/border-radius-simple';
import {borderedShadow} from './fixtures/bordered-shadow';
import {boxShadow} from './fixtures/box-shadow';
import {
	mixedClipShapes,
	clipPathShapes,
	clipPathReferences,
} from './fixtures/clip-path';
import {clipPathBox} from './fixtures/clip-path-box';
import {clipPathCircle} from './fixtures/clip-path-circle';
import {
	clipPathDescendantFilter,
	clipPathDescendantFilterObjectBox,
} from './fixtures/clip-path-descendant-filter';
import {clipPathEllipse} from './fixtures/clip-path-ellipse';
import {
	clipPathInset,
	scaledInsetLabel,
	scaledInsetBackground,
} from './fixtures/clip-path-inset';
import {clipPathPath} from './fixtures/clip-path-path';
import {clipPathPolygon} from './fixtures/clip-path-polygon';
import {clipPathPolygonFillRules} from './fixtures/clip-path-polygon-fill-rules';
import {
	clipPathRectangleDescendantFilter,
	clipPathRectangleDescendantFilterObjectBox,
} from './fixtures/clip-path-rectangle-descendant-filter';
import {
	clipPathRectangleUnion,
	clipDescendantFilter,
	clipTransformedDescendantFilter,
	clipDescendantBlur,
	clipNestedDescendantFilter,
	clipScaledFilter,
	clipPathRectangleUnionOpaque,
	clipPathRectangleUnionSvgTarget,
	clipPathRectangleUnionFilterOutsets,
} from './fixtures/clip-path-rectangle-union';
import {clipPathReference} from './fixtures/clip-path-reference';
import {
	clipPathReferenceReview,
	clipPathReferenceReviewOpaque,
	clipPathReferenceFilterOutsets,
} from './fixtures/clip-path-reference-review';
import {clipPathShapeReference} from './fixtures/clip-path-shape-reference';
import {
	clipPathShapeReview,
	clipPathShapeReviewOpaque,
} from './fixtures/clip-path-shape-review';
import {threeDFlattening} from './fixtures/clipped';
import {complexNestedSvg} from './fixtures/complex-nested-svg';
import {coverZoom} from './fixtures/cover-zoom';
import {deeplyNestedTransform} from './fixtures/deeply-nested-transform';
import {depthEdges, splitEdges} from './fixtures/depth-edge-cases';
import {displayNone} from './fixtures/display-none';
import {
	filter,
	filteredGroup,
	cssFilterGrid,
	nestedBlur,
} from './fixtures/filter';
import {
	filterColorSpaceModes,
	filterColorSpaceShadow,
} from './fixtures/filter-color-space-shadow';
import {filterContainingBlockReference} from './fixtures/filter-containing-block';
import {filterImage} from './fixtures/filter-image';
import {filteredBackdrop} from './fixtures/filtered-backdrop';
import {anonymousItem, flexContainer} from './fixtures/flex-container';
import {flexPositionedScaled} from './fixtures/flex-positioned-scaled';
import {glassPill} from './fixtures/glass-pill';
import {gradientOrigin} from './fixtures/gradient-origin';
import {gradientTitleShadow} from './fixtures/gradient-title-shadow';
import {gradientTransparentKeyword} from './fixtures/gradient-transparent-keyword';
import {
	canvasBackdrop,
	nativeBackdropCases,
} from './fixtures/html-in-canvas-backdrop';
import {htmlInCanvasBlur} from './fixtures/html-in-canvas-blur';
import {
	htmlInCanvasFrameMatrix,
	htmlInCanvasFrames,
	htmlInCanvasNestedFrames,
} from './fixtures/html-in-canvas-frames';
import {
	htmlInCanvasFlowInteraction,
	htmlInCanvasInteraction,
} from './fixtures/html-in-canvas-interaction';
import {htmlInCanvasResize} from './fixtures/html-in-canvas-resize';
import {hugeImageTransform} from './fixtures/huge-image-transform';
import {imageDownscale} from './fixtures/image-downscale';
import {independentPlane} from './fixtures/independent-plane';
import {inlineScaleAfterOutline} from './fixtures/inline-scale-after-outline';
import {inside3dTransform} from './fixtures/inside-3d-transform';
import {issue6211MaskWheel} from './fixtures/issue-6211-mask-wheel';
import {issue7050Minimal} from './fixtures/issue-7050-minimal';
import {issue7050Repro} from './fixtures/issue-7050-repro';
import {issue7199ScaleAndDropShadow} from './fixtures/issue-7199-scale-and-drop-shadow';
import {issue7243SvgJapaneseText} from './fixtures/issue-7243-svg-japanese-text';
import {issue7489Minimal} from './fixtures/issue-7489-minimal';
import {issue8650LottieControlChars} from './fixtures/issue-8650-lottie-control-chars';
import {issue9736BackgroundPosition} from './fixtures/issue-9736-background-position';
import {issue9901RotatedDropShadow} from './fixtures/issue-9901-rotated-drop-shadow';
import {issue10676SvgGradientStroke} from './fixtures/issue-10676-svg-gradient-stroke';
import {
	issue12604Direct,
	issue12604DirectFractional,
	issue12604Precomposed,
	issue12604PrecomposedFractional,
} from './fixtures/issue-12604-scaled-precompose-text';
import {largePreserve3DContext} from './fixtures/large-preserve-3d-context';
import {lineHeight} from './fixtures/line-height';
import {linearGradient} from './fixtures/linear-gradient';
import {manyLayers} from './fixtures/many-layers';
import {
	maskImage,
	maskImageTransformedVisibility,
	maskImageCulledDescendants,
	maskImageOverflowHidden,
} from './fixtures/mask-image';
import {
	maskImageLayers,
	maskImageLayersTransparent,
	maskImageLayersUrl,
	maskImageLayersUrlTransparent,
	maskImageLayersBlob,
	maskImageLayersBlobTransparent,
	maskImageLayersTokenUrl,
	maskImageLayersTokenUrlTransparent,
} from './fixtures/mask-image-layers';
import {legacyMaskComposites} from './fixtures/mask-image-legacy-composite';
import {maskImageSets, maskImageSet} from './fixtures/mask-image-set';
import {maskImageUrl} from './fixtures/mask-image-url';
import {maskImageUrlCalcPosition} from './fixtures/mask-image-url-calc-position';
import {
	maskMathExtendedOpaque,
	maskMathExtendedTransparent,
	maskMathExtendedMultipleOpaque,
	maskMathExtendedMultipleTransparent,
	maskMathExtendedLiteralOpaque,
	maskMathExtendedLiteralTransparent,
	maskMathExtendedLiteralMultipleOpaque,
	maskMathExtendedLiteralMultipleTransparent,
} from './fixtures/mask-image-url-math-size';
import {
	maskImageUrlMathSize,
	maskImageUrlMathSizeLiteral,
} from './fixtures/mask-image-url-math-size';
import {maskImageUrlPosition} from './fixtures/mask-image-url-position';
import {
	maskImageUrlSizing,
	rasterMaskTiles,
	singleMaskTile,
	unclippedRasterMask,
	mixedLuminanceMask,
} from './fixtures/mask-image-url-sizing';
import {mediaSourceLifetime} from './fixtures/media-source-lifetime';
import {
	mixBlendModeAllModes,
	mixBlendModeGroups,
} from './fixtures/mix-blend-mode';
import {multiLevelTransformOrigins} from './fixtures/multi-level-transform-origins';
import {nativeReferenceControl} from './fixtures/native-reference-control';
import {nestedTranslateScale} from './fixtures/nested-translate-scale';
import {objectFit} from './fixtures/object-fit';
import {
	objectOverflow,
	objectPosition,
	objectPositionMath,
	objectPositionPadded,
	offsetCanvas,
	portraitCanvasFit,
	reducedVideoCanvas,
	layeredCanvasFit,
	halfPixelCanvasFit,
} from './fixtures/object-position';
import {offlineRecovery} from './fixtures/offline-recovery';
import {opacityInherited} from './fixtures/opacity-inherited';
import {opacityNested} from './fixtures/opacity-nested';
import {opacityReset} from './fixtures/opacity-reset';
import {opacitySimple} from './fixtures/opacity-simple';
import {opacityZero} from './fixtures/opacity-zero';
import {opaqueLayerOverFadingLayer} from './fixtures/opaque-layer-over-fading-layer';
import {opaqueTargetText, opaqueTargetGroup} from './fixtures/opaque-target';
import {outline, outlineCases} from './fixtures/outline';
import {outlineCaptureBounds} from './fixtures/outline-capture-bounds';
import {
	overflowClip,
	paintContainment,
	scaledOverflow,
} from './fixtures/overflow-clip';
import {overflowHidden} from './fixtures/overflow-hidden';
import {overflowHidden3dTransform} from './fixtures/overflow-hidden-3d-transform';
import {wideFlatPlane} from './fixtures/oversized-flat-plane';
import {parentRotatedSvg} from './fixtures/parent-rotated-svg';
import {parentTransformOrigin} from './fixtures/parent-transform-origin';
import {perspectiveHorizon} from './fixtures/perspective-horizon';
import {pitchShiftAudio, speedRampAudio} from './fixtures/pitch-shift-audio';
import {pixelDensity} from './fixtures/pixel-density';
import {pixelTransformOrigin} from './fixtures/pixel-transform-origin';
import {positionedSvg} from './fixtures/positioned-svg';
import {pr11215SvgFontRepro} from './fixtures/pr-11215-svg-font-repro';
import {
	clippedWalls,
	diagonalCrossings,
	fadingCrossings,
	perspectiveCrossings,
	flatFaceCrossings,
	flatOrthographicCrossings,
	filteredFractionalCrossings,
	fractionalCrossings,
	orthographicFaces,
	parallelFloors,
	flattenedOpacityGroups,
	preserve3dAxisAligned,
	preserve3dRotated,
	translucentFaces,
	viewportZooms,
} from './fixtures/preserve-3d';
import {queuedFrameCapturePreview} from './fixtures/queued-frame-capture';
import {rasterLayers} from './fixtures/raster-layers';
import {replacedElementPixelated} from './fixtures/replaced-element-pixelated';
import {
	replacedSamplerPixelated,
	replacedSamplerAuto,
	svgSamplerPixelated,
	svgSamplerAuto,
} from './fixtures/replaced-element-sampler-controls';
import {rotatedBitmap} from './fixtures/rotated-bitmap';
import {
	fractionalCanvasRotation,
	rotatedCanvas,
	rotatingFullFrameCanvas,
} from './fixtures/rotated-canvas';
import {rotatedCaption} from './fixtures/rotated-caption';
import {roundedChart} from './fixtures/rounded-chart';
import {scaleFixture} from './fixtures/scale';
import {scaledFade, scalePrecomposeFixture} from './fixtures/scale-precompose';
import {scaledBaseline} from './fixtures/scaled-baseline';
import {scaledOpacity} from './fixtures/scaled-opacity';
import {scaledTranslatedSvg} from './fixtures/scaled-translated-svg';
import {scaledWrappedCaption} from './fixtures/scaled-wrapped-caption';
import {selfTransformOrigin} from './fixtures/self-transform-origin';
import {shadowCard} from './fixtures/shadow-card';
import {simpleRotatedSvg} from './fixtures/simple-rotated-svg';
import {slidingBackdrop} from './fixtures/sliding-backdrop';
import {canvasTint} from './fixtures/solid-opacity';
import {
	autoLayers,
	mixedLayers,
	positiveLayers,
	stackingContextSiblings,
} from './fixtures/stacking-context-siblings';
import {styleAttributeCleanupFixture} from './fixtures/style-attribute-cleanup';
import {
	stylesheetVisibility,
	visibilityCascade,
	trailingVisibility,
	variablePriority,
	namespaceVisibility,
	visibilityDependencies,
	visibilitySnapshot,
	nestedVisibility,
	scopedChild,
	opaqueStylesheet,
	mediaSelector,
	mediaVisibility,
	scopedVisibility,
	queriedVisibility,
	liveVisibility,
	winningVisibility,
	viewportSelectors,
	relativeViewport,
	referencedShape,
	instanceVisibility,
} from './fixtures/stylesheet-visibility';
import {svgAtRuleText, svgAtRuleTextModes} from './fixtures/svg-at-rule-text';
import {
	svgDataMimeWhitespace,
	svgDataMimeCoverWhitespace,
	svgDataMimeLowercase,
	svgDataMimeUppercase,
	svgDataMimeCoverLowercase,
	svgDataMimeCoverUppercase,
} from './fixtures/svg-data-mime-case';
import {svgDataUri} from './fixtures/svg-data-uri';
import {
	svgDisabledStyles,
	svgDisabledStylesOpaque,
} from './fixtures/svg-disabled-styles';
import {
	svgEmptyPredicate,
	svgEmptyPredicates,
} from './fixtures/svg-empty-predicate';
import {
	escapedStyleSelectorModes,
	svgEscapedStyleSelector,
} from './fixtures/svg-escaped-style-selector';
import {svgExplicitDimensions} from './fixtures/svg-explicit-dimensions';
import {
	svgExternalCarrierModes,
	svgExternalEmptyCarrier,
	svgExternalFontSelection,
	svgExternalStyleSelectors,
} from './fixtures/svg-external-font-selection';
import {
	svgFilterReference,
	svgFilterExpandedReference,
	svgFilterBoundingBoxReference,
	svgFilterFractionalReference,
	svgFilterOffsetReference,
	wideSvgShadow,
	svgShadowGraphs,
	svgFilterReviewReference,
	svgFilterContainingBlockReference,
} from './fixtures/svg-filter-reference';
import {svgFontFamilyLifetime} from './fixtures/svg-font-family-lifetime';
import {svgForeignObjectFont} from './fixtures/svg-foreign-object-font';
import {
	svgFullSourceUrlFill,
	svgFullSourceUrlContainFractional,
	svgFullSourceBlobContainFractional,
	svgFullSourceUrlContain64,
	svgFullSourceBlobContain64,
	svgFullSourceUrlContain61,
	svgFullSourceBlobContain61,
	svgFullSourceBlobFill,
	svgFullSourceUrlContain,
	svgFullSourceBlobContain,
} from './fixtures/svg-full-source';
import {svgIconPaint} from './fixtures/svg-icon-paint';
import {
	svgInactiveTitleMediaCache,
	svgInactiveTitleModes,
	svgInactiveTitledFont,
} from './fixtures/svg-inactive-titled-font';
import {svgLayoutOffset} from './fixtures/svg-layout-offset';
import {svgLayoutViewport} from './fixtures/svg-layout-viewport';
import {svgViewportLengthValues} from './fixtures/svg-layout-viewport-lengths';
import {svgObjectOverflow} from './fixtures/svg-object-overflow';
import {
	svgPreferredFontCarrier,
	svgPreferredFontModes,
} from './fixtures/svg-preferred-font-carrier';
import {svgPreserveAspectRatioNone} from './fixtures/svg-preserve-aspect-ratio-none';
import {
	svgReadbackBounds,
	svgReadbackBoundsModes,
} from './fixtures/svg-readback-bounds';
import {
	svgReadbackMask,
	svgReadbackMaskModes,
} from './fixtures/svg-readback-mask';
import {
	registeredCdataWrappers,
	svgRegisteredCdataFont,
} from './fixtures/svg-registered-cdata-font';
import {svgRootOpacity} from './fixtures/svg-root-opacity';
import {svgUrlNonzeroViewbox} from './fixtures/svg-url-nonzero-viewbox';
import {svgViewportMedia} from './fixtures/svg-viewport-media';
import {svgXmlMetadataModes, svgXmlMetadata} from './fixtures/svg-xml-metadata';
import {
	textDecorationLengths,
	underlineOffsets,
} from './fixtures/text-decoration-length';
import {backgroundClipText} from './fixtures/text/background-clip-text';
import {backgroundClipText3dTransform} from './fixtures/text/background-clip-text-3d-transform';
import {captionShadow} from './fixtures/text/caption-shadow';
import {clippedCaption} from './fixtures/text/clipped-caption';
import {filterText} from './fixtures/text/filter-text';
import {fontStretch} from './fixtures/text/font-stretch';
import {fontStyle} from './fixtures/text/font-style';
import {fontVariantCaps} from './fixtures/text/font-variant-caps';
import {
	blurredCaption,
	cjkCaptions,
} from './fixtures/text/justified-cjk-captions';
import {letterSpacing} from './fixtures/text/letter-spacing';
import {paragraphs} from './fixtures/text/paragraphs';
import {rtlPunctuation, textFixture} from './fixtures/text/text';
import {
	struckPrices,
	textDecoration,
	textDecorationStyles,
	textDecorationWavy,
	underlineInk,
} from './fixtures/text/text-decoration';
import {textShadow} from './fixtures/text/text-shadow';
import {textShadowScale} from './fixtures/text/text-shadow-scale';
import {captionCases, textTransform} from './fixtures/text/text-transform';
import {transformedCaption} from './fixtures/text/transformed-caption';
import {transformedGradient} from './fixtures/text/transformed-gradient';
import {webkitTextFillColor} from './fixtures/text/webkit-text-fill-color';
import {webkitTextStroke} from './fixtures/text/webkit-text-stroke';
import {threeDoverflow} from './fixtures/three-d-overflow';
import {threeDTransformOpacity} from './fixtures/three-d-transform-opacity';
import {threeDTransformOutOfBounds} from './fixtures/three-d-transform-out-of-bounds';
import {threeLevelTransformOrigins} from './fixtures/three-level-transform-origins';
import {tiltedOverlay} from './fixtures/tilted-overlay';
import {
	transformPrecision,
	transformGeometric2d,
} from './fixtures/transform-precision';
import {issue10441TransformShorthands} from './fixtures/transforms/issue-10441-transform-shorthands';
import {orthographic} from './fixtures/transforms/orthographic';
import {transformWithAllShorthands} from './fixtures/transforms/transform-with-all-shorthands';
import {transformWithAxisRotate} from './fixtures/transforms/transform-with-axis-rotate';
import {transformWithMultiComponentScale} from './fixtures/transforms/transform-with-multi-component-scale';
import {transformWithRotate} from './fixtures/transforms/transform-with-rotate';
import {transformWithScale} from './fixtures/transforms/transform-with-scale';
import {transformWithTranslate} from './fixtures/transforms/transform-with-translate';
import {withMargin} from './fixtures/transforms/with-margin';
import {withNegativeMargin} from './fixtures/transforms/with-negative-margin';
import {transitionClockWipe} from './fixtures/transition-clock-wipe';
import {transitionIris} from './fixtures/transition-iris';
import {transitionWipe} from './fixtures/transition-wipe';
import {unwrapped} from './fixtures/unwrapped';
import {verticalCaption} from './fixtures/vertical-caption';
import {whiteSpaceCollapsing} from './fixtures/whitespace-collapsing';
import {whiteSpaceCollapsing2} from './fixtures/whitespace-collapsing-2';
import {zoomedBackdrop} from './fixtures/zoomed-backdrop';

export const Root: React.FC = () => {
	return (
		<>
			<Composition {...svgDataMimeLowercase} />
			<Composition {...svgDataMimeUppercase} />
			<Composition {...svgDataMimeCoverLowercase} />
			<Composition {...svgDataMimeCoverUppercase} />
			<Composition {...svgDataMimeWhitespace} />
			<Composition {...svgDataMimeCoverWhitespace} />
			<Composition {...simpleRotatedSvg} />
			<Composition {...styleAttributeCleanupFixture(false)} />
			<Composition {...transformPrecision} />
			<Composition {...transformGeometric2d} />
			<Composition {...nativeReferenceControl} />
			<Folder name="Registered-SVG-CDATA">
				{registeredCdataWrappers.map((wrapper) => {
					const fixture = svgRegisteredCdataFont(
						wrapper,
						'cdata',
						'registered',
					);
					return <Composition key={fixture.id} {...fixture} />;
				})}
			</Folder>
			<Composition {...parentRotatedSvg} />
			<Composition {...selfTransformOrigin} />
			<Composition {...parentTransformOrigin} />
			<Composition {...pixelDensity} />
			<Composition {...accumulatedTransforms} />
			<Composition {...rotatedCanvas} />
			<Composition {...fractionalCanvasRotation} />
			<Composition {...rotatingFullFrameCanvas} />
			<Composition {...multiLevelTransformOrigins} />
			<Composition {...threeLevelTransformOrigins} />
			<Composition {...pixelTransformOrigin} />
			<Composition {...positionedSvg} />
			<Composition {...svgLayoutOffset} />
			<Composition {...complexNestedSvg} />
			<Composition {...threeDoverflow} />
			<Composition {...threeDTransformOutOfBounds} />
			<Composition {...overflowClip} />
			<Composition {...paintContainment} />
			<Composition {...scaledOverflow} />
			<Composition {...overflowHidden} />
			<Composition {...overflowHidden3dTransform} />
			<Composition {...hugeImageTransform} />
			<Composition {...htmlInCanvasBlur} />
			<Composition {...htmlInCanvasInteraction} />
			<Composition {...htmlInCanvasFlowInteraction} />
			<Composition {...htmlInCanvasFrames} />
			<Composition {...htmlInCanvasFrameMatrix} />
			<Composition {...htmlInCanvasNestedFrames} />
			<Composition {...htmlInCanvasResize} />
			<Composition {...imageDownscale} />
			<Composition {...rotatedBitmap} />
			<Composition {...roundedChart} />
			<Composition {...glassPill} />
			<Composition {...tiltedOverlay} />
			<Composition {...objectFit} />
			<Composition {...coverZoom} />
			<Composition {...offlineRecovery} />
			<Composition {...mediaSourceLifetime} />
			<Composition {...backgroundImageSet} />

			<Composition {...backgroundImageSvg} />
			<Composition {...maskImageSvg} />
			<Composition {...backgroundImageUrl} />
			<Composition {...backgroundImageContain} />
			<Composition {...backgroundImageSpace} />
			<Composition {...spaceTextMaskTransparent} />
			<Composition {...spaceTextMaskWhite} />
			<Composition {...backgroundImagePixelated} />
			<Composition {...backgroundImagePixelatedContexts} />
			<Composition {...pixelatedBackgroundSampler} />
			<Composition {...pixelatedBackgroundSamplerControl} />
			<Composition {...backgroundImageRound} />
			<Composition {...objectOverflow} />
			<Composition {...svgObjectOverflow} />
			<Composition {...objectPosition} />
			<Composition {...objectPositionMath} />
			<Composition {...objectPositionPadded} />
			<Composition {...offsetCanvas} />
			<Composition {...portraitCanvasFit} />
			<Composition {...reducedVideoCanvas} />
			<Composition {...layeredCanvasFit} />
			<Composition {...halfPixelCanvasFit} />
			<Composition {...replacedElementPixelated} />
			<Composition {...replacedSamplerPixelated} />
			<Composition {...replacedSamplerAuto} />
			<Composition {...svgSamplerPixelated} />
			<Composition {...svgSamplerAuto} />
			<Composition {...nestedTranslateScale} />
			<Composition {...scaledTranslatedSvg} />
			<Composition {...svgExplicitDimensions} />
			<Composition {...svgExternalFontSelection} />
			<Composition {...svgForeignObjectFont} />
			{svgAtRuleTextModes.flatMap((mode) =>
				[false, true].map((positive) => (
					<Composition
						key={`at-rule-${mode}-${positive}`}
						{...svgAtRuleText({mode, positive, literal: false})}
					/>
				)),
			)}
			{svgEmptyPredicates.map((predicate, index) => (
				<Composition
					key={`empty-predicate-${predicate}`}
					{...svgEmptyPredicate({index, literal: false})}
				/>
			))}
			{svgPreferredFontModes.map((mode) => (
				<Composition
					key={`preferred-font-${mode}`}
					{...svgPreferredFontCarrier({mode, literal: false, fallback: false})}
				/>
			))}
			<Composition {...svgExternalStyleSelectors({literal: false})} />
			{[null, true, false].map((active) => (
				<Composition
					key={`inactive-media-${active}`}
					{...svgInactiveTitleMediaCache({active})}
				/>
			))}
			{svgInactiveTitleModes.map((mode) => (
				<Composition
					key={mode}
					{...svgInactiveTitledFont({
						mode,
						literal: false,
						fallback: false,
						largeFontOverride: null,
					})}
				/>
			))}
			{escapedStyleSelectorModes.map((mode) => (
				<Composition
					key={mode}
					{...svgEscapedStyleSelector({mode, literal: false})}
				/>
			))}
			{svgXmlMetadataModes.map((mode) => (
				<Composition key={mode} {...svgXmlMetadata({mode, literal: false})} />
			))}
			{svgExternalCarrierModes.flatMap((mode) =>
				[false, true].map((literal) => {
					const fixture = svgExternalEmptyCarrier({mode, literal});
					return <Composition key={fixture.id} {...fixture} />;
				}),
			)}
			<Composition {...svgDataUri} />
			<Composition {...svgFontFamilyLifetime} />
			<Composition {...svgUrlNonzeroViewbox} />
			<Composition {...svgFullSourceUrlFill} />
			<Composition {...svgFullSourceBlobFill} />
			<Composition {...svgFullSourceUrlContain} />
			<Composition {...svgFullSourceBlobContain} />
			<Composition {...svgFullSourceUrlContain64} />
			<Composition {...svgFullSourceBlobContain64} />
			<Composition {...svgFullSourceUrlContain61} />
			<Composition {...svgFullSourceBlobContain61} />
			<Composition {...svgFullSourceUrlContainFractional} />
			<Composition {...svgFullSourceBlobContainFractional} />
			<Composition {...svgPreserveAspectRatioNone} />
			<Composition {...svgIconPaint} />
			<Composition {...svgLayoutViewport} />
			<Composition {...svgViewportLengthValues} />
			<Composition {...svgViewportMedia} />
			<Composition {...flexPositionedScaled} />
			<Composition {...displayNone} />
			<Composition {...scaleFixture} />
			<Composition {...scaledBaseline} />
			<Composition {...scaledWrappedCaption} />
			<Composition {...scalePrecomposeFixture} />
			<Composition {...scaledFade} />
			<Composition {...svgDisabledStyles} />
			<Composition {...svgDisabledStylesOpaque} />
			<Folder name="Opacity">
				<Composition {...opacitySimple} />
				<Composition {...opacityNested} />
				<Composition {...opacityZero} />
				<Composition {...rotatedCaption} />
				<Composition {...svgRootOpacity} />
				<Composition {...opacityReset} />
				<Composition {...opacityInherited} />
				<Composition {...canvasTint} />
				<Composition {...scaledOpacity} />
				<Composition {...opaqueLayerOverFadingLayer} />
				<Composition {...opaqueTargetText} />
				<Composition {...opaqueTargetGroup} />
			</Folder>
			<Composition {...threeDTransformOpacity} />
			<Folder name="BackdropColor">
				<Composition {...filteredBackdrop} />
				<Composition {...zoomedBackdrop} />
				<Composition {...borderedBackdrop} />
				<Composition {...shadowedBackdrop} />
				<Composition {...scaledBackdrop} />
				<Composition {...backdropCaption} />
				<Composition {...slidingBackdrop} />
				{colorBackdropCases.map((scene) => (
					<Composition
						key={scene.mode}
						{...backdropFilter({scene, enabled: true})}
					/>
				))}
			</Folder>
			<Folder name="BackdropBlur">
				<Composition {...canvasBackdrop} />
				{nativeBackdropCases.map(({composition}) => (
					<Composition key={composition.id} {...composition} />
				))}
			</Folder>
			<Composition {...backgroundColor} />
			<Composition {...backgroundBlendMode} />
			<Composition {...mixedLayers} />
			<Composition {...positiveLayers} />
			<Composition {...stylesheetVisibility} />
			<Composition {...visibilityCascade} />
			<Composition {...trailingVisibility} />
			<Composition {...variablePriority} />
			<Composition {...namespaceVisibility} />
			<Composition {...visibilityDependencies} />
			<Composition {...visibilitySnapshot} />
			<Composition {...nestedVisibility} />
			<Composition {...scopedChild} />
			<Composition {...opaqueStylesheet} />
			<Composition {...mediaSelector} />
			<Composition {...mediaVisibility} />
			<Composition {...scopedVisibility} />
			<Composition {...queriedVisibility} />
			<Composition {...liveVisibility} />
			<Composition {...winningVisibility} />
			<Composition {...viewportSelectors} />
			<Composition {...relativeViewport} />
			<Composition {...referencedShape} />
			<Composition {...instanceVisibility} />
			<Composition {...stackingContextSiblings} />
			<Composition {...autoLayers} />
			<Folder name="linear-gradient">
				<Composition {...maskImage} />
				<Composition {...maskImageTransformedVisibility} />
				<Composition {...maskImageCulledDescendants} />
				<Composition {...maskImageOverflowHidden} />
				<Composition {...mixBlendModeAllModes} />
				<Composition {...mixBlendModeGroups} />
				<Composition {...maskImageUrl} />
				<Composition {...maskImageUrlSizing} />
				<Composition {...rasterMaskTiles} />
				<Composition {...singleMaskTile} />
				<Composition {...unclippedRasterMask} />
				<Composition {...mixedLuminanceMask} />
				<Composition {...maskImageUrlMathSize} />
				<Composition {...maskImageUrlMathSizeLiteral} />
				<Composition {...maskMathExtendedOpaque} />
				<Composition {...maskMathExtendedTransparent} />
				<Composition {...maskMathExtendedMultipleOpaque} />
				<Composition {...maskMathExtendedMultipleTransparent} />
				<Composition {...maskMathExtendedLiteralOpaque} />
				<Composition {...maskMathExtendedLiteralTransparent} />
				<Composition {...maskMathExtendedLiteralMultipleOpaque} />
				<Composition {...maskMathExtendedLiteralMultipleTransparent} />

				<Composition {...maskImageLayers} />
				<Composition {...maskImageLayersTransparent} />
				<Composition {...maskImageLayersUrl} />
				<Composition {...maskImageLayersUrlTransparent} />
				<Composition {...maskImageLayersBlob} />
				<Composition {...maskImageLayersBlobTransparent} />
				<Composition {...maskImageLayersTokenUrl} />
				<Composition {...maskImageLayersTokenUrlTransparent} />
				<Composition {...maskImageSet} />
				{maskImageSets.map(({composition}) => (
					<Composition key={composition.id} {...composition} />
				))}
				{legacyMaskComposites.map(({composition}) => (
					<Composition key={composition.id} {...composition} />
				))}
				<Composition {...maskImageUrlPosition} />
				<Composition {...maskImageUrlCalcPosition} />
				<Composition {...backfaceVisibilityMask} />
				<Composition {...linearGradient} />
				<Composition {...gradientTransparentKeyword} />
				<Composition {...issue9736BackgroundPosition} />
			</Folder>
			<Composition {...outline} />
			<Composition {...outlineCases} />
			<Composition {...outlineCaptureBounds} />
			<Composition {...inlineScaleAfterOutline} />
			<Composition {...borderedShadow} />
			<Composition {...shadowCard} />
			<Composition {...boxShadow} />
			<Folder name="Filter">
				<Composition {...filter} />
				<Composition {...filteredGroup} />
				<Composition {...cssFilterGrid} />
				<Composition {...nestedBlur} />
				{filterColorSpaceModes.flatMap((mode) =>
					[false, true].map((literal) => {
						const composition = filterColorSpaceShadow(mode, literal);
						return <Composition key={composition.id} {...composition} />;
					}),
				)}

				<Composition {...svgFilterReference} />
				<Composition {...svgFilterExpandedReference} />
				<Composition {...svgFilterBoundingBoxReference} />
				<Composition {...svgFilterFractionalReference} />
				<Composition {...svgFilterOffsetReference} />
				<Composition {...svgShadowGraphs} />
				<Composition {...wideSvgShadow} />
				<Composition {...svgFilterReviewReference} />
				<Composition {...svgFilterContainingBlockReference} />
				<Composition {...filterContainingBlockReference} />
				<Composition {...filterImage} />
			</Folder>
			<Folder name="border">
				<Composition {...border} />
				<Composition {...borderRadius} />
				<Composition {...nativeRoundedClipping} />
				<Composition {...borderRadiusSimple} />
				<Composition {...borderRadiusElliptical} />
				<Composition {...borderRadiusDifferent} />
				<Composition {...borderRadiusPercentage} />
				<Composition {...borderRadiusNone} />
				<Composition {...borderRadiusClamped} />
				<Composition {...borderRadiusPill} />
				<Composition {...borderRadiusNested} />
				<Composition {...borderRadiusNestedOverflowHidden} />
				<Composition {...borderIndividualSides} />
			</Folder>
			<Folder name="Text">
				<Composition {...textFixture} />
				<Composition {...rtlPunctuation} />
				<Composition {...paragraphs} />
				<Composition {...blurredCaption} />
				<Composition {...cjkCaptions} />
				<Composition {...letterSpacing} />
				<Composition {...textTransform} />
				<Composition {...captionCases} />
				<Composition {...textDecoration} />
				<Composition {...textDecorationStyles} />
				<Composition {...textDecorationWavy} />
				<Composition {...underlineInk} />
				<Composition {...struckPrices} />
				<Composition {...fontStyle} />
				<Composition {...fontStretch} />
				<Composition {...fontVariantCaps} />
				<Composition {...lineHeight} />
				<Composition {...webkitTextFillColor} />
				<Composition {...webkitTextStroke} />
				<Composition {...gradientOrigin} />
				<Composition {...gradientTitleShadow} />
				<Composition {...rasterLayers} />
				<Composition {...backgroundClipText} />
				<Composition {...transformedGradient} />
				<Composition {...clippedCaption} />
				<Composition {...backgroundClipText3dTransform} />
				<Composition {...captionShadow} />
				<Composition {...transformedCaption} />
				<Composition {...textShadow} />
				<Composition {...textShadowScale} />
				<Composition {...verticalCaption} />
				<Composition {...whiteSpaceCollapsing} />
				<Composition {...whiteSpaceCollapsing2} />
				<Composition {...filterText} />
			</Folder>
			<Folder name="Projects">
				<Composition {...pitchShiftAudio} />
				<Composition {...speedRampAudio} />
				<Composition {...unwrapped} />
				<Composition {...orthographic} />
				<Composition {...withMargin} />
				<Composition {...withNegativeMargin} />
				<Composition {...issue10441TransformShorthands} />
				<Composition {...transformWithScale} />
				<Composition {...transformWithMultiComponentScale} />
				<Composition {...transformWithRotate} />
				<Composition {...transformWithAxisRotate} />
				<Composition {...transformWithTranslate} />
				<Composition {...transformWithAllShorthands} />
				<Composition {...inside3dTransform} />
				<Composition {...flexContainer} />
				<Composition {...anonymousItem} defaultProps={{split: true}} />
				<Composition {...deeplyNestedTransform} />
				<Composition {...ancestorSelector} />
				<Composition {...manyLayers} />
				<Composition {...threeDFlattening} />
				<Composition {...independentPlane} />
				<Composition {...largePreserve3DContext} />
				<Composition {...perspectiveHorizon} />
				<Composition {...wideFlatPlane} />
				<Composition {...flattenedOpacityGroups} />
				<Composition {...preserve3dAxisAligned} />
				<Composition {...depthEdges} />
				<Composition {...splitEdges} />
				<Composition {...preserve3dRotated} />
				<Composition {...translucentFaces} />
				<Composition {...diagonalCrossings} />
				<Composition {...fadingCrossings} />
				<Composition {...perspectiveCrossings} />
				<Composition {...flatFaceCrossings} />
				<Composition {...flatOrthographicCrossings} />
				<Composition {...fractionalCrossings} />
				<Composition {...filteredFractionalCrossings} />
				<Composition {...orthographicFaces} />
				{[...clippedWalls, ...parallelFloors, ...viewportZooms].map((scene) => (
					<Composition key={scene.id} {...scene} />
				))}
				<Composition {...issue7050Repro} />
				<Composition {...issue7050Minimal} />
				<Composition {...issue6211MaskWheel} />
				<Composition {...issue7199ScaleAndDropShadow} />
				<Composition {...issue9901RotatedDropShadow} />
				<Composition {...issue10676SvgGradientStroke} />
				<Composition {...issue12604Direct} />
				<Composition {...issue12604Precomposed} />
				<Composition {...issue12604DirectFractional} />
				<Composition {...issue12604PrecomposedFractional} />
				<Composition {...issue7243SvgJapaneseText} />
				<Composition {...issue7489Minimal} />
				<Composition {...pr11215SvgFontRepro} />
			</Folder>
			<Folder name="clip-path">
				<Composition {...clipPathShapes} />
				<Composition {...clipPathReferences} />
				<Composition {...mixedClipShapes} />
				<Composition {...clipPathBox} />
				<Composition {...clipPathPolygon} />
				<Composition {...clipPathPolygonFillRules} />
				<Composition {...clipPathPath} />
				<Composition {...clipPathCircle} />
				<Composition {...clipPathReference} />
				<Composition {...clipPathDescendantFilter} />
				<Composition {...clipPathDescendantFilterObjectBox} />
				<Composition {...clipPathReferenceReview} />
				<Composition {...clipPathReferenceReviewOpaque} />
				<Composition {...clipPathReferenceFilterOutsets} />
				<Composition {...clipPathShapeReference} />
				<Composition {...clipPathShapeReview} />
				<Composition {...clipPathShapeReviewOpaque} />
				<Composition {...clipPathRectangleUnion} />
				<Composition {...clipDescendantFilter} />
				<Composition {...clipPathRectangleDescendantFilter} />
				<Composition {...clipPathRectangleDescendantFilterObjectBox} />
				<Composition {...clipTransformedDescendantFilter} />
				<Composition {...clipDescendantBlur} />
				<Composition {...clipNestedDescendantFilter} />
				<Composition {...clipScaledFilter} />
				<Composition {...clipPathRectangleUnionOpaque} />
				<Composition {...clipPathRectangleUnionSvgTarget} />
				<Composition {...clipPathRectangleUnionFilterOutsets} />
				<Composition {...clipPathInset} />
				<Composition {...scaledInsetLabel} />
				<Composition {...scaledInsetBackground} />
				<Composition {...clipPathEllipse} />
			</Folder>
			<Folder name="Transitions">
				<Composition {...transitionWipe} />
				<Composition {...transitionClockWipe} />
				<Composition {...transitionIris} />
			</Folder>
			<Folder name="Issue8650">
				<Composition {...issue8650LottieControlChars} />
			</Folder>
			<Folder name="Text-decoration-lengths">
				<Composition {...underlineOffsets} />
				{textDecorationLengths
					.flatMap(({fixture, reference}) => [fixture, reference])
					.map((fixture) => (
						<Composition key={fixture.id} {...fixture} />
					))}
			</Folder>
			{missingFilterBackgroundEffects.flatMap((effect) =>
				[1, 2].map((scale) => (
					<Composition
						key={`${effect}-${scale}`}
						{...backgroundImageMissingFilter(effect, scale)}
					/>
				)),
			)}
			{svgReadbackMaskModes.map((mode) => {
				const composition = svgReadbackMask(mode);
				return <Composition key={composition.id} {...composition} />;
			})}
			{svgReadbackBoundsModes.map((mode) => {
				const fixture = svgReadbackBounds(mode);
				return <Composition key={fixture.id} {...fixture} />;
			})}
			<Composition {...queuedFrameCapturePreview} />
		</>
	);
};
