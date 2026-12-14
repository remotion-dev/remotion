import {loadFonts, loadVariableFonts} from './base';

export const getInfo = () => ({
	fontFamily: 'Sofia Sans Semi Condensed',
	importName: 'SofiaSansSemiCondensed',
	version: 'v8',
	url: 'https://fonts.googleapis.com/css2?family=Sofia+Sans+Semi+Condensed:ital,wght@0,100;0,200;0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,100;1,200;1,300;1,400;1,500;1,600;1,700;1,800;1,900',
	unicodeRanges: {
		'cyrillic-ext':
			'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
		cyrillic: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
		greek:
			'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
		'latin-ext':
			'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
		latin:
			'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
	},
	fonts: {
		italic: {
			'100': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'200': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'300': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'400': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'500': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'600': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'700': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'800': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
			'900': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsAb5sOQA&skey=22f681120a8f16ef&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsJb5sOQA&skey=22f681120a8f16ef&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsOb5sOQA&skey=22f681120a8f16ef&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsDb5sOQA&skey=22f681120a8f16ef&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kRlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYu_G5idVi7uZ_TUgcRcadlYUDR2q370SdXQKsNb5s&skey=22f681120a8f16ef&v=v8',
			},
		},
		normal: {
			'100': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'200': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'300': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'400': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'500': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'600': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'700': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'800': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
			'900': {
				'cyrillic-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDpsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				cyrillic:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmB5sPd58&skey=1b7a3ab5f3320bf6&v=v8',
				greek:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmAJsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				'latin-ext':
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmDZsPd58&skey=1b7a3ab5f3320bf6&v=v8',
				latin:
					'https://fonts.gstatic.com/l/font?kit=46kTlaPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURm28cA7YLHsIVvoobEI1YO1i9CCtLdKrusGMmA5sP&skey=1b7a3ab5f3320bf6&v=v8',
			},
		},
	},
	subsets: ['cyrillic', 'cyrillic-ext', 'greek', 'latin', 'latin-ext'],
	variable: {
		axes: {
			wght: {
				min: 1,
				max: 1000,
			},
		},
		fontFaces: [
			{
				style: 'italic',
				weight: '1 1000',
				stretch: null,
				subset: 'cyrillic-ext',
				unicodeRange:
					'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k7laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYE_UaTncQ.woff2',
			},
			{
				style: 'italic',
				weight: '1 1000',
				stretch: null,
				subset: 'cyrillic',
				unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k7laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYE9EaTncQ.woff2',
			},
			{
				style: 'italic',
				weight: '1 1000',
				stretch: null,
				subset: 'greek',
				unicodeRange:
					'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k7laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYE80aTncQ.woff2',
			},
			{
				style: 'italic',
				weight: '1 1000',
				stretch: null,
				subset: 'latin-ext',
				unicodeRange:
					'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k7laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYE_kaTncQ.woff2',
			},
			{
				style: 'italic',
				weight: '1 1000',
				stretch: null,
				subset: 'latin',
				unicodeRange:
					'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k7laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWYE8EaT.woff2',
			},
			{
				style: 'normal',
				weight: '1 1000',
				stretch: null,
				subset: 'cyrillic-ext',
				unicodeRange:
					'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k9laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsW408l6X.woff2',
			},
			{
				style: 'normal',
				weight: '1 1000',
				stretch: null,
				subset: 'cyrillic',
				unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k9laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWc08l6X.woff2',
			},
			{
				style: 'normal',
				weight: '1 1000',
				stretch: null,
				subset: 'greek',
				unicodeRange:
					'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k9laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWA08l6X.woff2',
			},
			{
				style: 'normal',
				weight: '1 1000',
				stretch: null,
				subset: 'latin-ext',
				unicodeRange:
					'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k9laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsW008l6X.woff2',
			},
			{
				style: 'normal',
				weight: '1 1000',
				stretch: null,
				subset: 'latin',
				unicodeRange:
					'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
				src: 'https://fonts.gstatic.com/s/sofiasanssemicondensed/v8/46k9laPnUDrQoNsWDCGXXxYlujh5Wv0nwP4RwxURsWM08g.woff2',
			},
		],
		url: 'https://fonts.googleapis.com/css2?family=Sofia+Sans+Semi+Condensed:ital,wght@0,1..1000;1,1..1000',
	},
});

export const fontFamily = 'Sofia Sans Semi Condensed' as const;

type Variants = {
	italic: {
		weights:
			| '100'
			| '200'
			| '300'
			| '400'
			| '500'
			| '600'
			| '700'
			| '800'
			| '900';
		subsets: 'cyrillic' | 'cyrillic-ext' | 'greek' | 'latin' | 'latin-ext';
	};
	normal: {
		weights:
			| '100'
			| '200'
			| '300'
			| '400'
			| '500'
			| '600'
			| '700'
			| '800'
			| '900';
		subsets: 'cyrillic' | 'cyrillic-ext' | 'greek' | 'latin' | 'latin-ext';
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
		subsets: 'cyrillic' | 'cyrillic-ext' | 'greek' | 'latin' | 'latin-ext';
	};
	normal: {
		subsets: 'cyrillic' | 'cyrillic-ext' | 'greek' | 'latin' | 'latin-ext';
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
