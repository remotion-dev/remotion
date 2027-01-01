export type LutName =
	| 'warm'
	| 'cool'
	| 'tealOrange'
	| 'film'
	| 'matte'
	| 'highContrast'
	| 'blackAndWhite'
	| 'sepia'
	| 'bleachBypass'
	| 'dayForNight'
	| 'vintage'
	| 'moody';

export const lutSamples = ['street', 'city', 'sunset'] as const;

export const lutList: {
	readonly name: LutName;
	readonly title: string;
	readonly description: string;
}[] = [
	{
		name: 'warm',
		title: 'Warm',
		description: 'Golden white balance with soft highlights',
	},
	{
		name: 'cool',
		title: 'Cool',
		description: 'Blue white balance with clean, crisp tones',
	},
	{
		name: 'tealOrange',
		title: 'Teal and orange',
		description: 'Teal shadows and orange highlights for a blockbuster look',
	},
	{
		name: 'film',
		title: 'Film',
		description: 'Soft highlight roll-off, muted greens and gentle contrast',
	},
	{
		name: 'matte',
		title: 'Matte',
		description: 'Lifted blacks and reduced saturation for a faded finish',
	},
	{
		name: 'highContrast',
		title: 'High contrast',
		description: 'Deep shadows, bright highlights and vivid colors',
	},
	{
		name: 'blackAndWhite',
		title: 'Black and white',
		description: 'Contrasty monochrome conversion',
	},
	{
		name: 'sepia',
		title: 'Sepia',
		description: 'Brown-toned monochrome like an aged photograph',
	},
	{
		name: 'bleachBypass',
		title: 'Bleach bypass',
		description: 'Desaturated colors with harsh, silvery contrast',
	},
	{
		name: 'dayForNight',
		title: 'Day for night',
		description: 'Turns daylight footage into a blue moonlit scene',
	},
	{
		name: 'vintage',
		title: 'Vintage',
		description: 'Faded warm tones with yellowed highlights',
	},
	{
		name: 'moody',
		title: 'Moody',
		description: 'Darker midtones with subdued greens and blues',
	},
];

export const getLutSlug = (name: LutName) =>
	name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

export const getLutPreview = (
	name: LutName | null,
	sample: (typeof lutSamples)[number],
) =>
	`https://remotion.media/luts/previews/${name === null ? 'original' : getLutSlug(name)}-${sample}.jpg`;
