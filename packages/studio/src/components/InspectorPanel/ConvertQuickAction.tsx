import React from 'react';
import {CURRENT_COLOR} from '../../helpers/colors';
import {openInRemotionConvert} from '../../helpers/open-in-remotion-convert';
import {RemotionConvertIcon} from '../../icons/remotion-convert';
import {InspectorQuickAction, inspectorActionIconStyle} from './common';

const convertArrowStyle: React.CSSProperties = {
	display: 'inline-block',
	height: 12,
	marginLeft: 4,
	verticalAlign: -2,
	width: 12,
};

export const ConvertQuickAction: React.FC<{readonly src: string}> = ({src}) => (
	<InspectorQuickAction
		disabled={false}
		onClick={() => openInRemotionConvert({src})}
		renderIcon={(color) => (
			<RemotionConvertIcon color={color} style={inspectorActionIconStyle} />
		)}
	>
		Convert
		<svg aria-hidden="true" viewBox="0 0 16 16" style={convertArrowStyle}>
			<path
				d="M4 12 12 4M6 4h6v6"
				fill="none"
				stroke={CURRENT_COLOR}
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.5"
			/>
		</svg>
	</InspectorQuickAction>
);
