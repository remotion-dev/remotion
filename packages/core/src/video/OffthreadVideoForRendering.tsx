import React, {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
} from 'react';
import {getAbsoluteSrc} from '../absolute-src.js';
import {
	useFrameForVolumeProp,
	Html5MediaTrimContext,
} from '../audio/use-audio-frame.js';
import {useMediaAudioState} from '../audio/use-media-audio-state.js';
import {OBJECTFIT_CONTAIN_CLASS_NAME} from '../default-css.js';
import type {delayRender as delayRenderGlobal} from '../delay-render.js';
import {Img} from '../Img.js';
import {random} from '../random.js';
import {RenderAssetManager} from '../RenderAssetManager.js';
import {SequenceContext} from '../SequenceContext.js';
import {useTimelinePosition} from '../timeline-position-state.js';
import {truthy} from '../truthy.js';
import {useCurrentFrame} from '../use-current-frame.js';
import {useDelayRender} from '../use-delay-render.js';
import {useAudioEnabled, useVideoEnabled} from '../use-media-enabled.js';
import {useUnsafeVideoConfig} from '../use-unsafe-video-config.js';
import {evaluateVolume} from '../volume-prop.js';
import {warnAboutTooHighVolume} from '../volume-safeguard.js';
import {getExpectedMediaFrameUncorrected} from './get-current-time.js';
import {getOffthreadVideoSource} from './offthread-video-source.js';
import type {AllOffthreadVideoProps} from './props.js';

type SrcAndHandle = {
	src: string;
	handle: ReturnType<typeof delayRenderGlobal>;
};

