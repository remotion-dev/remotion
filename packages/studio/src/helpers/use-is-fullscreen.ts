import {useEffect, useState} from 'react';

const getFullscreenElement = () => {
	return (
		document.fullscreenElement ??
		(document as Document & {webkitFullscreenElement?: Element | null})
			.webkitFullscreenElement ??
		null
	);
};

export const useFullscreenElement = () => {
	const [fullscreenElement, setFullscreenElement] =
		useState(getFullscreenElement);

	useEffect(() => {
		const onFullscreenChange = () => {
			setFullscreenElement(getFullscreenElement());
		};

		document.addEventListener('fullscreenchange', onFullscreenChange);
		document.addEventListener('webkitfullscreenchange', onFullscreenChange);
		return () => {
			document.removeEventListener('fullscreenchange', onFullscreenChange);
			document.removeEventListener(
				'webkitfullscreenchange',
				onFullscreenChange,
			);
		};
	}, []);

	return fullscreenElement;
};

export const useIsFullscreen = () => Boolean(useFullscreenElement());
