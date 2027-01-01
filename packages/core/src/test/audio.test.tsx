import {afterEach, expect, mock, spyOn, test} from 'bun:test';
import {cleanup, fireEvent, render} from '@testing-library/react';
import type React from 'react';
import {Html5Audio} from '../audio/index.js';
import {
	SharedAudioContextProvider,
	SharedAudioTagsContextProvider,
} from '../audio/shared-audio-tags.js';
import {RemotionEnvironmentContext} from '../remotion-environment-context.js';
import {WrapSequenceContext} from './wrap-sequence-context.js';

const previewEnvironment = {
	isRendering: false,
	isPlayer: true,
	isStudio: false,
	isReadOnlyStudio: false,
	isClientSideRendering: false,
};

const PreviewAudioProvider: React.FC<{
	readonly children: React.ReactNode;
	readonly numberOfAudioTags?: number;
}> = ({children, numberOfAudioTags}) => {
	const inner =
		numberOfAudioTags === undefined ? (
			children
		) : (
			<SharedAudioTagsContextProvider numberOfAudioTags={numberOfAudioTags}>
				{children}
			</SharedAudioTagsContextProvider>
		);

	return (
		<RemotionEnvironmentContext.Provider value={previewEnvironment}>
			<WrapSequenceContext>
				<SharedAudioContextProvider
					audioEnabled
					audioLatencyHint="interactive"
					previewSampleRate={null}
					audioContextMode="suspend-when-idle"
				>
					{inner}
				</SharedAudioContextProvider>
			</WrapSequenceContext>
		</RemotionEnvironmentContext.Provider>
	);
};

afterEach(() => {
	cleanup();
});

test('It should render Audio without startFrom / endAt props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with startAt  props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimBefore={10} />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with endAt props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimAfter={10} />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with startFrom and endAt props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimBefore={10} trimAfter={20} />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with loop, startFrom and endAt props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimBefore={10} trimAfter={20} loop />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with trimBefore props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimBefore={10} />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with trimAfter props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimAfter={10} />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with trimBefore and trimAfter props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimBefore={10} trimAfter={20} />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should render Audio with loop, trimBefore and trimAfter props', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} trimBefore={10} trimAfter={20} loop />
			</WrapSequenceContext>,
		),
	).not.toThrow();
});

test('It should throw when both startFrom and trimBefore are provided', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} startFrom={10} trimBefore={5} />
			</WrapSequenceContext>,
		),
	).toThrow(/Cannot use both startFrom and trimBefore props/);
});

test('It should throw when both endAt and trimAfter are provided', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio src="test" volume={1} endAt={15} trimAfter={20} />
			</WrapSequenceContext>,
		),
	).toThrow(/Cannot use both endAt and trimAfter props/);
});

test('It should reject invalid preservePitch values on Audio', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio
					// @ts-expect-error
					preservePitch="yes"
					src="test"
					volume={1}
				/>
			</WrapSequenceContext>,
		),
	).toThrow(
		/'preservePitch' must be a boolean or undefined but got 'string' instead/,
	);
});

test('It should reject freeze on Audio', () => {
	expect(() =>
		render(
			<WrapSequenceContext>
				<Html5Audio
					// @ts-expect-error
					freeze={10}
					src="test"
					volume={1}
				/>
			</WrapSequenceContext>,
		),
	).toThrow(
		'The "freeze" prop is not supported on <Html5Audio />. Use <Sequence freeze={...}> to freeze media playback.',
	);
});

test('It should invoke onError in preview mode without shared audio tags', () => {
	const logSpy = spyOn(console, 'log').mockImplementation(() => undefined);
	const warnSpy = spyOn(console, 'warn').mockImplementation(() => undefined);
	try {
		const onError = mock((_err: Error) => undefined);
		const {container} = render(
			<PreviewAudioProvider>
				<Html5Audio src="broken.mp3" onError={onError} />
			</PreviewAudioProvider>,
		);

		const audio = container.querySelector('audio');
		expect(audio).not.toBeNull();
		if (!audio) {
			throw new Error('Expected audio element');
		}

		fireEvent.error(audio);

		expect(onError).toHaveBeenCalledTimes(1);
		const [err] = onError.mock.calls[0] ?? [];
		expect(err).toBeInstanceOf(Error);
		expect(err?.message).toContain('broken.mp3');
	} finally {
		logSpy.mockRestore();
		warnSpy.mockRestore();
	}
});

