import {allowHtmlInCanvasOption} from './allow-html-in-canvas';
import {apiKeyOption} from './api-key';
import {askAIOption} from './ask-ai';
import {audioBitrateOption} from './audio-bitrate';
import {audioCodecOption} from './audio-codec';
import {beepOnFinishOption} from './beep-on-finish';
import {benchmarkConcurrenciesOption} from './benchmark-concurrencies';
import {binariesDirectoryOption} from './binaries-directory';
import {browserOption} from './browser';
import {browserArgsOption} from './browser-args';
import {browserExecutableOption} from './browser-executable';
import {bundleCacheOption} from './bundle-cache';
import {canvasTabsOption} from './canvas-tabs';
import {chromeModeOption} from './chrome-mode';
import {chromiumBlinkFeaturesOption} from './chromium-blink-features';
import {chromiumFeaturesOption} from './chromium-features';
import {chromiumFlagsOption} from './chromium-flags';
import {chunksOption} from './chunks';
import {colorSpaceOption} from './color-space';
import {compositionIdOption} from './composition';
import {concurrencyOption} from './concurrency';
import {configOption} from './config';
import {crfOption} from './crf';
import {enableCrossSiteIsolationOption} from './cross-site-isolation';
import {darkModeOption} from './dark-mode';
import {defaultCodingAgentOption} from './default-coding-agent';
import {defaultEditorOption} from './default-editor';
import {defaultPremountInSecondsOption} from './default-premount-in-seconds';
import {deleteAfterOption} from './delete-after';
import {disableGitSourceOption} from './disable-git-source';
import {disableSharedMemoryCaptureOption} from './disable-shared-memory-capture';
import {disableWebSecurityOption} from './disable-web-security';
import {disallowParallelEncodingOption} from './disallow-parallel-encoding';
import {elementLibraryDisplayNameOption} from './display-name';
import {doubleClickActionOption} from './double-click-action';
import {dryRunOption} from './dry-run';
import {elementSlugOption} from './element';
import {elementOverwriteOption} from './element-overwrite';
import {enableCancellationOption} from './enable-cancellation';
import {enableLambdaInsights} from './enable-lambda-insights';
import {enableMultiprocessOnLinuxOption} from './enable-multiprocess-on-linux';
import {encodingBufferSizeOption} from './encoding-buffer-size';
import {encodingMaxRateOption} from './encoding-max-rate';
import {enforceAudioOption} from './enforce-audio';
import {envFileOption} from './env-file';
import {everyNthFrameOption} from './every-nth-frame';
import {experimentalKeepAudioContextAliveOption} from './experimental-keep-audio-context-alive';
import {folderExpiryOption} from './folder-expiry';
import {forSeamlessAacConcatenationOption} from './for-seamless-aac-concatenation';
import {forceNewStudioOption} from './force-new-studio';
import {framesOption} from './frames';
import {glOption} from './gl';
import {gopSizeOption} from './gop-size';
import {hardwareAccelerationOption} from './hardware-acceleration';
import {headlessOption} from './headless';
import {highContrastOption} from './high-contrast';
import {ignoreCertificateErrorsOption} from './ignore-certificate-errors';
import {imageSequenceOption} from './image-sequence';
import {imageSequencePatternOption} from './image-sequence-pattern';
import {installedWhisperModelsOption} from './installed';
import {interactivityOption} from './interactivity';
import {ipv4Option} from './ipv4';
import {isProductionOption} from './is-production';
import {jpegQualityOption} from './jpeg-quality';
import {keyboardShortcutsOption} from './keyboard-shortcuts';
import {
	lambdaCompatibleOnlyOption,
	lambdaConcurrencyOption,
	lambdaConcurrencyPerLambdaOption,
	lambdaCustomLayerArnsOption,
	lambdaCustomRoleArnOption,
	lambdaDefaultOnlyOption,
	lambdaDisableCloudwatchOption,
	lambdaDiskOption,
	lambdaForceBucketNameOption,
	lambdaForceOption,
	lambdaForcePathStyleOption,
	lambdaFramesPerLambdaOption,
	lambdaFunctionNameOption,
	lambdaFunctionTimeoutOption,
	lambdaMaxRetriesOption,
	lambdaMemoryOption,
	lambdaOutNameOption,
	lambdaOutputPrefixOption,
	lambdaPrivacyOption,
	lambdaRegionOption,
	lambdaRendererFunctionNameOption,
	lambdaRetentionPeriodOption,
	lambdaRuntimePreferenceOption,
	lambdaS3OutputProviderEndpointOption,
	lambdaS3OutputProviderForcePathStyleOption,
	lambdaS3OutputProviderRegionOption,
	lambdaSiteNameOption,
	lambdaSitePrivacyOption,
	lambdaStorageClassOption,
	lambdaVpcSecurityGroupIdsOption,
	lambdaVpcSubnetIdsOption,
	lambdaWebhookOption,
	lambdaWebhookSecretOption,
} from './lambda';
import {audioLatencyHintOption} from './latency-hint';
import {licenseKeyOption} from './license-key';
import {logLevelOption} from './log-level';
import {metadataOption} from './metadata';
import {mutedOption} from './mute';
import {noOpenOption} from './no-open';
import {numberOfGifLoopsOption} from './number-of-gif-loops';
import {numberOfSharedAudioTagsOption} from './number-of-shared-audio-tags';
import {offthreadVideoCacheSizeInBytesOption} from './offthreadvideo-cache-size';
import {offthreadVideoThreadsOption} from './offthreadvideo-threads';
import {onBrowserDownloadOption} from './on-browser-download';
import {openTimelineMediaDirectoryOption} from './open-timeline-media-directory';
import type {AnyRemotionOption} from './option';
import {outDirOption} from './out-dir';
import {outputOption} from './output';
import {overrideDurationOption} from './override-duration';
import {overrideFpsOption} from './override-fps';
import {overrideHeightOption} from './override-height';
import {overrideWidthOption} from './override-width';
import {overwriteOption} from './overwrite';
import {packageManagerOption} from './package-manager';
import {pixelFormatOption} from './pixel-format';
import {portOption} from './port';
import {preferLosslessAudioOption} from './prefer-lossless';
import {preferredEffectBackendOption} from './preferred-effect-backend';
import {preservePitchOnPlaybackOption} from './preserve-pitch-on-playback';
import {previewSampleRateOption} from './preview-sample-rate';
import {propsOption} from './props';
import {proResBitsPerMacroblockOption} from './prores-bits-per-macroblock';
import {proResProfileOption} from './prores-profile';
import {publicDirOption} from './public-dir';
import {publicLicenseKeyOption} from './public-license-key';
import {publicPathOption} from './public-path';
import {reproOption} from './repro';
import {rootFileOption} from './root-file';
import {rspackOption} from './rspack';
import {runsOption} from './runs';
import {sampleRateOption} from './sample-rate';
import {scaleOption} from './scale';
import {separateAudioOption} from './separate-audio';
import {sequenceActivityLimitOption} from './sequence-activity-limit';
import {showDiagnosticsOption} from './show-diagnostics';
import {showLayerFrameNumbersOption} from './show-layer-frame-numbers';
import {showPremountingOption} from './show-premounting';
import {skipSkillsOption} from './skip-skills';
import {stillFrameOption} from './still-frame';
import {stillImageFormatOption} from './still-image-format';
import {throwIfSiteExistsOption} from './throw-if-site-exists';
import {delayRenderTimeoutInMillisecondsOption} from './timeout';
import {userAgentOption} from './user-agent';
import {versionFlagOption} from './version-flag';
import {videoBitrateOption} from './video-bitrate';
import {mediaCacheSizeInBytesOption} from './video-cache-size';
import {videoCodecOption} from './video-codec';
import {videoImageFormatOption} from './video-image-format';
import {webhookCustomDataOption} from './webhook-custom-data';
import {webpackPollOption} from './webpack-poll';
import {x264Option} from './x264-preset';
import {yesOption} from './yes';

