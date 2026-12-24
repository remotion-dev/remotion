import type {InsertableCompositionElementPosition} from '@remotion/studio-shared';

type Dimensions = {
	width: number;
	height: number;
};

export type InsertElementDropPosition = {
	readonly centerX: number;
	readonly centerY: number;
};

export const getFromForDrop = ({
	durationInFrames,
	from,
	preferCompositionStart,
}: {
	durationInFrames: number | null | undefined;
	from: number | null;
	preferCompositionStart: boolean | null;
}): number | null => {
	if (preferCompositionStart !== true) {
		return from;
	}

	if (
		durationInFrames !== null &&
		durationInFrames !== undefined &&
		from !== null &&
		from >= durationInFrames
	) {
		return from;
	}

	return null;
};

export const getCenteredPosition = ({
	dimensions,
	dropPosition,
}: {
	dimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
}): InsertableCompositionElementPosition | null => {
	if (dropPosition === null) {
		return null;
	}

	if (dimensions === null) {
		return {
			x: dropPosition.centerX,
			y: dropPosition.centerY,
		};
	}

	return {
		x: dropPosition.centerX - dimensions.width / 2,
		y: dropPosition.centerY - dimensions.height / 2,
	};
};

export const getCompositionPositionForDrop = ({
	compositionDimensions,
	dropPosition,
}: {
	compositionDimensions: Dimensions;
	dropPosition: InsertElementDropPosition | null;
}): InsertableCompositionElementPosition | null => {
	return getCenteredPosition({
		dimensions: compositionDimensions,
		dropPosition,
	});
};

export const getAssetPositionForDrop = ({
	assetDimensions,
	destinationDimensions,
	dropPosition,
}: {
	assetDimensions: Dimensions | null;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
}): InsertableCompositionElementPosition | null => {
	if (
		assetDimensions !== null &&
		destinationDimensions !== null &&
		assetDimensions.width === destinationDimensions.width &&
		assetDimensions.height === destinationDimensions.height
	) {
		return null;
	}

	return getCenteredPosition({dimensions: assetDimensions, dropPosition});
};

export const getDurationInFrames = ({
	durationInSeconds,
	fps,
}: {
	durationInSeconds: number | null;
	fps: number;
}): number | null => {
	if (
		durationInSeconds === null ||
		!Number.isFinite(durationInSeconds) ||
		durationInSeconds <= 0
	) {
		return null;
	}

	const durationInFrames = Math.round(durationInSeconds * fps * 100) / 100;
	return durationInFrames > 0 ? durationInFrames : null;
};
