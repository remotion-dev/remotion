import type {Codec, LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {NoReactAPIs} from '@remotion/renderer/pure';
import React, {useMemo} from 'react';
import type {_InternalTypes, VideoConfig} from 'remotion';
import {labelProResProfile} from '../../helpers/prores-labels';
import {Checkmark} from '../../icons/Checkmark';
import {Spacing} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {Combobox} from '../NewComposition/ComboBox';
import {InputDragger} from '../NewComposition/InputDragger';
import {RightAlignInput} from '../NewComposition/RemInput';
import type {SegmentedControlItem} from '../SegmentedControl';
import {SegmentedControl} from '../SegmentedControl';
import {FrameRangeSetting} from './FrameRangeSetting';
import {getStringBeforeSuffix} from './get-string-before-suffix';
import {humanReadableCodec} from './human-readable-codec';
import {humanReadableLogLevel} from './human-readable-loglevel';
import {label, optionRow, rightRow} from './layout';
import {OptionExplainerBubble} from './OptionExplainerBubble';
import type {RenderType} from './RenderModalAdvanced';
import {ServerRenderModalOutputName} from './RenderModalOutputName';
import {SeparateOutputOption} from './SeparateOutputOption';
import type {RenderFrameInput} from './use-render-frame-input';

const container: React.CSSProperties = {
	flex: 1,
};

export const RenderModalBasic: React.FC<{
	readonly renderMode: RenderType;
	readonly imageFormatOptions: SegmentedControlItem[];
	readonly codec: Codec;
	readonly setVideoCodec: (newCodec: Codec) => void;
	readonly outName: string;
	readonly captionsTo: string | null;
	readonly setCaptionsTo: (value: string | null) => void;
	readonly captionsValidationMessage: string | null;
	readonly proResProfile: _InternalTypes['ProResProfile'] | null;
	readonly setProResProfile: React.Dispatch<
		React.SetStateAction<_InternalTypes['ProResProfile']>
	>;
	readonly frame: RenderFrameInput;
	readonly resolvedComposition: VideoConfig;
	readonly setOutName: (value: React.SetStateAction<string>) => void;
	readonly startFrame: RenderFrameInput;
	readonly endFrame: RenderFrameInput;
	readonly validationMessage: string | null;
	readonly setVerboseLogging: React.Dispatch<React.SetStateAction<LogLevel>>;
	readonly logLevel: LogLevel;
	readonly showOutputName: boolean;
}> = ({
	renderMode,
	imageFormatOptions,
	outName,
	captionsTo,
	setCaptionsTo,
	captionsValidationMessage,
	codec,
	setVideoCodec: setCodec,
	proResProfile,
	setProResProfile,
	frame,
	resolvedComposition,
	setOutName,
	endFrame,
	startFrame,
	validationMessage,
	setVerboseLogging,
	logLevel,
	showOutputName,
}) => {
	const videoCodecOptions = useMemo((): ComboboxValue[] => {
		return BrowserSafeApis.validCodecs
			.filter((c) => {
				return NoReactAPIs.isAudioCodec(c) === (renderMode === 'audio');
			})
			.map((codecOption) => {
				return {
					label: humanReadableCodec(codecOption),
					onClick: () => setCodec(codecOption),
					key: codecOption,
					leftItem: codec === codecOption ? <Checkmark /> : null,
					id: codecOption,
					keyHint: null,
					quickSwitcherLabel: null,
					subMenu: null,
					type: 'item',
					value: codecOption,
				};
			});
	}, [renderMode, setCodec, codec]);

	const proResProfileOptions = useMemo((): ComboboxValue[] => {
		return BrowserSafeApis.proResProfileOptions.map((option) => {
			return {
				label: labelProResProfile(option),
				onClick: () => setProResProfile(option),
				key: option,
				selected: proResProfile === option,
				type: 'item',
				id: option,
				keyHint: null,
				leftItem: null,
				quickSwitcherLabel: null,
				subMenu: null,
				value: option,
			};
		});
	}, [proResProfile, setProResProfile]);

	const logLevelOptions = useMemo((): ComboboxValue[] => {
		return (['trace', 'verbose', 'info', 'warn', 'error'] as const).map(
			(level): ComboboxValue => {
				return {
					label: humanReadableLogLevel(level),
					onClick: () => setVerboseLogging(level),
					leftItem: logLevel === level ? <Checkmark /> : null,
					id: level,
					keyHint: null,
					quickSwitcherLabel: null,
					subMenu: null,
					type: 'item',
					value: level,
				};
			},
		);
	}, [logLevel, setVerboseLogging]);

	const outputBaseName =
		renderMode === 'sequence'
			? outName.replace(/[/\\]+$/, '')
			: getStringBeforeSuffix(outName);

	return (
		<div style={container}>
			{renderMode === 'still' || renderMode === 'sequence' ? (
				<div style={optionRow}>
					<div style={label}>Format</div>
					<div style={rightRow}>
						<SegmentedControl items={imageFormatOptions} needsWrapping />
					</div>
				</div>
			) : (
				<div style={optionRow}>
					<div style={label}>
						Codec
						<Spacing x={0.5} />
						<OptionExplainerBubble id="videoCodecOption" />
					</div>

					<div style={rightRow}>
						<Combobox
							values={videoCodecOptions}
							selectedId={codec}
							aria-label="Codec"
						/>
					</div>
				</div>
			)}
			{renderMode === 'still' && resolvedComposition.durationInFrames > 1 ? (
				<div style={optionRow}>
					<div style={label}>Frame</div>
					<div style={rightRow}>
						<RightAlignInput>
							<InputDragger
								{...frame}
								placeholder={`0-${resolvedComposition.durationInFrames - 1}`}
								name="frame"
								min={0}
								status="ok"
								max={resolvedComposition.durationInFrames - 1}
								rightAlign
							/>
						</RightAlignInput>
					</div>
				</div>
			) : null}
			{renderMode === 'video' && codec === 'prores' ? (
				<div style={optionRow}>
					<div style={label}>ProRes profile</div>
					<div style={rightRow}>
						<Combobox
							aria-label={'proResProfile' as string}
							selectedId={proResProfile as string}
							values={proResProfileOptions}
						/>
					</div>
				</div>
			) : null}
			{renderMode === 'still' ? null : (
				<FrameRangeSetting
					durationInFrames={resolvedComposition.durationInFrames}
					endFrame={endFrame}
					startFrame={startFrame}
				/>
			)}
			{showOutputName ? (
				<ServerRenderModalOutputName
					outName={outName}
					setOutName={setOutName}
					validationMessage={validationMessage}
					label={renderMode === 'sequence' ? 'Folder name' : 'Output name'}
				/>
			) : null}
			{renderMode === 'still' ? null : (
				<SeparateOutputOption
					option="captionsToOption"
					labelText="Export captions"
					defaultName={`${outputBaseName}-captions.json`}
					outName={captionsTo}
					setOutName={setCaptionsTo}
					validationMessage={captionsValidationMessage}
				/>
			)}
			<div style={optionRow}>
				<div style={label}>
					Log Level <Spacing x={0.5} />
					<OptionExplainerBubble id="logLevelOption" />
				</div>
				<div style={rightRow}>
					<Combobox
						values={logLevelOptions}
						selectedId={logLevel}
						aria-label="Log Level"
					/>
				</div>
			</div>
		</div>
	);
};
