import {createContext} from 'react';
import type {OnVideoFrame} from './video/props.js';

type MotionBlurCanvasRegistration = {
	isPrimarySample: boolean;
	setPrimary: (primary: boolean) => void;
	setHasFrameCallbacks: (hasFrameCallbacks: boolean) => void;
	onVideoFrame: OnVideoFrame | null;
	draw: (canvas: HTMLCanvasElement | null) => void;
};

type MotionBlurCanvas = {
	registrations: Map<string, MotionBlurCanvasRegistration>;
	primary: MotionBlurCanvasRegistration | null;
	canvas: HTMLCanvasElement | null;
	frameArgs: Parameters<OnVideoFrame> | null;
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
