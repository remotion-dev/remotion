import {Player} from '@remotion/player';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {expect, test, vi} from 'vitest';
import {Audio} from '../audio/audio';
import {MediaPlayer} from '../media-player';

type Props = {readonly muted: boolean; readonly volume: number};

const Clip = ({muted, volume}: Props) => (
	<Audio src="/empty.mp4" muted={muted} volume={volume} />
);

test.each([
	{muted: true, volume: 1},
	{muted: false, volume: 0},
])('updates pending audio before releasing playback with %o', async (props) => {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const initialize = vi
		.spyOn(MediaPlayer.prototype, 'initialize')
		.mockImplementation(() => new Promise<never>(() => undefined));
	const audio = vi.spyOn(MediaPlayer.prototype, 'setAudioState');
	const pause = vi.spyOn(MediaPlayer.prototype, 'setPauseWhenBuffering');
	const render = (inputProps: Props) =>
		flushSync(() =>
			root.render(
				<Player
					acknowledgeRemotionLicense
					component={Clip}
					inputProps={inputProps}
					compositionHeight={64}
					compositionWidth={64}
					fps={30}
					durationInFrames={30}
				/>,
			),
		);
	try {
		render({muted: false, volume: 1});
		await vi.waitFor(() => expect(initialize).toHaveBeenCalledTimes(1));
		audio.mockClear();
		pause.mockClear();
		render(props);
		expect(initialize).toHaveBeenCalledTimes(1);
		expect(audio).toHaveBeenCalledWith(props.muted, props.volume);
		expect(pause).toHaveBeenCalledWith(false);
		expect(audio.mock.invocationCallOrder[0]).toBeLessThan(
			pause.mock.invocationCallOrder[0],
		);
	} finally {
		root.unmount();
		container.remove();
		initialize.mockRestore();
		audio.mockRestore();
		pause.mockRestore();
	}
});
