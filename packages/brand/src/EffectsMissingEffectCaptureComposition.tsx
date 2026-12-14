import {MacOSCursor} from '@remotion/mac-cursors';
import {Video} from '@remotion/media';
import {
	AbsoluteFill,
	Easing,
	Freeze,
	interpolate,
	Sequence,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';

export const EffectsMissingEffectCaptureComposition = () => {
	const frame = useCurrentFrame();

	return (
		<AbsoluteFill
			name="Canvas Capture"
			durationInFrames={371}
			style={{
				width: 2174,
				height: 1440,
			}}
		>
			<Video
				src={
					'https://remotion.media/effects-promo-2026-11-27/missing-effect-search-522702031dee.mp4'
				}
				muted
				durationInFrames={371}
				style={{
					position: 'absolute',
					width: 2174,
					height: 1440,
				}}
			/>
			<MacOSCursor
				cursor={interpolate(
					frame,
					[5, 10, 11, 35, 36, 39, 45, 46, 47, 50, 51, 53, 190, 191, 200, 255],
					[
						'auto',
						'ns-resize',
						'auto',
						'default',
						'auto',
						'default',
						'auto',
						'ns-resize',
						'auto',
						'custom',
						'ew-resize',
						'auto',
						'ew-resize',
						'auto',
						'default',
						'auto',
					],
					{
						easing: Easing.step1,
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					},
				)}
				customCursor={
					'url("data:image/svg+xml,%3Csvg%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2064%2064%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cstyle%3E%0A%3Awhere(%3Aroot)%20%7B%0A%20%20--remotion-studio-black%3A%20black%3B%0A%20%20--remotion-studio-white%3A%20white%3B%0A%20%20--remotion-studio-red%3A%20red%3B%0A%20%20--remotion-studio-transparent%3A%20transparent%3B%0A%20%20--remotion-studio-current-color%3A%20currentColor%3B%0A%20%20--remotion-studio-background%3A%20rgb(31%2C36%2C40)%3B%0A%20%20--remotion-studio-background-transparent%3A%20rgba(31%2C36%2C40%2C%200)%3B%0A%20%20--remotion-studio-input-background%3A%20%232f363d%3B%0A%20%20--remotion-studio-tab-hover-background%3A%20%23232629%3B%0A%20%20--remotion-studio-light-color%3A%20%23ddd%3B%0A%20%20--remotion-studio-light-text%3A%20%23BCBDBF%3B%0A%20%20--remotion-studio-computed-value-color%3A%20var(--remotion-studio-white-alpha-40)%3B%0A%20%20--remotion-studio-explorer-shortcut-opacity%3A%200.6%3B%0A%20%20--remotion-studio-ruler-color%3A%20%23808080%3B%0A%20%20--remotion-studio-white-alpha-05%3A%20rgba(255%2C%20255%2C%20255%2C%200.05)%3B%0A%20%20--remotion-studio-white-alpha-06%3A%20rgba(255%2C%20255%2C%20255%2C%200.06)%3B%0A%20%20--remotion-studio-white-alpha-08%3A%20rgba(255%2C%20255%2C%20255%2C%200.08)%3B%0A%20%20--remotion-studio-white-alpha-10%3A%20rgba(255%2C%20255%2C%20255%2C%200.1)%3B%0A%20%20--remotion-studio-white-alpha-12%3A%20rgba(255%2C%20255%2C%20255%2C%200.12)%3B%0A%20%20--remotion-studio-white-alpha-15%3A%20rgba(255%2C%20255%2C%20255%2C%200.15)%3B%0A%20%20--remotion-studio-white-alpha-20%3A%20rgba(255%2C%20255%2C%20255%2C%200.2)%3B%0A%20%20--remotion-studio-white-alpha-25%3A%20rgba(255%2C%20255%2C%20255%2C%200.25)%3B%0A%20%20--remotion-studio-white-alpha-30%3A%20rgba(255%2C%20255%2C%20255%2C%200.3)%3B%0A%20%20--remotion-studio-white-alpha-35%3A%20rgba(255%2C%20255%2C%20255%2C%200.35)%3B%0A%20%20--remotion-studio-white-alpha-40%3A%20rgba(255%2C%20255%2C%20255%2C%200.4)%3B%0A%20%20--remotion-studio-white-alpha-45%3A%20rgba(255%2C%20255%2C%20255%2C%200.45)%3B%0A%20%20--remotion-studio-white-alpha-50%3A%20rgba(255%2C%20255%2C%20255%2C%200.5)%3B%0A%20%20--remotion-studio-white-alpha-60%3A%20rgba(255%2C%20255%2C%20255%2C%200.6)%3B%0A%20%20--remotion-studio-white-alpha-70%3A%20rgba(255%2C%20255%2C%20255%2C%200.7)%3B%0A%20%20--remotion-studio-white-alpha-72%3A%20rgba(255%2C%20255%2C%20255%2C%200.72)%3B%0A%20%20--remotion-studio-text-selection-background%3A%20%234e4e4e%3B%0A%20%20--remotion-studio-white-alpha-80%3A%20rgba(255%2C%20255%2C%20255%2C%200.8)%3B%0A%20%20--remotion-studio-white-alpha-90%3A%20rgba(255%2C%20255%2C%20255%2C%200.9)%3B%0A%20%20--remotion-studio-black-alpha-28%3A%20rgba(0%2C%200%2C%200%2C%200.28)%3B%0A%20%20--remotion-studio-black-alpha-30%3A%20rgba(0%2C%200%2C%200%2C%200.3)%3B%0A%20%20--remotion-studio-black-alpha-40%3A%20rgba(0%2C%200%2C%200%2C%200.4)%3B%0A%20%20--remotion-studio-black-alpha-50%3A%20rgba(0%2C%200%2C%200%2C%200.5)%3B%0A%20%20--remotion-studio-black-alpha-60%3A%20rgba(0%2C%200%2C%200%2C%200.6)%3B%0A%20%20--remotion-studio-black-alpha-80%3A%20rgba(0%2C%200%2C%200%2C%200.8)%3B%0A%20%20--remotion-studio-black-alpha-85%3A%20rgba(0%2C%200%2C%200%2C%200.85)%3B%0A%20%20--remotion-studio-black-alpha-90%3A%20rgba(0%2C%200%2C%200%2C%200.9)%3B%0A%20%20--remotion-studio-fail-color%3A%20%23ff3232%3B%0A%20%20--remotion-studio-warning-color%3A%20%23f1c40f%3B%0A%20%20--remotion-studio-blue%3A%20%230b84f3%3B%0A%20%20--remotion-studio-primary-button-background%3A%20var(--remotion-studio-blue)%3B%0A%20%20--remotion-studio-interactive-text%3A%20var(--remotion-studio-blue)%3B%0A%20%20--remotion-studio-blue-hovered%3A%20%234da3f7%3B%0A%20%20--remotion-studio-blue-disabled%3A%20%23284f73%3B%0A%20%20--remotion-studio-unselected-guide%3A%20%237e1219%3B%0A%20%20--remotion-studio-selected-guide%3A%20%23d22d3a%3B%0A%20%20--remotion-studio-line-color%3A%20%23363A3E%3B%0A%20%20--remotion-studio-splitter-color%3A%20var(--remotion-studio-black)%3B%0A%20%20--remotion-studio-timeline-track-separator%3A%20%2313161B%3B%0A%20%20--remotion-studio-light-gray%3A%20%23ccc%3B%0A%20%20--remotion-studio-keyboard-shortcut-key-color%3A%20%23eee%3B%0A%20%20--remotion-studio-notification-background%3A%20%23111111%3B%0A%20%20--remotion-studio-render-status-background%3A%20%23222%3B%0A%20%20--remotion-studio-error-code-frame-background%3A%20%23070707%3B%0A%20%20--remotion-studio-error-code-frame-line-background%3A%20%23121212%3B%0A%20%20--remotion-studio-error-link-color%3A%20%2358a6ff%3B%0A%20%20--remotion-studio-info-blue%3A%20%2360a5fa%3B%0A%20%20--remotion-studio-server-disconnected-background%3A%20%23e74c3c%3B%0A%20%20--remotion-studio-timeline-background-color%3A%20%2315181B%3B%0A%20%20--remotion-studio-timeline-negative-start-background-color%3A%20%232C2F32%3B%0A%20%20--remotion-studio-timeline-negative-start-border-color%3A%20%23414446%3B%0A%20%20--remotion-studio-timeline-selected-background-color%3A%20%233B3F42%3B%0A%20%20--remotion-studio-timeline-selected-label-background-color%3A%20%23B0B0B0%3B%0A%20%20--remotion-studio-timeline-blue%3A%20%230b84ff%3B%0A%20%20--remotion-studio-timeline-playhead-color%3A%20%23f02c00%3B%0A%20%20--remotion-studio-timeline-drop-blue-alpha-12%3A%20rgba(0%2C%20155%2C%20255%2C%200.12)%3B%0A%20%20--remotion-studio-timeline-drop-blue-alpha-16%3A%20rgba(0%2C%20155%2C%20255%2C%200.16)%3B%0A%20%20--remotion-studio-timeline-drop-blue-alpha-75%3A%20rgba(0%2C%20155%2C%20255%2C%200.75)%3B%0A%20%20--remotion-studio-timeline-marquee-blue-alpha-16%3A%20rgba(70%2C%20130%2C%20255%2C%200.16)%3B%0A%20%20--remotion-studio-timeline-marquee-blue-alpha-75%3A%20rgba(70%2C%20130%2C%20255%2C%200.75)%3B%0A%20%20--remotion-studio-easing-selected-background%3A%20rgba(11%2C%20132%2C%20243%2C%200.18)%3B%0A%20%20--remotion-studio-info-blue-background%3A%20rgba(59%2C%20130%2C%20246%2C%200.15)%3B%0A%20%20--remotion-studio-color-picker-checker-background-color%3A%20var(--remotion-studio-background)%3B%0A%20%20--remotion-studio-color-picker-hue-gradient%3A%20linear-gradient(to%20right%2C%20%23f00%200%25%2C%20%23ff0%2017%25%2C%20%230f0%2033%25%2C%20%230ff%2050%25%2C%20%2300f%2067%25%2C%20%23f0f%2083%25%2C%20%23f00%20100%25)%3B%0A%20%20--remotion-studio-timeline-audio-gradient%3A%20linear-gradient(rgb(16%20171%2058)%2C%20rgb(43%20165%2063)%2060%25)%3B%0A%20%20--remotion-studio-timeline-video-gradient%3A%20linear-gradient(to%20top%2C%20%238e44ad%2C%20%239b59b6)%3B%0A%20%20--remotion-studio-timeline-captions-gradient%3A%20linear-gradient(to%20top%2C%20%23b96516%2C%20%23cc7828)%3B%0A%20%20--remotion-studio-focus-color%3A%20%23555%3B%0A%20%20--remotion-studio-color-picker-checker-color%3A%20var(--remotion-studio-white-alpha-15)%3B%0A%20%20--remotion-studio-info-blue-border-color%3A%20rgba(59%2C%20130%2C%20246%2C%200.4)%3B%0A%20%20--remotion-studio-black-alpha-22%3A%20rgba(0%2C%200%2C%200%2C%200.22)%3B%0A%20%20--remotion-studio-font-family-error-color%3A%20%23ff8a8a%3B%0A%20%20--remotion-studio-selected-outline-snap-color%3A%20%23ff00ff%3B%0A%20%20--remotion-studio-prism-text-color%3A%20%23d4d4d4%3B%0A%20%20--remotion-studio-prism-background%3A%20%231e1e1e%3B%0A%20%20--remotion-studio-prism-inline-color%3A%20%23db4c69%3B%0A%20%20--remotion-studio-prism-keyword-color%3A%20%23569cd6%3B%0A%20%20--remotion-studio-prism-variable-color%3A%20%239cdcfe%3B%0A%20%20--remotion-studio-prism-comment-color%3A%20%236a9955%3B%0A%20%20--remotion-studio-prism-number-color%3A%20%23b5cea8%3B%0A%20%20--remotion-studio-prism-string-color%3A%20%23ce9178%3B%0A%20%20--remotion-studio-prism-control-flow-color%3A%20%23c586c0%3B%0A%20%20--remotion-studio-prism-function-color%3A%20%23dcdcaa%3B%0A%20%20--remotion-studio-prism-regex-color%3A%20%23d16969%3B%0A%20%20--remotion-studio-prism-class-name-color%3A%20%234ec9b0%3B%0A%20%20--remotion-studio-prism-selector-color%3A%20%23d7ba7d%3B%0A%20%20--remotion-studio-prism-line-highlight-background%3A%20%23f7ebc6%3B%0A%20%20--remotion-studio-prism-line-highlight-border-color%3A%20%23f7d87c%3B%0A%7D%0A%0Ahtml%5Bdata-remotion-high-contrast%5D%20%7B%0A%20%20--remotion-studio-background%3A%20%23101214%3B%0A%20%20--remotion-studio-background-transparent%3A%20rgba(16%2C%2018%2C%2020%2C%200)%3B%0A%20%20--remotion-studio-light-text%3A%20%23eee%3B%0A%20%20--remotion-studio-computed-value-color%3A%20var(--remotion-studio-light-text)%3B%0A%20%20--remotion-studio-explorer-shortcut-opacity%3A%201%3B%0A%20%20--remotion-studio-interactive-text%3A%20var(--remotion-studio-info-blue)%3B%0A%20%20--remotion-studio-primary-button-background%3A%20%230976da%3B%0A%20%20--remotion-studio-ruler-color%3A%20%23ccc%3B%0A%20%20--remotion-studio-line-color%3A%20%2385898d%3B%0A%20%20--remotion-studio-splitter-color%3A%20var(--remotion-studio-line-color)%3B%0A%20%20--remotion-studio-timeline-track-separator%3A%20%2385898d%3B%0A%20%20--remotion-studio-focus-color%3A%20%23ffe066%3B%0A%20%20--remotion-studio-info-blue%3A%20%23a6d8ff%3B%0A%7D%0A%3C%2Fstyle%3E%3Cg%20transform%3D%22scale(0.876712329)%22%20filter%3D%22url(%23filter0_d_1_14)%22%3E%3Cpath%20d%3D%22M10.9111%2017.7687C10.3413%2018.3701%2010.367%2019.3195%2010.9684%2019.8893L20.7687%2029.1738C21.3701%2029.7436%2022.3195%2029.7179%2022.8893%2029.1165C23.459%2028.5151%2023.4334%2027.5657%2022.832%2026.996L14.1206%2018.7431L22.3735%2010.0316C22.9432%209.43022%2022.9176%208.48082%2022.3162%207.91107C21.7148%207.34133%2020.7654%207.36699%2020.1956%207.96839L10.9111%2017.7687ZM49.3923%2058.3118C49.9509%2058.9235%2050.8996%2058.9667%2051.5114%2058.4081L61.481%2049.3055C62.0927%2048.7469%2062.1359%2047.7981%2061.5773%2047.1863C61.0187%2046.5745%2060.0699%2046.5314%2059.4581%2047.09L50.5963%2055.1812L42.5051%2046.3194C41.9465%2045.7076%2040.9977%2045.6645%2040.386%2046.2231C39.7742%2046.7817%2039.7311%2047.7304%2040.2896%2048.3422L49.3923%2058.3118ZM12.6747%2018.7431L13%2019.8893C22.1283%2019.6426%2030.7584%2021.4283%2037.8564%2026.6927C44.8518%2031.8809%2049.734%2039.8538%2049%2056H50.5963H51.5114C52.2774%2039.1461%2047.6482%2030.2198%2039.6436%2024.2831C31.7416%2018.4224%2022.3717%2017.2467%2013%2017.5L12.6747%2018.7431Z%22%20fill%3D%22var(--remotion-studio-black)%22%2F%3E%3Cpath%20d%3D%22M19.1064%206.93652C20.2459%205.73379%2022.1448%205.68278%2023.3477%206.82227C24.5505%207.96181%2024.6022%209.86076%2023.4629%2011.0635L18.7373%2016.0508C26.3487%2016.4239%2033.9128%2018.1651%2040.5371%2023.0781C44.7339%2026.1907%2048.0794%2030.1189%2050.2568%2035.4834C51.9666%2039.6958%2052.9327%2044.7395%2053.0742%2050.8867L58.4463%2045.9824C59.6697%2044.8654%2061.5673%2044.9514%2062.6846%2046.1748C63.8018%2047.3985%2063.7155%2049.296%2062.4922%2050.4131L52.5225%2059.5156C51.337%2060.5979%2049.5196%2060.5507%2048.3916%2059.4346L48.2842%2059.3232L39.1816%2049.3535C38.0648%2048.1301%2038.1507%2046.2324%2039.374%2045.1152C40.5975%2043.9979%2042.4961%2044.0841%2043.6133%2045.3076L47.4756%2049.5381C47.1908%2044.7613%2046.2876%2040.9448%2044.9482%2037.8291C43.0666%2033.4521%2040.2851%2030.3614%2036.9629%2027.8975C31.8259%2024.0875%2025.8071%2022.1663%2019.2891%2021.5732L23.8633%2025.9072C25.0662%2027.0468%2025.1178%2028.9457%2023.9785%2030.1484C22.8746%2031.3135%2021.0576%2031.3982%2019.8516%2030.3662L19.7373%2030.2627L9.93652%2020.9785C8.73384%2019.839%208.6828%2017.9401%209.82227%2016.7373L19.1064%206.93652Z%22%20stroke%3D%22var(--remotion-studio-white)%22%20stroke-width%3D%223%22%2F%3E%3C%2Fg%3E%3Cdefs%3E%3Cfilter%20id%3D%22filter0_d_1_14%22%20x%3D%220%22%20y%3D%220%22%20width%3D%2272.4696%22%20height%3D%2272.3004%22%20filterUnits%3D%22userSpaceOnUse%22%20color-interpolation-filters%3D%22sRGB%22%3E%3CfeFlood%20flood-opacity%3D%220%22%20result%3D%22BackgroundImageFix%22%2F%3E%3CfeColorMatrix%20in%3D%22SourceAlpha%22%20type%3D%22matrix%22%20values%3D%220%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%20127%200%22%20result%3D%22hardAlpha%22%2F%3E%3CfeOffset%20dy%3D%223%22%2F%3E%3CfeGaussianBlur%20stdDeviation%3D%223.75%22%2F%3E%3CfeComposite%20in2%3D%22hardAlpha%22%20operator%3D%22out%22%2F%3E%3CfeColorMatrix%20type%3D%22matrix%22%20values%3D%220%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200.25%200%22%2F%3E%3CfeBlend%20mode%3D%22normal%22%20in2%3D%22BackgroundImageFix%22%20result%3D%22effect1_dropShadow_1_14%22%2F%3E%3CfeBlend%20mode%3D%22normal%22%20in%3D%22SourceGraphic%22%20in2%3D%22effect1_dropShadow_1_14%22%20result%3D%22shape%22%2F%3E%3C%2Ffilter%3E%3C%2Fdefs%3E%3C%2Fsvg%3E") 12 12, alias'
				}
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					scale: interpolate(
						frame,
						[0, 23, 26, 214, 218, 335, 338, 352, 355],
						[
							5.313270203658062, 4.781943183292256, 5.313270203658062,
							4.781943183292256, 5.313270203658062, 4.781943183292256,
							5.313270203658062, 4.781943183292256, 5.313270203658062,
						],
						{
							easing: Easing.step1,
							extrapolateLeft: 'clamp',
							extrapolateRight: 'clamp',
						},
					),
					translate: interpolate(
						frame,
						[
							5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 30, 31, 32,
							33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48,
							49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 99, 100,
							101, 102, 103, 104, 105, 106, 107, 108, 183, 184, 185, 186, 187,
							188, 189, 190, 191, 192, 193, 194, 195, 196, 197, 198, 199, 200,
							201, 202, 203, 204, 205, 206, 207, 208, 209, 254, 255, 256, 257,
							258, 313, 314, 315, 318, 319, 320, 321, 322, 323, 324, 325, 326,
							327, 328, 329, 330, 331, 332, 333, 334, 335, 336, 338, 339, 340,
							341, 342, 343, 344, 345, 346, 347, 348,
						],
						[
							'-278.51083149565443px 5235.397587235699px',
							'-310.97159164612793px 4404.368919444805px',
							'-394.5725775068102px 3755.3197561291995px',
							'-496.894538850694px 2578.6794655597355px',
							'-519.2061227137112px 2394.167855753016px',
							'-532.9874173044493px 2310.6083798157997px',
							'-553.3480347645609px 2281.094824231418px',
							'-562.2519133480348px 2269.3890258139836px',
							'-564.2858995978727px 2267.7078739136077px',
							'-574.1652613827994px 2259.3021144117265px',
							'-583.8370735503956px 2249.6303022441302px',
							'-589.9390322999092px 2243.528343494617px',
							'-591.973018549747px 2243.528343494617px',
							'-591.973018549747px 2243.528343494617px',
							'-593.3428460241277px 2243.528343494617px',
							'-593.3428460241277px 2243.528343494617px',
							'-589.3994032948502px 2243.528343494617px',
							'-468.5847710468284px 2162.1688935011025px',
							'-262.52951096121416px 1962.6929562848618px',
							'168.4057595018809px 1627.6663639901415px',
							'658.8247502918666px 1296.0228304579064px',
							'917.5145933324686px 1080.6485925541574px',
							'1084.3222207809054px 945.0771825139448px',
							'1306.6493708652224px 763.3259826177195px',
							'1429.331949669218px 653.0548709300817px',
							'1499.3591905564924px 599.0297055389805px',
							'1549.0880788688546px 567.7312232455572px',
							'1564.2807108574393px 560.0933973277987px',
							'1566.2939421455442px 560.0933973277987px',
							'1356.523543909716px 654.2171487871319px',
							'926.2939421455442px 917.203268906473px',
							'458.10351537164354px 1250.444934492152px',
							'14.653002983525749px 1585.3885069399403px',
							'-192.56453495913868px 1753.0055778959659px',
							'-292.6449604358542px 1833.0989752237645px',
							'-378.96484628356467px 1902.462057335582px',
							'-427.30315215981324px 1959.3721624075756px',
							'-444.3429757426385px 1986.2498378518615px',
							'-456.8167077441951px 2003.455701128551px',
							'-471.5942404981191px 2036.4353353223505px',
							'-482.30380075236735px 2068.377221429498px',
							'-502.166299130886px 2111.4852769490208px',
							'-514.9098456349722px 2143.9460370994943px',
							'-524.0835387209755px 2165.7595018809184px',
							'-533.2572318069789px 2203.8033467375794px',
							'-543.1988584771047px 2241.3283175509146px',
							'-548.8026981450253px 2254.5077182513946px',
							'-553.6386042288235px 2264.117265533792px',
							'-553.6386042288235px 2264.117265533792px',
							'-553.6386042288235px 2262.8304579063433px',
							'-553.6386042288235px 2262.8304579063433px',
							'-553.6386042288235px 2261.4398754702297px',
							'-553.6386042288235px 2261.4398754702297px',
							'-553.6386042288235px 2260.049293034116px',
							'-553.6386042288235px 2258.6172006745364px',
							'-553.6386042288235px 2255.2548968737838px',
							'-548.8442080684914px 2243.54909845635px',
							'-509.6795952782462px 2190.0843170320404px',
							'-509.6795952782462px 2190.0843170320404px',
							'-464.7243481644831px 2160.9443507588535px',
							'-343.4738617200675px 2100.2775976131793px',
							'-154.7697496432741px 2008.4161369827475px',
							'-4.400051887404333px 1929.0906732390713px',
							'205.90997535348293px 1797.2759112725387px',
							'388.8026981450253px 1645.5986509274874px',
							'491.5605136853029px 1539.6653262420548px',
							'650.8548449863796px 1353.7008691140227px',
							'760.7108574393566px 1212.8992087170839px',
							'811.5812686470359px 1141.5851602023608px',
							'861.3724218445973px 1062.1974315734856px',
							'886.2161110390452px 1019.5252302503568px',
							'905.4974704890388px 980.9002464651707px',
							'933.8902581398365px 927.5599948112596px',
							'951.6357504215852px 884.8877934881308px',
							'963.5490984563497px 863.0120638215074px',
							'977.454922817486px 834.9928654819042px',
							'987.8116487222727px 816.1473602283046px',
							'995.387209754832px 802.9056946426256px',
							'1004.2080684913738px 779.9922168893502px',
							'1008.2345310675834px 764.7165650538332px',
							'1010.2477623556882px 758.9674406537813px',
							'1011.7006096770009px 755.4598521208977px',
							'1015.7270722532105px 749.3578933713841px',
							'1017.7403035413154px 745.6427552211701px',
							'1017.7403035413154px 743.6087689713322px',
							'1017.7403035413154px 743.6087689713322px',
							'1012.6345829549876px 716.8556232974446px',
							'825.7776624724348px 561.2556751848489px',
							'-386.4781424309249px 294.11856271889997px',
							'-2359.320275003243px 294.11856271889997px',
							'-2359.320275003243px 294.11856271889997px',
							'-2490.450123232585px 4738.3577636528735px',
							'-2041.458036061746px 4835.947593721624px',
							'-2041.458036061746px 4835.947593721624px',
							'-1979.4007004799585px 4828.517317421196px',
							'-1358.9726293942147px 4808.94538850694px',
							'-369.1685043455701px 4808.94538850694px',
							'-72.0819820988455px 4855.4987676741475px',
							'95.6803735893112px 4921.3335062913475px',
							'82.70852250616163px 4951.033856531327px',
							'-9.630302244130238px 4997.940070047996px',
							'-172.39071215462448px 5077.6806330263325px',
							'-273.36360098586067px 5171.928914256065px',
							'-310.6187572966662px 5285.0019457776625px',
							'-334.59073809832665px 5398.988195615514px',
							'-343.26631210273706px 5468.0607082630695px',
							'-343.26631210273706px 5513.244259955896px',
							'-343.26631210273706px 5542.654040731612px',
							'-340.4851472305098px 5570.050590219224px',
							'-337.70398235828253px 5579.660137501622px',
							'-337.70398235828253px 5581.673368789727px',
							'-337.70398235828253px 5582.524322220781px',
							'-337.70398235828253px 5582.524322220781px',
							'-337.70398235828253px 5574.180827604099px',
							'-337.70398235828253px 5564.5090154365025px',
							'-337.70398235828253px 5545.663510182903px',
							'-310.28667790893763px 5526.568945388507px',
							'-295.61291996367885px 5522.999091970424px',
							'-271.26734985082373px 5520.197172136464px',
							'-263.15215981320534px 5520.197172136464px',
							'-261.4917628745622px 5518.163185886626px',
							'-257.4653002983526px 5518.163185886626px',
							'-256.095472823972px 5518.163185886626px',
						],
						{
							extrapolateLeft: 'clamp',
							extrapolateRight: 'clamp',
						},
					),
				}}
			/>
		</AbsoluteFill>
	);
};

export const EffectsMissingEffectCloseup = ({
	portrait,
}: {
	readonly portrait: boolean;
}) => {
	const frame = useCurrentFrame();
	const {durationInFrames} = useVideoConfig();
	// Ken Burns: slow linear push-in with a slight drift, applied to the flattened scene
	const progress = interpolate(frame, [0, durationInFrames - 1], [0, 1], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});

	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				perspective: 1400,
				scale: 1 + 0.06 * progress,
				translate: `${-12 * progress}px ${-8 * progress}px`,
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: '8%',
					top: '22%',
					width: 1626,
					height: 1284,
					overflow: 'hidden',
					transformOrigin: '8% 20%',
					rotate: '0.8 -0.45 -0.35 16deg',
					scale: portrait ? 0.87 : 0.79,
				}}
			>
				<Sequence
					name="Opening effects picker"
					width={2174}
					height={1440}
					style={{left: -548, top: -156}}
				>
					<Freeze frame={112}>
						<EffectsMissingEffectCaptureComposition />
					</Freeze>
				</Sequence>
			</div>
		</div>
	);
};
