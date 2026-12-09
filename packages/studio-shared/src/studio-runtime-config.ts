import type {
	BuiltInEditor,
	DefaultCodingAgent,
	DoubleClickAction,
	LogLevel,
} from '@remotion/renderer';
import type {PreferredEffectBackend} from 'remotion';
import type {StudioKeyboardShortcuts} from './keyboard-shortcuts';

export type ConfigFileStudioSettings = {
	readonly experimentalNewLayout?: boolean | null;
	readonly doubleClickAction: DoubleClickAction | null;
	readonly showDiagnostics: boolean | null;
	readonly highContrast: boolean | null;
	readonly preservePitchOnPlayback: boolean | null;
	readonly showLayerFrameNumbers: boolean | null;
	readonly showPremounting: boolean | null;
	readonly defaultPremountInSeconds: number | null;
	readonly askAIEnabled: boolean | null;
	readonly audioLatencyHint: AudioContextLatencyCategory | null;
	readonly beepOnFinish: boolean | null;
	readonly enableCrossSiteIsolation: boolean | null;
	readonly sequenceActivityLimit: number | null;
	readonly interactivityEnabled: boolean | null;
	readonly keyboardShortcutsEnabled: boolean | null;
	readonly logLevel: LogLevel | null;
	readonly maxTimelineTracks: number | null;
	readonly numberOfSharedAudioTags: number | null;
	readonly rspack: boolean | null;
	readonly canvasTabsEnabled: boolean | null;
};

export type StudioElementLibrary = {
	readonly displayName: string | null;
	readonly url: string;
	readonly captionStylesUrl: string | null;
};

export type StudioRuntimeConfig = {
	readonly experimentalNewLayout?: boolean;
	readonly doubleClickAction: {
		readonly value: DoubleClickAction;
		readonly source: 'cli' | 'config';
	} | null;
	readonly showDiagnostics: {
		readonly value: boolean;
		readonly source: 'cli' | 'config';
	};
	readonly highContrast: {
		readonly value: boolean;
		readonly source: 'cli' | 'config';
	} | null;
	readonly preferredEffectBackend: PreferredEffectBackend | null;
	readonly preservePitchOnPlayback: boolean;
	readonly showLayerFrameNumbers: boolean;
	readonly showPremounting: boolean | null;
	readonly defaultPremountInSeconds: number | null;
	readonly maxTimelineTracks: number | null;
	readonly askAIEnabled: boolean;
	readonly elementLibraries: readonly StudioElementLibrary[];
	/** null represents the unlimited (Infinity) default across JSON transport. */
	readonly sequenceActivityLimit: number | null;
	readonly interactivityEnabled: boolean;
	readonly keyboardShortcutsEnabled: boolean;
	readonly keyboardShortcuts: StudioKeyboardShortcuts | null;
	readonly bufferStateDelayInMilliseconds: number | null;
	readonly defaultCodingAgent: DefaultCodingAgent | null;
	readonly defaultEditor: BuiltInEditor | 'custom' | null;
	readonly publicLicenseKey: string | null;
	readonly canvasTabsEnabled: boolean | null;
	readonly configFileStudioSettings: ConfigFileStudioSettings | null;
};
