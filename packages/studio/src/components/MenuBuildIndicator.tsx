import React, {useEffect, useState} from 'react';
import {LIGHT_TEXT} from '../helpers/colors';
import {Spinner} from './Spinner';

const spinnerSize = 14;

const spinner: React.CSSProperties = {
	opacity: 0.8,
	position: 'relative',
	width: spinnerSize,
};

export const MenuBuildIndicator: React.FC<{
	readonly reserveSpace: boolean;
}> = ({reserveSpace}) => {
	const [isBuilding, setIsBuilding] = useState(false);

	useEffect(() => {
		window.remotion_isBuilding = () => {
			setIsBuilding(true);
		};

		window.remotion_finishedBuilding = () => {
			setIsBuilding(false);
		};

		return () => {
			window.remotion_isBuilding = undefined;
			window.remotion_finishedBuilding = undefined;
		};
	}, []);

	if (!isBuilding && !reserveSpace) {
		return null;
	}

	return (
		<div style={spinner}>
			{isBuilding ? (
				<Spinner duration={0.5} size={spinnerSize} color={LIGHT_TEXT} />
			) : null}
		</div>
	);
};
