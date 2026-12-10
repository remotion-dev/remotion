let experimentalNewLayout: boolean | null = null;

export const setExperimentalNewLayout = (enabled: boolean) => {
	if (typeof enabled !== 'boolean') {
		throw new TypeError('Config.setExperimentalNewLayout() expects a boolean');
	}

	experimentalNewLayout = enabled;
};

export const getConfiguredExperimentalNewLayout = () => experimentalNewLayout;
export const getExperimentalNewLayout = () => experimentalNewLayout ?? false;
export const resetExperimentalNewLayout = () => {
	experimentalNewLayout = null;
};
