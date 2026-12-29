import React from 'react';
import {getStringBeforeSuffix} from './get-string-before-suffix';
import type {RenderType} from './RenderModalAdvanced';
import {SeparateOutputOption} from './SeparateOutputOption';

const container: React.CSSProperties = {
	flex: 1,
};

export const RenderModalCaptions: React.FC<{
	readonly renderMode: RenderType;
	readonly outName: string;
	readonly captionsTo: string | null;
	readonly setCaptionsTo: (value: string | null) => void;
	readonly validationMessage: string | null;
}> = ({renderMode, outName, captionsTo, setCaptionsTo, validationMessage}) => {
	const outputBaseName =
		renderMode === 'sequence'
			? outName.replace(/[/\\]+$/, '')
			: getStringBeforeSuffix(outName);

	return (
		<div style={container}>
			<SeparateOutputOption
				option="captionsToOption"
				labelText="Export captions"
				defaultName={`${outputBaseName}-captions.json`}
				outName={captionsTo}
				setOutName={setCaptionsTo}
				validationMessage={validationMessage}
			/>
		</div>
	);
};
