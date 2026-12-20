import {Internals, type InteractivitySchema} from 'remotion';

const volumeField = {
	type: 'number',
	min: 0,
	max: 20,
	step: 0.01,
	default: 1,
	description: 'Volume',
	hiddenFromList: false,
} as const;

export const mediaSchema: InteractivitySchema = {
	...Internals.baseSchema,
	trimAfter: Internals.trimAfterField,
	volume: volumeField,
	playbackRate: {
		...Internals.baseSchema.playbackRate,
		min: 0.1,
		step: 0.01,
	},
	preservePitch: {
		type: 'boolean',
		default: false,
		description: 'Preserve pitch',
		keyframable: false,
	},
	toneFrequency: {
		type: 'number',
		min: 0.01,
		max: 2,
		step: 0.01,
		default: 1,
		description: 'Pitch',
		hiddenFromList: false,
		keyframable: true,
		keyframeSyntax: 'frame-callback',
	},
	muted: {type: 'boolean', default: false, description: 'Muted'},
	loop: {type: 'boolean', default: false, description: 'Loop'},
} as const satisfies InteractivitySchema;
