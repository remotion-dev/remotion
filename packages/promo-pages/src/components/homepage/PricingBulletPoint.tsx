import React from 'react';
import {Supported} from '../SupportStatus';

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
				{checked ? (
					<Supported />
				) : (
					<span
						aria-hidden="true"
						style={{
							width: 20,
							height: 20,
							borderRadius: '50%',
							backgroundColor: 'var(--footer-border)',
							flexShrink: 0,
						}}
					/>
				)}
			</span>
			<div className={'fontbrand text-lg	'}>
				{text}
				{children}
			</div>
		</div>
	);
};
