export const getConvertOutputPath = ({
	outputHash,
	job,
}: {
	outputHash: string;
	job: {readonly id: string; readonly outName: string};
}) => {
	const fileName = job.outName.split(/[/\\]/).at(-1) ?? job.outName;
	return `${outputHash}/convert/${encodeURIComponent(job.id)}/${encodeURIComponent(fileName)}`;
};
