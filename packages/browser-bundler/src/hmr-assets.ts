export type BrowserHmrAsset = {
	name: string;
	content: string;
};

export type BrowserHmrBridge = {
	getManifest: (name: string) => Promise<object | undefined>;
	resolveScriptUrl: (name: string, script: HTMLScriptElement) => string;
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
	let generation = 0;
	const pendingLoads = new Set<() => void>();
	const waitForScript = (script: HTMLScriptElement) =>
		new Promise<void>((resolve) => {
			const done = () => {
				pendingLoads.delete(done);
				script.removeEventListener('load', done);
				script.removeEventListener('error', done);
				resolve();
			};

			pendingLoads.add(done);
			script.addEventListener('load', done);
			script.addEventListener('error', done);
		});
	const assets = new Map<
		string,
		{
			content: string;
			objectUrl: string | null;
			generation: number;
			script: HTMLScriptElement | null;
		}
	>();

	const updateAssets = (newAssets: BrowserHmrAsset[]) => {
		generation++;
		// A resolved script that is no longer connected can be retired on
		// the same schedule as the previous build. Keep queued scripts alive.
		for (const [key, asset] of assets) {
			if (
				asset.generation + 1 >= generation ||
				!asset.script ||
				asset.script.isConnected
			)
				continue;
			if (asset.objectUrl) revokeObjectUrl(asset.objectUrl);
			assets.delete(key);
		}

		for (const asset of newAssets) {
			const name = getAssetName(asset.name);
			const previous = assets.get(name);
			if (previous?.objectUrl) {
				revokeObjectUrl(previous.objectUrl);
			}

			assets.set(name, {
				content: asset.content,
				objectUrl: null,
				script: null,
				generation,
			});
		}
	};

	const bridge: BrowserHmrBridge = {
		getManifest: async (name) => {
			const asset = assets.get(getAssetName(name));
			if (!asset) {
				return undefined;
			}

			// Rspack can request the next update from the current script before
			// its load handler clears the previous chunk callbacks. Wait for those
			// handlers before starting another update of the same chunks.
			const loading: Promise<void>[] = [];
			for (const previous of assets.values()) {
				if (previous.generation >= asset.generation) continue;
				const {script} = previous;
				if (script?.isConnected) loading.push(waitForScript(script));
			}

			// Answer on a later task even when the previous script is already
			// detached. Its load handler runs after the current microtasks.
			await Promise.all([
				...loading,
				new Promise<void>((resolve) => {
					setTimeout(resolve);
				}),
			]);
			if (assets.get(getAssetName(name)) !== asset) return undefined;

			// New builds can arrive while earlier updates are still queued.
			// Only retire builds the runtime has already consumed.
			for (const [key, previous] of assets) {
				if (previous.generation >= asset.generation) continue;
				if (previous.objectUrl) revokeObjectUrl(previous.objectUrl);
				assets.delete(key);
			}

			return JSON.parse(asset.content) as object;
		},
		resolveScriptUrl: (name, script) => {
			const assetName = getAssetName(name);
			const asset = assets.get(assetName);
			if (!asset) {
				throw new Error(`Missing browser HMR asset: ${assetName}`);
			}

			asset.script = script;
			asset.objectUrl ??= createObjectUrl(
				new Blob([asset.content], {type: 'text/javascript'}),
			);
			return asset.objectUrl;
		},
	};

	return {
		bridge,
		dispose: () => {
			for (const done of pendingLoads) done();
			for (const asset of assets.values()) {
				if (asset.objectUrl) {
					revokeObjectUrl(asset.objectUrl);
				}
			}

			assets.clear();
		},
		updateAssets,
	};
};
