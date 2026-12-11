// In React 18, you should use createRoot() from "react-dom/client".
// In React 18, you should use render from "react-dom".

// We support both, but Webpack chooses both of them and normalizes them to "react-dom/client",
// hence why we import the right thing all the time but need to differentiate here

import type {ReactElement} from 'react';
import ReactDOM from 'react-dom/client';
import {drawRef} from '../../state/canvas-ref';
import {Overlay} from './Overlay';

let renderOverlay: ((element: ReactElement) => void) | null = null;

export const setErrorOverlayCanvas = (canvas: HTMLDivElement | null) => {
	renderOverlay?.(<Overlay canvas={canvas} />);
};

export const mountRemotionOverlay = () => {
	const container = document.getElementById(
		'remotion-error-overlay',
	) as HTMLDivElement;
	if (ReactDOM.createRoot) {
		const root = ReactDOM.createRoot(container);
		renderOverlay = (element) => root.render(element);
	} else {
		const legacy = ReactDOM as unknown as {
			render: (element: ReactElement, target: HTMLElement) => void;
		};
		renderOverlay = (element) => legacy.render(element, container);
	}

	setErrorOverlayCanvas(drawRef.current);
};
