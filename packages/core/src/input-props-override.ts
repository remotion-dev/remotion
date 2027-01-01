const getKey = () => {
	return `remotion_inputPropsOverride` + window.location.origin;
};

export const getInputPropsOverride = (): Record<string, unknown> | null => {
	let override: string | null;
	try {
		if (typeof localStorage === 'undefined') return null;
		override = localStorage.getItem(getKey());
	} catch {
		// Reading the storage throws in a document without one, such as a
		// sandboxed iframe.
		return null;
	}

	if (!override) return null;

	return JSON.parse(override);
};

export const setInputPropsOverride = (
	override: Record<string, unknown> | null,
) => {
	if (typeof localStorage === 'undefined') return;

	if (override === null) {
		localStorage.removeItem(getKey());
		return;
	}

	localStorage.setItem(getKey(), JSON.stringify(override));
};
