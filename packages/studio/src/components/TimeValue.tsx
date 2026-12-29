import {PlayerInternals} from '@remotion/player';
import React, {
	useCallback,
	useContext,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
} from 'react';
import {Internals, useCurrentFrame} from 'remotion';
import {LIGHT_TEXT, TRANSPARENT, WHITE} from '../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../helpers/hoverable';
import {useIsStill} from '../helpers/is-current-selected-still';
import {noop} from '../helpers/noop';
import {useKeybinding} from '../helpers/use-keybinding';
import {ActivePanelContext} from '../state/editor-panels';
import {renderFrame} from '../state/render-frame';
import {ActionTooltip} from './ActionTooltip';
import {parseCompositionDuration} from './InspectorPanel/parse-composition-duration';
import {Flex, Spacing} from './layout';
import {InputDraggerWithTextEditing} from './NewComposition/InputDragger';
import {SplitterContext} from './Splitter/SplitterContext';
import {TimelineTickFormatContext} from './Timeline/TimelineTickFormatProvider';
import {TimelineZoomControls} from './Timeline/TimelineZoomControls';

const text: React.CSSProperties = {
	color: WHITE,
	display: 'flex',
	flexDirection: 'row',
	alignItems: 'center',
	fontVariantNumeric: 'tabular-nums',
	lineHeight: 1,
	width: '100%',
};

const currentTimeTypography: React.CSSProperties = {
	color: LIGHT_TEXT,
	display: 'inline-block',
	fontSize: 14,
	fontVariantNumeric: 'tabular-nums',
	fontWeight: 400,
	lineHeight: 1,
	fontFamily: 'monospace',
};

const currentTimeInputStyle: React.CSSProperties = {
	...currentTimeTypography,
	padding: 0,
};

const currentTimeStack: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	alignItems: 'flex-start',
	lineHeight: 1,
	padding: '5px 7px 5px 1px',
	transform: 'translateY(-1px)',
};

const currentTimeButtonStyle = {
	display: 'block',
	padding: 0,
	border: 'none',
	lineHeight: '21px',
	'--remotion-studio-blue-hovered': WHITE,
} as React.CSSProperties;

const currentTimeSubtitle: React.CSSProperties = {
	...hoverableStyle({
		idleBackground: TRANSPARENT,
		hoverBackground: TRANSPARENT,
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
	background: TRANSPARENT,
	border: 'none',
	padding: 0,
	cursor: 'default',
	display: 'block',
	fontFamily: 'monospace',
	fontSize: 10,
	fontWeight: 400,
	lineHeight: 1,
	marginTop: -2,
	textAlign: 'left',
};

const CurrentTimeInput: React.FC<{
	readonly buttonRef: React.Ref<HTMLButtonElement>;
	readonly onValueChange: (value: number) => void;
	readonly fps: number;
}> = ({buttonRef, onValueChange, fps}) => {
	const frame = useCurrentFrame();
	const textEditing = useMemo(
		() => ({
			format: (value: string | number) => renderFrame(Number(value), fps),
			parse: (input: string) => parseCompositionDuration(input, fps, true),
			invalidMessage: 'Enter a frame number or a timecode such as 00:02.10.',
			onCancel: noop,
		}),
		[fps],
	);

	return (
		<InputDraggerWithTextEditing
			ref={buttonRef}
			textEditing={textEditing}
			valueFromSteps={null}
			onValueChangeCancel={null}
			integerOnly
			step={1}
			aria-label={String(frame)}
			value={frame}
			onTextChange={noop}
			onValueChange={onValueChange}
			formatter={textEditing.format}
			formatterStyle={currentTimeTypography}
			buttonStyle={currentTimeButtonStyle}
			rightAlign={false}
			status="ok"
			style={currentTimeInputStyle}
		/>
	);
};

const CurrentFrame: React.FC = () => {
	const frame = useCurrentFrame();
	return frame;
};

export const TimeValue = React.memo(() => {
	const {position} = useContext(SplitterContext);
	const sliderWidth = position
		? Math.min(80, position.positionInPixels - 160)
		: 80;
	const {showFrames, setShowFrames} = useContext(TimelineTickFormatContext);
	const toggleTickFormat = useCallback(() => {
		setShowFrames((previous) => !previous);
	}, [setShowFrames]);
	const config = Internals.useUnsafeVideoConfig();
	const isStill = useIsStill();
	const {seek, play, pause, toggle} = PlayerInternals.usePlayerMethods();
	const keybindings = useKeybinding();
	const ref = useRef<HTMLButtonElement>(null);

	const activePanel = useContext(ActivePanelContext);
	useImperativeHandle(
		activePanel ? Internals.timeValueRef : null,
		() => ({
			goToFrame: () => {
				ref.current?.click();
			},
			seek,
			play,
			pause,
			toggle,
		}),
		[seek, play, pause, toggle],
	);

	useEffect(() => {
		const gKey = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'goToFrame',
			callback: () => {
				ref.current?.click();
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

		return () => {
			gKey.unregister();
		};
	}, [keybindings]);

	if (!config) {
		return null;
	}

	if (isStill) {
		return null;
	}

	return (
		<div style={text}>
			<div style={currentTimeStack}>
				<CurrentTimeInput
					buttonRef={ref}
					onValueChange={seek}
					fps={config.fps}
				/>
				<ActionTooltip
					label="Toggle time format"
					shortcut={null}
					delay={800}
					dismissOnClick
				>
					<button
						type="button"
						className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
						style={currentTimeSubtitle}
						onClick={toggleTickFormat}
						aria-label="Show timeline ticks as frames"
						aria-pressed={showFrames}
					>
						<CurrentFrame />
					</button>
				</ActionTooltip>
			</div>
			<Spacing x={2} />
			<Flex />
			<TimelineZoomControls
				sliderMaxWidth={sliderWidth < 36 ? 0 : sliderWidth}
			/>
			<Spacing x={0.5} />
		</div>
	);
});
