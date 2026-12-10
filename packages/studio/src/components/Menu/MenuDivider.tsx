import React from 'react';
import {getDividerColor, WHITE_ALPHA_05} from '../../helpers/colors';

const menuDivider: React.CSSProperties = {
	marginTop: 4,
	marginBottom: 4,
	height: 1,
	backgroundColor: getDividerColor(WHITE_ALPHA_05),
};

export const MenuDivider: React.FC = () => {
	return <div role="separator" style={menuDivider} />;
};
