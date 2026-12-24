export type {
	CanvasOutline as SelectedOutline,
	CanvasOutlinePoint as OutlinePoint,
} from '@remotion/sdk';

export const clamp = (value: number, min: number, max: number): number => {
	return Math.min(max, Math.max(min, value));
};
