import {Video} from '@remotion/media';
import {Easing, Img, interpolate, useCurrentFrame} from 'remotion';
import {BasicCaptions} from './basic-captions.element';

const presenterCorners = {borderRadius: '48%', cornerShape: 'squircle'};

const AnnouncementPage = () => {
	const frame = useCurrentFrame();

	return (
		<Img
			name="Announcement page"
			src="https://remotion.media/chatgpt-promo/dogs-page-8ab7b5b95970.png"
			style={{
				display: 'block',
				position: 'absolute',
				width: 1920,
				height: 'auto',
				translate: interpolate(
					frame,
					[0, 153, 254, 311, 351, 405, 461, 506],
					[
						'0px 0px',
						'0px 0px',
						'0px -887px',
						'0px -887px',
						'0px -1020px',
						'0px -1020px',
						'0px -1250px',
						'0px -1250px',
					],
					{
						easing: Easing.bezier(0.42, 0, 0.34, 1),
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					},
				),
			}}
		/>
	);
};

export const AcmeForDogs = () => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			overflow: 'hidden',
			background: 'white',
		}}
	>
		<AnnouncementPage />
		<Video
			name="Jonny"
			src="https://remotion.media/chatgpt-promo/graded/jonny-2b5fd2d1f6b9.mp4"
			muted
			objectFit="cover"
			style={{
				position: 'absolute',
				right: 48,
				bottom: 48,
				width: 316,
				height: 316,
				...presenterCorners,
				boxShadow: '0 5px 24px rgba(22, 23, 22, 0.18)',
				scale: 1.161,
				translate: '-56.3px -29.5px',
			}}
		/>
		<BasicCaptions
			name="Basic Captions"
			width={1140}
			combineTokensWithinMilliseconds={60000}
			style={{position: 'absolute', left: 390, bottom: 48}}
			captions={[
				{
					text: 'Today,',
					startMs: 215,
					endMs: 515,
					timestampMs: 365,
					confidence: 0.6634,
				},
				{
					text: ' we',
					startMs: 635,
					endMs: 695,
					timestampMs: 665,
					confidence: 0.9901,
				},
				{
					text: ' are',
					startMs: 775,
					endMs: 855,
					timestampMs: 815,
					confidence: 0.9639,
				},
				{
					text: ' incredibly',
					startMs: 935,
					endMs: 1456,
					timestampMs: 1196,
					confidence: 0.9946,
				},
				{
					text: ' excited',
					startMs: 1536,
					endMs: 1956,
					timestampMs: 1746,
					confidence: 0.9983,
					pageBreakAfter: true,
				},
				{
					text: ' to',
					startMs: 2076,
					endMs: 2156,
					timestampMs: 2116,
					confidence: 0.9983,
				},
				{
					text: ' announce',
					startMs: 2236,
					endMs: 2536,
					timestampMs: 2386,
					confidence: 0.9979,
				},
				{
					text: ' a',
					startMs: 2616,
					endMs: 2636,
					timestampMs: 2626,
					confidence: 0.9969,
				},
				{
					text: ' new',
					startMs: 2716,
					endMs: 2816,
					timestampMs: 2766,
					confidence: 0.9981,
				},
				{
					text: ' feature.',
					startMs: 2917,
					endMs: 3257,
					timestampMs: 3087,
					confidence: 0.9988,
					pageBreakAfter: true,
				},
				{
					text: ' Acme',
					startMs: 4117,
					endMs: 4397,
					timestampMs: 4257,
					confidence: 0.499,
				},
				{
					text: ' for',
					startMs: 4498,
					endMs: 4638,
					timestampMs: 4568,
					confidence: 0.6309,
				},
				{
					text: ' Dogs!',
					startMs: 4738,
					endMs: 5038,
					timestampMs: 4888,
					confidence: null,
					pageBreakAfter: true,
				},
				{
					text: ' Our',
					startMs: 6059,
					endMs: 6179,
					timestampMs: 6119,
					confidence: 0.9938,
				},
				{
					text: ' dog',
					startMs: 6299,
					endMs: 6699,
					timestampMs: 6499,
					confidence: null,
				},
				{
					text: ' care',
					startMs: 6779,
					endMs: 7179,
					timestampMs: 6979,
					confidence: null,
				},
				{
					text: ' dashboard',
					startMs: 7239,
					endMs: 7760,
					timestampMs: 7500,
					confidence: 0.9919,
					pageBreakAfter: true,
				},
				{
					text: ' brings',
					startMs: 8180,
					endMs: 8380,
					timestampMs: 8280,
					confidence: null,
				},
				{
					text: ' walks,',
					startMs: 8420,
					endMs: 8500,
					timestampMs: 8460,
					confidence: null,
				},
				{
					text: ' meals,',
					startMs: 8620,
					endMs: 8980,
					timestampMs: 8800,
					confidence: null,
				},
				{
					text: ' and',
					startMs: 9121,
					endMs: 9181,
					timestampMs: 9151,
					confidence: null,
				},
				{
					text: ' care',
					startMs: 9281,
					endMs: 9301,
					timestampMs: 9291,
					confidence: null,
				},
				{
					text: ' together.',
					startMs: 9361,
					endMs: 9681,
					timestampMs: 9521,
					confidence: null,
					pageBreakAfter: true,
				},
				{
					text: ' See',
					startMs: 10361,
					endMs: 10441,
					timestampMs: 10401,
					confidence: null,
				},
				{
					text: ' what',
					startMs: 10501,
					endMs: 10662,
					timestampMs: 10582,
					confidence: null,
				},
				{
					text: ' each',
					startMs: 10702,
					endMs: 10842,
					timestampMs: 10772,
					confidence: null,
				},
				{
					text: ' dog',
					startMs: 11382,
					endMs: 11422,
					timestampMs: 11402,
					confidence: null,
				},
				{
					text: ' needs',
					startMs: 11522,
					endMs: 11962,
					timestampMs: 11742,
					confidence: null,
					pageBreakAfter: true,
				},
				{
					text: ' at',
					startMs: 12243,
					endMs: 12423,
					timestampMs: 12333,
					confidence: null,
				},
				{
					text: ' a',
					startMs: 12503,
					endMs: 12643,
					timestampMs: 12573,
					confidence: null,
				},
				{
					text: ' glance,',
					startMs: 12703,
					endMs: 13063,
					timestampMs: 12883,
					confidence: null,
					pageBreakAfter: true,
				},
				{
					text: ' whether',
					startMs: 13844,
					endMs: 13944,
					timestampMs: 13894,
					confidence: null,
				},
				{
					text: ' you',
					startMs: 14004,
					endMs: 14304,
					timestampMs: 14154,
					confidence: null,
				},
				{
					text: ' have',
					startMs: 14744,
					endMs: 14784,
					timestampMs: 14764,
					confidence: null,
				},
				{
					text: ' one',
					startMs: 14824,
					endMs: 14904,
					timestampMs: 14864,
					confidence: null,
				},
				{
					text: ' dog',
					startMs: 14964,
					endMs: 15084,
					timestampMs: 15024,
					confidence: null,
					pageBreakAfter: true,
				},
				{
					text: ' or',
					startMs: 15224,
					endMs: 15305,
					timestampMs: 15264,
					confidence: null,
				},
				{
					text: ' a',
					startMs: 15385,
					endMs: 15585,
					timestampMs: 15485,
					confidence: null,
				},
				{
					text: ' whole',
					startMs: 16185,
					endMs: 16265,
					timestampMs: 16225,
					confidence: null,
				},
				{
					text: ' pack.',
					startMs: 16365,
					endMs: 16525,
					timestampMs: 16445,
					confidence: null,
				},
			]}
		/>
	</div>
);
