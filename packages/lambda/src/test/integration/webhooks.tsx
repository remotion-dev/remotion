/* eslint-disable no-restricted-imports -- Browser entry bundled for the Lambda integration test. */
import type {Caption} from '@remotion/captions';
import React, {useEffect, useState} from 'react';
import {
	AbsoluteFill,
	Composition,
	continueRender,
	delayRender,
	Interactive,
	registerRoot,
} from 'remotion';

const Captions = Interactive.create({
	Component: (_props: {captions: Caption[]}) => null,
	schema: Interactive.captionsSchema,
	layout: 'absolute-fill',
});

const Success: React.FC = () => (
	<AbsoluteFill style={{backgroundColor: 'red'}}>
		<Captions
			captions={[
				{
					text: 'Across the cut',
					startMs: 2000,
					endMs: 3500,
					timestampMs: 3000,
					confidence: null,
				},
			]}
		/>
	</AbsoluteFill>
);

const Timeout: React.FC = () => {
	const [handle] = useState(() =>
		delayRender('Wait for the Lambda timeout webhook'),
	);

	useEffect(() => {
		// The simulated Lambda lifetime is one second. Keep its render pending
		// past that deadline, then let the invocation finish and clean up.
		const timeout = setTimeout(() => continueRender(handle), 2000);
		return () => clearTimeout(timeout);
	}, [handle]);

	return <Success />;
};

registerRoot(() => (
	<>
		<Composition
			id="webhook-success"
			component={Success}
			width={32}
			height={32}
			fps={30}
			durationInFrames={1}
		/>
		<Composition
			id="webhook-timeout"
			component={Timeout}
			width={32}
			height={32}
			fps={30}
			durationInFrames={1}
		/>
	</>
));
