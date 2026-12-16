export const canvasOutlineDragThresholdPx = 4;

export const applyCanvasOutlineDragAxisLock = ({
	deltaX,
	deltaY,
	axisLocked,
}: {
	readonly deltaX: number;
	readonly deltaY: number;
	readonly axisLocked: boolean;
}) => {
	if (!axisLocked) {
		return {deltaX, deltaY};
	}

	if (Math.abs(deltaX) >= Math.abs(deltaY)) {
		return {deltaX, deltaY: 0};
	}

	return {deltaX: 0, deltaY};
};

export const isCanvasOutlineDragPastThreshold = ({
	deltaX,
	deltaY,
}: {
	readonly deltaX: number;
	readonly deltaY: number;
}) => {
	return Math.hypot(deltaX, deltaY) >= canvasOutlineDragThresholdPx;
};
