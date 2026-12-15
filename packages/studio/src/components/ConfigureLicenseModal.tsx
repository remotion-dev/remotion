import type {ConfigUpdate} from '@remotion/studio-shared';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
	BLUE,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_60,
} from '../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../helpers/hoverable';
import {sectionHeader} from './InspectorPanel/styles';
import {Spacing} from './layout';
import {LicenseExplanation} from './LicenseExplanation';
import {
	fetchLicenseKeyDetails,
	LicenseKeyDetailsDisplay,
	validateLicenseKey,
	type LicenseKeyDetails,
} from './LicenseKeyValidation';
import {RemotionInput} from './NewComposition/RemInput';
import {ValidationMessage} from './NewComposition/ValidationMessage';
import {RadioButton} from './RadioButton';
import {useSettings} from './SettingsContext';
import {SkillMention} from './SkillMention';
import {SkillSettingsRow} from './SkillsSettings';
import {useAutoSaveConfig} from './use-auto-save-config';

type LicenseType = 'free' | 'company' | null;

const licenseSkillId = 'remotion-license';

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	gap: 16,
	justifyContent: 'space-between',
	minWidth: 0,
	padding: '16px 16px 0',
};

const description: React.CSSProperties = {
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	lineHeight: 1.5,
	margin: 0,
};

const tipRow: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	flexWrap: 'wrap',
	gap: '8px 16px',
};

const tip: React.CSSProperties = {
	...description,
	color: WHITE_ALPHA_60,
	flex: '1 1 300px',
	minWidth: 0,
	textWrap: 'pretty',
};

const externalDescriptionLink: React.CSSProperties = {
	color: BLUE,
	fontFamily: 'sans-serif',
	lineHeight: 1.5,
};

const externalLinkIndicator: React.CSSProperties = {
	display: 'inline-block',
	height: 12,
	marginLeft: 4,
	verticalAlign: -2,
	width: 12,
};

const sectionTitle: React.CSSProperties = {
	...sectionHeader,
	lineHeight: '16px',
	margin: 0,
	padding: '4px 0 8px',
};

const companyLicenseRow: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	gap: 16,
};