export const OffthreadVideoForRendering: React.FC<AllOffthreadVideoProps> = ({
	onError,
	volume: volumeProp,
	playbackRate,
	src,
	muted,
	allowAmplificationDuringRender,
	transparent,
	toneMapped,
	toneFrequency,
	name,
	loopVolumeCurveBehavior,
	delayRenderRetries,
	delayRenderTimeoutInMilliseconds,
	onVideoFrame,
	// Remove crossOrigin prop during rendering
	// https://discord.com/channels/809501355504959528/844143007183667220/1311639632496033813
	crossOrigin,
	audioStreamIndex,
	preservePitch,
	...props
}) => {
	const absoluteFrame = useTimelinePosition();

	const frame = useCurrentFrame();
	const volumePropsFrame = useFrameForVolumeProp(loopVolumeCurveBehavior);
	const videoConfig = useUnsafeVideoConfig();
	const sequenceContext = useContext(SequenceContext);
	const sequencePlaybackRate = sequenceContext?.playbackRate ?? 1;
	const audioStartFrame = useContext(Html5MediaTrimContext);

	const {registerRenderAsset, unregisterRenderAsset} =
		useContext(RenderAssetManager);

	if (!src) {
		throw new TypeError('No `src` was passed to <OffthreadVideo>.');
	}

	// Generate a string that's as unique as possible for this asset
	// but at the same time the same on all threads
	const id = useMemo(
		() =>
			`offthreadvideo-${random(
				src,
			)}-${sequenceContext?.cumulatedFrom}-${sequenceContext?.relativeFrom}-${sequenceContext?.durationInFrames}`,
		[
			src,
			sequenceContext?.cumulatedFrom,
			sequenceContext?.relativeFrom,
			sequenceContext?.durationInFrames,
		],
	);

	const volume = evaluateVolume({
		volume: volumeProp,
		frame: volumePropsFrame,
		mediaVolume: 1,
	});

	warnAboutTooHighVolume(volume);
	const audioEnabled = useAudioEnabled();
	const videoEnabled = useVideoEnabled();
	const {shouldUseAudio} = useMediaAudioState({
		muted,
		volume,
		audioEnabled,
	});

	if (!videoConfig) {
		throw new Error('No video config found');
	}

	useEffect(() => {
		if (!src) {
			throw new Error('No src passed');
		}

		if (!shouldUseAudio) {
			return;
		}

		registerRenderAsset({
			type: 'video',
			src: getAbsoluteSrc(src),
			id,
			frame: absoluteFrame,
			volume,
			// Render assets use composition frames; source trimming stays in media frames.
			mediaFrame:
				audioStartFrame + (frame - audioStartFrame) / sequencePlaybackRate,
			playbackRate: playbackRate * sequencePlaybackRate,
			toneFrequency,
			audioStartFrame,
			audioStreamIndex,
			preservePitch: preservePitch ?? true,
		});

		return () => unregisterRenderAsset(id);
	}, [
		shouldUseAudio,
		src,
		registerRenderAsset,
		id,
		unregisterRenderAsset,
		volume,
		frame,
		absoluteFrame,
		playbackRate,
		toneFrequency,
		audioStartFrame,
		sequencePlaybackRate,
		audioStreamIndex,
		preservePitch,
	]);

	const currentTime = useMemo(() => {
		return (
			getExpectedMediaFrameUncorrected({
				frame,
				playbackRate: playbackRate || 1,
				startFrom: audioStartFrame,
			}) / videoConfig.fps
		);
	}, [frame, audioStartFrame, playbackRate, videoConfig.fps]);

	const actualSrc = useMemo(() => {
		return getOffthreadVideoSource({
			src,
			currentTime,
			transparent,
			toneMapped,
		});
	}, [toneMapped, currentTime, src, transparent]);

	const [imageSrc, setImageSrc] = useState<SrcAndHandle | null>(null);
	const {delayRender, continueRender, cancelRender} = useDelayRender();

	useLayoutEffect(() => {
		setImageSrc(null);
		if (!videoEnabled) {
			return;
		}

		const cleanup: Function[] = [];

		const controller = new AbortController();

		const newHandle = delayRender(`Fetching ${actualSrc} from server`, {
			retries: delayRenderRetries ?? undefined,
			timeoutInMilliseconds: delayRenderTimeoutInMilliseconds ?? undefined,
		});

		const execute = async () => {
			try {
				const res = await fetch(actualSrc, {
					signal: controller.signal,
					cache: 'no-store',
				});
				if (res.status !== 200) {
					if (res.status === 500) {
						const json = await res.json();
						if (json.error) {
							const cleanedUpErrorMessage = (json.error as string).replace(
								/^Error: /,
								'',
							);

							throw new Error(cleanedUpErrorMessage);
						}
					}

					throw new Error(
						`Server returned status ${res.status} while fetching ${actualSrc}`,
					);
				}

				// Chrome 158's Network inspector retains Response.blob() bodies even
				// after their object URLs are revoked. Read bytes first to avoid this.
				// https://chromium-review.googlesource.com/c/chromium/src/+/8451629
				const blob = new Blob([await res.arrayBuffer()], {
					type: res.headers.get('Content-Type') ?? '',
				});

				const url = URL.createObjectURL(blob);
				cleanup.push(() => URL.revokeObjectURL(url));
				setImageSrc({
					src: url,
					handle: newHandle,
				});
			} catch (err) {
				// If component is unmounted, we should not throw
				if ((err as Error).message.includes('aborted')) {
					continueRender(newHandle);
					return;
				}

				if (controller.signal.aborted) {
					continueRender(newHandle);
					return;
				}

				if ((err as Error).message.includes('Failed to fetch')) {
					// eslint-disable-next-line no-ex-assign
					err = new Error(
						`Failed to fetch ${actualSrc}. This could be caused by Chrome rejecting the request because the disk space is low. Consider increasing the disk size of your environment.`,
						{cause: err},
					);
				}

				if (onError) {
					onError(err as Error);
				} else {
					cancelRender(err);
				}
			}
		};

		execute();

		cleanup.push(() => {
			if (controller.signal.aborted) {
				return;
			}

			controller.abort();
		});

		return () => {
			cleanup.forEach((c) => c());
		};
	}, [
		actualSrc,
		videoEnabled,
		delayRenderRetries,
		delayRenderTimeoutInMilliseconds,
		onError,
		continueRender,
		cancelRender,
		delayRender,
	]);

	const onErr: React.ReactEventHandler<HTMLVideoElement | HTMLImageElement> =
		useCallback(() => {
			if (onError) {
				onError?.(new Error('Failed to load image with src ' + imageSrc));
			} else {
				cancelRender('Failed to load image with src ' + imageSrc);
			}
		}, [imageSrc, onError, cancelRender]);

	const className = useMemo(() => {
		return [OBJECTFIT_CONTAIN_CLASS_NAME, props.className]
			.filter(truthy)
			.join(' ');
	}, [props.className]);

	const onImageFrame = useCallback(
		(img: HTMLImageElement) => {
			if (onVideoFrame) {
				onVideoFrame(img);
			}
		},
		[onVideoFrame],
	);

	useLayoutEffect(() => {
		if (imageSrc) {
			continueRender(imageSrc.handle);
		}
	}, [continueRender, imageSrc]);

	if (!imageSrc || !videoEnabled) {
		return null;
	}

	return (
		<Img
			src={imageSrc.src}
			delayRenderRetries={delayRenderRetries}
			delayRenderTimeoutInMilliseconds={delayRenderTimeoutInMilliseconds}
			onImageFrame={onImageFrame}
			{...props}
			onError={onErr}
			className={className}
		/>
	);
};
