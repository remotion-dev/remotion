import {createContext} from 'react';

export type MotionBlurFrame = {
	canvas: HTMLCanvasElement;
	metadata: {localFrame: number; mediaTime: number};
};

export type MotionBlurFrameCallback = (
	frame: CanvasImageSource,
	metadata: MotionBlurFrame['metadata'],
) => void;

type MotionBlurCanvasRegistration = {
	isPrimarySample: boolean;
	setPrimary: (primary: boolean) => void;
	setHasFrameCallbacks: (hasFrameCallbacks: boolean) => void;
	onVideoFrame: MotionBlurFrameCallback | null;
	draw: (canvas: HTMLCanvasElement | null) => void;
};

type MotionBlurCanvas = {
	registrations: Map<string, MotionBlurCanvasRegistration>;
	primary: MotionBlurCanvasRegistration | null;
	canvas: HTMLCanvasElement | null;
	frame: MotionBlurFrame | null;
};

export type MotionBlurRegistry = {
	canvases: Map<string, MotionBlurCanvas[]>;
	nestedScopes: Map<
		string,
		Array<{registrations: Set<string>; registry: MotionBlurRegistry}>
	>;
};

export const MotionBlurContext = createContext<{
	sampleIndex: string;
	isPrimarySample: boolean;
	registry: MotionBlurRegistry;
} | null>(null);
