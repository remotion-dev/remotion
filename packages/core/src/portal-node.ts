import {createContext, useContext} from 'react';
import {createRegistryStore} from './registry-store.js';

export const createCompositionPortal = () => {
	let node: HTMLElement | null = null;
	const scale = createRegistryStore(1);

	return {
		scale,
		getNode: () => {
			if (!node) {
				if (typeof document === 'undefined') {
					throw new Error(
						'Tried to call an API that only works in the browser from outside the browser',
					);
				}

				node = document.createElement('div');
				Object.assign(node.style, {
					position: 'absolute',
					inset: '0px',
					width: '100%',
					height: '100%',
					display: 'flex',
					flexDirection: 'column',
				});
			}

			return node;
		},
	};
};

const defaultPortal = createCompositionPortal();

export const CompositionPortalContext = createContext(defaultPortal);
export const useCompositionPortal = () => useContext(CompositionPortalContext);

export const portalNode = () => {
	const node = defaultPortal.getNode();
	if (!node.parentNode) {
		const containerNode = document.createElement('div');
		containerNode.style.position = 'fixed';
		containerNode.style.top = '-999999px';
		containerNode.appendChild(node);
		document.body.appendChild(containerNode);
	}

	return node;
};