const changeLink: React.CSSProperties = {
	...hoverableStyle({
		idleBackground: TRANSPARENT,
		hoverBackground: TRANSPARENT,
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
	fontFamily: 'sans-serif',
	lineHeight: 1.5,
	textDecoration: 'underline',
	textUnderlineOffset: 3,
	cursor: 'default',
};

export const LicenseSettings: React.FC = () => {
	const {
		error: settingsError,
		publicLicenseKey,
		remotionSkillsInfo,
		revision,
		skillActionError,
	} = useSettings();
	const licenseSkill = remotionSkillsInfo?.skills.find(
		({name}) => name === licenseSkillId,
	);
	const initialLicenseType: LicenseType =
		publicLicenseKey === 'free-license'
			? 'free'
			: publicLicenseKey === null
				? null
				: 'company';
	const initialCompanyLicenseKey =
		initialLicenseType === 'company' ? (publicLicenseKey ?? '') : '';
	const [licenseType, setLicenseType] =
		useState<LicenseType>(initialLicenseType);
	const [changingCompanyLicense, setChangingCompanyLicense] = useState(false);
	const pendingFreeLicenseUpdate = useRef<'set' | 'delete' | null>(null);
	const [companyLicenseKey, setCompanyLicenseKey] = useState(
		initialCompanyLicenseKey,
	);
	const trimmedCompanyLicenseKey = companyLicenseKey.trim();
	const [companyLicenseKeyToSave, setCompanyLicenseKeyToSave] =
		useState(companyLicenseKey);
	const [error, setError] = useState<string | null>(null);
	const lastConfigRevision = useRef(revision);
	const [resetRevision, setResetRevision] = useState(revision);
	const [isValidatingLicenseKey, setIsValidatingLicenseKey] = useState(false);
	const [remoteValidationMessage, setRemoteValidationMessage] = useState<
		string | null
	>(null);
	const [licenseKeyDetails, setLicenseKeyDetails] =
		useState<LicenseKeyDetails | null>(null);

	useEffect(() => {
		if (lastConfigRevision.current === revision) {
			return;
		}

		lastConfigRevision.current = revision;
		if (
			licenseType === 'company' &&
			initialLicenseType === 'company' &&
			initialCompanyLicenseKey === companyLicenseKeyToSave &&
			settingsError === null
		) {
			return;
		}

		const pending = pendingFreeLicenseUpdate.current;
		if (pending && initialLicenseType !== 'company' && settingsError === null) {
			if (initialLicenseType === (pending === 'set' ? 'free' : null)) {
				pendingFreeLicenseUpdate.current = null;
			}

			return;
		}

		pendingFreeLicenseUpdate.current = null;
		setLicenseType(initialLicenseType);
		setCompanyLicenseKey(initialCompanyLicenseKey);
		setCompanyLicenseKeyToSave(initialCompanyLicenseKey);
		setResetRevision(revision);
		setError(null);
	}, [
		companyLicenseKeyToSave,
		initialCompanyLicenseKey,
		initialLicenseType,
		licenseType,
		revision,
		settingsError,
	]);

	const selectLicenseType = (type: LicenseType) => {
		if (type === 'free') {
			pendingFreeLicenseUpdate.current = 'set';
		} else if (type === null) {
			pendingFreeLicenseUpdate.current = 'delete';
			setCompanyLicenseKey('');
			setCompanyLicenseKeyToSave('');
		} else if (changingCompanyLicense && licenseKeyDetails) {
			setCompanyLicenseKey('');
			setLicenseKeyDetails(null);
		}

		setLicenseType(type);
		setChangingCompanyLicense(false);
		setError(null);
	};

	const onSaveError = useCallback(
		(message: string | null) => {
			setError(message);
			if (message !== null) {
				pendingFreeLicenseUpdate.current = null;
				setLicenseType((current) =>
					current === 'company' ? current : initialLicenseType,
				);
			}
		},
		[initialLicenseType],
	);

	const localLicenseKeyValidation = useMemo(
		() => validateLicenseKey(trimmedCompanyLicenseKey),
		[trimmedCompanyLicenseKey],
	);

	useEffect(() => {
		let cancelled = false;

		setLicenseKeyDetails(null);
		setRemoteValidationMessage(null);

		if (licenseType !== 'company' || !localLicenseKeyValidation.valid) {
			setIsValidatingLicenseKey(false);
			return () => {
				cancelled = true;
			};
		}

		setIsValidatingLicenseKey(true);
		fetchLicenseKeyDetails(trimmedCompanyLicenseKey)
			.then((details) => {
				if (cancelled) {
					return;
				}

				setIsValidatingLicenseKey(false);
				if (details.isValid) {
					setCompanyLicenseKeyToSave(trimmedCompanyLicenseKey);
					setLicenseKeyDetails(details);
				} else {
					setRemoteValidationMessage(
						'License key is invalid or has been reset',
					);
				}
			})
			.catch(() => {
				if (cancelled) {
					return;
				}

				setIsValidatingLicenseKey(false);
				setRemoteValidationMessage('Failed to fetch license key details');
			});

		return () => {
			cancelled = true;
		};
	}, [trimmedCompanyLicenseKey, licenseType, localLicenseKeyValidation.valid]);

	const companyLicenseKeyIsValid =
		localLicenseKeyValidation.valid &&
		licenseKeyDetails?.isValid === true &&
		!isValidatingLicenseKey;

	const displayedLicenseType = changingCompanyLicense ? null : licenseType;
	const updates = useMemo((): ConfigUpdate[] => {
		if (licenseType === null) {
			return [{setter: 'setPublicLicenseKey', type: 'delete'}];
		}

		return [
			{
				setter: 'setPublicLicenseKey',
				type: 'set',
				value:
					licenseType === 'free' ? 'free-license' : companyLicenseKeyToSave,
			},
		];
	}, [licenseType, companyLicenseKeyToSave]);
	useAutoSaveConfig({
		enabled:
			error === null &&
			(licenseType !== 'company' ||
				(displayedLicenseType === 'company' &&
					companyLicenseKeyToSave === trimmedCompanyLicenseKey &&
					companyLicenseKeyIsValid)),
		onError: onSaveError,
		ready: true,
		syncRevision: resetRevision,
		updates,
	});
	const displayedError = error ?? settingsError;

	return (
		<div style={container}>
			<div>
				<h3 style={sectionTitle}>Please be aware</h3>
				<LicenseExplanation />
				<Spacing y={4} block />
				<h3 style={sectionTitle}>Your License</h3>
				<div
					style={
						displayedLicenseType === 'company' ? companyLicenseRow : undefined
					}
				>
					{displayedLicenseType === 'free' ? (
						<span style={description}>
							You have self-declared yourself eligible for the Free License.
							<br />
							There is nothing you need to do.{' '}
						</span>
					) : (
						<div
							id="remotion-license-type"
							aria-label="License type"
							role="radiogroup"
						>
							{displayedLicenseType === null ? (
								<RadioButton
									checked={false}
									compact
									disabled={false}
									onClick={() => selectLicenseType('free')}
								>
									I am eligible for the Free License
								</RadioButton>
							) : null}
							<RadioButton
								checked={displayedLicenseType === 'company'}
								compact
								disabled={false}
								onClick={() => selectLicenseType('company')}
							>
								I need a Company License
							</RadioButton>
						</div>
					)}
					{displayedLicenseType !== null ? (
						<a
							href="#remotion-license-type"
							className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
							style={changeLink}
							onClick={(event) => {
								event.preventDefault();
								if (displayedLicenseType === 'free') {
									selectLicenseType(null);
								} else {
									setChangingCompanyLicense(true);
								}
							}}
						>
							Change
						</a>
					) : null}
				</div>
				{displayedLicenseType === 'company' && licenseKeyDetails ? (
					<>
						<Spacing y={1} block />
						<LicenseKeyDetailsDisplay details={licenseKeyDetails} />
					</>
				) : null}
				{displayedLicenseType === 'company' && !licenseKeyDetails ? (
					<>
						<Spacing y={1} block />
						<p style={description}>
							Visit{' '}
							<a
								style={externalDescriptionLink}
								href="https://www.remotion.dev/docs/license/pricing"
								target="_blank"
								rel="noopener noreferrer"
							>
								License &amp; Pricing
								<svg
									aria-hidden="true"
									viewBox="0 0 16 16"
									style={externalLinkIndicator}
								>
									<path
										d="M4 12 12 4M6 4h6v6"
										fill="none"
										stroke={BLUE}
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth="1.5"
									/>
								</svg>
							</a>{' '}
							to obtain a license key. Then enter it here.
						</p>
						<Spacing y={1} block />
						<RemotionInput
							aria-label="Public license key"
							small
							status={
								localLicenseKeyValidation.message || remoteValidationMessage
									? 'error'
									: 'ok'
							}
							rightAlign={false}
							value={companyLicenseKey}
							onChange={(event) => {
								setCompanyLicenseKey(event.target.value);
								setError(null);
							}}
							placeholder="Public License Key starting with rm_pub"
							autoFocus
						/>
						{localLicenseKeyValidation.message ? (
							<>
								<Spacing y={1} />
								<ValidationMessage
									message={localLicenseKeyValidation.message}
									align="flex-start"
									type="error"
								/>
							</>
						) : null}
						{remoteValidationMessage ? (
							<>
								<Spacing y={1} />
								<ValidationMessage
									message={remoteValidationMessage}
									align="flex-start"
									type="error"
								/>
							</>
						) : null}
						{isValidatingLicenseKey ? (
							<>
								<Spacing y={1} />
								<p style={description}>Loading license key details...</p>
							</>
						) : null}
					</>
				) : null}
				{displayedError ? (
					<>
						<Spacing y={1.5} />
						<ValidationMessage
							message={displayedError}
							align="flex-start"
							type="error"
						/>
					</>
				) : null}
			</div>
			<div>
				<div style={tipRow}>
					<p style={tip}>
						Tip: Use the <SkillMention name={`/${licenseSkillId}`} /> skill to
						find the correct license for you.
						<br />
						You can also buy, manage and cancel a license.
					</p>
					{licenseSkill ? (
						<SkillSettingsRow skill={licenseSkill} compact />
					) : null}
				</div>
				{skillActionError ? (
					<ValidationMessage
						message={skillActionError}
						align="flex-start"
						type="error"
					/>
				) : null}
			</div>
		</div>
	);
};
