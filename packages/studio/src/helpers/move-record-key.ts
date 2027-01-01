// Used to carry state saved per composition or asset over to a new name.
export const moveRecordKey = <T>(
	record: Record<string, T>,
	from: string,
	to: string,
): Record<string, T> => {
	if (!(from in record) || from === to) {
		return record;
	}

	const {[from]: moved, ...rest} = record;
	return {...rest, [to]: moved};
};
