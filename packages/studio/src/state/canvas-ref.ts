import {createContext, createRef} from 'react';

export const createCanvasRefs = () => ({
	canvasRef: createRef<HTMLDivElement>(),
	drawRef: createRef<HTMLDivElement>(),
});
export const CanvasRefsContext = createContext(createCanvasRefs());
export const drawRef = createRef<HTMLDivElement>();

export const RefreshCanvasSizeContext = createContext<(() => void) | null>(
	null,
);
