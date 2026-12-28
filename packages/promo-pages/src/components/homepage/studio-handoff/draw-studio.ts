import {roundedRect, text, textInRow} from './primitives';
import {drawStudioIcon} from './studio-icons';

const BACKGROUND = '#1f2428';
const LIGHT_TEXT = '#bcbdbf';
const SELECTED_BACKGROUND = '#383b3d';
const FOREGROUND = '#d2d3d4';
const BLUE = '#0b84f3';
const TRACK_BACKGROUND = '#15181b';
const ROW_SCALE = 1340 / 2700;
const DURATION = 1294;
const TIMELINE_ITEM_GAP = 1;
const TIMELINE_LABELS_WIDTH = 240;
const TIMELINE_PADDING = 16;

export const studioAssetUrls: Record<string, string> = {
	studioFilmstrip:
		'https://remotion.media/homepage/whats-new-timeline-capture-693f4bc1679c.png',
};

const sidebarLabel = {
	fontFamily: null,
	fontStyle: null,
	weight: null,
	align: null,
	color: LIGHT_TEXT,
	size: 13,
	height: 24,
};
const fieldLabel = {...sidebarLabel, color: FOREGROUND, size: 12, height: 22};
const toolbarLabel = {...sidebarLabel, size: 12, top: 0, height: 40};

const clip = (
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
) => {
	ctx.beginPath();
	ctx.rect(x, y, Math.max(0, width), Math.max(0, height));
	ctx.clip();
};

const caret = (
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	size: number,
	expanded: boolean,
	color: string,
) => {
	ctx.save();
	ctx.translate(x + size / 2, y + size / 2);
	if (!expanded) {
		ctx.rotate(-Math.PI / 2);
	}

	ctx.translate(-size / 2, -size / 2);
	ctx.beginPath();
	ctx.moveTo(size * 0.06, size * 0.37);
	ctx.lineTo(size / 2, size * 0.81);
	ctx.lineTo(size * 0.94, size * 0.37);
	ctx.lineTo(size * 0.9, size * 0.33);
	ctx.lineTo(size / 2, size * 0.73);
	ctx.lineTo(size * 0.1, size * 0.33);
	ctx.closePath();
	ctx.fillStyle = color;
	ctx.fill();
	ctx.restore();
};

// Same seeded waveform heights as the original Studio composition.
const random = (seed: string) => {
	let hash = 0;
	for (let i = 0; i < seed.length; i++) {
		hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
	}

	let value = hash + 0x6d2b79f5;
	value = Math.imul(value ^ (value >>> 15), value | 1);
	value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
	return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
};

const soundtrackPeaks = Array.from(
	{length: Math.ceil(DURATION / 2)},
	(_, index) =>
		3 +
		random(`soundtrack-${index}`) *
			23 *
			(0.45 + 0.55 * Math.abs(Math.sin(index * 0.16))),
);
const effects = [
	{from: 35, duration: 80},
	{from: 330, duration: 100},
	{from: 650, duration: 95},
	{from: 970, duration: 120},
].map((effect, effectIndex) => ({
	...effect,
	peaks: Array.from({length: 80}, (_, index) => {
		const progress = index / 79;
		let envelope: number;
		switch (effectIndex) {
			case 0:
				envelope = Math.min(1, progress * 12) * (1 - progress) ** 1.6;
				break;
			case 1:
				envelope = Math.sin(progress * Math.PI) ** 1.7;
				break;
			case 2:
				envelope = Math.min(
					1,
					Math.exp(-(((progress - 0.2) / 0.08) ** 2)) +
						0.7 * Math.exp(-(((progress - 0.62) / 0.14) ** 2)),
				);
				break;
			default:
				envelope =
					Math.min(1, progress * 12, (1 - progress) * 12) *
					(0.5 + 0.5 * Math.abs(Math.sin(progress * Math.PI * 5)));
		}

		return (
			2 +
			(100 * ROW_SCALE - 6) *
				envelope *
				(0.25 + random(`effect-${effect.from}-${index}`) * 0.75)
		);
	}),
}));

const waveform = (
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	peaks: number[],
) => {
	ctx.beginPath();
	for (let i = 0; i < peaks.length; i++) {
		ctx.lineTo(x + (i / peaks.length) * width, y + (height - peaks[i]) / 2);
		ctx.lineTo(
			x + ((i + 1) / peaks.length) * width,
			y + (height - peaks[i]) / 2,
		);
	}

	for (let i = peaks.length - 1; i >= 0; i--) {
		ctx.lineTo(
			x + ((i + 1) / peaks.length) * width,
			y + (height + peaks[i]) / 2,
		);
		ctx.lineTo(x + (i / peaks.length) * width, y + (height + peaks[i]) / 2);
	}

	ctx.closePath();
	ctx.fillStyle = 'rgba(255,255,255,0.6)';
	ctx.fill();
};

