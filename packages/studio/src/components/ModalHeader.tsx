import React, {useCallback, useContext} from 'react';
import {DIVIDER_BORDER, WHITE} from '../helpers/colors';
import {SetSelectedModalContext} from '../state/modals';
import {Flex} from './layout';
import {CancelButton} from './NewComposition/CancelButton';

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	alignItems: 'center',
	padding: '12px 16px',
	width: '100%',
	borderBottom: DIVIDER_BORDER,
};

const titleStyle: React.CSSProperties = {
	color: WHITE,
	fontSize: 14,
	minWidth: 0,
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
};

const icon: React.CSSProperties = {
	height: 20,
	width: 20,
};

export const ModalHeader: React.FC<{
	readonly rightAction?: React.ReactNode;
	readonly title: string;
	readonly onClose?: () => void;
}> = ({rightAction, title, onClose}) => {
	const {setSelectedModal} = useContext(SetSelectedModalContext);

	const onPress = useCallback(() => {
		setSelectedModal(null);
	}, [setSelectedModal]);

	return (
		<div style={container}>
			<div style={titleStyle}>{title}</div>
			<Flex />
			{rightAction}
			<CancelButton
				aria-label="Close dialog"
				style={icon}
				onPress={onClose ?? onPress}
			/>
		</div>
	);
};
