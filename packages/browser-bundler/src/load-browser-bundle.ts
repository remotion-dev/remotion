import * as React from 'react';
import * as Remotion from 'remotion';
import {createBrowserModuleScope} from './browser-module-scope';
import type {BrowserBundle} from './types.js';

/**
 * Executes a browser bundle and returns its registerRoot() component.
 * Only execute code you trust: this uses Function(), not a sandbox, and the
 * bundle has access to the page. React and Remotion are shared with the host.
 */
export const loadBrowserBundle = ({
	bundle,
}: {
	bundle: BrowserBundle;
}): React.FC => {
	if (bundle.fastRefresh) {
		throw new Error(
			'Use createBrowserBundleRuntime() to load a Fast Refresh bundle.',
		);
	}

	// One-shot loads can share a document without registering a root on the host.
	let root: React.FC | null = null;
	const registerRoot = (component: React.FC) => {
		if (
			!component ||
			React.isValidElement(component) ||
			(typeof component !== 'function' &&
				(typeof component !== 'object' || !('$$typeof' in component)))
		) {
			throw new Error('registerRoot() must receive a React component.');
		}

		if (root !== null) {
			throw new Error('registerRoot() was called more than once.');
		}

		root = component;
	};

	const scope = createBrowserModuleScope({
		additionalModules: new Map([['remotion', {...Remotion, registerRoot}]]),
		addSourceLocations: false,
	});
	scope.evaluate(bundle.code);
	if (root === null) {
		throw new Error(
			'The browser bundle did not call registerRoot(). Use a normal Remotion project entry point.',
		);
	}

	return root;
};
