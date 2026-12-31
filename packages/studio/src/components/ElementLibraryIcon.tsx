import React, {useCallback, useState} from 'react';
import {useElementLibraryImages} from '../helpers/element-library-images';
import {BrowseElementsIcon} from '../icons/browse-elements';

export const ElementLibraryIcon: React.FC<{
	readonly url: string;
	readonly color: string;
	readonly size: number;
}> = ({url, color, size}) => {
	const images = useElementLibraryImages(url);
	return (
		<LibraryFavicon
			key={url}
			candidates={images?.favicons ?? []}
			color={color}
			size={size}
		/>
	);
};

export const LibraryFavicon: React.FC<{
	readonly candidates: readonly string[];
	readonly color: string;
	readonly size: number;
}> = ({candidates, color, size}) => {
	const [failedUrls, setFailedUrls] = useState<string[]>([]);
	const faviconUrl =
		candidates.find((candidate) => !failedUrls.includes(candidate)) ?? null;
	const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
	const loaded = faviconUrl !== null && loadedUrl === faviconUrl;
	const onLoad = useCallback(() => {
		setLoadedUrl(faviconUrl);
	}, [faviconUrl]);
	const onError = useCallback(() => {
		if (faviconUrl !== null)
			setFailedUrls((current) => [...current, faviconUrl]);
	}, [faviconUrl]);

	return (
		<span
			aria-hidden
			style={{
				display: 'inline-flex',
				flexShrink: 0,
				height: size,
				position: 'relative',
				width: size,
			}}
		>
			{faviconUrl === null ? null : (
				<img
					key={faviconUrl}
					alt=""
					draggable={false}
					referrerPolicy="no-referrer"
					src={faviconUrl}
					onLoad={onLoad}
					onError={onError}
					style={{
						height: '100%',
						objectFit: 'contain',
						visibility: loaded ? 'visible' : 'hidden',
						width: '100%',
					}}
				/>
			)}
			{loaded ? null : (
				<BrowseElementsIcon
					color={color}
					style={{position: 'absolute', inset: 0, height: size, width: size}}
				/>
			)}
		</span>
	);
};
