import React, {useEffect, useState} from 'react';
import {LIGHT_TEXT} from '../helpers/colors';
import {Spinner} from './Spinner';

const spinnerSize = 14;

const spinner: React.CSSProperties = {
	opacity: 0.8,
	position: 'relative',
	width: spinnerSize,
};

const useIsBuilding = () => {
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

	return isBuilding;
};

export const MenuBuildLine: React.FC = () => {
	const isBuilding = useIsBuilding();

	return (
		<div
			className="__remotion-build-line"
			role="progressbar"
			aria-label="Building project"
			aria-hidden={!isBuilding}
		/>
	);
};

export const MenuBuildIndicator: React.FC<{
	readonly reserveSpace: boolean;
}> = ({reserveSpace}) => {
	const isBuilding = useIsBuilding();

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
