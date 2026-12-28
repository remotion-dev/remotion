import React, {useLayoutEffect, useState} from 'react';
import {Internals} from 'remotion';

export const PlayerStyle: React.FC<{readonly children: string}> = ({
	children,
}) => {
	const [inject] = useState(Internals.CSSUtils.getRemotionStyleInjector);

	useLayoutEffect(() => inject?.(children), [children, inject]);

	return inject ? null : <style type="text/css">{children}</style>;
};
