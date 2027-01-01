import {Video as NewVideo} from '@remotion/media';
import {
	OffthreadVideo,
	Sequence,
	staticFile,
	useVideoConfig,
	Video,
} from 'remotion';

export const VideoTesting: React.FC<{
	codec: 'mp4' | 'webm';
	type?: 'normal' | 'offthread' | 'codec';
	trimBefore?: number;
}> = ({codec, type = 'normal', trimBefore}) => {
	const {durationInFrames} = useVideoConfig();
	const videoMp4 = staticFile('framermp4withoutfileextension');
	const videoWebm = staticFile('framer.webm');

	let Comp;
	if (type === 'codec') {
		Comp = NewVideo;
	} else if (type === 'offthread') {
		Comp = OffthreadVideo;
	} else {
		Comp = Video;
	}

	return (
		<div>
			<Sequence durationInFrames={durationInFrames}>
				<Comp
					src={codec === 'mp4' ? videoMp4 : videoWebm}
					trimBefore={trimBefore}
				/>
			</Sequence>
		</div>
	);
};

export const VideoTestingFrameAccuracy: React.FC = () => {
	const cases = [
		{codec: 'webm', type: 'normal'},
		{codec: 'webm', type: 'offthread'},
		{codec: 'webm', type: 'codec'},
		{codec: 'mp4', type: 'normal'},
		{codec: 'mp4', type: 'offthread'},
		{codec: 'mp4', type: 'codec'},
	] as const;

	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				display: 'grid',
				gridTemplateColumns: 'repeat(3, 1fr)',
				gridTemplateRows: 'repeat(2, 1fr)',
			}}
		>
			{/* The frame check samples only the top-left pixel of each video. */}
			{cases.map(({codec, type}) => (
				<div
					key={`${codec}-${type}`}
					style={{
						position: 'relative',
						minWidth: 0,
						minHeight: 0,
						overflow: 'hidden',
					}}
				>
					<div
						style={{
							position: 'relative',
							width: 1080,
							height: 1080,
							transform: 'scale(0.5)',
							transformOrigin: 'top left',
						}}
					>
						<VideoTesting codec={codec} type={type} />
					</div>
				</div>
			))}
			<div
				style={{
					position: 'absolute',
					right: 0,
					top: 0,
					width: 1,
					height: 1,
					overflow: 'hidden',
				}}
			>
				<div style={{position: 'relative', width: 1080, height: 1080}}>
					<Sequence durationInFrames={1}>
						<VideoTesting codec="mp4" type="offthread" trimBefore={20.75} />
					</Sequence>
				</div>
			</div>
		</div>
	);
};
