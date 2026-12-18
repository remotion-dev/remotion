import {expect, test} from 'bun:test';
import {NoReactInternals} from 'remotion/no-react';
import {getRenderModalWarnings} from '../components/RenderModal/get-render-modal-warnings';

test('Hides CLI prop warnings in schema mode', () => {
	const warnings = getRenderModalWarnings({
		cliProps: {title: 'Hello'},
		serializedJSON: null,
		propsEditType: 'default-props',
	});

	expect(warnings).toStrictEqual([]);
});

test('Lists CLI and serialization warnings in JSON mode', () => {
	const warnings = getRenderModalWarnings({
		cliProps: {title: 'Hello'},
		serializedJSON: NoReactInternals.serializeJSONWithSpecialTypes({
			data: {
				date: new Date('2026-01-01'),
				file: '/static/logo.png',
				map: new Map(),
				set: new Set(),
			},
			indent: 2,
			staticBase: '/static',
		}),
		propsEditType: 'default-props',
	});

	expect(warnings).toStrictEqual([
		{
			id: 'input-props-override',
			message:
				'The data that was passed using --props takes priority over the data you enter here.',
		},
		{
			id: 'custom-date-used',
			message:
				'There is a Date in the schema which was serialized. Note the custom syntax.',
		},
		{
			id: 'static-file-used',
			message:
				'There is a staticFile() in the schema which was serialized. Note the custom syntax.',
		},
		{
			id: 'map-used',
			message:
				'A `Map` was used in the schema which can not be serialized to JSON.',
		},
		{
			id: 'set-used',
			message:
				'A `Set` was used in the schema which can not be serialized to JSON.',
		},
	]);
});
