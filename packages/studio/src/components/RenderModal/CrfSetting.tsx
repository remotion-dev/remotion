import type {Codec} from '@remotion/renderer';
import type {AvailableOptions} from '@remotion/renderer/client';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {useState} from 'react';
import {NumberSetting} from './NumberSetting';

export const useCrfState = ({
	codec,
	defaultCrf,
	retryCrf,
}: {
	codec: Codec;
	defaultCrf: number | null;
	retryCrf: number | null;
}) => {
	const [state, setState] = useState<Partial<Record<Codec, number>>>(() =>
		retryCrf === null ? {} : {[codec]: retryCrf},
	);
	const codecDefault = BrowserSafeApis.getDefaultCrfForCodec(codec);
	const fallback = codecDefault === null ? null : (defaultCrf ?? codecDefault);
	const range = BrowserSafeApis.getValidCrfRanges(codec);

	const setCrf: React.Dispatch<React.SetStateAction<number>> = (updater) => {
		setState((q) => {
			const val = q[codec] ?? fallback;
			if (val === null) {
				throw new TypeError(`Got unexpected codec "${codec}"`);
			}

			return {
				...q,
				[codec]: typeof updater === 'number' ? updater : updater(val),
			};
		});
	};

	return {
		crf: state[codec] ?? fallback,
		setCrf,
		minCrf: range[0],
		maxCrf: range[1],
	};
};

export const CrfSetting: React.FC<{
	crf: number;
	setCrf: React.Dispatch<React.SetStateAction<number>>;
	min: number;
	max: number;
	option: AvailableOptions;
}> = ({crf, setCrf, min, max, option}) => {
	return (
		<NumberSetting
			min={min}
			max={max}
			name="CRF"
			onValueChanged={setCrf}
			value={crf}
			step={1}
			hint={option}
		/>
	);
};
