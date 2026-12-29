import {useEffect, useLayoutEffect} from 'react';
import type {LogLevel} from 'remotion';
import {Internals} from 'remotion';
import {playerCssClassname} from './player-css-classname.js';
import {IS_NODE} from './utils/is-node.js';

const useIsomorphicLayoutEffect = IS_NODE ? useEffect : useLayoutEffect;

export const usePlayerStyles = (
	overrideInternalClassName: string | null,
	logLevel: LogLevel,
) => {
	useIsomorphicLayoutEffect(() => {
		const internalClassName =
			overrideInternalClassName === null
				? playerCssClassname()
				: CSS.escape(overrideInternalClassName);
		return Internals.CSSUtils.injectPreviewCSS(
			Internals.CSSUtils.makeDefaultPreviewCSS(`.${internalClassName}`, '#fff'),
			logLevel,
		);
	}, [overrideInternalClassName, logLevel]);
};
