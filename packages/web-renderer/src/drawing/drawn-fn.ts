export type DrawFn = ({
	computedStyle,
	contextToDraw,
	dimensions,
}: {
	dimensions: DOMRect;
	snapLayoutBox: ((rect: DOMRect) => DOMRect) | null;
	backdrop: {dx: number; dy: number; left: number; top: number} | null;
	computedStyle: CSSStyleDeclaration;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}) => Promise<void> | void;
