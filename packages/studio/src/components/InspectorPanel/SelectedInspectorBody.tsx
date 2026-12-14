import React from 'react';
import {getStudioExperimentalNewLayout} from '../../helpers/studio-runtime-config';
import {VERTICAL_SCROLLBAR_CLASSNAME} from '../Menu/is-menu-item';
import {selectedContainer} from './styles';

export const SelectedInspectorBody: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	// In the new layout the selection and its heading scroll in one viewport.
	if (getStudioExperimentalNewLayout()) {
		return children;
	}

	return (
		<div style={selectedContainer} className={VERTICAL_SCROLLBAR_CLASSNAME}>
			{children}
		</div>
	);
};
