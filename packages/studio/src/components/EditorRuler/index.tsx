import {type Size} from '@remotion/player';
import React, {useMemo} from 'react';
import {
	getDividerColor,
	BACKGROUND,
	WHITE_ALPHA_15,
} from '../../helpers/colors';
import {getRulerPoints, getRulerScaleRange} from '../../helpers/editor-ruler';
import type {AssetMetadata} from '../../helpers/get-asset-metadata';
import type {Dimensions} from '../../helpers/is-current-selected-still';
import {useStudioCanvasDimensions} from '../../helpers/use-studio-canvas-dimensions';
import {
	MAXIMUM_PREDEFINED_RULER_SCALE_GAP,
	MINIMUM_RULER_MARKING_GAP_PX,
	PREDEFINED_RULER_SCALE_GAPS,
	RULER_WIDTH,
} from '../../state/editor-rulers';
import Ruler from './Ruler';

const originBlockStyles: React.CSSProperties = {
	position: 'absolute',
	top: 0,
	left: 0,
	boxShadow: `inset -1px -1px 0 ${getDividerColor(WHITE_ALPHA_15)}`,
	width: `${RULER_WIDTH}px`,
	height: `${RULER_WIDTH}px`,
	background: BACKGROUND,
};

export const EditorRulers: React.FC<{
	readonly canvasSize: Size;
	readonly contentDimensions: Dimensions | 'none' | null;
	readonly assetMetadata: AssetMetadata | null;
	readonly canCreateGuides: boolean;
}> = ({contentDimensions, canvasSize, assetMetadata, canCreateGuides}) => {
	const {scale, canvasPosition} = useStudioCanvasDimensions({
		canvasSize,
		contentDimensions,
		assetMetadata,
	});

	const rulerMarkingGaps = useMemo(() => {
		const minimumGap = MINIMUM_RULER_MARKING_GAP_PX;
		const predefinedGap = PREDEFINED_RULER_SCALE_GAPS.find(
			(gap) => gap * scale > minimumGap,
		);

		return predefinedGap || MAXIMUM_PREDEFINED_RULER_SCALE_GAP;
	}, [scale]);

	const horizontalRulerScaleRange = useMemo(
		() =>
			getRulerScaleRange({
				canvasLength: canvasPosition.width,
				scale,
				canvasSize,
			}),
		[canvasPosition.width, canvasSize, scale],
	);

	const verticalRulerScaleRange = useMemo(
		() =>
			getRulerScaleRange({
				canvasLength: canvasPosition.height,
				scale,
				canvasSize,
			}),
		[canvasPosition.height, canvasSize, scale],
	);

	const {
		points: horizontalRulerPoints,
		startMarking: horizontalRulerStartMarking,
	} = useMemo(
		() =>
			getRulerPoints({
				rulerScaleRange: horizontalRulerScaleRange,
				rulerMarkingGaps,
				scale,
			}),
		[horizontalRulerScaleRange, rulerMarkingGaps, scale],
	);

	const {points: verticalRulerPoints, startMarking: verticalRulerStartMarking} =
		useMemo(
			() =>
				getRulerPoints({
					rulerScaleRange: verticalRulerScaleRange,
					rulerMarkingGaps,
					scale,
				}),
			[verticalRulerScaleRange, rulerMarkingGaps, scale],
		);

	return (
		<>
			<Ruler
				canCreateGuides={canCreateGuides}
				orientation="horizontal"
				scale={scale}
				points={horizontalRulerPoints}
				startMarking={horizontalRulerStartMarking}
				markingGaps={rulerMarkingGaps}
				canvasPosition={canvasPosition}
				size={canvasSize}
			/>
			<Ruler
				canCreateGuides={canCreateGuides}
				orientation="vertical"
				scale={scale}
				points={verticalRulerPoints}
				startMarking={verticalRulerStartMarking}
				markingGaps={rulerMarkingGaps}
				canvasPosition={canvasPosition}
				size={canvasSize}
			/>
			<div style={originBlockStyles} />
		</>
	);
};