test('It should invoke onError in preview mode with shared audio tags and clean up on unmount', () => {
	const logSpy = spyOn(console, 'log').mockImplementation(() => undefined);
	const warnSpy = spyOn(console, 'warn').mockImplementation(() => undefined);
	try {
		const onError1 = mock((_err: Error) => undefined);
		const onError1Updated = mock((_err: Error) => undefined);
		const onError2 = mock((_err: Error) => undefined);

		const {container, rerender} = render(
			<PreviewAudioProvider numberOfAudioTags={1}>
				<Html5Audio src="first.mp3" onError={onError1} />
			</PreviewAudioProvider>,
		);

		const audio = container.querySelector('audio');
		expect(audio).not.toBeNull();
		if (!audio) {
			throw new Error('Expected shared audio element');
		}

		fireEvent.error(audio);
		expect(onError1).toHaveBeenCalledTimes(1);
		expect(onError1.mock.calls[0]?.[0]?.message).toContain('first.mp3');

		rerender(
			<PreviewAudioProvider numberOfAudioTags={1}>
				<Html5Audio src="first.mp3" onError={onError1Updated} />
			</PreviewAudioProvider>,
		);

		fireEvent.error(audio);
		expect(onError1).toHaveBeenCalledTimes(1);
		expect(onError1Updated).toHaveBeenCalledTimes(1);

		rerender(
			<PreviewAudioProvider numberOfAudioTags={1}>{null}</PreviewAudioProvider>,
		);

		fireEvent.error(audio);
		expect(onError1).toHaveBeenCalledTimes(1);
		expect(onError1Updated).toHaveBeenCalledTimes(1);

		rerender(
			<PreviewAudioProvider numberOfAudioTags={1}>
				<Html5Audio src="second.mp3" onError={onError2} />
			</PreviewAudioProvider>,
		);

		fireEvent.error(audio);
		expect(onError1).toHaveBeenCalledTimes(1);
		expect(onError1Updated).toHaveBeenCalledTimes(1);
		expect(onError2).toHaveBeenCalledTimes(1);
		expect(onError2.mock.calls[0]?.[0]?.message).toContain('second.mp3');
	} finally {
		logSpy.mockRestore();
		warnSpy.mockRestore();
	}
});

test('It should preserve onError when trimBefore is passed', () => {
	const logSpy = spyOn(console, 'log').mockImplementation(() => undefined);
	const warnSpy = spyOn(console, 'warn').mockImplementation(() => undefined);
	try {
		const onError = mock((_err: Error) => undefined);
		const {container} = render(
			<PreviewAudioProvider numberOfAudioTags={1}>
				<Html5Audio src="trimmed.mp3" trimBefore={10} onError={onError} />
			</PreviewAudioProvider>,
		);

		const audio = container.querySelector('audio');
		expect(audio).not.toBeNull();
		if (!audio) {
			throw new Error('Expected audio element');
		}

		fireEvent.error(audio);

		expect(onError).toHaveBeenCalledTimes(1);
		expect(onError.mock.calls[0]?.[0]?.message).toContain('trimmed.mp3');
	} finally {
		logSpy.mockRestore();
		warnSpy.mockRestore();
	}
});

test('It should warn instead of cancelling render for looped audio without onError in preview mode', () => {
	const logSpy = spyOn(console, 'log').mockImplementation(() => undefined);
	const warnSpy = spyOn(console, 'warn').mockImplementation(() => undefined);
	const previousCancelledError = window.remotion_cancelledError;
	const previousCancelledErrorObject = window.remotion_cancelledErrorObject;
	window.remotion_cancelledError = undefined;
	window.remotion_cancelledErrorObject = undefined;
	try {
		const {container} = render(
			<PreviewAudioProvider numberOfAudioTags={1}>
				<Html5Audio src="broken-loop.mp3" loop />
			</PreviewAudioProvider>,
		);

		const audio = container.querySelector('audio');
		expect(audio).not.toBeNull();
		if (!audio) {
			throw new Error('Expected audio element');
		}

		expect(() => fireEvent.error(audio)).not.toThrow();
		expect(warnSpy).toHaveBeenCalledTimes(1);
		expect(String(warnSpy.mock.calls[0]?.[0])).toContain('broken-loop.mp3');
		expect(window.remotion_cancelledError).toBeUndefined();
	} finally {
		window.remotion_cancelledError = previousCancelledError;
		window.remotion_cancelledErrorObject = previousCancelledErrorObject;
		logSpy.mockRestore();
		warnSpy.mockRestore();
	}
});
