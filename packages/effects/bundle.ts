import path from 'path';
import {build} from 'bun';

if (process.env.NODE_ENV !== 'production') {
	throw new Error('This script must be run using NODE_ENV=production');
}

const effectEntrypoints = [
	'src/index.ts',
	'src/barrel-distortion.ts',
	'src/bevel-alpha.ts',
	'src/blur.ts',
	'src/burlap.ts',
	'src/checkerboard.ts',
	'src/chromatic-aberration.ts',
	'src/color-correction.ts',
	'src/color-key.ts',
	'src/brightness.ts',
	'src/contrast.ts',
	'src/contour-lines.ts',
	'src/curves.ts',
	'src/drop-shadow.ts',
	'src/duotone.ts',
	'src/emboss.ts',
	'src/evolve.ts',
	'src/exposure.ts',
	'src/film-burn.ts',
	'src/fisheye.ts',
	'src/flannel.ts',
	'src/fractal-noise.ts',
	'src/corner-pin.ts',
	'src/cylinder.ts',
	'src/glow.ts',
	'src/grayscale.ts',
	'src/gridlines.ts',
	'src/halftone-linear-gradient.ts',
	'src/halftone.ts',
	'src/hue.ts',
	'src/dot-grid.ts',
	'src/pixel-dissolve.ts',
	'src/pixelate.ts',
	'src/invert.ts',
	'src/iris-wipe.ts',
	'src/lines.ts',
	'src/liquid-contours.ts',
	'src/linear-gradient.ts',
	'src/linear-gradient-tint.ts',
	'src/linear-progressive-blur.ts',
	'src/linear-progressive-pixelate.ts',
	'src/light-leak.ts',
	'src/light-trail.ts',
	'src/lightning.ts',
	'src/lens-blur.ts',
	'src/levels.ts',
	'src/long-shadows.ts',
	'src/lut.ts',
	'src/magnify.ts',
	'src/mirror.ts',
	'src/noise.ts',
	'src/noise-displacement.ts',
	'src/outline.ts',
	'src/page-turn.ts',
	'src/paper.ts',
	'src/roughen-edges.ts',
	'src/pattern.ts',
	'src/radial-progressive-blur.ts',
	'src/radial-progressive-pixelate.ts',
	'src/radial-wipe.ts',
	'src/rain-fall.ts',
	'src/region-blur.ts',
	'src/repeating-linear-gradient.ts',
	'src/rings.ts',
	'src/saturation.ts',
	'src/scanlines.ts',
	'src/scale.ts',
	'src/shadows-highlights.ts',
	'src/shatter.ts',
	'src/shine.ts',
	'src/shrinkwrap.ts',
	'src/skew.ts',
	'src/speckle.ts',
	'src/snow-fall.ts',
	'src/sphere.ts',
	'src/starburst.ts',
	'src/tear.ts',
	'src/thermal-vision.ts',
	'src/tile.ts',
	'src/tint.ts',
	'src/translate.ts',
	'src/turbulent-displace.ts',
	'src/tv-signal-off.ts',
	'src/venetian-blinds.ts',
	'src/vibrance.ts',
	'src/vignette.ts',
	'src/wave.ts',
	'src/waves.ts',
	'src/zigzag.ts',
	'src/white-balance.ts',
	'src/white-noise.ts',
	'src/zoom-blur.ts',
];

console.time('Generated.');
for (const outputDirectory of ['dist/esm', 'dist/esm/preview']) {
	const output = await build({
		entrypoints: effectEntrypoints,
		naming: {entry: '[name].mjs', chunk: '[name]-[hash].mjs'},
		// Share runtime caches within each build while isolating preview modules.
		splitting: true,
		modulePreload: false,
		external: [
			'remotion',
			'remotion/no-react',
			'react',
			'react/jsx-runtime',
			'react/jsx-dev-runtime',
			'react-dom',
		],
	});

	if (!output.success) {
		console.log(output.logs.join('\n'));
		process.exit(1);
	}

	for (const file of output.outputs) {
		const str = await file.text();
		const out = path.join(outputDirectory, file.path);
		await Bun.write(out, str);
	}
}

console.timeEnd('Generated.');
