import type {AudioCodec, Codec} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import type {ChangeEvent} from 'react';
import React, {useCallback, useMemo} from 'react';
import {Checkmark} from '../../icons/Checkmark';
import {Checkbox} from '../Checkbox';
import {Spacing} from '../layout';
import {VERTICAL_SCROLLBAR_CLASSNAME} from '../Menu/is-menu-item';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {Combobox} from '../NewComposition/ComboBox';
import {RemotionInput} from '../NewComposition/RemInput';
import {EnforceAudioTrackSetting} from './EnforceAudioTrackSetting';
import {getStringBeforeSuffix} from './get-string-before-suffix';
import {humanReadableAudioCodec} from './human-readable-audio-codecs';
import {input, label, optionRow, rightRow} from './layout';
import {MutedSetting} from './MutedSetting';
import {OptionExplainerBubble} from './OptionExplainerBubble';
import type {RenderType} from './RenderModalAdvanced';
import {RenderModalHr} from './RenderModalHr';
import {SeparateOutputOption} from './SeparateOutputOption';

const container: React.CSSProperties = {
	flex: 1,
	overflowY: 'auto',
};

const commonSampleRates = [8000, 16000, 22050, 44100, 48000, 96000] as const;

export const RenderModalAudio: React.FC<{
	readonly muted: boolean;
	readonly setMuted: React.Dispatch<React.SetStateAction<boolean>>;
	readonly renderMode: RenderType;
	readonly enforceAudioTrack: boolean;
	readonly setEnforceAudioTrackState: React.Dispatch<
		React.SetStateAction<boolean>
	>;
	readonly forSeamlessAacConcatenation: boolean;
	readonly setForSeamlessAacConcatenation: React.Dispatch<
		React.SetStateAction<boolean>
	>;
	readonly shouldHaveCustomTargetAudioBitrate: boolean;
	readonly setShouldHaveCustomTargetAudioBitrate: React.Dispatch<
		React.SetStateAction<boolean>
	>;
	readonly setCustomTargetAudioBitrateValue: React.Dispatch<
		React.SetStateAction<string>
	>;
	readonly customTargetAudioBitrate: string;
	readonly audioCodec: AudioCodec;
	readonly setAudioCodec: (newAudioCodec: AudioCodec) => void;
	readonly codec: Codec;
	readonly setSeparateAudioTo: React.Dispatch<
		React.SetStateAction<string | null>
	>;
	readonly separateAudioTo: string | null;
	readonly separateAudioValidationMessage: string | null;
	readonly outName: string;
	readonly sampleRate: number;
	readonly setSampleRate: React.Dispatch<React.SetStateAction<number>>;
}> = ({
	muted,
	setMuted,
	renderMode,
	enforceAudioTrack,
	setEnforceAudioTrackState,
	setShouldHaveCustomTargetAudioBitrate,
	shouldHaveCustomTargetAudioBitrate,
	setCustomTargetAudioBitrateValue,
	customTargetAudioBitrate,
	audioCodec,
	codec,
	setAudioCodec,
	forSeamlessAacConcatenation,
	setForSeamlessAacConcatenation,
	separateAudioTo,
	separateAudioValidationMessage,
	setSeparateAudioTo,
	outName,
	sampleRate,
	setSampleRate,
}) => {
	const onShouldHaveTargetAudioBitrateChanged = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			setShouldHaveCustomTargetAudioBitrate(e.target.checked);
		},
		[setShouldHaveCustomTargetAudioBitrate],
	);

	const onTargetAudioBitrateChanged: React.ChangeEventHandler<HTMLInputElement> =
		useCallback(
			(e) => {
				setCustomTargetAudioBitrateValue(e.target.value);
			},
			[setCustomTargetAudioBitrateValue],
		);

	const onSeamlessAacConcatenationChanges = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			setForSeamlessAacConcatenation(e.target.checked);
		},
		[setForSeamlessAacConcatenation],
	);

	const sampleRateOptions: ComboboxValue[] = useMemo(() => {
		return commonSampleRates.map((rate) => ({
			label: rate === 48000 ? `${rate} Hz (default)` : `${rate} Hz`,
			onClick: () => setSampleRate(rate),
			key: String(rate),
			leftItem: sampleRate === rate ? <Checkmark /> : null,
			id: String(rate),
			keyHint: null,
			quickSwitcherLabel: null,
			subMenu: null,
			type: 'item' as const,
			value: String(rate),
		}));
	}, [sampleRate, setSampleRate]);

	const audioCodecOptions = useCallback(
		(currentCodec: Codec): ComboboxValue[] => {
			return BrowserSafeApis.supportedAudioCodecs[currentCodec].map(
				(audioCodecOption: AudioCodec) => {
					return {
						label: humanReadableAudioCodec(audioCodecOption),
						onClick: () => setAudioCodec(audioCodecOption),
						key: audioCodecOption,
						leftItem: codec === audioCodecOption ? <Checkmark /> : null,
						id: audioCodecOption,
						keyHint: null,
						quickSwitcherLabel: null,
						subMenu: null,
						type: 'item',
						value: audioCodecOption,
					};
				},
			);
		},
		[codec, setAudioCodec],
	);

	return (
		<div style={container} className={VERTICAL_SCROLLBAR_CLASSNAME}>
			{renderMode === 'video' ? (
				<>
					<MutedSetting
						enforceAudioTrack={enforceAudioTrack}
						muted={muted}
						setMuted={setMuted}
					/>
					<RenderModalHr />
				</>
			) : null}
			{renderMode === 'video' &&
			audioCodecOptions(codec).length >= 2 &&
			!muted ? (
				<div style={optionRow}>
					<div style={label}>
						Audio Codec <Spacing x={0.5} />
						<OptionExplainerBubble id="audioCodecOption" />
					</div>
					<div style={rightRow}>
						<Combobox
							values={audioCodecOptions(codec)}
							selectedId={audioCodec}
							aria-label="AudioCodec"
						/>
					</div>
				</div>
			) : null}
			{(renderMode === 'video' || renderMode === 'audio') && !muted && (
				<>
					<EnforceAudioTrackSetting
						muted={muted}
						enforceAudioTrack={enforceAudioTrack}
						setEnforceAudioTrack={setEnforceAudioTrackState}
					/>
					<RenderModalHr />
				</>
			)}
			{renderMode === 'video' && !muted ? (
				<SeparateOutputOption
					option="separateAudioOption"
					labelText="Separate audio"
					defaultName={`${getStringBeforeSuffix(outName)}.${BrowserSafeApis.getExtensionFromAudioCodec(audioCodec)}`}
					outName={separateAudioTo}
					setOutName={setSeparateAudioTo}
					validationMessage={separateAudioValidationMessage}
				/>
			) : null}
			{audioCodec === 'aac' && !muted ? (
				<div style={optionRow}>
					<div style={label}>
						For seamless AAC concatenation
						<Spacing x={0.5} />
						<OptionExplainerBubble id="forSeamlessAacConcatenationOption" />
					</div>

					<label style={rightRow} aria-label="For seamless AAC concatenation">
						<Checkbox
							disabled={false}
							checked={forSeamlessAacConcatenation}
							onChange={onSeamlessAacConcatenationChanges}
							name="enforce-audio-track"
						/>
					</label>
				</div>
			) : null}

			{renderMode === 'still' || muted ? null : (
				<div style={optionRow}>
					<div style={label}>
						Custom audio bitrate{' '}
						<OptionExplainerBubble id="audioBitrateOption" />
					</div>
					<label style={rightRow} aria-label="Custom audio bitrate">
						<Checkbox
							checked={shouldHaveCustomTargetAudioBitrate}
							onChange={onShouldHaveTargetAudioBitrateChanged}
							name="custom-audio-bitrate"
						/>
					</label>
				</div>
			)}

			{shouldHaveCustomTargetAudioBitrate &&
			renderMode !== 'still' &&
			!muted ? (
				<div style={optionRow}>
					<div style={label}>Target audio bitrate</div>

					<div style={rightRow}>
						<div>
							<RemotionInput
								aria-label="Target audio bitrate"
								style={input}
								value={customTargetAudioBitrate}
								onChange={onTargetAudioBitrateChanged}
								status="ok"
								rightAlign
							/>
						</div>
					</div>
				</div>
			) : null}
			{renderMode !== 'still' && !muted ? (
				<div style={optionRow}>
					<div style={label}>
						Sample Rate <Spacing x={0.5} />
						<OptionExplainerBubble id="sampleRateOption" />
					</div>
					<div style={rightRow}>
						<Combobox
							values={sampleRateOptions}
							selectedId={String(sampleRate)}
							aria-label="Sample Rate"
						/>
					</div>
				</div>
			) : null}
		</div>
	);
};
