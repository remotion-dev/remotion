import {
	browserStudioConfigSetters,
	configMethodLifecycles,
} from '@remotion/studio-shared';
import {createBrowserStudioConfig} from './browser-studio-config';
import type {
	BrowserStudioConfigRequest,
	BrowserStudioConfigResult,
} from './types';

const compileConfig = (worker: Worker, path: string, contents: string) => {
	const {port1, port2} = new MessageChannel();
	return new Promise<BrowserStudioConfigResult>((resolve, reject) => {
		const timeout = setTimeout(() => {
			port1.close();
			reject(new Error('Compiling the Remotion config timed out.'));
		}, 30000);
		port1.onmessage = (event: MessageEvent<BrowserStudioConfigResult>) => {
			clearTimeout(timeout);
			port1.close();
			resolve(event.data);
		};

		worker.postMessage(
			{
				type: 'compile-config',
				path,
				contents,
				port: port2,
			} satisfies BrowserStudioConfigRequest,
			[port2],
		);
	});
};

const executeConfig = async (
	bundle: string,
	Config: ReturnType<typeof createBrowserStudioConfig>['Config'],
) => {
	const url = URL.createObjectURL(
		new Blob(
			[
				`const calls = [];
		const supported = new Set(${JSON.stringify(browserStudioConfigSetters)});
		globalThis.remotionConfig = {
			Config: Object.fromEntries(${JSON.stringify(Object.keys(configMethodLifecycles))}.map(
				name => [name, value => {
					if (supported.has(name)) calls.push([name, structuredClone(value)]);
				}]
			))
		};
		`,
				bundle,
				`\nPromise.resolve(remotionConfigEntry).then(
			() => postMessage({calls}),
			error => postMessage({error: String(error)})
		);`,
			],
			{type: 'text/javascript'},
		),
	);
	try {
		const runner = new Worker(url);
		try {
			const calls = await new Promise<[keyof typeof Config, unknown][]>(
				(resolve, reject) => {
					const timeout = setTimeout(
						() => reject(new Error('Executing the Remotion config timed out.')),
						5000,
					);
					runner.onerror = (event) => {
						event.preventDefault();
						clearTimeout(timeout);
						reject(new Error(event.message));
					};

					runner.onmessage = (event) => {
						clearTimeout(timeout);
						if (event.data?.error || !Array.isArray(event.data?.calls)) {
							reject(new Error(event.data?.error ?? 'Invalid config result.'));
							return;
						}

						resolve(event.data.calls);
					};
				},
			);
			for (const [name, value] of calls) {
				if (!Object.hasOwn(Config, name)) {
					throw new Error(`Unknown config method: ${name}`);
				}

				Config[name](value);
			}
		} finally {
			runner.terminate();
		}
	} finally {
		URL.revokeObjectURL(url);
	}
};

export const evaluateBrowserStudioConfig = async (
	worker: Worker,
	path: string,
	contents: string | undefined,
) => {
	const {Config, getConfig} = createBrowserStudioConfig({
		maxConcurrency: navigator.hardwareConcurrency || 1,
	});
	let dependencies: string[] = [];
	try {
		if (contents) {
			const result = await compileConfig(worker, path, contents);
			if ('error' in result) {
				return {...result, config: null};
			}

			dependencies = result.dependencies;
			await executeConfig(result.bundle, Config);
		}

		return {config: getConfig(), dependencies, error: null};
	} catch (err) {
		return {
			config: null,
			dependencies,
			error: err instanceof Error ? err.message : String(err),
		};
	}
};
