import React, {useLayoutEffect, useState} from 'react';
import {Internals} from 'remotion';

export const PlayerStyle: React.FC<{readonly children: string}> = ({
	children,
}) => {
	const [hasStylesheet] = useState(Internals.CSSUtils.hasRemotionStyles);
	const logLevel = Internals.useLogLevel();

	useLayoutEffect(() => {
		if (hasStylesheet) {
			return Internals.CSSUtils.injectPreviewCSS(children, logLevel);
		}
	}, [children, hasStylesheet, logLevel]);

	return hasStylesheet ? null : <style type="text/css">{children}</style>;
};
