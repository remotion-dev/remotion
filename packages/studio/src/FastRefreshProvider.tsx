import {REACT_REFRESH_FINISHED_EVENT} from '@remotion/studio-shared';
import React, {useEffect, useState} from 'react';
import {flushSync} from 'react-dom';
import {FastRefreshContext} from './fast-refresh-context';

export const FastRefreshProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [fastRefreshes, setFastRefreshes] = useState(0);

	useEffect(() => {
		const onReactRefreshFinished = () => {
			// Commit consumers and their layout effects before the browser paints
			// the refreshed composition with stale node-path statuses.
			flushSync(() => {
				setFastRefreshes((i) => i + 1);
			});
		};

		window.addEventListener(
			REACT_REFRESH_FINISHED_EVENT,
			onReactRefreshFinished,
		);
		return () => {
			window.removeEventListener(
				REACT_REFRESH_FINISHED_EVENT,
				onReactRefreshFinished,
			);
		};
	}, []);

	return (
		<FastRefreshContext.Provider value={fastRefreshes}>
			{children}
		</FastRefreshContext.Provider>
	);
};
