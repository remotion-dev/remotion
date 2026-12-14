import {Video} from '@remotion/media';
import type {ReactNode} from 'react';
import {
	AbsoluteFill,
	Easing,
	interpolate,
	Sequence,
	useCurrentFrame,
} from 'remotion';
import {ElementsBannerDragSiteComposition} from './ElementsBannerDragSiteComposition';
import {ElementsBannerDragStudioComposition} from './ElementsBannerDragStudioComposition';
import {ElementsBannerEditStudioComposition} from './ElementsBannerEditStudioComposition';
import {ElementsBannerInstallSiteComposition} from './ElementsBannerInstallSiteComposition';
import {ElementsBannerInstallStudioComposition} from './ElementsBannerInstallStudioComposition';
import {ElementsBannerLibsStudioComposition} from './ElementsBannerLibsStudioComposition';

export const ELEMENTS_DOCS_VIDEO_WIDTH = 1440;
export const ELEMENTS_DOCS_VIDEO_HEIGHT = 720;
export const elementsDocsLibrariesDuration = 330;
export const elementsDocsDragDuration = 380;
export const elementsDocsInstallDuration = 320;
export const elementsDocsEditDuration = 380;
export const ELEMENTS_DOCS_BANNER_WIDTH = 1440;
export const ELEMENTS_DOCS_BANNER_HEIGHT = 480;
export const elementsDocsBannerDuration = 380;

const CAPTURE_WIDTH = 1600;
const CAPTURE_HEIGHT = 932;

type CameraKeyframe = {
	readonly frame: number;
	readonly x: number;
	readonly y: number;
	readonly zoom: number;
	readonly rotateX: number;
	readonly rotateY: number;
};

type VideoProps = {
	readonly panel: boolean;
};

const PANEL_SIZE = ELEMENTS_DOCS_BANNER_HEIGHT;

const Stage = ({
	panel,
	camera,
	children,
}: {
	readonly panel: boolean;
	readonly camera: readonly CameraKeyframe[];
	readonly children: ReactNode;
}) => {
	const width = panel ? PANEL_SIZE : ELEMENTS_DOCS_VIDEO_WIDTH;
	const height = panel ? PANEL_SIZE : ELEMENTS_DOCS_VIDEO_HEIGHT;
	const frame = useCurrentFrame();
	const frames = camera.map((keyframe) => keyframe.frame);
	const value = (key: Exclude<keyof CameraKeyframe, 'frame'>) =>
		interpolate(
			frame,
			frames,
			camera.map((keyframe) => keyframe[key]),
			{
				easing: Easing.inOut(Easing.sin),
				extrapolateLeft: 'clamp',
				extrapolateRight: 'clamp',
			},
		);

	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#14181a',
				overflow: 'hidden',
				perspective: panel ? 1100 : 1800,
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					width: CAPTURE_WIDTH,
					height: CAPTURE_HEIGHT,
					transformOrigin: '0 0',
					transform: `translate(${width / 2}px, ${height / 2}px) rotateX(${value('rotateX')}deg) rotateY(${value('rotateY')}deg) scale(${value('zoom')}) translate(${-value('x')}px, ${-value('y')}px)`,
				}}
			>
				{children}
			</div>
		</AbsoluteFill>
	);
};

const Cut = ({
	from,
	durationInFrames,
	sourceFrame,
	name,
	children,
}: {
	readonly from: number;
	readonly durationInFrames: number;
	readonly sourceFrame: number;
	readonly name: string;
	readonly children: ReactNode;
}) => {
	return (
		<Sequence
			from={from}
			durationInFrames={durationInFrames}
			layout="none"
			name={name}
		>
			<Sequence from={-sourceFrame} layout="none">
				{children}
			</Sequence>
		</Sequence>
	);
};

const LIBRARY_FRAME = {
	position: 'absolute',
	left: 210,
	top: 30,
	width: 1390,
	height: 902,
} as const;

