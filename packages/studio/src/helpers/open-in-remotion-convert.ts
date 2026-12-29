import {staticFile} from 'remotion';

type ConvertSource = {relativePath: string} | {src: string};

export const getRemotionConvertUrl = (
	source: ConvertSource & {studioOrigin: string},
) => {
	const convertUrl = new URL('https://www.remotion.dev/convert');
	const src = 'src' in source ? source.src : staticFile(source.relativePath);
	convertUrl.searchParams.set('url', new URL(src, source.studioOrigin).href);
	return convertUrl.toString();
};

export const openInRemotionConvert = (source: ConvertSource) => {
	window.open(
		getRemotionConvertUrl({
			...source,
			studioOrigin: window.location.origin,
		}),
		'_blank',
		'noopener,noreferrer',
	);
};
