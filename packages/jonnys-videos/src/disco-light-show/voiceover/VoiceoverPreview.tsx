import type {AudioProps} from '@remotion/media';
import {getWaveformPortion, useAudioData} from '@remotion/media-utils';
import type {ReactNode} from 'react';
import {Children, isValidElement, useMemo} from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';

const accent = '#d8fa62';
const twoDigits = (n: number) => String(n).padStart(2, '0');

const Waveform = ({src, sourceFrame}: {src: string; sourceFrame: number}) => {
	const {fps} = useVideoConfig();
	const audioData = useAudioData(src);
	const bars = useMemo(() => {
		if (!audioData) {
			return [];
		}
		return getWaveformPortion({
			audioData,
			startTimeInSeconds: 0,
			durationInSeconds: audioData.durationInSeconds,
			numberOfSamples: 210,
		});
	}, [audioData]);
	const progress = audioData
		? sourceFrame / (fps * audioData.durationInSeconds)
		: 0;
	return (
		<svg width={1680} height={180} viewBox="0 0 1680 180" aria-hidden>
			{bars.map(({amplitude, index: i}) => {
				const height = Math.max(2, Math.sqrt(amplitude) * 86);
				return (
					<path
						key={i}
						d={`M${i * 8 + 4} ${90 - height}v${2 * height}`}
						strokeWidth={5}
						strokeLinecap="round"
						stroke={i < progress * bars.length ? accent : '#767988'}
					/>
				);
			})}
			<rect
				x={Math.min(1676, progress * 1676)}
				width={4}
				height={180}
				fill={accent}
			/>
		</svg>
	);
};

export const VoiceoverPreview = ({clips}: {clips: ReactNode}) => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const items = Children.toArray(clips)
		.filter(isValidElement<AudioProps>)
		.filter((child) => typeof child.props.src === 'string')
		.map((child) => child.props)
		.sort((a, b) => (a.from ?? 0) - (b.from ?? 0));
	const index = items.findIndex(
		({from = 0, durationInFrames = Infinity}) =>
			frame >= from && frame < from + durationInFrames,
	);
	const clip = items[index];
	if (!clip) {
		return null;
	}

	const filename = clip.src.split('/').pop() ?? '';
	const playbackRate =
		typeof clip.playbackRate === 'number' ? clip.playbackRate : 1;
	const sourceFrame =
		(frame - (clip.from ?? 0)) * playbackRate + (clip.trimBefore ?? 0);
	const text = clip.name ?? filename;
	const timecode = [
		Math.floor(frame / fps / 60),
		Math.floor(frame / fps) % 60,
		frame % fps,
	]
		.map(twoDigits)
		.join(':');
	const line = {
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'space-between',
		fontFamily: 'Menlo,monospace',
		fontSize: 34,
		letterSpacing: 1.5,
	} as const;

	return (
		<AbsoluteFill
			name="Script and waveform (Studio only)"
			style={{
				pointerEvents: 'none',
				padding: '82px 120px',
				backgroundColor: '#101118',
				color: '#f5f4ee',
				fontFamily: 'Helvetica Neue,Arial,sans-serif',
			}}
		>
			<div style={line}>
				<div style={{display: 'flex', alignItems: 'center', gap: 24}}>
					<svg
						width="64"
						height="64"
						viewBox="0 0 64 64"
						fill="none"
						aria-hidden
					>
						<circle cx="32" cy="32" r="31" fill={accent} />
						<circle cx="32" cy="32" r="20" stroke="#101118" strokeWidth="2" />
						<circle cx="32" cy="32" r="8" fill="#101118" />
					</svg>
					JONNY’S DISCO LIGHT SHOW
				</div>
				<div style={{color: accent}}>
					VOICEOVER → {twoDigits(index + 1)} / {twoDigits(items.length)}
				</div>
			</div>
			<div style={{display: 'flex', flex: 1, alignItems: 'center'}}>
				<div
					style={{
						fontSize:
							text.length > 170
								? 80
								: text.length > 105
									? 94
									: text.length > 65
										? 111
										: 134,
						fontWeight: 600,
						lineHeight: 1.075,
						letterSpacing: '-0.046em',
						textWrap: 'balance',
					}}
				>
					{text}
				</div>
			</div>
			<Waveform key={clip.src} src={clip.src} sourceFrame={sourceFrame} />
			<div style={{...line, marginTop: 26, color: '#acafbf'}}>
				<span>{filename}</span>
				<span style={{color: '#f5f4ee'}}>{timecode}</span>
			</div>
		</AbsoluteFill>
	);
};
