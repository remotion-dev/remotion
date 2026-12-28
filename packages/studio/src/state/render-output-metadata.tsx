import React, {createContext, useState} from 'react';
import type {AssetMetadata} from '../helpers/get-asset-metadata';
import type {RenderOutputPlaybackContent} from '../helpers/render-output-playback';

type RenderOutputMetadata = {
	readonly content: RenderOutputPlaybackContent;
	readonly metadata: Extract<AssetMetadata, {type: 'found'}>;
	readonly blobUrl: string | null;
};

export const RenderOutputMetadataContext =
	createContext<RenderOutputMetadata | null>(null);
export const SetRenderOutputMetadataContext = createContext<
	(value: RenderOutputMetadata | null) => void
>(() => undefined);

export const RenderOutputMetadataProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [metadata, setMetadata] = useState<RenderOutputMetadata | null>(null);
	return (
		<SetRenderOutputMetadataContext.Provider value={setMetadata}>
			<RenderOutputMetadataContext.Provider value={metadata}>
				{children}
			</RenderOutputMetadataContext.Provider>
		</SetRenderOutputMetadataContext.Provider>
	);
};
