import React from 'react';
import {DIVIDER_BORDER} from '../helpers/colors';

const content: React.CSSProperties = {
	padding: 12,
	paddingRight: 12,
	flex: 1,
	fontSize: 13,
	minWidth: 500,
};

export const ModalFooterContainer: React.FC<{
	readonly children: React.ReactNode;
	readonly style?: React.CSSProperties;
	readonly noBorder?: boolean;
}> = ({children, noBorder, style}) => {
	return (
		<div
			style={{
				...content,
				...style,
				borderTop: noBorder ? undefined : DIVIDER_BORDER,
			}}
		>
			{children}
		</div>
	);
};
