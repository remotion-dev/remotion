import {
	type browserStudioConfigSetters,
	type ConfigFileStudioSettings,
	normalizeHttpUrl,
	type RenderDefaults,
	type StudioElementLibrary,
	type StudioKeyboardShortcuts,
	type StudioRuntimeConfig,
	validateStudioKeyboardShortcuts,
} from '@remotion/studio-shared';
import {NoReactInternals} from 'remotion/no-react';

type BrowserConfigSetter = (typeof browserStudioConfigSetters)[number];

const nonNegativeNumber = (value: unknown, setter: BrowserConfigSetter) => {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
		throw new TypeError(
			`Config.${setter}() expects a finite, non-negative number.`,
		);
	}

	return value;
};

export const createBrowserStudioConfig = ({
	maxConcurrency,
}: {
	readonly maxConcurrency: number;
}) => {
	const elementLibraries = new Map<string, StudioElementLibrary>();
	let keyboardShortcuts: StudioKeyboardShortcuts | null = null;
	let bufferStateDelayInMilliseconds: number | null = null;
	let allowHtmlInCanvas = false;
	let delayRenderTimeout = 30_000;
	let scale = 1;
	let stillImageFormat: RenderDefaults['stillImageFormat'] | null = null;
	const settings: {
		-readonly [Key in keyof ConfigFileStudioSettings]: ConfigFileStudioSettings[Key];
	} = {
		askAIEnabled: null,
		audioLatencyHint: null,
		beepOnFinish: null,
		defaultPremountInSeconds: null,
		doubleClickAction: null,
		enableCrossSiteIsolation: null,
		highContrast: null,
		interactivityEnabled: null,
		keyboardShortcutsEnabled: null,
		logLevel: null,
		maxTimelineTracks: null,
		numberOfSharedAudioTags: null,
		preservePitchOnPlayback: null,
		rspack: null,
		sequenceActivityLimit: null,
		showDiagnostics: null,
		showLayerFrameNumbers: null,
		showPremounting: null,
	};

	const booleanSetting =
		(
			key:
				| 'highContrast'
				| 'interactivityEnabled'
				| 'keyboardShortcutsEnabled'
				| 'preservePitchOnPlayback'
				| 'showDiagnostics'
				| 'showLayerFrameNumbers'
				| 'showPremounting',
		) =>
		(value: unknown) => {
			if (typeof value !== 'boolean') {
				throw new TypeError(
					`Config.set${key[0].toUpperCase()}${key.slice(1)}() expects a boolean.`,
				);
			}

			settings[key] = value;
		};

	const setDelayRenderTimeoutInMilliseconds = (value: unknown) => {
		delayRenderTimeout = nonNegativeNumber(
			value,
			'setDelayRenderTimeoutInMilliseconds',
		);
	};

	const Config: Record<BrowserConfigSetter, (value: unknown) => void> = {
		addElementLibrary(value) {
			if (typeof value !== 'object' || value === null || Array.isArray(value)) {
				throw new TypeError('Config.addElementLibrary() expects an object.');
			}

			const options = value as Record<string, unknown>;
			const url = normalizeHttpUrl(options.url);
			if (url === null) {
				throw new TypeError(
					'Config.addElementLibrary() expects an absolute HTTP or HTTPS URL.',
				);
			}

			const captionStylesUrl = normalizeHttpUrl(options.captionStylesUrl);
			if (options.captionStylesUrl !== undefined && captionStylesUrl === null) {
				throw new TypeError(
					'Config.addElementLibrary() expects "captionStylesUrl" to be an absolute HTTP or HTTPS URL.',
				);
			}

			const {displayName} = options;
			if (
				displayName !== undefined &&
				(typeof displayName !== 'string' || displayName.trim() === '')
			) {
				throw new TypeError(
					'Config.addElementLibrary() expects a non-empty display name.',
				);
			}

			if (!elementLibraries.has(url)) {
				elementLibraries.set(url, {
					url,
					captionStylesUrl,
					displayName: displayName?.trim() ?? null,
				});
			}
		},
		setAllowHtmlInCanvasEnabled(value) {
			if (typeof value !== 'boolean') {
				throw new TypeError(
					'Config.setAllowHtmlInCanvasEnabled() expects a boolean.',
				);
			}

			allowHtmlInCanvas = value;
		},
		setBufferStateDelayInMilliseconds(value) {
			bufferStateDelayInMilliseconds =
				value === null
					? null
					: nonNegativeNumber(value, 'setBufferStateDelayInMilliseconds');
		},
		setDefaultPremountInSeconds(value) {
			NoReactInternals.validateDefaultPremountInSeconds(value);
			settings.defaultPremountInSeconds = value as number;
		},
		setDelayRenderTimeoutInMilliseconds,
		setHighContrast: booleanSetting('highContrast'),
		setInteractivityEnabled: booleanSetting('interactivityEnabled'),
		setKeyboardShortcuts(value) {
			const error = validateStudioKeyboardShortcuts(value);
			if (error !== null) {
				throw new TypeError(error);
			}

			keyboardShortcuts = value as StudioKeyboardShortcuts;
		},
		setKeyboardShortcutsEnabled: booleanSetting('keyboardShortcutsEnabled'),
		setMaxTimelineTracks(value) {
			settings.maxTimelineTracks = nonNegativeNumber(
				value,
				'setMaxTimelineTracks',
			);
		},
		setPreservePitchOnPlayback: booleanSetting('preservePitchOnPlayback'),
		setScale(value) {
			if (
				typeof value !== 'number' ||
				!Number.isFinite(value) ||
				value <= 0 ||
				value > 16
			) {
				throw new TypeError(
					'Config.setScale() expects a positive number no greater than 16.',
				);
			}

			scale = value;
		},
		setSequenceActivityLimit(value) {
			if (
				typeof value !== 'number' ||
				(value !== Infinity && (!Number.isSafeInteger(value) || value < 0))
			) {
				throw new TypeError(
					'Config.setSequenceActivityLimit() expects a non-negative safe integer or Infinity.',
				);
			}

			settings.sequenceActivityLimit = value === Infinity ? null : value;
		},
		setShowDiagnostics: booleanSetting('showDiagnostics'),
		setShowLayerFrameNumbers: booleanSetting('showLayerFrameNumbers'),
		setShowPremounting: booleanSetting('showPremounting'),
		setStillImageFormat(value) {
			if (value === 'pdf' || value === null) {
				stillImageFormat = null;
				return;
			}

			if (value !== 'jpeg' && value !== 'png' && value !== 'webp') {
				throw new TypeError(
					'Config.setStillImageFormat() expects a valid still image format.',
				);
			}

			stillImageFormat = value;
		},
		setTimeoutInMilliseconds: setDelayRenderTimeoutInMilliseconds,
	};

	const getConfig = (): {
		studioRuntimeConfig: StudioRuntimeConfig;
		renderDefaults: RenderDefaults;
	} => ({
		studioRuntimeConfig: {
			doubleClickAction: null,
			highContrast:
				settings.highContrast === null
					? null
					: {value: settings.highContrast, source: 'config'},
			preferredEffectBackend: null,
			preservePitchOnPlayback: settings.preservePitchOnPlayback ?? true,
			showDiagnostics: {
				value: settings.showDiagnostics ?? false,
				source: 'config',
			},
			showLayerFrameNumbers: settings.showLayerFrameNumbers ?? false,
			showPremounting: settings.showPremounting,
			defaultPremountInSeconds: settings.defaultPremountInSeconds,
			sequenceActivityLimit: settings.sequenceActivityLimit,
			askAIEnabled: false,
			elementLibraries: [...elementLibraries.values()],
			bufferStateDelayInMilliseconds,
			defaultCodingAgent: null,
			defaultEditor: null,
			interactivityEnabled: settings.interactivityEnabled ?? true,
			keyboardShortcutsEnabled: settings.keyboardShortcutsEnabled ?? true,
			keyboardShortcuts,
			maxTimelineTracks: settings.maxTimelineTracks,
			publicLicenseKey: null,
			configFileStudioSettings: {...settings},
		},
		renderDefaults: {
			allowHtmlInCanvas,
			audioBitrate: null,
			audioCodec: null,
			beepOnFinish: false,
			chromeMode: 'headless-shell',
			codec: 'h264',
			colorSpace: 'default',
			configFileRenderDefaults: {
				codec: null,
				proResProfile: null,
				stillImageFormat,
				videoImageFormat: null,
				x264Preset: null,
			},
			chromiumOptions: {flags: {}, features: {}, blinkFeatures: {}},
			concurrency: Math.round(Math.min(8, Math.max(1, maxConcurrency / 2))),
			crf: null,
			darkMode: false,
			delayRenderTimeout,
			disableWebSecurity: false,
			encodingBufferSize: null,
			encodingMaxRate: null,
			enforceAudioTrack: false,
			everyNthFrame: 1,
			forSeamlessAacConcatenation: false,
			gopSize: null,
			hardwareAcceleration: 'disable',
			headless: true,
			ignoreCertificateErrors: false,
			jpegQuality: 80,
			logLevel: 'info',
			maxConcurrency,
			mediaCacheSizeInBytes: null,
			preferredEffectBackend: 'auto',
			metadata: null,
			minConcurrency: 1,
			multiProcessOnLinux: true,
			muted: false,
			numberOfGifLoops: null,
			offthreadVideoCacheSizeInBytes: null,
			offthreadVideoThreads: null,
			openGlRenderer: null,
			outputLocation: null,
			pixelFormat: 'yuv420p',
			proResProfile: null,
			publicLicenseKey: null,
			repro: false,
			sampleRate: 48_000,
			scale,
			sharedMemoryCapture: null,
			stillImageFormat: stillImageFormat ?? 'png',
			userAgent: null,
			videoBitrate: null,
			videoImageFormat: 'jpeg',
			x264Preset: 'medium',
		},
	});

	return {Config, getConfig};
};
