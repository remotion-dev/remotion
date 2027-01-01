import type {BrowserHmrAsset} from './hmr-assets';

export type VirtualProject = {
	entryPoint: string;
	files: Record<string, string>;
};

export type VirtualFileSystem = {
	readFile: (path: string) => Promise<string> | string;
	writeFile: (path: string, contents: string) => Promise<void> | void;
	exists: (path: string) => Promise<boolean> | boolean;
	listFiles: () => Promise<string[]> | string[];
};

export type BrowserBundle = {
	code: string;
	warnings: string[];
	fastRefresh: {
		sessionId: string;
		hash: string;
		previousHash: string | null;
		assets: BrowserHmrAsset[];
	} | null;
};

export type BrowserBundlerProgress = {
	asset: 'rspack-wasm';
	loadedBytes: number;
	totalBytes: number | null;
};

export type BrowserBundlerOptions = {
	dependencyVersions?: Record<string, string>;
	enableFastRefresh?: boolean;
	onProgress?: (progress: BrowserBundlerProgress) => void;
	workerUrl?: string | URL;
};

export type BrowserBundler = {
	bundle: (options: {project: VirtualProject}) => Promise<BrowserBundle>;
	dispose: () => void;
};

export type BrowserBundlerWorkerRequest = {
	id: number;
	project: VirtualProject;
	dependencyVersions: Record<string, string>;
	enableFastRefresh: boolean;
};

/** `line` and `column` are 1-based and point into `file` as rspack saw it. */
export type BrowserBundlerDiagnostic = {
	message: string;
	file: string | null;
	line: number | null;
	column: number | null;
};

export type SerializedCompilerError = {
	message: string;
	stack: string | null;
	diagnostics: string[];
	structuredDiagnostics: BrowserBundlerDiagnostic[];
};

export type BrowserBundlerWorkerResponse =
	| {
			type: 'bundle';
			id: number;
			bundle: BrowserBundle;
	  }
	| {
			type: 'error';
			id: number;
			error: SerializedCompilerError;
	  }
	| ({type: 'progress'} & BrowserBundlerProgress);