export const lambdaCliOptions = {
	lambdaCompatibleOnlyOption,
	lambdaConcurrencyOption,
	lambdaConcurrencyPerLambdaOption,
	lambdaCustomLayerArnsOption,
	lambdaCustomRoleArnOption,
	lambdaDefaultOnlyOption,
	lambdaDisableCloudwatchOption,
	lambdaDiskOption,
	lambdaForceBucketNameOption,
	lambdaForceOption,
	lambdaForcePathStyleOption,
	lambdaFramesPerLambdaOption,
	lambdaFunctionNameOption,
	lambdaFunctionTimeoutOption,
	lambdaMaxRetriesOption,
	lambdaMemoryOption,
	lambdaOutNameOption,
	lambdaOutputPrefixOption,
	lambdaPrivacyOption,
	lambdaRegionOption,
	lambdaRendererFunctionNameOption,
	lambdaRetentionPeriodOption,
	lambdaRuntimePreferenceOption,
	lambdaS3OutputProviderEndpointOption,
	lambdaS3OutputProviderForcePathStyleOption,
	lambdaS3OutputProviderRegionOption,
	lambdaSiteNameOption,
	lambdaSitePrivacyOption,
	lambdaStorageClassOption,
	lambdaVpcSecurityGroupIdsOption,
	lambdaVpcSubnetIdsOption,
	lambdaWebhookOption,
	lambdaWebhookSecretOption,
};

