import {Audio} from '@remotion/media';
import {Track, useRemotionEnvironment} from 'remotion';
import {asset} from '../assets';
import {VoiceoverPreview} from './VoiceoverPreview';

export const DiscoLightShowVoiceover = () => {
	const {isStudio, isRendering} = useRemotionEnvironment();
	const narration = (
		<Track name="Voiceover">
			<Audio
				name="I figured out that you can vibe code disco lights."
				from={0}
				durationInFrames={95}
				src={asset('narration-01-vibe-code-4e6758b86b56.wav')}
			/>
			<Audio
				name="So I did the only reasonable thing and spent months making a 75-minute light show, DJ set, along with Remotion visuals, and then threw a party for my birthday, invited my friends and performed it in front of them."
				from={95}
				durationInFrames={456}
				src={asset('narration-02-birthday-show-00fafc198d88.wav')}
			/>
			<Audio
				name="Welcome to Jonny’s Disco Light Show."
				from={551}
				durationInFrames={72}
				src={asset('narration-03-welcome-187737541083.wav')}
			/>
			<Audio
				name="This story starts in 2025."
				from={623}
				durationInFrames={69}
				src={asset('narration-04-the-story-ee6e3a97d205.wav')}
			/>
			<Audio
				name="I turned 30 years old this year, enjoying my life at festivals and being stunned at the production of the concerts."
				from={692}
				durationInFrames={213}
				src={asset('narration-05-festivals-7072a8847f80.wav')}
			/>
			<Audio
				name="In particular, the lights and motion graphics."
				from={905}
				durationInFrames={93}
				src={asset('narration-06-lights-and-motion-9626c7921446.wav')}
			/>
			<Audio
				name="After I had such a good time at my 30th birthday party, I wanted to throw another one."
				from={998}
				durationInFrames={158}
				src={asset('narration-07-another-party-9e2b339b6c36.wav')}
			/>
			<Audio
				name="So I wanted to make an invitation using my own software, Remotion."
				from={1156}
				durationInFrames={126}
				src={asset('narration-08-invitation-55fb0e3af9f6.wav')}
			/>
			<Audio
				name="For the first time I realized that AI can help me be a lot faster in my video production."
				from={1282}
				durationInFrames={171}
				src={asset('narration-09-faster-with-ai-9eb197994079.wav')}
			/>
			<Audio
				name="This discovery eventually led to the release of Remotion’s Agent Skills, the first example of a type of AI-generated motion graphics which are now absolutely everywhere."
				from={1453}
				durationInFrames={300}
				src={asset('narration-10-agent-skills-62de402f753c.wav')}
			/>
			<Audio
				name="But that is a story for another time."
				from={1753}
				durationInFrames={81}
				src={asset('narration-11-another-time-1366b3458763.wav')}
			/>
			<Audio
				name="After I tried myself as a stand-up comedian at my 31st birthday party, I got fascinated by the idea of performing my own DJ set with visuals and lights, all powered by code."
				from={1834}
				durationInFrames={389}
				src={asset('narration-12-powered-by-code-4a9410d3eafe.wav')}
			/>
		</Track>
	);

	return (
		<>
			{isStudio && !isRendering && (
				<VoiceoverPreview clips={narration.props.children} />
			)}
			{narration}
		</>
	);
};
