import {afterEach, expect, test} from 'bun:test';
import {cleanup, render} from '@testing-library/react';
import type React from 'react';
import {Html5Audio} from '../audio/index.js';
import {SharedAudioContextProvider} from '../audio/shared-audio-tags.js';
import {RemotionEnvironmentContext} from '../remotion-environment-context.js';
import {Html5Video} from '../video/index.js';
import {WrapSequenceContext} from './wrap-sequence-context.js';

afterEach(() => {
	cleanup();
});

const previewEnvironment = {
	isClientSideRendering: false,
	isPlayer: true,
	isReadOnlyStudio: false,
	isRendering: false,
	isStudio: false,
};

const WrapPlayerPreview: React.FC<{
	readonly children: React.ReactNode;
	readonly currentFrame: number;
	readonly playing?: boolean;
}> = ({children, currentFrame, playing = false}) => {
	return (
		<RemotionEnvironmentContext.Provider value={previewEnvironment}>
			<WrapSequenceContext currentFrame={currentFrame} playing={playing}>
				<SharedAudioContextProvider
					audioEnabled={false}
					audioLatencyHint="playback"
					previewSampleRate={null}
					audioContextMode="suspend-when-idle"
				>
					{children}
				</SharedAudioContextProvider>
			</WrapSequenceContext>
		</RemotionEnvironmentContext.Provider>
	);
};

test('paused Html5Video seeks to the middle of the requested frame', () => {
	const {container, rerender} = render(
		<WrapPlayerPreview currentFrame={47}>
			<Html5Video src="https://example.com/video.mp4" />
		</WrapPlayerPreview>,
	);

	const video = container.querySelector('video');
	expect(video).not.toBeNull();
	expect(video!.currentTime).toBeCloseTo(47.5 / 30, 5);

	rerender(
		<WrapPlayerPreview currentFrame={47}>
			<Html5Video src="https://example.com/video.mp4" />
		</WrapPlayerPreview>,
	);
	expect(video!.currentTime).toBeCloseTo(47.5 / 30, 5);
});

test('paused Html5Video with trimBefore still lands inside the trimmed frame', () => {
	const {container} = render(
		<WrapPlayerPreview currentFrame={0}>
			<Html5Video src="https://example.com/video.mp4" trimBefore={45} />
		</WrapPlayerPreview>,
	);

	const video = container.querySelector('video');
	expect(video).not.toBeNull();
	expect(video!.currentTime).toBeCloseTo(45.5 / 30, 5);
});

test('paused Html5Audio uses the same mid-frame seek target as video', () => {
	render(
		<WrapPlayerPreview currentFrame={47}>
			<Html5Audio src="https://example.com/audio.mp3" />
		</WrapPlayerPreview>,
	);

	const audio = document.querySelector('audio');
	expect(audio).not.toBeNull();
	expect(audio!.currentTime).toBeCloseTo(47.5 / 30, 5);
});

test('playing Html5Video still seeks to the exact frame start', () => {
	const {container} = render(
		<WrapPlayerPreview currentFrame={47} playing>
			<Html5Video src="https://example.com/video.mp4" />
		</WrapPlayerPreview>,
	);

	const video = container.querySelector('video');
	expect(video).not.toBeNull();
	expect(video!.currentTime).toBeCloseTo(47 / 30, 5);
});
