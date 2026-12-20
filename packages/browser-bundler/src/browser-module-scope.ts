import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JSXDevRuntime from 'react/jsx-dev-runtime';
import * as JSXRuntime from 'react/jsx-runtime';
import * as Remotion from 'remotion';
import * as RemotionNoReact from 'remotion/no-react';
import * as RemotionVersion from 'remotion/version';
import {addSourceLocationsToJsxModules} from './source-location-jsx';

export const createBrowserModuleScope = ({
	additionalModules,
	addSourceLocations,
}: {
	additionalModules: ReadonlyMap<string, unknown> | null;
	addSourceLocations: boolean;
}) => {
	const jsxModules = addSourceLocations
		? addSourceLocationsToJsxModules({
				react: React,
				jsxRuntime: JSXRuntime,
				jsxDevRuntime: JSXDevRuntime,
			})
		: {react: React, jsxRuntime: JSXRuntime, jsxDevRuntime: JSXDevRuntime};

	const sharedModules = new Map<string, unknown>([
		['react', jsxModules.react],
		['react-dom', ReactDOM],
		['react-dom/client', ReactDOMClient],
		['react/jsx-runtime', jsxModules.jsxRuntime],
		['react/jsx-dev-runtime', jsxModules.jsxDevRuntime],
		['remotion', Remotion],
		['remotion/no-react', RemotionNoReact],
		['remotion/version', RemotionVersion],
		...(additionalModules ?? []),
	]);

	const resolveModule = (id: string) => {
		if (!sharedModules.has(id)) {
			throw new Error(
				`The browser bundle requested an unavailable shared module: "${id}".`,
			);
		}

		return sharedModules.get(id);
	};

	return {
		resolveModule,
		evaluate: (code: string) => {
			try {
				// eslint-disable-next-line no-new-func
				const evaluate = new Function(
					'require',
					`${code}\n//# sourceURL=remotion-browser-bundle.js`,
				);
				evaluate(resolveModule);
			} catch (error) {
				throw new Error(
					`Could not evaluate the browser bundle: ${
						error instanceof Error ? error.message : String(error)
					}`,
					{cause: error},
				);
			}
		},
	};
};
