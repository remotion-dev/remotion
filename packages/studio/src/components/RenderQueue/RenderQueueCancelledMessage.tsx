import React from 'react';
import {renderQueueItemSubtitleStyle} from './item-style';

const cancelledStyle: React.CSSProperties = {
	...renderQueueItemSubtitleStyle,
	cursor: 'default',
};

export const RenderQueueCancelledMessage: React.FC = () => {
	return <span style={cancelledStyle}>Cancelled</span>;
};
