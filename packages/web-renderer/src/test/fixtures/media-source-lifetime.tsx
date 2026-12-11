import {Audio, Video} from '@remotion/media';
import {Sequence, staticFile} from 'remotion';

const Component: React.FC = () => {
	const src = staticFile('media-source-lifetime.webm');
	return (
		<>
			<Sequence durationInFrames={1}>
				<Video src={src} muted disallowFallbackToOffthreadVideo />
			</Sequence>
			<Sequence durationInFrames={2}>
				<Audio src={src} disallowFallbackToHtml5Audio />
			</Sequence>
			<Sequence from={2} durationInFrames={1}>
				<Video src={src} muted disallowFallbackToOffthreadVideo />
			</Sequence>
			<Sequence from={4} durationInFrames={1}>
				<Audio src={src} disallowFallbackToHtml5Audio />
			</Sequence>
		</>
	);
};

export const mediaSourceLifetime = {
	component: Component,
	id: 'media-source-lifetime',
	width: 32,
	height: 32,
	fps: 30,
	durationInFrames: 6,
};
