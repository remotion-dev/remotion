import React, {useCallback} from 'react';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {WHITE} from '../../helpers/colors';
import {getFileManagerName} from '../../helpers/get-file-manager-name';
import {useFileExistence} from '../../helpers/use-file-existence';
import {ExpandedFolderIconSolid} from '../../icons/folder';
import type {RenderInlineAction} from '../InlineAction';
import {InlineAction} from '../InlineAction';
import {Column, Spacing} from '../layout';
import {RemotionInput} from '../NewComposition/RemInput';
import {ValidationMessage} from '../NewComposition/ValidationMessage';
import {showNotification} from '../Notifications/NotificationCenter';
import {openInFileExplorer} from '../RenderQueue/actions';
import {input, label, optionRow, rightRow} from './layout';

const existsMessageStyle: React.CSSProperties = {
	display: 'inline-flex',
	alignItems: 'center',
	minWidth: 0,
	fontFamily: 'sans-serif',
	fontSize: 13,
	lineHeight: '18px',
	color: WHITE,
	whiteSpace: 'nowrap',
};

const openIconStyle: React.CSSProperties = {
	width: 12,
	height: 12,
	flexShrink: 0,
};

const outputNameRow: React.CSSProperties = {
	...optionRow,
	columnGap: 16,
};

const outputNameInputContainer: React.CSSProperties = {
	flex: 1,
	minWidth: 0,
	maxWidth: 280,
};

type Props = {
	readonly ariaLabel: string | null;
	readonly existingOutputPath: string | null;
	readonly existence: boolean;
	readonly existenceCheckFailed: boolean;
	readonly inputStyle: React.CSSProperties;
	readonly outName: string;
	readonly onValueChange: React.ChangeEventHandler<HTMLInputElement>;
	readonly validationMessage: string | null;
	readonly label: string;
};

export const RenderModalOutputName = ({
	ariaLabel,
	existingOutputPath,
	existence,
	existenceCheckFailed,
	inputStyle,
	outName,
	onValueChange,
	validationMessage,
	label: labelText,
}: Props) => {
	const openExistingOutput = useCallback(() => {
		if (existingOutputPath === null) {
			return;
		}

		openInFileExplorer({directory: existingOutputPath}).catch((err) => {
			showNotification(`Could not open file: ${err.message}`, 2000);
		});
	}, [existingOutputPath]);

	const renderOpenIcon: RenderInlineAction = useCallback((color) => {
		return <ExpandedFolderIconSolid style={openIconStyle} color={color} />;
	}, []);

	const fileManagerName = getFileManagerName(
		window.remotion_fileSystemPlatform,
	);
	const isBrowserStudio = getBrowserStudioOperations() !== null;

	return (
		<div style={outputNameRow}>
			<Column>
				<div style={label}>{labelText}</div>
			</Column>
			<div style={rightRow}>
				<div style={outputNameInputContainer}>
					<RemotionInput
						aria-label={ariaLabel ?? labelText}
						status={
							validationMessage
								? 'error'
								: existence || existenceCheckFailed
									? 'warning'
									: 'ok'
						}
						style={inputStyle}
						type="text"
						value={outName}
						onChange={onValueChange}
						rightAlign
					/>
					{validationMessage ? (
						<>
							<Spacing y={1} block />
							<ValidationMessage
								align="flex-end"
								message={validationMessage}
								type={'error'}
							/>
						</>
					) : existenceCheckFailed ? (
						<>
							<Spacing y={1} block />
							<ValidationMessage
								align="flex-end"
								message="Could not check whether this file exists. Rendering may overwrite it."
								type="warning"
							/>
						</>
					) : existence ? (
						<>
							<Spacing y={1} block />
							<ValidationMessage
								align="flex-end"
								message={
									<span style={existsMessageStyle}>
										{isBrowserStudio || existingOutputPath === null ? null : (
											<InlineAction
												variant={null}
												onClick={openExistingOutput}
												renderAction={renderOpenIcon}
												aria-label={`Open in ${fileManagerName}`}
											/>
										)}
										Exists, will be overwritten
									</span>
								}
								type={'warning'}
							/>
						</>
					) : null}
				</div>
			</div>
		</div>
	);
};

export const ServerRenderModalOutputName: React.FC<{
	readonly label: string;
	readonly outName: string;
	readonly setOutName: (value: string) => void;
	readonly validationMessage: string | null;
}> = ({label: labelText, outName, setOutName, validationMessage}) => {
	const {
		exists: existence,
		checkFailed: existenceCheckFailed,
		canOpenInFileExplorer,
	} = useFileExistence(outName);

	const onValueChange: React.ChangeEventHandler<HTMLInputElement> = useCallback(
		(e) => {
			setOutName(e.target.value);
		},
		[setOutName],
	);

	return (
		<RenderModalOutputName
			ariaLabel={null}
			existingOutputPath={canOpenInFileExplorer ? outName : null}
			existence={existence}
			existenceCheckFailed={existenceCheckFailed}
			inputStyle={input}
			onValueChange={onValueChange}
			outName={outName}
			label={labelText}
			validationMessage={validationMessage}
		/>
	);
};
