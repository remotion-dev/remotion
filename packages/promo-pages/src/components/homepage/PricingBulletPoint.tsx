import React from 'react';
import {NotSupported, Supported} from '../SupportStatus';

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	alignItems: 'flex-start',
	gap: '10px',
};

export const PricingBulletPoint: React.FC<{
	readonly text: React.ReactNode;
	readonly checked: boolean;
	readonly children?: React.ReactNode;
}> = ({text, checked, children}) => {
	return (
		<div style={container}>
			<span style={{display: 'flex', marginTop: 4}}>
				{checked ? <Supported /> : <NotSupported />}
			</span>
			<div className={'fontbrand text-lg	'}>
				{text}
				{children}
			</div>
		</div>
	);
};