// Canvas filters are expensive to apply on every frame.
const brightenedFilmstrips = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

export const drawStudio = (
	ctx: CanvasRenderingContext2D,
	{
		width,
		responsivenessProgress,
		assets,
	}: {
		width: number;
		responsivenessProgress: number;
		assets: Record<string, HTMLImageElement>;
	},
) => {
	const height = 748;
	const headerHeight = 30;
	const timelineHeight = 300;
	const timelineY = height - timelineHeight;
	const toolbarY = timelineY - 41;
	const canvasHeight = toolbarY - headerHeight;
	const leftWidth = 288;
	const rightWidth = 316;
	const sidebarVisibility = 1 - responsivenessProgress;
	const leftOccupied = leftWidth * sidebarVisibility;
	const rightOccupied = rightWidth * sidebarVisibility;
	const workspaceX = (leftWidth + 1) * sidebarVisibility;
	const workspaceWidth = width - workspaceX;
	const canvasWidth = workspaceWidth - rightOccupied;

	ctx.save();
	clip(ctx, 0, 0, width, height);
	roundedRect(ctx, 0, 0, width, height, 0, TRACK_BACKGROUND);
	for (const side of ['left', 'right'] as const) {
		const x = side === 'left' ? 12 : width - 26;
		const dividerX = x + (side === 'left' ? 5 : 10);
		ctx.save();
		roundedRect(ctx, x + 0.5, 7.5, 15, 15, 4, null, LIGHT_TEXT);
		ctx.clip();
		ctx.fillStyle = LIGHT_TEXT;
		ctx.fillRect(dividerX, 7, 1, 16);
		ctx.globalAlpha *= sidebarVisibility;
		ctx.fillRect(side === 'left' ? x : dividerX + 1, 7, 5, 16);
		ctx.restore();
	}

	drawStudioIcon(ctx, 'RemotionGlyph', 42, 8, 14, LIGHT_TEXT);
	const tabX = Math.max(65, workspaceX);
	roundedRect(ctx, tabX, 3, 123, 24, 5, SELECTED_BACKGROUND);
	drawStudioIcon(ctx, 'VideoIcon', tabX + 8, 8, 14, '#fff');
	textInRow(ctx, 'WhatsNew', {
		...sidebarLabel,
		x: tabX + 27,
		top: 3,
		color: '#fff',
	});
	drawStudioIcon(ctx, 'CloseIcon', tabX + 105, 10, 10, LIGHT_TEXT);

	ctx.save();
	ctx.globalAlpha *= 0.5;
	drawStudioIcon(ctx, 'UndoIcon', width - 73, 8, 14, LIGHT_TEXT);
	drawStudioIcon(ctx, 'RedoIcon', width - 49, 8, 14, LIGHT_TEXT);
	ctx.restore();

	ctx.save();
	clip(ctx, 0, headerHeight, leftOccupied, height - headerHeight);
	ctx.translate(leftOccupied - leftWidth, headerHeight);
	const projectName = 'announcements';
	textInRow(ctx, projectName, {
		...sidebarLabel,
		x: 12,
		top: 4,
		weight: 700,
	});
	caret(
		ctx,
		12 + ctx.measureText(projectName).width + 12,
		11,
		10,
		true,
		LIGHT_TEXT,
	);
	drawStudioIcon(ctx, 'SearchIcon', leftWidth - 54, 8, 16, LIGHT_TEXT);
	drawStudioIcon(ctx, 'SettingsIcon', leftWidth - 26, 8, 16, LIGHT_TEXT);
	const segments = ['Compositions', 'Assets', 'Renders'];
	const controlWidth = leftWidth - 10;
	const segmentWidth = controlWidth / segments.length;
	roundedRect(ctx, 5, 37, controlWidth, 24, 5, 'rgba(0,0,0,0.4)');
	roundedRect(ctx, 5, 37, segmentWidth, 24, 5, SELECTED_BACKGROUND);
	for (const [index, label] of segments.entries()) {
		textInRow(ctx, label, {
			...sidebarLabel,
			x: 5 + (index + 0.5) * segmentWidth,
			top: 37,
			align: 'center',
			color: index === 0 ? '#fff' : LIGHT_TEXT,
		});
	}

	for (const [index, name] of [
		'Logo',
		'Showcases',
		'WhatsNew',
		'WhatsNew',
		'Endcard',
		'VideoElements',
	].entries()) {
		const y = 71 + index * 29;
		const isComposition = index === 3 || index === 4;
		const x = isComposition ? 23 : 12;
		const color = index === 3 ? '#fff' : LIGHT_TEXT;
		if (index === 3) {
			roundedRect(ctx, 5, y, leftWidth - 8, 28, 5, SELECTED_BACKGROUND);
		}

		drawStudioIcon(
			ctx,
			isComposition
				? 'VideoIcon'
				: index === 2
					? 'FolderOpenIcon'
					: 'FolderIcon',
			x,
			y + 5,
			18,
			color,
		);
		textInRow(ctx, name, {
			...sidebarLabel,
			x: x + 26,
			top: y,
			height: 28,
			color,
		});
	}

	const bottomCrop = 16;
	const footerTop = height - headerHeight - bottomCrop - 36;
	ctx.translate(0, footerTop);
	ctx.fillStyle = 'rgba(255,255,255,0.08)';
	ctx.fillRect(0, 0, leftWidth, 1);
	drawStudioIcon(ctx, 'PlusIcon', 12, 10.5, 16, LIGHT_TEXT);
	caret(ctx, 34, 13.5, 10, true, LIGHT_TEXT);
	drawStudioIcon(ctx, 'SortIcon', leftWidth - 25, 10.5, 16, LIGHT_TEXT);
	ctx.restore();

	ctx.translate(workspaceX, 0);
	roundedRect(
		ctx,
		0,
		headerHeight,
		workspaceWidth + 5,
		height - headerHeight,
		5,
		BACKGROUND,
	);
	ctx.clip();

	const previewScale = Math.min(
		(canvasWidth - 16) / 1920,
		(canvasHeight - 16) / 1080,
	);
	const previewWidth = 1920 * previewScale;
	const previewHeight = 1080 * previewScale;
	const previewX = (canvasWidth - previewWidth) / 2;
	const previewY = headerHeight + (canvasHeight - previewHeight) / 2;
	const {endcard} = assets;
	if (endcard) {
		ctx.drawImage(endcard, previewX, previewY, previewWidth, previewHeight);
	}

	roundedRect(
		ctx,
		previewX + previewWidth * 0.6 - 1,
		previewY - 1,
		previewWidth * 0.4 + 2,
		previewHeight + 2,
		0,
		null,
		BLUE,
		2,
	);

	ctx.save();
	clip(ctx, canvasWidth, headerHeight, rightOccupied, canvasHeight);
	ctx.translate(canvasWidth, headerHeight);
	roundedRect(ctx, 0, 0, 1, canvasHeight, 0, TRACK_BACKGROUND);
	for (const [title, y] of [
		['<EndCard>', 16],
		['Controls', 88],
		['Transform', 172],
		['Crop', 358],
	] as const) {
		textInRow(ctx, title, {
			...fieldLabel,
			x: 11,
			top: y - 11,
			color: 'rgba(255,255,255,0.4)',
			weight: 700,
		});
	}

	caret(ctx, 45, 354, 8, false, LIGHT_TEXT);
	textInRow(ctx, 'Endcard', {...sidebarLabel, x: 11, top: 38, size: 14});
	drawStudioIcon(ctx, 'BracesIcon', 254, 40, 20, LIGHT_TEXT);
	drawStudioIcon(ctx, 'ClipboardIcon', 289, 41, 18, LIGHT_TEXT);
	textInRow(ctx, 'Platform', {...fieldLabel, x: 50, top: 104});
	roundedRect(ctx, 174, 105, 60, 20, 4, '#2f363d', TRACK_BACKGROUND);
	textInRow(ctx, 'youtube', {
		...fieldLabel,
		x: 179,
		top: 104,
		size: 11,
		color: '#fff',
	});
	caret(ctx, 222, 111, 8, true, LIGHT_TEXT);

	for (const [name, value, y] of [
		['Playback rate', '1.0', 137],
		['Origin', '50%   50%', 235],
		['Offset', '0px   0px', 257],
		['Scale', '1.000    1.000', 279],
		['Rotation', '0°', 301],
		['Opacity', '1.00', 323],
	] as const) {
		drawStudioIcon(ctx, 'KeyframeDiamondIcon', 21, y - 6, 12, LIGHT_TEXT);
		textInRow(ctx, name, {...fieldLabel, x: 50, top: y - 11});
		textInRow(ctx, value, {...fieldLabel, x: 175, top: y - 11, color: BLUE});
	}

	roundedRect(ctx, 254, 271, 16, 16, 2, 'rgba(0,0,0,0.4)');
	drawStudioIcon(ctx, 'LinkIcon', 255, 272, 14, '#fff');
	for (const vertical of [false, true]) {
		for (const alignment of [-1, 0, 1]) {
			ctx.save();
			ctx.translate((vertical ? 153 : 48) + alignment * 28, 200);
			if (vertical) {
				ctx.rotate(Math.PI / 2);
			}

			ctx.fillStyle = LIGHT_TEXT;
			ctx.fillRect(alignment * 5 - 0.5, -6, 1, 12);
			ctx.fillRect(-4.5, -3, 9, 2);
			ctx.fillRect(alignment - 3.5, 1, 7, 2);
			ctx.restore();
		}
	}

	drawStudioIcon(ctx, 'CubeIcon', 223, 193, 14, LIGHT_TEXT);
	ctx.restore();

	roundedRect(ctx, 0, toolbarY, workspaceWidth, 1, 0, TRACK_BACKGROUND);
	const center = Math.floor(workspaceWidth / 2);
	ctx.save();
	ctx.translate(0, toolbarY);
	const compact = Math.round(workspaceWidth) < 800;
	if (compact) {
		drawStudioIcon(ctx, 'EllipsisIcon', 21, 13, 14, LIGHT_TEXT);
		drawStudioIcon(ctx, 'VolumeIcon', 57, 10, 20, LIGHT_TEXT);
		drawStudioIcon(ctx, 'RocketIcon', workspaceWidth - 58, 11, 18, LIGHT_TEXT);
	} else {
		drawStudioIcon(ctx, 'CanvasFitIcon', 20, 10, 20, LIGHT_TEXT);
		textInRow(ctx, 'Fit', {...toolbarLabel, x: 44});
		caret(ctx, 80, 15, 10, true, LIGHT_TEXT);
		drawStudioIcon(ctx, 'PlaybackRateIcon', 114, 10, 20, LIGHT_TEXT);
		textInRow(ctx, '1x', {...toolbarLabel, x: 138});
		caret(ctx, 172, 15, 10, true, LIGHT_TEXT);
		for (const button of [
			{name: 'LoopIcon', x: -166, size: 18, color: BLUE},
			{name: 'VolumeIcon', x: -137, size: 20, color: LIGHT_TEXT},
			{name: 'InPointIcon', x: -103, size: 16, color: LIGHT_TEXT},
			{name: 'OutPointIcon', x: -85, size: 16, color: LIGHT_TEXT},
			{name: 'JumpToStartIcon', x: -41, size: 18, color: LIGHT_TEXT},
			{name: 'StepBackIcon', x: -16, size: 16, color: LIGHT_TEXT},
			{name: 'StepForwardIcon', x: 32, size: 16, color: LIGHT_TEXT},
			{name: 'CheckerboardIcon', x: 80, size: 18, color: BLUE},
			{name: 'MagnetIcon', x: 106, size: 18, color: BLUE},
			{name: 'FullscreenIcon', x: 167, size: 18, color: LIGHT_TEXT},
		] as const) {
			drawStudioIcon(
				ctx,
				button.name,
				center + button.x,
				(40 - button.size) / 2,
				button.size,
				button.color,
			);
		}

		caret(ctx, center + 133, 15, 10, true, LIGHT_TEXT);
		drawStudioIcon(ctx, 'RocketIcon', workspaceWidth - 104, 11, 18, LIGHT_TEXT);
		textInRow(ctx, 'Render', {...toolbarLabel, x: workspaceWidth - 80});
	}

	drawStudioIcon(
		ctx,
		'PlayIcon',
		center + (compact ? -7 : 9),
		13,
		14,
		LIGHT_TEXT,
	);
	caret(ctx, workspaceWidth - 28, 15, 10, true, LIGHT_TEXT);
	ctx.restore();

	roundedRect(ctx, 0, timelineY - 1, workspaceWidth, 1, 0, TRACK_BACKGROUND);
	ctx.save();
	ctx.translate(0, timelineY);
	ctx.fillStyle = TRACK_BACKGROUND;
	ctx.fillRect(
		TIMELINE_LABELS_WIDTH,
		40,
		workspaceWidth - TIMELINE_LABELS_WIDTH,
		timelineHeight - 40,
	);
	const labels = [
		{
			label: 'Chapters',
			asset: null,
			top: 84 * ROW_SCALE,
			height: 60 * ROW_SCALE,
			selected: false,
			expanded: true,
			indent: 44,
		},
		{
			label: '<Video>',
			asset: 'whats11.mov',
			top: 144 * ROW_SCALE,
			height: 92 * ROW_SCALE,
			selected: false,
			expanded: false,
			indent: 60,
		},
		{
			label: '<BasicCaptions>',
			asset: null,
			top: 236 * ROW_SCALE,
			height: 44 * ROW_SCALE,
			selected: false,
			expanded: false,
			indent: 60,
		},
		{
			label: 'Soundtrack',
			asset: 'score.wav',
			top: 280 * ROW_SCALE,
			height: 34,
			selected: false,
			expanded: true,
			indent: 44,
		},
		{
			label: 'Endcard',
			asset: null,
			top: 280 * ROW_SCALE + 55,
			height: 58 * ROW_SCALE,
			selected: true,
			expanded: false,
			indent: 60,
		},
	];
	roundedRect(
		ctx,
		0,
		labels[0].top - 1,
		TIMELINE_LABELS_WIDTH,
		1,
		0,
		TRACK_BACKGROUND,
	);
	for (const row of labels) {
		if (row.selected) {
			roundedRect(ctx, 0, row.top, workspaceWidth, row.height, 0, '#3b3f42');
		}

		roundedRect(
			ctx,
			0,
			row.top + row.height - 1,
			TIMELINE_LABELS_WIDTH,
			1,
			0,
			TRACK_BACKGROUND,
		);
		roundedRect(
			ctx,
			10,
			row.top + (row.height - 16) / 2,
			16,
			16,
			2,
			'rgba(0,0,0,0.4)',
		);
		drawStudioIcon(
			ctx,
			'EyeIcon',
			12,
			row.top + (row.height - 12) / 2,
			12,
			FOREGROUND,
		);
		if (row.expanded) {
			caret(ctx, 30, row.top + (row.height - 10) / 2, 10, true, LIGHT_TEXT);
		}

		if (row.selected) {
			drawStudioIcon(
				ctx,
				'VideoIcon',
				44,
				row.top + (row.height - 12) / 2,
				12,
				FOREGROUND,
			);
		}

		textInRow(
			ctx,
			row.label,
			{
				x: row.indent,
				top: row.top + (row.asset ? (row.height - 26) / 2 : 0),
				height: row.asset ? 13 : row.height,
				size: 12,
				color: FOREGROUND,
				fontFamily: null,
				weight: null,
				align: null,
				fontStyle: null,
			},
			TIMELINE_LABELS_WIDTH - row.indent - 8,
		);
		if (row.asset) {
			textInRow(
				ctx,
				row.asset,
				{
					x: row.indent,
					top: row.top + row.height / 2,
					height: 13,
					size: 12,
					color: 'rgba(255,255,255,0.3)',
					fontFamily: null,
					weight: null,
					align: null,
					fontStyle: null,
				},
				TIMELINE_LABELS_WIDTH - row.indent - 8,
			);
		}
	}

	const volumeRowTop = 280 * ROW_SCALE + 34;
	const volumeRowHeight = 21;
	const volumeRowCenter = volumeRowTop + volumeRowHeight / 2;
	drawStudioIcon(
		ctx,
		'PreviousKeyframeIcon',
		12,
		volumeRowCenter - 7,
		14,
		'#ccc',
	);
	drawStudioIcon(
		ctx,
		'KeyframeDiamondIcon',
		28,
		volumeRowCenter - 6,
		12,
		LIGHT_TEXT,
	);
	drawStudioIcon(ctx, 'NextKeyframeIcon', 42, volumeRowCenter - 7, 14, '#ccc');
	textInRow(ctx, 'Volume', {
		x: 62,
		top: volumeRowTop,
		height: volumeRowHeight,
		size: 12,
		color: LIGHT_TEXT,
		fontFamily: null,
		weight: null,
		align: null,
		fontStyle: null,
	});
	textInRow(ctx, '1.00', {
		x: TIMELINE_LABELS_WIDTH - 22,
		top: volumeRowTop,
		height: volumeRowHeight,
		size: 12,
		color: BLUE,
		fontFamily: null,
		weight: null,
		align: 'right',
		fontStyle: null,
	});
	const trackX = TIMELINE_LABELS_WIDTH + 1 + TIMELINE_PADDING;
	const zoom = (workspaceWidth - trackX - TIMELINE_PADDING) / DURATION;
	const filmstrip = assets.studioFilmstrip;
	let brightenedFilmstrip = filmstrip
		? brightenedFilmstrips.get(filmstrip)
		: undefined;
	if (filmstrip && !brightenedFilmstrip) {
		brightenedFilmstrip = document.createElement('canvas');
		brightenedFilmstrip.width = filmstrip.naturalWidth;
		brightenedFilmstrip.height = filmstrip.naturalHeight;
		const brightenedCtx = brightenedFilmstrip.getContext('2d');
		if (brightenedCtx) {
			// Undo the capture's 50% dimming against the dark timeline background.
			brightenedCtx.filter = 'brightness(1.7) contrast(1.17647)';
			brightenedCtx.drawImage(filmstrip, 0, 0);
		}

		brightenedFilmstrips.set(filmstrip, brightenedFilmstrip);
	}

	for (const chapter of [
		{
			from: 0,
			duration: 250,
			name: 'Intro',
			caption:
				'Here are some of the things that we recently added to Remotion.',
			sourceLeft: 578,
		},
		{
			from: 250,
			duration: 864,
			name: 'Light leaks',
			caption:
				'First up, light leaks. They are a common effect in video editing and now we have a native component for it. They are procedurally generated.',
			sourceLeft: 1010,
		},
		{
			from: 1114,
			duration: 180,
			name: 'Outro',
			caption: 'Subscribe for more videos.',
			sourceLeft: null,
		},
	]) {
		const chapterX = trackX + chapter.from * zoom;
		const chapterWidth = chapter.duration * zoom;
		const active = chapter.from === 1114;
		for (const row of [
			{
				top: 84 * ROW_SCALE,
				height: 60 * ROW_SCALE,
				label: chapter.name,
				color: BLUE,
				icon: true,
				selected: false,
			},
			{
				top: 236 * ROW_SCALE,
				height: 44 * ROW_SCALE,
				label: chapter.caption,
				color: active ? '#b66f1f' : '#dd8625',
				icon: false,
				selected: false,
			},
			{
				top: 280 * ROW_SCALE + 55,
				height: 58 * ROW_SCALE,
				label: active ? 'Endcard' : 'Sound effects',
				color: BLUE,
				icon: active,
				selected: active,
			},
		]) {
			ctx.save();
			clip(ctx, chapterX, row.top, chapterWidth, row.height);
			ctx.globalAlpha *= active ? 1 : 0.5;
			roundedRect(
				ctx,
				chapterX + TIMELINE_ITEM_GAP / 2,
				row.top + TIMELINE_ITEM_GAP / 2,
				chapterWidth - TIMELINE_ITEM_GAP,
				row.height - TIMELINE_ITEM_GAP,
				0,
				row.color,
			);
			if (row.selected) {
				roundedRect(
					ctx,
					chapterX + 2,
					row.top + 2,
					chapterWidth - 4,
					row.height - 4,
					0,
					null,
					'#fff',
					2,
				);
			}

			const contentLeft = row.selected ? 9 : 5;
			const labelLeft = contentLeft + (row.icon ? 14 : 0);
			if (row.icon) {
				drawStudioIcon(
					ctx,
					'VideoIcon',
					chapterX + contentLeft,
					row.top + (row.height - 10) / 2,
					10,
					'#fff',
				);
			}

			textInRow(
				ctx,
				row.label,
				{
					x: chapterX + labelLeft,
					top: row.top,
					height: row.height,
					size: 12,
					color: '#fff',
					fontFamily: null,
					weight: null,
					align: null,
					fontStyle: null,
				},
				chapterWidth - labelLeft - 5,
			);
			ctx.restore();
		}

		// Thumbnails and waveform are one video item with the same gap as other clips.
		ctx.save();
		clip(
			ctx,
			chapterX + TIMELINE_ITEM_GAP / 2,
			144 * ROW_SCALE + TIMELINE_ITEM_GAP / 2,
			chapterWidth - TIMELINE_ITEM_GAP,
			92 * ROW_SCALE - TIMELINE_ITEM_GAP,
		);
		ctx.save();
		clip(ctx, chapterX, 144 * ROW_SCALE, chapterWidth, 52 * ROW_SCALE);
		ctx.globalAlpha *= active ? 1 : 0.5;
		if (active && endcard) {
			const thumbnailWidth = (52 * ROW_SCALE * 16) / 9;
			for (let x = 0; x < chapterWidth; x += thumbnailWidth) {
				ctx.drawImage(
					endcard,
					chapterX + x,
					144 * ROW_SCALE,
					thumbnailWidth,
					52 * ROW_SCALE,
				);
			}
		} else if (
			filmstrip &&
			brightenedFilmstrip &&
			chapter.sourceLeft !== null
		) {
			// Crop only the actual video thumbnails; the surrounding UI is drawn above.
			const sourceWidth = Math.min(
				chapterWidth / ROW_SCALE,
				filmstrip.naturalWidth - chapter.sourceLeft,
			);
			ctx.drawImage(
				chapter.from === 0 ? filmstrip : brightenedFilmstrip,
				chapter.sourceLeft,
				202,
				sourceWidth,
				52,
				chapterX,
				144 * ROW_SCALE,
				sourceWidth * ROW_SCALE,
				52 * ROW_SCALE,
			);
		}

		ctx.restore();
		ctx.save();
		clip(ctx, chapterX, 196 * ROW_SCALE, chapterWidth, 40 * ROW_SCALE);
		if (filmstrip && brightenedFilmstrip) {
			// Preserve the actual speech waveform, including Intro's trimmed silence.
			const sourceLeft = active
				? 578 + 1932 * 0.75
				: (chapter.sourceLeft ?? 578);
			const sourceWidth =
				chapter.from === 0
					? 222
					: active
						? chapterWidth / ((zoom / 0.85) * ROW_SCALE)
						: 1500;
			ctx.globalAlpha *= chapter.from === 0 ? 0.5 : 1;
			ctx.drawImage(
				active ? brightenedFilmstrip : filmstrip,
				sourceLeft,
				254,
				sourceWidth,
				40,
				chapterX,
				196 * ROW_SCALE,
				chapterWidth,
				40 * ROW_SCALE,
			);
		}

		ctx.restore();
		ctx.restore();
	}

	const soundtrackY = 280 * ROW_SCALE;
	const soundtrackWidth = DURATION * zoom;
	const gradient = ctx.createLinearGradient(
		0,
		soundtrackY,
		0,
		soundtrackY + 34,
	);
	gradient.addColorStop(0, 'rgb(16,171,58)');
	gradient.addColorStop(0.6, 'rgb(43,165,63)');
	ctx.save();
	clip(
		ctx,
		trackX + TIMELINE_ITEM_GAP / 2,
		soundtrackY + TIMELINE_ITEM_GAP / 2,
		soundtrackWidth - TIMELINE_ITEM_GAP,
		34 - TIMELINE_ITEM_GAP,
	);
	roundedRect(ctx, trackX, soundtrackY, soundtrackWidth, 34, 2, null);
	ctx.fillStyle = gradient;
	ctx.fill();
	waveform(ctx, trackX, soundtrackY, soundtrackWidth, 34, soundtrackPeaks);
	ctx.fillStyle = 'rgba(0,0,0,0.6)';
	ctx.beginPath();
	ctx.moveTo(trackX, soundtrackY);
	ctx.lineTo(trackX, soundtrackY + 34);
	ctx.lineTo(trackX + 30 * zoom, soundtrackY);
	ctx.closePath();
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(trackX + 1263 * zoom, soundtrackY);
	ctx.lineTo(trackX + soundtrackWidth, soundtrackY + 34);
	ctx.lineTo(trackX + soundtrackWidth, soundtrackY);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
	roundedRect(
		ctx,
		trackX,
		soundtrackY + 43.5,
		soundtrackWidth,
		2,
		0,
		'rgba(255,255,255,0.1)',
	);
	for (const frame of [0, 30, 1263, 1293]) {
		const x = trackX + frame * zoom;
		const y = soundtrackY + 44.5;
		ctx.beginPath();
		ctx.moveTo(x, y - 4.5);
		ctx.lineTo(x + 4.5, y);
		ctx.lineTo(x, y + 4.5);
		ctx.lineTo(x - 4.5, y);
		ctx.closePath();
		ctx.fillStyle = LIGHT_TEXT;
		ctx.fill();
		ctx.strokeStyle = 'rgba(0,0,0,0.4)';
		ctx.lineWidth = 1;
		ctx.stroke();
	}

	for (const effect of effects) {
		const x = trackX + effect.from * zoom;
		const y = 338 * ROW_SCALE + 55;
		ctx.save();
		clip(
			ctx,
			x + TIMELINE_ITEM_GAP / 2,
			y + TIMELINE_ITEM_GAP / 2,
			effect.duration * zoom - TIMELINE_ITEM_GAP,
			100 * ROW_SCALE - TIMELINE_ITEM_GAP,
		);
		ctx.globalAlpha *= 0.5;
		roundedRect(
			ctx,
			x,
			y,
			effect.duration * zoom,
			100 * ROW_SCALE,
			2,
			'#2ba53f',
		);
		waveform(ctx, x, y, effect.duration * zoom, 100 * ROW_SCALE, effect.peaks);
		ctx.restore();
	}

	text(ctx, '00:41.04', 12, 8, 13, LIGHT_TEXT, {
		fontFamily: 'monospace',
		weight: null,
		align: null,
	});
	text(ctx, '1234', 12, 23, 9, LIGHT_TEXT, {
		fontFamily: 'monospace',
		weight: null,
		align: null,
	});
	drawStudioIcon(ctx, 'CanvasZoomOutIcon', 103, 9, 20, LIGHT_TEXT);
	roundedRect(ctx, 131, 16, 80, 6, 3, '#353a3e');
	roundedRect(ctx, 131, 11.5, 15, 15, 7.5, '#fff');
	drawStudioIcon(ctx, 'CanvasZoomIcon', 219, 9, 20, LIGHT_TEXT);
	const seconds = [
		1, 2, 5, 10, 15, 30, 60, 120, 180, 300, 600, 900, 1800, 3600,
	];
	const tickLabelWidth = 8 * 12 * 0.6;
	const labelSeconds =
		seconds.find(
			(interval) => interval >= (8 + tickLabelWidth + 16) / (zoom * 30),
		) ?? 3600;
	const majorInterval = labelSeconds * 30;
	const frameIntervals = [1, 2, 3, 5, 6, 10, 15];
	const minorFrames = frameIntervals.find((interval) => interval >= 5 / zoom);
	const minorSeconds = seconds.find(
		(interval) =>
			interval >= 16 / (zoom * 30) &&
			interval < labelSeconds &&
			labelSeconds % interval === 0,
	);
	const minorInterval = minorFrames ?? (minorSeconds ?? labelSeconds) * 30;
	const mediumInterval = minorFrames
		? (frameIntervals.find(
				(interval) => interval >= 24 / zoom && interval % minorFrames === 0,
			) ?? majorInterval)
		: (seconds.find(
				(interval) =>
					interval >= 48 / (zoom * 30) &&
					interval < labelSeconds &&
					interval % (minorSeconds ?? labelSeconds) === 0 &&
					labelSeconds % interval === 0,
			) ?? labelSeconds) * 30;
	roundedRect(
		ctx,
		TIMELINE_LABELS_WIDTH,
		0,
		1,
		timelineHeight,
		0,
		TRACK_BACKGROUND,
	);
	ctx.save();
	clip(
		ctx,
		TIMELINE_LABELS_WIDTH + 1,
		0,
		workspaceWidth - TIMELINE_LABELS_WIDTH - 1,
		40,
	);
	const playheadX = trackX + 1234 * zoom;
	for (let tick = 0; tick < DURATION; tick++) {
		if (tick % majorInterval !== 0 && tick % minorInterval !== 0) {
			continue;
		}

		const x = trackX + tick * zoom;
		const tickHeight =
			tick % majorInterval === 0
				? 15
				: tick % mediumInterval === 0 || (minorFrames && tick % 30 === 0)
					? 5
					: 2;
		roundedRect(ctx, x, 0, 1, tickHeight, 0, '#3b4145');
		if (
			tick > 0 &&
			tick % majorInterval === 0 &&
			x + 8 + tickLabelWidth < playheadX - 8
		) {
			text(
				ctx,
				`00:${String(tick / 30).padStart(2, '0')}.00`,
				x + 8,
				8,
				12,
				LIGHT_TEXT,
			);
		}
	}

	ctx.restore();
	roundedRect(ctx, playheadX, 0, 1, timelineHeight, 0, '#f02c00');
	ctx.beginPath();
	ctx.moveTo(playheadX - 8, 3);
	ctx.lineTo(playheadX + 9, 3);
	ctx.lineTo(playheadX + 9, 11);
	ctx.lineTo(playheadX + 0.5, 19);
	ctx.lineTo(playheadX - 8, 11);
	ctx.closePath();
	ctx.fillStyle = '#f02c00';
	ctx.fill();
	ctx.restore();
	ctx.restore();
};
