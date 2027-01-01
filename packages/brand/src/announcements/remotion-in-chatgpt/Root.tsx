import {Composition} from 'remotion';
import {AcmeForDogs} from './AcmeForDogs';
import {CaptionClickCaptureComposition} from './CaptionClickCaptureComposition';
import {CaptionEditCaptureComposition} from './CaptionEditCaptureComposition';
import {PROMO_DURATION_IN_FRAMES, RemotionInChatGPT} from './RemotionInChatGPT';
import {SpeakerResizeCaptureComposition} from './SpeakerResizeCaptureComposition';
import {SpeakerResizeDragCaptureComposition} from './SpeakerResizeDragCaptureComposition';

export const RemotionInChatGPTCompositions = () => (
	<>
		<Composition
			id="AcmeForDogs"
			component={AcmeForDogs}
			width={1920}
			height={1080}
			fps={30}
			durationInFrames={507}
		/>
		<Composition
			id="RemotionInChatGPT"
			component={RemotionInChatGPT}
			width={1920}
			height={1080}
			fps={30}
			durationInFrames={PROMO_DURATION_IN_FRAMES}
		/>
		<Composition
			id="SpeakerResizeCapture"
			component={SpeakerResizeCaptureComposition}
			durationInFrames={280}
			fps={30}
			width={1788}
			height={1440}
		/>
		<Composition
			id="CaptionClickCapture"
			component={CaptionClickCaptureComposition}
			durationInFrames={182}
			fps={30}
			width={2560}
			height={1402}
		/>
		<Composition
			id="CaptionEditCapture"
			component={CaptionEditCaptureComposition}
			durationInFrames={302}
			fps={30}
			width={1648}
			height={1440}
		/>
		<Composition
			id="SpeakerResizeDragCapture"
			component={SpeakerResizeDragCaptureComposition}
			durationInFrames={366}
			fps={30}
			width={1960}
			height={1440}
		/>
	</>
);
