import React, {useContext, useMemo, useState} from 'react';
import {
	CommittedMetadataProvider,
	type CommittedMetadata,
} from './committed-metadata.js';
import type {SequenceControls, TSequence} from './CompositionManager.js';
import type {EffectDefinition} from './effects/effect-types.js';
import {
	addSequenceStackTraces,
	getStackForControls,
} from './enable-sequence-stack-traces.js';
import {
	childrenSchema,
	sequenceTimingSchema,
	type InteractivitySchema,
} from './interactivity-schema.js';
import {SequenceContext} from './SequenceContext.js';
import {SequenceRegistrationContext} from './SequenceManager.js';
import {useRemotionEnvironment} from './use-remotion-environment.js';
import {useSequenceRegistration} from './use-sequence-registration.js';
import {validateDurationInFrames} from './validation/validate-duration-in-frames.js';
import {withInteractivitySchema} from './with-interactivity-schema.js';

export type MarkerProps = {
	readonly frame: number;
	readonly durationInFrames?: number;
	readonly name?: string;
	readonly children?: string;
	readonly color?: string;
};

export const DEFAULT_MARKER_COLOR = '#0b84f3';

const markerSchema = {
	frame: {
		type: 'number',
		default: undefined,
		step: 1,
		description: 'Frame',
		hiddenFromList: false,
		keyframable: false,
	},
	durationInFrames: {...sequenceTimingSchema.durationInFrames, default: 1},
	...childrenSchema,
	color: {
		type: 'color',
		default: DEFAULT_MARKER_COLOR,
		description: 'Color',
		keyframable: false,
	},
} as const satisfies InteractivitySchema;

const EMPTY_EFFECTS: readonly EffectDefinition<unknown>[] = [];

const MarkerWithoutSchema: React.FC<
	MarkerProps & {readonly controls: SequenceControls | undefined}
> = ({frame, durationInFrames = 1, name, children, color, controls}) => {
	if (typeof frame !== 'number' || !Number.isFinite(frame)) {
		throw new TypeError(
			`The "frame" prop of <Marker /> must be a finite number, but got ${JSON.stringify(frame)}.`,
		);
	}

	validateDurationInFrames(durationInFrames, {
		component: 'of <Marker />',
		allowFloats: false,
	});

	if (name !== undefined && typeof name !== 'string') {
		throw new TypeError(
			`The "name" prop of <Marker /> must be a string, but got ${JSON.stringify(name)}.`,
		);
	}

	if (children !== undefined && typeof children !== 'string') {
		throw new TypeError('The children of <Marker> must be a string.');
	}

	if (color !== undefined && typeof color !== 'string') {
		throw new TypeError(
			`The "color" prop of <Marker /> must be a string, but got ${JSON.stringify(color)}.`,
		);
	}

	const [id] = useState(() => String(Math.random()));
	const env = useRemotionEnvironment();
	const parentSequence = useContext(SequenceContext);
	const sequenceRegistrationEnabled = useContext(SequenceRegistrationContext);
	const parentId = parentSequence?.id ?? null;

	const getSequence = useMemo(() => {
		const stack = controls ? getStackForControls(controls) : null;
		const sequence: TSequence = {
			type: 'sequence',
			marker: {
				color: color ?? DEFAULT_MARKER_COLOR,
				durationInFrames,
				children: children || null,
			},
			id,
			from: frame,
			duration: durationInFrames,
			sequencePlaybackRate: 1,
			trimBefore: null,
			displayName: name ?? '',
			documentationLink: 'https://www.remotion.dev/docs/marker',
			parent: parentId,
			showInTimeline: false,
			timelineOrder: null,
			loopDisplay: undefined,
			getStack: () => stack,
			premountDisplay: null,
			postmountDisplay: null,
			controls: controls
				? {
						schema: controls.schema,
						runtimeValues: controls.runtimeValues,
						overrideId: controls.overrideId,
						supportsEffects: controls.supportsEffects,
						componentIdentity: controls.componentIdentity,
						componentName: controls.componentName,
						videoConfigValues: controls.videoConfigValues,
					}
				: null,
			refForOutline: null,
			effects: EMPTY_EFFECTS,
			effectRuntimeValues: null,
			isInsideSeries: false,
			frozenFrame: null,
		};
		return () => sequence;
	}, [children, color, controls, durationInFrames, frame, id, name, parentId]);

	const registration = useSequenceRegistration({
		getSequence:
			env.isStudio || sequenceRegistrationEnabled ? getSequence : null,
		id,
	});

	const metadata = useMemo<CommittedMetadata | null>(
		() =>
			env.isStudio || registration !== null
				? {
						type: 'sequence',
						id,
						value: registration,
						outlineChildrenRef: null,
					}
				: null,
		[env.isStudio, id, registration],
	);

	if (metadata === null) {
		return null;
	}

	return (
		<CommittedMetadataProvider value={null} _remotionCommitMetadata={metadata}>
			{null}
		</CommittedMetadataProvider>
	);
};

/**
 * @description Places a marker on the timeline of the Remotion Studio. Renders nothing.
 * @see [Documentation](https://www.remotion.dev/docs/marker)
 */
export const Marker = withInteractivitySchema<typeof markerSchema, MarkerProps>(
	{
		Component: MarkerWithoutSchema,
		componentName: '<Marker>',
		componentIdentity: 'dev.remotion.remotion.Marker',
		schema: markerSchema,
		supportsEffects: false,
	},
);

addSequenceStackTraces(Marker);
