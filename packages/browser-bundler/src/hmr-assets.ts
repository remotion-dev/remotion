export type BrowserHmrAsset = {
	name: string;
	content: string;
};

export type BrowserHmrBridge = {
	getManifest: (name: string) => Promise<object | undefined>;
	resolveScriptUrl: (name: string) => string;
};

const getAssetName = (nameOrUrl: string) => {
	const url = new URL(nameOrUrl, 'https://remotion.invalid');
	return url.pathname.split('/').at(-1) ?? '';
};

export const createBrowserHmrAssetManager = ({
	createObjectUrl,
	revokeObjectUrl,
}: {
	createObjectUrl: (blob: Blob) => string;
	revokeObjectUrl: (url: string) => void;
}) => {
	type Asset = {content: string; objectUrl: string | null};
	const assets = new Map<string, Asset>();
	// Rspack can still be downloading an update when the next one arrives. The
	// assets that the next update replaces stay until the update after it.
	let replacedAssets = new Map<string, Asset>();
	const revokeAssets = (toRevoke: Map<string, Asset>) => {
		for (const asset of toRevoke.values()) {
			if (asset.objectUrl) {
				revokeObjectUrl(asset.objectUrl);
			}
		}
	};

	const updateAssets = (newAssets: BrowserHmrAsset[]) => {
		revokeAssets(replacedAssets);
		replacedAssets = new Map(assets);
		assets.clear();
		for (const asset of newAssets) {
			assets.set(getAssetName(asset.name), {
				content: asset.content,
				objectUrl: null,
			});
		}
	};

	const getAsset = (name: string) =>
		assets.get(name) ?? replacedAssets.get(name);

	const bridge: BrowserHmrBridge = {
		// Rspack applies an update in the microtasks after its script ran, but
		// stops waiting for update scripts only at its load event, after them.
		// Like a fetch, answer in a later task, so that the script of the next
		// update is not requested before then.
		getManifest: (name) => {
			const asset = getAsset(getAssetName(name));
			return new Promise((resolve) => {
				setTimeout(() => {
					resolve(asset ? (JSON.parse(asset.content) as object) : undefined);
				});
			});
		},
		resolveScriptUrl: (name) => {
			const assetName = getAssetName(name);
			const asset = getAsset(assetName);
			if (!asset) {
				throw new Error(`Missing browser HMR asset: ${assetName}`);
			}

			asset.objectUrl ??= createObjectUrl(
				new Blob([asset.content], {type: 'text/javascript'}),
			);
			return asset.objectUrl;
		},
	};

	return {
		bridge,
		dispose: () => {
			revokeAssets(replacedAssets);
			revokeAssets(assets);
			replacedAssets.clear();
			assets.clear();
		},
		updateAssets,
	};
};
