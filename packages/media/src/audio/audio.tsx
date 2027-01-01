import React from 'react';
import {
	Freeze,
	Internals,
	Interactive,
	Sequence,
	useRemotionEnvironment,
	type SequenceControls,
	type InteractivitySchema,
} from 'remotion';
import {mediaSchema} from '../media-schema';
import {useMediaSequence} from '../use-media-sequence';
import {validateToneFrequency} from '../validate-tone-frequency';
import {AudioForPreview} from './audio-for-preview';
import {AudioForRendering} from './audio-for-rendering';
import type {AudioProps} from './props';

const {validateMediaProps} = Internals;

export const audioSchema: InteractivitySchema = {
	src: {
		type: 'asset',
		assetType: 'audio',
		default: undefined,
		description: 'Source',
		keyframable: false,
	},
	...mediaSchema,
} as const satisfies InteractivitySchema;

const AudioInner: React.FC<
	AudioProps & {
		readonly controls: SequenceControls | undefined;
	}
> = (props) => {
	// Should only destruct `trimBefore` and `trimAfter` from props,
	// rest gets drilled down
	const {
		name,
		showInTimeline,
		controls,
		from,
		durationInFrames,
		freeze,
		hidden,
		style,
		premountFor,
		postmountFor,
		loopBehavior,
		loopVolumeCurveBehavior = loopBehavior ?? 'repeat',
		...otherProps
	} = props;
	const environment = useRemotionEnvironment();
	const sourceStack = controls ? Internals.getStackForControls(controls) : null;

	const {
		isMedia,
		duration,
		sequenceDurationInFrames,
		setMediaDurationInSeconds,
		effectiveTrimAfter,
		loopDisplay,
	} = useMediaSequence({
		hasPitch:
			typeof props.toneFrequency === 'function' || Boolean(props.preservePitch),
		type: 'audio',
		src: props.src,
		from: from ?? 0,
		durationInFrames,
		playbackRate: props.playbackRate ?? 1,
		trimBefore: props.trimBefore,
		trimAfter: props.trimAfter,
		loop: props.loop ?? false,
		behavior: loopVolumeCurveBehavior,
		muted: props.muted ?? false,
		name,
	});
	const {
		effectivePostmountFor,
		effectivePremountFor,
		freezeFrame,
		isPremountingOrPostmounting,
		postmountingActive,
		premountingActive,
		premountingStyle,
	} = Internals.usePremounting({
		from: from ?? 0,
		durationInFrames: duration ?? Infinity,
		premountFor: premountFor ?? null,
		postmountFor: postmountFor ?? null,
		style: style ?? null,
		styleWhilePremounted: null,
		styleWhilePostmounted: null,
		hideWhilePremounted: 'display-none',
	});

	if (typeof props.src !== 'string') {
		throw new TypeError(
			`The \`<Audio>\` tag requires a string for \`src\`, but got ${JSON.stringify(
				props.src,
			)} instead.`,
		);
	}

	validateMediaProps(
		{
			playbackRate: props.playbackRate,
			preservePitch: props.preservePitch,
			volume: props.volume,
		},
		'Audio',
	);
	if (
		props.toneFrequency !== undefined &&
		typeof props.toneFrequency !== 'function'
	) {
		validateToneFrequency({
			toneFrequency: props.toneFrequency,
			component: 'Audio',
		});
	}

	if (sequenceDurationInFrames === 0) {
		return null;
	}

	return (
		<Freeze
			frame={freezeFrame}
			active={isPremountingOrPostmounting}
			_remotionInternalIsPremounting={premountingActive}
		>
			<Sequence
				layout="none"
				from={from ?? 0}
				durationInFrames={duration}
				freeze={freeze}
				_remotionInternalIsMedia={isMedia}
				_remotionInternalPremountDisplay={effectivePremountFor || null}
				_remotionInternalPostmountDisplay={effectivePostmountFor || null}
				_remotionInternalIsPremounting={premountingActive}
				_remotionInternalIsPostmounting={postmountingActive}
				name={name ?? '<Audio>'}
				documentationLink="https://www.remotion.dev/docs/media/audio"
				controls={controls}
				_remotionInternalLoopDisplay={loopDisplay}
				showInTimeline={showInTimeline ?? true}
				hidden={hidden}
			>
				<Internals.SequenceContent>
					{environment.isRendering ? (
						<AudioForRendering
							{...otherProps}
							loopVolumeCurveBehavior={loopVolumeCurveBehavior}
							trimAfter={effectiveTrimAfter}
							style={premountingStyle ?? undefined}
						/>
					) : (
						<AudioForPreview
							name={name}
							{...otherProps}
							loopVolumeCurveBehavior={loopVolumeCurveBehavior}
							preservePitch={props.preservePitch ?? null}
							trimAfter={effectiveTrimAfter}
							style={premountingStyle}
							_remotionInternalStack={sourceStack}
							setMediaDurationInSeconds={setMediaDurationInSeconds}
						/>
					)}
				</Internals.SequenceContent>
			</Sequence>
		</Freeze>
	);
};

export const Audio = Interactive.withSchema({
	Component: AudioInner,
	componentName: '<Audio>',
	componentIdentity: 'dev.remotion.media.Audio',
	schema: audioSchema,
	supportsEffects: false,
});
