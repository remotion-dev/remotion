import {linearTiming, TransitionSeries} from '@remotion/transitions';
import React from 'react';
import {Composition, Folder, Solid} from 'remotion';
import {SpeedRampComposition} from './AudioTesting/SpeedRamp';
import {BarChart} from './BarChart';
import {
	CAPTIONS_DURATION_IN_FRAMES,
	CAPTIONS_HEIGHT,
} from './CaptionsTester/AnimatedCaptions';
import {AnimatedCaptionsComposition} from './CaptionsTester/AnimatedCaptionsComposition';
import {MissingCaptionsComposition} from './CaptionsTester/MissingCaptionsComposition';
import {EffectKeyframeE2e} from './EffectKeyframeE2e';
import {
	ErrorOverlayRepro,
	UnsymbolicatedErrorOverlayRepro,
} from './ErrorOverlayE2e/ErrorOverlayRepro';
import {HiddenClipDragPreview} from './HiddenClipDragPreview';
import {HookOrderChangeE2e} from './HookOrderChangeE2e/HookOrderChangeRepro';
import {Issue8216} from './Issue8216/Issue8216';
import {LightLeakExample} from './LightLeak';
import {MacCursorsExample} from './MacCursors';
import {MovingPillCaptionsComposition} from './MovingPillCaptionsComposition';
import {NewVideoComp} from './NewVideo';
import {SchemaTest, schemaTestSchema} from './SchemaTest';
import {
	RampedLoopWaveformE2e,
	SequencePlaybackRateE2e,
	SequenceSpeedRampE2e,
} from './SequencePlaybackRateE2e';
import {SourceSubscriptionChurn} from './SourceSubscriptionChurn';
import {TimelineNegativeFromResize} from './TimelineNegativeFromResize';
import {VisualMode3D} from './VisualMode3D';
import {AffineFrameClock} from './VisualModeTests/AffineFrameClock';
import {FontWeightControls} from './VisualModeTests/FontWeightControls';
import {InteractiveHtmlElements} from './VisualModeTests/InteractiveComponents';
import {OutlineSelectionCases} from './VisualModeTests/OutlineSelectionCases';
import {SequenceShiftRepro} from './VisualModeTests/SequenceShiftRepro';

const TransitionCursorE2e = () => (
	<TransitionSeries>
		<TransitionSeries.Sequence name="Outgoing scene" durationInFrames={90}>
			<Solid color="blue" width={1280} height={720} />
		</TransitionSeries.Sequence>
		<TransitionSeries.Transition
			timing={linearTiming({durationInFrames: 30})}
		/>
		<TransitionSeries.Sequence name="Incoming scene" durationInFrames={90}>
			<Solid color="red" width={1280} height={720} />
		</TransitionSeries.Sequence>
	</TransitionSeries>
);

