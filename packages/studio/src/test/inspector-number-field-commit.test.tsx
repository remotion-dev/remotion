import {afterEach, expect, test} from 'bun:test';
import type {SchemaFieldInfo} from '@remotion/studio-shared';
import {act, cleanup, fireEvent, render} from '@testing-library/react';
import {useState} from 'react';
import {MultiSequenceNumberField} from '../components/InspectorPanel/MultiSequenceNumberField';
import {TimelineRotationField} from '../components/Timeline/TimelineRotationField';
import {TimelineTransformOriginField} from '../components/Timeline/TimelineTransformOriginField';
import {TimelineTranslateField} from '../components/Timeline/TimelineTranslateField';

afterEach(cleanup);

const editAxis = async (label: string, text: string | null) => {
	const button = document.querySelector(
		`button[aria-label="${label}"]`,
	) as HTMLButtonElement;
	fireEvent.keyDown(button, {key: 'Enter'});
	const input = document.querySelector(
		`input[aria-label="${label}"]`,
	) as HTMLInputElement;
	const shownValue = input.value;
	if (text !== null) {
		fireEvent.input(input, {target: {value: text}});
	}

	await act(async () => {
		fireEvent.blur(input);
		await Promise.resolve();
	});
	return shownValue;
};

test('focusing and leaving an Offset axis does not rewrite translate', async () => {
	const field: SchemaFieldInfo = {
		key: 'style.translate',
		description: 'Offset',
		typeName: 'translate',
		rowHeight: 22,
		fieldSchema: {type: 'translate', default: '0px 0px', description: 'Offset'},
		group: 'transforms',
	};
	const Field: React.FC<{
		readonly code: string;
		readonly saves: unknown[];
	}> = ({code, saves}) => {
		const [preview, setPreview] = useState<unknown>(null);
		return (
			<TimelineTranslateField
				field={field}
				propStatus={{
					status: 'static',
					codeValue: code,
					keyframeDisplayOffsetAdjustment: null,
				}}
				effectiveValue={preview ?? code}
				onSave={(value) => {
					saves.push(value);
					return Promise.resolve();
				}}
				onDragValueChange={setPreview}
				onDragEnd={(reason) => {
					if (reason === 'cancel') {
						setPreview(null);
					}
				}}
			/>
		);
	};

	for (const code of ['10.25px 5px', '10px']) {
		const saves: unknown[] = [];
		render(<Field code={code} saves={saves} />);
		expect(await editAxis('Offset X', null)).toBe(code.split('px')[0]);
		await editAxis('Offset Y', null);
		expect(saves).toEqual([]);

		await editAxis('Offset X', '12');
		expect(saves).toEqual([code === '10px' ? '12px 0px' : '12px 5px']);
		cleanup();
	}
});

test('focusing and leaving Rotation or Origin does not rewrite the code', async () => {
	const rotationField: SchemaFieldInfo = {
		key: 'style.rotate',
		description: 'Rotation',
		typeName: 'rotation-css',
		rowHeight: 22,
		fieldSchema: {type: 'rotation-css', step: 1, default: '0deg'},
		group: 'transforms',
	};
	const originField: SchemaFieldInfo = {
		key: 'style.transformOrigin',
		description: 'Origin',
		typeName: 'transform-origin',
		rowHeight: 22,
		fieldSchema: {type: 'transform-origin', step: 1, default: '50% 50%'},
		group: 'transforms',
	};
	const Field: React.FC<{
		readonly kind: 'rotation' | 'origin';
		readonly code: string;
		readonly saves: unknown[];
	}> = ({kind, code, saves}) => {
		const [preview, setPreview] = useState<unknown>(null);
		const props = {
			propStatus: {
				status: 'static' as const,
				codeValue: code,
				keyframeDisplayOffsetAdjustment: null,
			},
			effectiveValue: preview ?? code,
			onSave: (value: unknown) => {
				saves.push(value);
				return Promise.resolve();
			},
			onDragValueChange: setPreview,
			onDragEnd: (reason: 'commit' | 'cancel') => {
				if (reason === 'cancel') {
					setPreview(null);
				}
			},
		};
		return kind === 'rotation' ? (
			<TimelineRotationField field={rotationField} {...props} />
		) : (
			<TimelineTransformOriginField field={originField} {...props} />
		);
	};

	for (const code of ['0.25turn', '45.50deg', '10.25deg']) {
		const saves: unknown[] = [];
		render(<Field kind="rotation" code={code} saves={saves} />);
		await editAxis('Rotation Z', null);
		expect({code, saves}).toEqual({code, saves: []});
		await editAxis('Rotation Z', '12');
		expect(saves).toEqual(['12deg']);
		cleanup();
	}

	for (const code of ['center', 'left top', '50%', '10.125% 20%']) {
		const saves: unknown[] = [];
		render(<Field kind="origin" code={code} saves={saves} />);
		await editAxis('Transform origin X', null);
		await editAxis('Transform origin Y', null);
		expect({code, saves}).toEqual({code, saves: []});
		await editAxis('Transform origin X', '20');
		expect(saves.length).toBe(1);
		cleanup();
	}
});

test('typing the first value into a Mixed field saves it to every layer', async () => {
	const field: SchemaFieldInfo = {
		key: 'volume',
		description: 'Volume',
		typeName: 'number',
		rowHeight: 22,
		fieldSchema: {
			type: 'number',
			default: 1,
			min: 0,
			max: 1,
			step: 0.01,
			description: 'Volume',
			hiddenFromList: false,
		},
		group: 'controls',
	};
	const saves: unknown[][] = [];
	render(
		<MultiSequenceNumberField
			field={field}
			values={[1, 0.5]}
			onPreview={() => undefined}
			onSave={(values) => {
				saves.push(values);
				return Promise.resolve();
			}}
			onClear={() => undefined}
		/>,
	);
	expect(
		document.querySelector('button[aria-label="Volume"]')?.textContent,
	).toBe('Mixed');

	expect(await editAxis('Volume', null)).toBe('1');
	expect(saves).toEqual([]);

	await editAxis('Volume', '1');
	expect(saves).toEqual([[1, 1]]);
});
