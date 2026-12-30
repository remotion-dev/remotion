import type {CanvasContent} from 'remotion';

const blobTabIds = new WeakMap<() => Promise<Blob>, number>();
let nextBlobTabId = 0;

export const getTabKey = (content: CanvasContent): string => {
	switch (content.type) {
		case 'element-library':
			return `element-library:${content.libraryUrl}`;
		case 'elements':
		case 'settings':
		case 'new':
			return content.type;
		case 'composition':
			return `composition:${content.compositionId}`;
		case 'asset':
			return `asset:${content.asset}`;
		case 'output':
			return `output:${content.path}`;
		case 'output-blob': {
			let id = blobTabIds.get(content.getBlob);
			if (id === undefined) {
				id = nextBlobTabId++;
				blobTabIds.set(content.getBlob, id);
			}

			return `output-blob:${id}:${content.displayName}`;
		}

		default:
			throw new Error('Unknown canvas content type');
	}
};
