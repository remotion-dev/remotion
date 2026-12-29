import React, {useEffect, useRef, useState} from 'react';
import styles from './studio-recording.module.css';

let activeRecording: HTMLVideoElement | null = null;

export const StudioRecording: React.FC<{
	readonly src: string;
	readonly label: string;
	readonly width: number;
	readonly height: number;
}> = ({src, label, width, height}) => {
	const ref = useRef<HTMLVideoElement>(null);
	const [playing, setPlaying] = useState(false);
	const [duration, setDuration] = useState<number | null>(null);

	useEffect(() => {
		const video = ref.current;
		if (!video) {
			return;
		}

		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting) {
				video.preload = 'metadata';
			} else {
				video.pause();
			}
		});

		observer.observe(video);
		return () => {
			observer.disconnect();
			if (activeRecording === video) {
				activeRecording = null;
			}
		};
	}, []);

	return (
		<button
			type="button"
			className={styles.recording}
			aria-label={`${playing ? 'Pause' : 'Play'} video. ${label}`}
			onClick={() => {
				const video = ref.current;
				if (!video) {
					return;
				}

				if (video.paused) {
					video.play().catch(() => setPlaying(false));
				} else {
					video.pause();
				}
			}}
		>
			<video
				ref={ref}
				src={src}
				width={width}
				height={height}
				muted
				playsInline
				aria-hidden
				preload="none"
				onLoadedMetadata={({currentTarget}) => {
					setDuration(Math.round(currentTarget.duration));
				}}
				onPlay={({currentTarget}) => {
					if (activeRecording !== currentTarget) {
						activeRecording?.pause();
						activeRecording = currentTarget;
					}

					setPlaying(true);
				}}
				onPause={() => setPlaying(false)}
			/>
			{playing ? null : (
				<span className={styles.overlay} aria-hidden>
					<span className={styles.play}>
						<svg viewBox="0 0 21 24" fill="currentColor">
							<path d="M0 0L21 12L0 24Z" />
						</svg>
					</span>
					{duration === null ? null : (
						<span className={styles.duration}>
							{Math.floor(duration / 60)}:
							{String(duration % 60).padStart(2, '0')}
						</span>
					)}
				</span>
			)}
		</button>
	);
};