export const E2eTestRoot: React.FC = () => {
	return (
		<>
			<Composition
				id="transition-cursor"
				component={TransitionCursorE2e}
				durationInFrames={150}
				fps={30}
				width={1280}
				height={720}
			/>
			<Composition
				id="hidden-clip-drag-preview"
				component={HiddenClipDragPreview}
				durationInFrames={300}
				fps={30}
				width={1280}
				height={720}
			/>
			<Composition
				id="SourceSubscriptionChurn"
				component={SourceSubscriptionChurn}
				durationInFrames={600}
				fps={30}
				width={1280}
				height={720}
			/>
			<SpeedRampComposition />
			<Composition
				id="ramped-loop-waveform"
				component={RampedLoopWaveformE2e}
				durationInFrames={600}
				fps={30}
				width={1280}
				height={720}
			/>
			<Composition
				id="nested-speed-ramps"
				component={SequenceSpeedRampE2e}
				width={1200}
				height={630}
				fps={30}
				durationInFrames={100}
			/>
			<Composition
				id="sequence-playback-rate"
				component={SequencePlaybackRateE2e}
				width={1200}
				height={630}
				fps={30}
				durationInFrames={120}
			/>
			<Folder name="Schema">
				<Composition
					id="schema-test"
					component={SchemaTest}
					width={1200}
					height={630}
					fps={30}
					durationInFrames={150}
					schema={schemaTestSchema}
					defaultProps={{
						title: 'sdasds',
						delay: 5.2,
						color: 'rgba(223, 42, 42, 0.46)',
						list: [{name: 'first', age: 12}],
						matrix: [0, 1, 1, 0] as const,
						description: 'Sample description \nOn multiple lines',
						country: 'Armenia' as const,
						dropdown: 'a' as const,
						superSchema: [
							{type: 'a' as const, a: {a: 'hi'}},
							{type: 'b' as const, b: {b: 'hi'}},
						],
						discriminatedUnion: {type: 'auto' as const},
						tuple: ['foo', 42, {a: 'hi'}],
					}}
				/>
			</Folder>
			<Composition
				id="AnimatedBarChart"
				component={BarChart}
				durationInFrames={180}
				fps={30}
				width={1280}
				height={720}
			/>
			<Composition
				id="captions-inspector-e2e"
				component={AnimatedCaptionsComposition}
				durationInFrames={CAPTIONS_DURATION_IN_FRAMES}
				fps={30}
				width={1080}
				height={CAPTIONS_HEIGHT}
			/>
			<Composition
				id="default-captions-inspector-e2e"
				component={MovingPillCaptionsComposition}
				durationInFrames={210}
				fps={30}
				width={1920}
				height={1080}
			/>
			<Composition
				id="missing-captions-inspector-e2e"
				component={MissingCaptionsComposition}
				durationInFrames={30}
				fps={30}
				width={1920}
				height={1080}
			/>
			<Composition
				id="effect-keyframe-e2e"
				component={EffectKeyframeE2e}
				width={1920}
				height={1080}
				fps={30}
				durationInFrames={90}
			/>
			<Composition
				id="package-absolute-fill"
				component={LightLeakExample}
				width={1080}
				height={1080}
				fps={30}
				durationInFrames={90}
			/>
			<Composition
				id="mac-cursors"
				component={MacCursorsExample}
				width={1080}
				height={1080}
				fps={30}
				durationInFrames={90}
			/>
			<Folder name="error-overlay">
				<Composition
					id="error-overlay-e2e"
					component={ErrorOverlayRepro}
					width={400}
					height={400}
					fps={30}
					durationInFrames={30}
				/>
				<Composition
					id="error-overlay-unsymbolicated-e2e"
					component={UnsymbolicatedErrorOverlayRepro}
					width={400}
					height={400}
					fps={30}
					durationInFrames={30}
				/>
			</Folder>
			<Folder name="hook-order-change">
				<HookOrderChangeE2e />
			</Folder>
			<Composition
				id="issue-8216"
				component={Issue8216}
				width={1280}
				height={720}
				fps={30}
				durationInFrames={90}
			/>
			<Composition
				id="visual-mode-3d"
				component={VisualMode3D}
				width={1080}
				height={1080}
				fps={30}
				durationInFrames={120}
			/>
			<Composition
				id="affine-frame-clock"
				component={AffineFrameClock}
				width={1280}
				height={720}
				fps={30}
				durationInFrames={60}
			/>
			<Composition
				id="font-weight-controls"
				component={FontWeightControls}
				width={1280}
				height={720}
				fps={30}
				durationInFrames={90}
			/>
			<Composition
				id="outline-selection-cases"
				component={OutlineSelectionCases}
				width={1920}
				height={1080}
				fps={30}
				durationInFrames={2340}
			/>
			<Composition
				id="sequence-shift-repro"
				component={SequenceShiftRepro}
				width={1280}
				height={720}
				fps={30}
				durationInFrames={60}
			/>
			<Composition
				id="timeline-negative-start"
				component={TimelineNegativeFromResize}
				width={1080}
				height={1080}
				fps={30}
				durationInFrames={90}
			/>
			<Composition
				id="interactive-html-elements"
				component={InteractiveHtmlElements}
				width={1080}
				height={1080}
				fps={30}
				durationInFrames={90}
			/>
			<NewVideoComp />
		</>
	);
};
