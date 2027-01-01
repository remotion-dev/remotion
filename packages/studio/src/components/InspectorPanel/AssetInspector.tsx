import React from 'react';
import {CurrentAsset} from '../CurrentAsset';
import {inspectorOverviewSection} from './styles';

export const AssetInspector: React.FC<{
	readonly readOnlyStudio: boolean;
}> = ({readOnlyStudio}) => {
	return (
		<div style={inspectorOverviewSection}>
			<CurrentAsset readOnlyStudio={readOnlyStudio} />
		</div>
	);
};
