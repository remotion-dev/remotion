import {BrowserSafeApis} from '@remotion/renderer/client';
import type {ChangeEvent} from 'react';
import React, {useCallback} from 'react';
import {Checkbox} from '../Checkbox';
import {Spacing} from '../layout';
import {label, optionRow, rightRow} from './layout';
import {OptionExplainerBubble} from './OptionExplainerBubble';
import {ServerRenderModalOutputName} from './RenderModalOutputName';

export const SeparateOutputOption: React.FC<{
	readonly option: 'separateAudioOption' | 'captionsToOption';
	readonly labelText: string;
	readonly defaultName: string;
	readonly outName: string | null;
	readonly setOutName: (value: string | null) => void;
	readonly validationMessage: string | null;
}> = ({
	option,
	labelText,
	defaultName,
	outName,
	setOutName,
	validationMessage,
}) => {
	const onChange = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			setOutName(e.target.checked ? defaultName : null);
		},
		[defaultName, setOutName],
	);

	return (
		<>
			<div style={optionRow}>
				<div style={label}>
					{labelText}
					<Spacing x={0.5} />
					<OptionExplainerBubble id={option} />
				</div>
				<label style={rightRow} aria-label={labelText}>
					<Checkbox
						disabled={false}
						checked={outName !== null}
						onChange={onChange}
						name={BrowserSafeApis.options[option].cliFlag}
					/>
				</label>
			</div>

			{outName === null ? null : (
				<ServerRenderModalOutputName
					label={`${labelText} to`}
					outName={outName}
					setOutName={setOutName}
					validationMessage={validationMessage}
				/>
			)}
		</>
	);
};
