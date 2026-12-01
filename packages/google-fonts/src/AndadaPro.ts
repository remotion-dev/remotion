import {loadFonts, loadVariableFonts} from './base';

export const getInfo = () => ({
	fontFamily: 'Andada Pro',
	importName: 'AndadaPro',
	version: 'v26',
	url: 'https://fonts.googleapis.com/css2?family=Andada+Pro:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,500;1,600;1,700;1,800',
	unicodeRanges: {
		vietnamese:
			'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
		'latin-ext':
			'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
		latin:
			'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
	},
	fonts: {
		italic: {
			'400': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypoQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NyppQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypnQP8&skey=1bdf72fc9d6f1987&v=v26',
			},
			'500': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypoQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NyppQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypnQP8&skey=1bdf72fc9d6f1987&v=v26',
			},
			'600': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypoQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NyppQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypnQP8&skey=1bdf72fc9d6f1987&v=v26',
			},
			'700': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypoQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NyppQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypnQP8&skey=1bdf72fc9d6f1987&v=v26',
			},
			'800': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypoQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NyppQP9Fsg&skey=1bdf72fc9d6f1987&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy1U5Qi9-SuOEhPe4LtAIxwRrn9L22O2yYBRmdffLPv1xUOFTpekHz7NypnQP8&skey=1bdf72fc9d6f1987&v=v26',
			},
		},
		normal: {
			'400': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijexplWPs&skey=9a9f01fa040d2fe1&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijehplWPs&skey=9a9f01fa040d2fe1&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijdBpl&skey=9a9f01fa040d2fe1&v=v26',
			},
			'500': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijexplWPs&skey=9a9f01fa040d2fe1&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijehplWPs&skey=9a9f01fa040d2fe1&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijdBpl&skey=9a9f01fa040d2fe1&v=v26',
			},
			'600': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijexplWPs&skey=9a9f01fa040d2fe1&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijehplWPs&skey=9a9f01fa040d2fe1&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijdBpl&skey=9a9f01fa040d2fe1&v=v26',
			},
			'700': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijexplWPs&skey=9a9f01fa040d2fe1&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijehplWPs&skey=9a9f01fa040d2fe1&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijdBpl&skey=9a9f01fa040d2fe1&v=v26',
			},
			'800': {
				vietnamese:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijexplWPs&skey=9a9f01fa040d2fe1&v=v26',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijehplWPs&skey=9a9f01fa040d2fe1&v=v26',
				latin:
					'https://fonts.gstatic.com/l/font?kit=Hhy7U5Qi9-SuOEhPe4LtKoVCuWGURPcg3DPJBe0XNkw3vn6Uuz1L2DijdBpl&skey=9a9f01fa040d2fe1&v=v26',
			},
		},
	},
	subsets: ['latin', 'latin-ext', 'vietnamese'],
	variable: {
		axes: {
			wght: {
				min: 400,
				max: 840,
			},
		},
		fontFaces: [
			{
				style: 'italic',
				weight: '400 840',
				stretch: null,
				subset: 'vietnamese',
				unicodeRange:
					'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
				src: 'https://fonts.gstatic.com/s/andadapro/v26/HhyTU5Qi9-SuOEhPe4LtAIxaRZEMx_E.woff2',
			},
			{
				style: 'italic',
				weight: '400 840',
				stretch: null,
				subset: 'latin-ext',
				unicodeRange:
					'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
				src: 'https://fonts.gstatic.com/s/andadapro/v26/HhyTU5Qi9-SuOEhPe4LtAIxaRJEMx_E.woff2',
			},
			{
				style: 'italic',
				weight: '400 840',
				stretch: null,
				subset: 'latin',
				unicodeRange:
					'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
				src: 'https://fonts.gstatic.com/s/andadapro/v26/HhyTU5Qi9-SuOEhPe4LtAIxaSpEM.woff2',
			},
			{
				style: 'normal',
				weight: '400 840',
				stretch: null,
				subset: 'vietnamese',
				unicodeRange:
					'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
				src: 'https://fonts.gstatic.com/s/andadapro/v26/HhyRU5Qi9-SuOEhPe4LtAIZqSIkI.woff2',
			},
			{
				style: 'normal',
				weight: '400 840',
				stretch: null,
				subset: 'latin-ext',
				unicodeRange:
					'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
				src: 'https://fonts.gstatic.com/s/andadapro/v26/HhyRU5Qi9-SuOEhPe4LtAIdqSIkI.woff2',
			},
			{
				style: 'normal',
				weight: '400 840',
				stretch: null,
				subset: 'latin',
				unicodeRange:
					'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
				src: 'https://fonts.gstatic.com/s/andadapro/v26/HhyRU5Qi9-SuOEhPe4LtAIlqSA.woff2',
			},
		],
		url: 'https://fonts.googleapis.com/css2?family=Andada+Pro:ital,wght@0,400..840;1,400..840',
	},
});

export const fontFamily = 'Andada Pro' as const;

type Variants = {
	italic: {
		weights: '400' | '500' | '600' | '700' | '800';
		subsets: 'latin' | 'latin-ext' | 'vietnamese';
	};
	normal: {
		weights: '400' | '500' | '600' | '700' | '800';
		subsets: 'latin' | 'latin-ext' | 'vietnamese';
	};
};

export const loadFont = <T extends keyof Variants>(
	style?: T,
	options?: {
		weights?: Variants[T]['weights'][];
		subsets?: Variants[T]['subsets'][];
		document?: Document;
		ignoreTooManyRequestsWarning?: boolean;
	},
) => {
	return loadFonts(getInfo(), style, options);
};

type VariableVariants = {
	italic: {
		subsets: 'latin' | 'latin-ext' | 'vietnamese';
	};
	normal: {
		subsets: 'latin' | 'latin-ext' | 'vietnamese';
	};
};

export const loadVariableFont = <T extends keyof VariableVariants>(
	style: T,
	options: {
		subsets: VariableVariants[T]['subsets'][];
		document?: Document;
		ignoreTooManyRequestsWarning?: boolean;
	},
) => {
	return loadVariableFonts(getInfo(), style, options);
};
