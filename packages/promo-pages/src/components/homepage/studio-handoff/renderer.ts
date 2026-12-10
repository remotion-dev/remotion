import {getStudioHandoffFrame, type StudioHandoffLayout} from './animation';
import {drawCodex} from './draw-codex';
import {drawEditor} from './draw-editor';
import {drawStudio, studioAssetUrls} from './draw-studio';
import {roundedRect} from './primitives';

export const STUDIO_HANDOFF_WIDTH = 1874;
export const STUDIO_HANDOFF_HEIGHT = 1020;
export {STUDIO_HANDOFF_DURATION} from './animation';

export type StudioHandoffAssets = Record<string, HTMLImageElement>;

let assetPromises: Promise<readonly [string, HTMLImageElement]>[] | null = null;

export const loadStudioHandoffAssets = (
	onAssetLoad: ((key: string, image: HTMLImageElement) => void) | null,
): Promise<StudioHandoffAssets> => {
	assetPromises ??= Object.entries({
		...studioAssetUrls,
		endcard: 'https://remotion.media/homepage/studio-endcard-25914e3e08ad.jpg',
	}).map(([key, url]) => {
		return new Promise<readonly [string, HTMLImageElement]>(
			(resolve, reject) => {
				const img = new Image();
				img.crossOrigin = 'anonymous';
				img.onload = () => {
					if (key !== 'endcard') {
						resolve([key, img]);
						return;
					}

					const canvas = document.createElement('canvas');
					canvas.width = img.naturalWidth;
					canvas.height = img.naturalHeight;
					const ctx = canvas.getContext('2d');
					if (!ctx) {
						reject(new Error('Could not center the endcard presenter'));
						return;
					}

					// Center the presenter in the left 60% without moving the social panel.
					const videoWidth = canvas.width * 0.6;
					const presenterCenter = canvas.width * 0.34;
					const cropWidth = (videoWidth - presenterCenter) * 2;
					const cropHeight = canvas.height * (cropWidth / videoWidth);
					ctx.drawImage(img, 0, 0);
					ctx.drawImage(
						img,
						presenterCenter - cropWidth / 2,
						(canvas.height - cropHeight) / 2,
						cropWidth,
						cropHeight,
						0,
						0,
						videoWidth,
						canvas.height,
					);
					const centered = new Image();
					centered.onload = () => resolve([key, centered]);
					centered.onerror = () =>
						reject(new Error('Could not load the centered endcard'));
					centered.src = canvas.toDataURL();
				};

				img.onerror = () => reject(new Error(`Could not load ${url}`));
				img.src = url;
			},
		);
	});
	return Promise.all(
		assetPromises.map((promise) =>
			promise.then(([key, image]) => {
				onAssetLoad?.(key, image);
				return [key, image] as const;
			}),
		),
	)
		.then((entries) => Object.fromEntries(entries))
		.catch((error) => {
			assetPromises = null;
			throw error;
		});
};

type StudioHandoffPanel = 'editor' | 'codex' | 'studio';

const frames = new WeakMap<
	HTMLCanvasElement,
	{
		assets: StudioHandoffAssets;
		width: number;
		height: number;
		key: string;
		panels: Partial<Record<StudioHandoffPanel, HTMLCanvasElement>>;
	}
>();

export const drawStudioHandoff = (
	canvas: HTMLCanvasElement,
	time: number,
	assets: StudioHandoffAssets,
	layout: StudioHandoffLayout | null,
) => {
	const ctx = canvas.getContext('2d');
	if (!ctx || canvas.width === 0 || canvas.height === 0) {
		return;
	}

	const {responsivenessProgress, studioLeft, editorLeft, codexLeft} =
		layout ?? getStudioHandoffFrame(time).layout;
	const studioWidth = 1340 - 673 * responsivenessProgress;
	// Holds make up half the loop. Keep the already drawn frame until geometry,
	// assets or output resolution changes.
	const key = `${responsivenessProgress}:${studioLeft}:${editorLeft}`;
	const previous = frames.get(canvas);
	const reusable =
		previous?.assets === assets &&
		previous.width === canvas.width &&
		previous.height === canvas.height;
	if (reusable && previous.key === key) {
		return;
	}

	const panels = reusable ? previous.panels : {};
	// Fit the whole device border horizontally; the bottom remains cropped.
	const deviceWidth = 1390;
	const scaleX = canvas.width / deviceWidth;
	const scaleY =
		(canvas.height / STUDIO_HANDOFF_HEIGHT) *
		(STUDIO_HANDOFF_WIDTH / deviceWidth);
	const drawPanel = (
		panel: StudioHandoffPanel | null,
		left: number,
		width: number,
		draw: (panelCtx: CanvasRenderingContext2D) => void,
	) => {
		if (left >= 1352 || left + width <= 0) {
			return;
		}

		// drawImage() resamples a bitmap placed at a fractional device pixel.
		const x = Math.round((19 + left) * scaleX);
		const y = Math.round(25 * scaleY);
		let bitmap = panel ? panels[panel] : null;
		if (panel && !bitmap) {
			bitmap = document.createElement('canvas');
			bitmap.width = Math.ceil(width * scaleX);
			bitmap.height = Math.ceil(748 * scaleY);
			const bitmapCtx = bitmap.getContext('2d');
			if (bitmapCtx) {
				bitmapCtx.scale(scaleX, scaleY);
				draw(bitmapCtx);
				panels[panel] = bitmap;
			} else {
				bitmap = null;
			}
		}

		ctx.save();
		if (bitmap) {
			ctx.resetTransform();
			ctx.drawImage(bitmap, x, y);
		} else {
			ctx.setTransform(scaleX, 0, 0, scaleY, x, y);
			draw(ctx);
		}

		ctx.restore();
	};

	ctx.resetTransform();
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.save();
	ctx.scale(scaleX, scaleY);
	roundedRect(ctx, 0.5, 0.5, deviceWidth - 1, 797, 30, '#101114', '#35373d');
	ctx.translate(19, 19);
	roundedRect(ctx, 0, 0, 1352, 760, 12, null);
	ctx.clip();
	drawPanel('editor', editorLeft, 667, drawEditor);
	drawPanel('codex', codexLeft, 667, (panelCtx) => drawCodex(panelCtx, assets));
	drawPanel(
		responsivenessProgress === 1 ? 'studio' : null,
		studioLeft,
		studioWidth,
		(panelCtx) => {
			roundedRect(panelCtx, 0, 0, studioWidth, 748, 6, null);
			panelCtx.clip();
			drawStudio(panelCtx, {
				width: studioWidth,
				responsivenessProgress,
				assets,
			});
			roundedRect(
				panelCtx,
				0.5,
				0.5,
				studioWidth - 1,
				747,
				6,
				null,
				'#454545',
				667 / 720,
			);
		},
	);
	ctx.restore();
	frames.set(canvas, {
		assets,
		width: canvas.width,
		height: canvas.height,
		key,
		panels,
	});
};
