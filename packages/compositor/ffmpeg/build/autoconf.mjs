export const getAutoconfEnv = () => {
	const env = {...process.env};
	for (const variable of ['CFLAGS', 'CXXFLAGS']) {
		const flags = env[variable];
		if (
			flags !== undefined &&
			!/(?:^|\s)-O(?:\d+|fast|[gsz])?(?:\s|$)/.test(flags)
		) {
			env[variable] = [flags, '-O2'].filter(Boolean).join(' ');
		}
	}

	return env;
};
