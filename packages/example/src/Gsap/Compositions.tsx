import React from 'react';
import {Composition, Folder} from 'remotion';

export const GsapCompositions: React.FC = () => (
	<Folder name="gsap">
		<Composition
			id="gsap-showcase"
			lazyComponent={() => import('./Showcase')}
			durationInFrames={210}
			fps={30}
			width={1280}
			height={720}
		/>
		<Composition
			id="gsap-fps-24"
			lazyComponent={() => import('./OpacityFixture')}
			durationInFrames={48}
			fps={24}
			width={100}
			height={100}
		/>
		<Composition
			id="gsap-fps-30"
			lazyComponent={() => import('./OpacityFixture')}
			durationInFrames={60}
			fps={30}
			width={100}
			height={100}
		/>
		<Composition
			id="gsap-fps-60"
			lazyComponent={() => import('./OpacityFixture')}
			durationInFrames={120}
			fps={60}
			width={100}
			height={100}
		/>
		<Composition
			id="gsap-sequence"
			lazyComponent={() => import('./Sequence')}
			durationInFrames={90}
			fps={30}
			width={100}
			height={100}
		/>
		<Composition
			id="gsap-nested-sequence"
			lazyComponent={() => import('./NestedSequence')}
			durationInFrames={100}
			fps={30}
			width={100}
			height={100}
		/>
		<Composition
			id="gsap-surface"
			lazyComponent={() => import('./Surface')}
			durationInFrames={75}
			fps={30}
			width={320}
			height={180}
		/>
		<Composition
			id="gsap-overlap"
			lazyComponent={() => import('./Overlap')}
			durationInFrames={90}
			fps={30}
			width={320}
			height={180}
		/>
		<Composition
			id="gsap-same-property-overlap"
			lazyComponent={() => import('./SamePropertyOverlap')}
			durationInFrames={60}
			fps={30}
			width={320}
			height={120}
		/>
		<Composition
			id="gsap-svg-root"
			lazyComponent={() => import('./SvgRoot')}
			durationInFrames={60}
			fps={30}
			width={100}
			height={100}
		/>
		<Composition
			id="gsap-parity"
			lazyComponent={() => import('./ParityFixture')}
			durationInFrames={90}
			fps={30}
			width={640}
			height={300}
		/>
		<Composition
			id="gsap-late-mount"
			lazyComponent={() => import('./LateMount')}
			durationInFrames={60}
			fps={30}
			width={100}
			height={100}
		/>
	</Folder>
);
