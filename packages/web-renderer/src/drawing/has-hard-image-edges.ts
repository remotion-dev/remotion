// Chrome's software compositor rounds a quad to pixel centers instead of
// blending across its fractional edge. Probe that behavior once, without
// reading from the composition canvas or allocating another WebGL context.
let hardEdges: boolean | null = null;
export const hasHardImageEdges = () => {
	if (hardEdges !== null) return hardEdges;
	const source = new OffscreenCanvas(3, 3);
	const fill = source.getContext('2d');
	const target = new OffscreenCanvas(8, 8).getContext('2d');
	if (!fill || !target) return false;
	fill.fillRect(0, 0, 3, 3);
	target.drawImage(source, 0, 0, 4.5, 3);
	hardEdges = target.getImageData(4, 1, 1, 1).data[3] === 255;
	return hardEdges;
};

// Software Chromium sampled transparent allocation padding outside render
// passes until chromium/src@381d8035c72d. Chrome 161 clamps to the content.
export const supportsProjectedGroups = (agent: string) => {
	const chrome = /(?:Chrome|Chromium)\/(\d+)/.exec(agent);
	return chrome !== null && (Number(chrome[1]) >= 161 || !hasHardImageEdges());
};
