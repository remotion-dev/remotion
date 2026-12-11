import React from 'react';
import {Img} from 'remotion';

const photoStyle: React.CSSProperties = {
	width: '100%',
	height: '100%',
	objectFit: 'cover',
};

export const BuildingScene: React.FC = () => (
	<Img
		alt="Blue building"
		crossOrigin="anonymous"
		src="https://remotion.media/transitions/blue-building-e770c8714b1c.jpg"
		style={photoStyle}
	/>
);

export const LandscapeScene: React.FC = () => (
	<Img
		alt="Pink landscape"
		crossOrigin="anonymous"
		src="https://remotion.media/transitions/pink-landscape-e8c0d42d20bf.jpg"
		style={photoStyle}
	/>
);
