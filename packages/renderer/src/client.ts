import {NoReactInternals} from 'remotion/no-react';
import {DEFAULT_TIMEOUT} from './browser/TimeoutSettings';
import {canUseParallelEncoding} from './can-use-parallel-encoding';
import {validCodecs} from './codec';
import {
	codecSupportsCrf,
	codecSupportsVideoBitrate,
} from './codec-supports-media';
import {getDefaultCrfForCodec, getValidCrfRanges} from './crf';
import {defaultFileExtensionMap} from './file-extensions';
import {
	defaultCodecsForFileExtension,
	getFileExtensionFromCodec,
} from './get-extension-from-codec';
import {getExtensionOfFilename} from './get-extension-of-filename';
import {validStillImageFormats, validVideoImageFormats} from './image-format';
import {DEFAULT_JPEG_QUALITY} from './jpeg-quality';
import {logLevels} from './log-level';
import {allOptions} from './options';
import {
	defaultAudioCodecs,
	getExtensionFromAudioCodec,
	supportedAudioCodecs,
	validAudioCodecs,
} from './options/audio-codec';
import {validChromeModeOptions} from './options/chrome-mode';
import {
	cliBooleanOption,
	cliNumberOption,
	cliStringOption,
} from './options/cli-only-option';
import {DEFAULT_COLOR_SPACE, validColorSpaces} from './options/color-space';
import {validOpenGlRenderers} from './options/gl';
import {hardwareAccelerationOptions} from './options/hardware-acceleration';
import {optionsMap} from './options/options-map';
import {getOutputCodecOrUndefined} from './options/video-codec';
import {x264PresetOptions} from './options/x264-preset';
import {
	DEFAULT_PIXEL_FORMAT,
	validPixelFormats,
	validPixelFormatsForCodec,
} from './pixel-format';
import {validateOutputFilename} from './validate-output-filename';
export {AvailableOptions, TypeOfOption} from './options';
export {defaultCodingAgentIds} from './options/default-coding-agent';
export type {DefaultCodingAgent} from './options/default-coding-agent';
export {
	customEditorColumnNumberPlaceholder,
	customEditorLineNumberPlaceholder,
	customEditorTargetPathPlaceholder,
	defaultEditorIds,
} from './options/default-editor';
export type {
	BuiltInEditor,
	CustomEditor,
	DefaultEditor,
} from './options/default-editor';
export {doubleClickActions} from './options/double-click-action';
export {HardwareAccelerationOption} from './options/hardware-acceleration';
export {ProResProfile} from './options/prores-profile';

export const BrowserSafeApis = {
	canUseParallelEncoding,
	getExtensionOfFilename,
	getFileExtensionFromCodec,
	validCodecs,
	validAudioCodecs,
	getDefaultCrfForCodec,
	getValidCrfRanges,
	proResProfileOptions: NoReactInternals.proResProfileOptions,
	x264PresetOptions,
	hardwareAccelerationOptions,
	validPixelFormats,
	validOpenGlRenderers,
	validPixelFormatsForCodec,
	validVideoImageFormats,
	validStillImageFormats,
	DEFAULT_PIXEL_FORMAT,
	DEFAULT_TIMEOUT,
	DEFAULT_JPEG_QUALITY,
	DEFAULT_COLOR_SPACE,
	supportedAudioCodecs,
	defaultFileExtensionMap,
	defaultAudioCodecs,
	defaultCodecsForFileExtension,
	validateOutputFilename,
	options: allOptions,
	cliBooleanOption,
	cliNumberOption,
	cliStringOption,
	validColorSpaces,
	optionsMap,
	codecSupportsCrf,
	codecSupportsVideoBitrate,
	logLevels,
	getOutputCodecOrUndefined,
	getExtensionFromAudioCodec,
	validChromeModeOptions,
};