export const ElementsDocsLibraries = ({panel}: VideoProps) => {
	return (
		<Stage
			panel={panel}
			camera={
				panel
					? [
							{frame: 0, x: 480, y: 400, zoom: 0.58, rotateX: 8, rotateY: 10},
							{frame: 190, x: 520, y: 410, zoom: 0.62, rotateX: 6, rotateY: -4},
							{frame: 379, x: 480, y: 400, zoom: 0.58, rotateX: 8, rotateY: 10},
						]
					: [
							{frame: 0, x: 720, y: 400, zoom: 1.02, rotateX: 7, rotateY: -6},
							{frame: 165, x: 760, y: 410, zoom: 1.06, rotateX: 6, rotateY: 6},
							{frame: 329, x: 720, y: 400, zoom: 1.02, rotateX: 7, rotateY: -6},
						]
			}
		>
			<Sequence from={294} layout="none" name="Remotion Elements">
				<Video
					src={
						'https://remotion.media/docs/elements/source/lib-remotion-catalog.mp4'
					}
					muted
					style={LIBRARY_FRAME}
				/>
			</Sequence>
			<Sequence
				durationInFrames={82}
				layout="none"
				name="Remotion Elements, continued"
			>
				<Video
					src={
						'https://remotion.media/docs/elements/source/lib-remotion-catalog.mp4'
					}
					muted
					trimBefore={86}
					style={LIBRARY_FRAME}
				/>
			</Sequence>
			<Sequence from={82} durationInFrames={212} layout="none" name="Remocn">
				<Video
					src={
						'https://remotion.media/docs/elements/source/lib-remocn-titles-60.mp4'
					}
					muted
					style={LIBRARY_FRAME}
				/>
			</Sequence>
			<Cut
				from={0}
				durationInFrames={elementsDocsBannerDuration}
				sourceFrame={70}
				name="Switch libraries in Studio"
			>
				<div
					style={{
						position: 'absolute',
						width: CAPTURE_WIDTH,
						height: CAPTURE_HEIGHT,
						clipPath: `polygon(0 0, 100% 0, 100% ${LIBRARY_FRAME.top}px, ${LIBRARY_FRAME.left}px ${LIBRARY_FRAME.top}px, ${LIBRARY_FRAME.left}px 100%, 0 100%)`,
					}}
				>
					<ElementsBannerLibsStudioComposition />
				</div>
			</Cut>
		</Stage>
	);
};

export const ElementsDocsDrag = ({panel}: VideoProps) => {
	return (
		<Stage
			panel={panel}
			camera={
				panel
					? [
							{frame: 0, x: 1150, y: 400, zoom: 0.9, rotateX: 8, rotateY: 10},
							{frame: 139, x: 1260, y: 450, zoom: 0.84, rotateX: 7, rotateY: 3},
							{frame: 140, x: 760, y: 440, zoom: 0.8, rotateX: 8, rotateY: -3},
							{frame: 230, x: 790, y: 460, zoom: 0.76, rotateX: 7, rotateY: -6},
							{frame: 379, x: 760, y: 470, zoom: 0.6, rotateX: 6, rotateY: -10},
						]
					: [
							{frame: 0, x: 900, y: 470, zoom: 1.08, rotateX: 7, rotateY: 6},
							{frame: 139, x: 1010, y: 470, zoom: 1.08, rotateX: 7, rotateY: 2},
							{frame: 140, x: 760, y: 420, zoom: 0.98, rotateX: 7, rotateY: -2},
							{frame: 379, x: 820, y: 420, zoom: 1.02, rotateX: 6, rotateY: -7},
						]
			}
		>
			<Cut
				from={0}
				durationInFrames={35}
				sourceFrame={95}
				name="Reach the handle"
			>
				<ElementsBannerDragSiteComposition />
			</Cut>
			<Cut
				from={35}
				durationInFrames={105}
				sourceFrame={140}
				name="Drag out of the library"
			>
				<ElementsBannerDragSiteComposition />
			</Cut>
			<Cut
				from={140}
				durationInFrames={75}
				sourceFrame={100}
				name="Drop onto the canvas"
			>
				<ElementsBannerDragStudioComposition />
			</Cut>
			<Cut
				from={215}
				durationInFrames={75}
				sourceFrame={225}
				name="Confirm the installation"
			>
				<ElementsBannerDragStudioComposition />
			</Cut>
			<Cut
				from={290}
				durationInFrames={90}
				sourceFrame={590}
				name="Installed Element plays"
			>
				<ElementsBannerDragStudioComposition />
			</Cut>
		</Stage>
	);
};

