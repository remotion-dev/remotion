import type {
	CanUpdateSequencePropsResponse,
	SequencePropsSubscriptionKey,
	StaticFile,
} from 'remotion';
import type {
	CanUpdateDefaultPropsResponse,
	ElementInstallRequest,
} from './api-requests';
import type {ConfigFileChangeType} from './config-file-change';
import type {HotMiddlewareMessage} from './hot-middleware';
import type {RenderDefaults} from './render-defaults';
import type {CompletedClientRender, RenderJob} from './render-job';
import type {SequenceNodePathMutation} from './sequence-node-path-mutation';
import type {SourceFileVersion} from './source-file-version';
import type {StudioRuntimeConfig} from './studio-runtime-config';

export type SourceHistoryEntry = {
	id: string;
	operationId: string;
	order: number;
};

export type SourceHistorySnapshot = {
	sessionId: string | null;
	revision: number;
	lastEditRevision: number;
	lastEditId: string | null;
	undo: SourceHistoryEntry[];
	redo: SourceHistoryEntry[];
};

export type EventSourceEvent =
	| {
			type: 'external-source-changed';
			resetUndoHistory: boolean;
			fileName: string;
			sourceVersion: SourceFileVersion;
	  }
	| {
			type: 'new-input-props';
			newProps: object;
	  }
	| {
			type: 'init';
			history: SourceHistorySnapshot;
			clientId: string;
			sourceVersionSessionId: string | null;
	  }
	| {
			type: 'new-env-variables';
			newEnvVariables: Record<string, string>;
	  }
	| {
			type: 'config-file-changed';
			changeType: ConfigFileChangeType;
			originatorClientId: string | null;
			sourceVersion: SourceFileVersion | null;
			renderDefaults: RenderDefaults;
			studioRuntimeConfig: StudioRuntimeConfig;
			editorName: string | null;
	  }
	| {
			type: 'config-file-reload-failed';
			errorMessage: string;
			sourceVersion: SourceFileVersion | null;
	  }
	| {
			type: 'root-file-changed';
	  }
	| {
			type: 'render-queue-updated';
			queue: RenderJob[];
	  }
	| {
			type: 'render-output-written';
			path: string;
	  }
	| {
			type: 'render-job-failed';
			compositionId: string;
			error: Error;
	  }
	| {
			type: 'prerender-replace-failed';
			compositionId: string;
			message: string;
	  }
	| {
			type: 'watched-file-undeleted';
			file: string;
	  }
	| {
			type: 'watched-file-deleted';
			file: string;
	  }
	| {
			type: 'client-renders-updated';
			renders: CompletedClientRender[];
	  }
	| {
			type: 'new-public-folder';
			files: StaticFile[];
			folderExists: string | null;
	  }
	| {
			type: 'sequence-props-updated';
			fileName: string;
			nodePath: SequencePropsSubscriptionKey;
			result: CanUpdateSequencePropsResponse;
			sourceVersion: SourceFileVersion | null;
	  }
	| {
			type: 'sequence-node-paths-remapped';
			mutation: SequenceNodePathMutation;
	  }
	| {
			type: 'lost-node-path';
			fileName: string;
			line: number;
			column: number;
			sourceVersion: SourceFileVersion | null;
	  }
	| {
			type: 'default-props-updatable-changed';
			compositionId: string;
			result: CanUpdateDefaultPropsResponse;
	  }
	| {
			type: 'undo-redo-stack-changed';
			history: SourceHistorySnapshot;
	  }
	| {
			type: 'request-element-install-target';
			requestId: string;
	  }
	| {
			type: 'element-install-request';
			request: ElementInstallRequest;
	  }
	| {
			type: 'license-key-install-request';
			licenseKey: string;
	  }
	| {
			type: 'element-library-add-request';
			captionStylesUrl: string | null;
			url: string;
			displayName: string | null;
			origin: string;
	  }
	| {
			type: 'visual-control-values-changed';
			values: Array<{
				id: string;
				value: unknown;
				isUndefined: boolean;
			}>;
	  }
	| {
			type: 'hmr';
			hmrEvent: HotMiddlewareMessage;
	  };
