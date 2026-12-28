import React, {createContext, useState} from 'react';
import type {CanvasContent} from 'remotion';
import type {AssetMetadata} from '../helpers/get-asset-metadata';

export type RenderOutputContent = Extract<
	CanvasContent,
	{type: 'output' | 'output-blob'}
>;

type RenderOutputMetadata = {
	readonly content: RenderOutputContent;
	readonly metadata: Extract<AssetMetadata, {type: 'found'}>;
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