export const ElementsDocsInstall = ({panel}: VideoProps) => {
	return (
		<Stage
			panel={panel}
			camera={
				panel
					? [
							{frame: 0, x: 1220, y: 320, zoom: 0.82, rotateX: 8, rotateY: -10},
							{
								frame: 114,
								x: 1270,
								y: 310,
								zoom: 0.88,
								rotateX: 7,
								rotateY: -5,
							},
							{frame: 115, x: 830, y: 480, zoom: 0.8, rotateX: 8, rotateY: 4},
							{frame: 196, x: 815, y: 480, zoom: 0.78, rotateX: 7, rotateY: 6},
							{frame: 197, x: 790, y: 400, zoom: 0.54, rotateX: 7, rotateY: 6},
							{frame: 379, x: 785, y: 395, zoom: 0.5, rotateX: 6, rotateY: 10},
						]
					: [
							{frame: 0, x: 900, y: 400, zoom: 1.1, rotateX: 7, rotateY: -6},
							{frame: 89, x: 960, y: 390, zoom: 1.14, rotateX: 7, rotateY: -3},
							{frame: 90, x: 800, y: 440, zoom: 1.0, rotateX: 7, rotateY: 3},
							{frame: 319, x: 780, y: 420, zoom: 1.04, rotateX: 6, rotateY: 7},
						]
			}
		>
			<Cut
				from={0}
				durationInFrames={115}
				sourceFrame={45}
				name="Click Use in the library"
			>
				<ElementsBannerInstallSiteComposition />
			</Cut>
			<Cut
				from={115}
				durationInFrames={82}
				sourceFrame={110}
				name="Confirm in Studio"
			>
				<ElementsBannerInstallStudioComposition />
			</Cut>
			<Cut
				from={197}
				durationInFrames={183}
				sourceFrame={480}
				name="Installed Element plays"
			>
				<ElementsBannerInstallStudioComposition />
			</Cut>
		</Stage>
	);
};

export const ElementsDocsEdit = ({panel}: VideoProps) => {
	return (
		<Stage
			panel={panel}
			camera={
				panel
					? [
							{frame: 0, x: 700, y: 380, zoom: 0.5, rotateX: 8, rotateY: -8},
							{frame: 95, x: 760, y: 380, zoom: 0.52, rotateX: 7, rotateY: -5},
							{
								frame: 140,
								x: 1060,
								y: 420,
								zoom: 0.56,
								rotateX: 7,
								rotateY: -2,
							},
							{frame: 205, x: 1060, y: 420, zoom: 0.57, rotateX: 7, rotateY: 0},
							{frame: 240, x: 800, y: 400, zoom: 0.52, rotateX: 7, rotateY: 4},
							{frame: 379, x: 790, y: 390, zoom: 0.5, rotateX: 6, rotateY: 8},
						]
					: [
							{frame: 0, x: 900, y: 400, zoom: 1.0, rotateX: 7, rotateY: -6},
							{frame: 45, x: 1040, y: 380, zoom: 1.1, rotateX: 7, rotateY: -4},
							{frame: 185, x: 1040, y: 380, zoom: 1.1, rotateX: 7, rotateY: -2},
							{frame: 230, x: 800, y: 420, zoom: 1.0, rotateX: 7, rotateY: 3},
							{frame: 379, x: 780, y: 420, zoom: 1.02, rotateX: 6, rotateY: 7},
						]
			}
		>
			<ElementsBannerEditStudioComposition />
		</Stage>
	);
};

export const ElementsDocsBanner = () => {
	return (
		<AbsoluteFill style={{backgroundColor: '#14181a'}}>
			{[ElementsDocsInstall, ElementsDocsEdit, ElementsDocsLibraries].map(
				(Panel, index) => (
					<div
						key={Panel.name}
						style={{
							position: 'absolute',
							left: index * PANEL_SIZE,
							top: 0,
							width: PANEL_SIZE,
							height: PANEL_SIZE,
							overflow: 'hidden',
						}}
					>
						<Panel panel />
					</div>
				),
			)}
		</AbsoluteFill>
	);
};
