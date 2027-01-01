import React, {useState} from 'react';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {InputDragger} from './NewComposition/InputDragger';
import type {SettingId} from './settings-catalog';
import {settingsCatalog} from './settings-catalog';
import {SettingsRow} from './SettingsRow';

export const SettingsNumber: React.FC<{
	readonly settingId: SettingId;
	readonly value: number;
	readonly onValueChanged: React.Dispatch<React.SetStateAction<number>>;
	readonly min: number;
	readonly max: number | null;
	readonly step: number;
}> = ({settingId, value, onValueChanged, min, max, step}) => {
	const isBrowserStudio = getBrowserStudioOperations() !== null;
	const [preview, setPreview] = useState<number | null>(null);
	const displayValue = preview ?? value;
	const onChange = isBrowserStudio ? setPreview : onValueChanged;
	return (
		<SettingsRow settingId={settingId}>
			<InputDragger
				aria-label={`${settingsCatalog[settingId].name}: ${displayValue}`}
				value={displayValue}
				min={min}
				max={max ?? undefined}
				step={step}
				status="ok"
				rightAlign
				placeholder=""
				buttonStyle={{width: 180, textAlign: 'right'}}
				onValueChangeCancel={isBrowserStudio ? () => setPreview(null) : null}
				onValueChange={onChange}
				onValueChangeEnd={
					isBrowserStudio
						? (next) => {
								setPreview(null);
								if (next !== value) onValueChanged(next);
							}
						: undefined
				}
				onTextChange={(text) => {
					const parsed = step < 1 ? parseFloat(text) : parseInt(text, 10);
					if (!Number.isNaN(parsed)) {
						onChange(Math.min(max ?? Infinity, Math.max(min, parsed)));
					}
				}}
			/>
		</SettingsRow>
	);
};
