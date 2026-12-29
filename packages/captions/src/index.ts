import {ensureMaxCharactersPerLine} from './ensure-max-characters-per-line';

export type {Caption} from './caption';
export {
	type CaptionTrack,
	concatCaptionTracks,
	type TrackBoundaries,
	type TrackBoundary,
} from './concat-caption-tracks';
export {
	createTikTokStyleCaptions,
	type CreateTikTokStyleCaptionsInput,
	type CreateTikTokStyleCaptionsOutput,
	type TikTokPage,
	type TikTokToken,
} from './create-tiktok-style-captions';
export type {
	EnsureMaxCharactersPerLineInput,
	EnsureMaxCharactersPerLineOutput,
} from './ensure-max-characters-per-line';
export {parseSrt, type ParseSrtInput, type ParseSrtOutput} from './parse-srt';
export {parseVtt, type ParseVttInput, type ParseVttOutput} from './parse-vtt';
export {serializeSrt, type SerializeSrtInput} from './serialize-srt';
export {serializeVtt, type SerializeVttInput} from './serialize-vtt';

export const CaptionsInternals = {
	ensureMaxCharactersPerLine,
};