export const allOptions = {
	compositionIdOption,
	rootFileOption,
	dryRunOption,
	elementSlugOption,
	elementLibraryDisplayNameOption,
	yesOption,
	installedWhisperModelsOption,
	chromiumFlagsOption,
	chromiumFeaturesOption,
	chromiumBlinkFeaturesOption,
	preservePitchOnPlaybackOption,
	showDiagnosticsOption,
	showLayerFrameNumbersOption,
	highContrastOption,
	showPremountingOption,
	allowHtmlInCanvasOption,
	audioCodecOption,
	benchmarkConcurrenciesOption,
	browserExecutableOption,
	concurrencyOption,
	scaleOption,
	crfOption,
	jpegQualityOption,
	videoBitrateOption,
	audioBitrateOption,
	enforceAudioOption,
	everyNthFrameOption,
	mutedOption,
	videoCodecOption,
	offthreadVideoCacheSizeInBytesOption,
	offthreadVideoThreadsOption,
	webhookCustomDataOption,
	chunksOption,
	colorSpaceOption,
	deleteAfterOption,
	disableWebSecurityOption,
	disallowParallelEncodingOption,
	disableSharedMemoryCaptureOption,
	folderExpiryOption,
	enableCancellationOption,
	enableMultiprocessOnLinuxOption,
	glOption,
	gopSizeOption,
	enableLambdaInsights,
	encodingMaxRateOption,
	encodingBufferSizeOption,
	beepOnFinishOption,
	numberOfGifLoopsOption,
	reproOption,
	runsOption,
	noOpenOption,
	pixelFormatOption,
	preferLosslessOption: preferLosslessAudioOption,
	previewSampleRateOption,
	proResBitsPerMacroblockOption,
	proResProfileOption,
	x264Option,
	logLevelOption,
	delayRenderTimeoutInMillisecondsOption,
	headlessOption,
	overwriteOption,
	elementOverwriteOption,
	binariesDirectoryOption,
	forSeamlessAacConcatenationOption,
	separateAudioOption,
	publicPathOption,
	publicDirOption,
	onBrowserDownloadOption,
	throwIfSiteExistsOption,
	disableGitSourceOption,
	metadataOption,
	hardwareAccelerationOption,
	chromeModeOption,
	apiKeyOption,
	licenseKeyOption,
	audioLatencyHintOption,
	enableCrossSiteIsolationOption,
	ignoreCertificateErrorsOption,
	imageSequencePatternOption,
	mediaCacheSizeInBytesOption,
	preferredEffectBackendOption,
	darkModeOption,
	defaultCodingAgentOption,
	doubleClickActionOption,
	defaultEditorOption,
	defaultPremountInSecondsOption,
	publicLicenseKeyOption,
	isProductionOption,
	askAIOption,
	interactivityOption,
	keyboardShortcutsOption,
	canvasTabsOption,
	framesOption,
	forceNewStudioOption,
	experimentalKeepAudioContextAliveOption,
	sequenceActivityLimitOption,
	numberOfSharedAudioTagsOption,
	ipv4Option,
	stillImageFormatOption,
	userAgentOption,
	videoImageFormatOption,
	overrideHeightOption,
	overrideWidthOption,
	overrideFpsOption,
	overrideDurationOption,
	rspackOption,
	outDirOption,
	openTimelineMediaDirectoryOption,
	packageManagerOption,
	skipSkillsOption,
	sampleRateOption,
	webpackPollOption,
	stillFrameOption,
	imageSequenceOption,
	versionFlagOption,
	bundleCacheOption,
	envFileOption,
	portOption,
	propsOption,
	configOption,
	browserArgsOption,
	outputOption,
	browserOption,
	...lambdaCliOptions,
};

export type AvailableOptions = keyof typeof allOptions;
export type TypeOfOption<Type> =
	Type extends AnyRemotionOption<infer X> ? X : never;
