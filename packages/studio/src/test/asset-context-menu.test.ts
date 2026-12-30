import {expect, test} from 'bun:test';
import {render} from '@testing-library/react';
import {createElement} from 'react';
import {
	AssetFolderTree,
	getAssetActionAvailability,
	getAssetContextMenuItems,
	getAssetFolderContextMenuItems,
} from '../components/AssetSelectorItem';

const noop = () => undefined;

const getItem = (
	items: ReturnType<typeof getAssetContextMenuItems>,
	id: string,
) => {
	const item = items.find((candidate) => candidate.id === id);
	if (!item || item.type !== 'item') {
		throw new Error(`Could not find menu item ${id}`);
	}

	return item;
};

test('keeps copy and open-in-new-window asset actions enabled in read-only Studio', () => {
	const availability = getAssetActionAvailability({
		browserStudioCanMutateAssets: null,
		readOnlyStudio: true,
		connectionStatus: 'init',
		publicFolderExists: '/project/public',
	});
	const items = getAssetContextMenuItems({
		relativePath: 'nested/video.mp4',
		assetType: null,
		fileManagerName: 'Finder',
		copyFileName: noop,
		copyStaticFilePath: noop,
		copyAbsolutePath: noop,
		openAssetInConvert: noop,
		openAssetInExplorer: noop,
		renameAsset: noop,
		deleteAsset: noop,
		fileExplorerAvailable: true,
		...availability,
	});

	expect(getItem(items, 'open-in-new-window').disabled).not.toBe(true);
	expect(getItem(items, 'open-asset-in-convert').disabled).not.toBe(true);
	expect(getItem(items, 'copy-asset-file-name').disabled).not.toBe(true);
	expect(getItem(items, 'copy-asset-static-file-path').disabled).not.toBe(true);
	expect(getItem(items, 'copy-asset-absolute-path').disabled).not.toBe(true);
	expect(getItem(items, 'open-asset-in-explorer').disabled).toBe(true);
	expect(getItem(items, 'rename-asset').disabled).toBe(true);
	expect(getItem(items, 'delete-asset').disabled).toBe(true);
});

test('hides file-manager asset actions in remotion.new', () => {
	const items = getAssetContextMenuItems({
		relativePath: 'nested/video.mp4',
		assetType: null,
		fileManagerName: 'Finder',
		copyFileName: noop,
		copyStaticFilePath: noop,
		copyAbsolutePath: null,
		openAssetInConvert: noop,
		openAssetInExplorer: noop,
		renameAsset: noop,
		deleteAsset: noop,
		fileExplorerAvailable: false,
		fileExplorerDisabled: true,
		mutationsDisabled: false,
	});

	expect(items.find((item) => item.id === 'open-asset-in-explorer')).toBe(
		undefined,
	);
	expect(items.find((item) => item.id === 'copy-asset-absolute-path')).toBe(
		undefined,
	);
});

test('offers supported asset folder actions in remotion.new', () => {
	const items = getAssetFolderContextMenuItems({
		folderPath: 'nested/assets',
		fileManagerName: 'Finder',
		copyFolderPath: noop,
		copyAbsolutePath: null,
		openFolderInExplorer: noop,
		uploadAssets: noop,
		fileExplorerAvailable: false,
		fileExplorerDisabled: true,
		mutationsDisabled: false,
	});

	expect(getItem(items, 'copy-asset-folder-path').disabled).not.toBe(true);
	expect(getItem(items, 'upload-assets-to-folder').disabled).not.toBe(true);
	expect(
		items.find((item) => item.id === 'open-asset-folder-in-explorer'),
	).toBeUndefined();
	expect(
		items.find((item) => item.id === 'copy-asset-folder-absolute-path'),
	).toBeUndefined();
});

test('keeps non-mutating asset folder actions in read-only Studio', () => {
	const items = getAssetFolderContextMenuItems({
		folderPath: 'nested/assets',
		fileManagerName: 'Finder',
		copyFolderPath: noop,
		copyAbsolutePath: noop,
		openFolderInExplorer: noop,
		uploadAssets: noop,
		fileExplorerAvailable: true,
		fileExplorerDisabled: true,
		mutationsDisabled: true,
	});

	expect(getItem(items, 'copy-asset-folder-path').disabled).not.toBe(true);
	expect(getItem(items, 'copy-asset-folder-absolute-path').disabled).not.toBe(
		true,
	);
	expect(getItem(items, 'open-asset-folder-in-explorer').disabled).toBe(true);
	expect(getItem(items, 'upload-assets-to-folder').disabled).toBe(true);
});

test('only offers Remotion Convert for audio and video assets', () => {
	const getItems = (relativePath: string) =>
		getAssetContextMenuItems({
			relativePath,
			assetType: null,
			fileManagerName: 'Finder',
			copyFileName: noop,
			copyStaticFilePath: noop,
			copyAbsolutePath: noop,
			openAssetInConvert: noop,
			openAssetInExplorer: noop,
			renameAsset: noop,
			deleteAsset: noop,
			fileExplorerAvailable: true,
			fileExplorerDisabled: false,
			mutationsDisabled: false,
		});

	expect(getItem(getItems('video.mp4'), 'open-asset-in-convert')).toBeDefined();
	expect(getItem(getItems('audio.wav'), 'open-asset-in-convert')).toBeDefined();
	expect(
		getItems('image.png').find((item) => item.id === 'open-asset-in-convert'),
	).toBeUndefined();
});

test('only offers file-manager actions when a local public folder is available', () => {
	const availability = getAssetActionAvailability({
		browserStudioCanMutateAssets: null,
		readOnlyStudio: true,
		connectionStatus: 'init',
		publicFolderExists: null,
	});

	expect(availability.fileExplorerDisabled).toBe(true);
});

test('disables asset mutations while an editable Studio is disconnected', () => {
	const availability = getAssetActionAvailability({
		browserStudioCanMutateAssets: null,
		readOnlyStudio: false,
		connectionStatus: 'disconnected',
		publicFolderExists: '/project/public',
	});

	expect(availability).toEqual({
		fileExplorerDisabled: true,
		mutationsDisabled: true,
	});
});

test('enables supported remotion.new asset mutations', () => {
	const availability = getAssetActionAvailability({
		browserStudioCanMutateAssets: true,
		readOnlyStudio: true,
		connectionStatus: 'connected',
		publicFolderExists: '/public',
	});

	expect(availability).toEqual({
		fileExplorerDisabled: true,
		mutationsDisabled: false,
	});
});

test('disables file-manager actions in editable remotion.new', () => {
	const availability = getAssetActionAvailability({
		browserStudioCanMutateAssets: true,
		readOnlyStudio: false,
		connectionStatus: 'connected',
		publicFolderExists: '/public',
	});

	expect(availability).toEqual({
		fileExplorerDisabled: true,
		mutationsDisabled: false,
	});
});

test('disables drag insertion in read-only Studio', () => {
	for (const readOnlyStudio of [true, false]) {
		const {getByRole, unmount} = render(
			createElement(AssetFolderTree, {
				item: {
					files: [
						{name: 'x.ts', src: '/x.ts', sizeInBytes: 1, lastModified: 0},
					],
					folders: [],
				},
				name: null,
				parentFolder: null,
				level: 0,
				tabIndex: 0,
				toggleFolder: noop,
				dropLocation: null,
				setDropLocation: noop,
				readOnlyStudio,
				uploadAssets: noop,
			}),
		);
		const row = getByRole('group', {name: 'x.ts'});
		expect(row.getAttribute('draggable')).toBe(String(!readOnlyStudio));
		unmount();
	}
});
