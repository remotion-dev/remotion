import type {ConfigUpdate} from '@remotion/studio-shared';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
	BLUE,
	LIGHT_TEXT,
	WARNING_COLOR,
	WHITE_ALPHA_60,
} from '../helpers/colors';
import {sectionHeader} from './InspectorPanel/styles';
import {Spacing} from './layout';
import {LicenseExplanation} from './LicenseExplanation';
import {
	fetchLicenseKeyDetails,
	LicenseKeyDetailsDisplay,
	licenseLinkProps,
	validateLicenseKey,
	type LicenseKeyDetails,
} from './LicenseKeyValidation';
import {ModalButton} from './ModalButton';
import {RemotionInput} from './NewComposition/RemInput';
import {ValidationMessage} from './NewComposition/ValidationMessage';
import {RadioButton} from './RadioButton';
import {useSettings} from './SettingsContext';
import {SkillMention} from './SkillMention';
import {SkillSettingsRow} from './SkillsSettings';
import {useAutoSaveConfig} from './use-auto-save-config';

type LicenseType = 'free' | 'company' | null;

type CompanyLicense = {
	readonly key: string;
	readonly details: LicenseKeyDetails;
};

const useLicenseKeyLookup = (
	key: string,
	onValid: (license: CompanyLicense) => void,
) => {
	const [remoteError, setRemoteError] = useState<string | null>(null);
	const {valid, message} = validateLicenseKey(key);
	useEffect(() => {
		setRemoteError(null);
		if (!valid) {
			return;
		}

		let cancelled = false;
		fetchLicenseKeyDetails(key)
			.then((details) => {
				if (cancelled) {
					return;
				}

				if (details.isValid) {
					onValid({key, details});
				} else {
					setRemoteError('License key is invalid or has been reset');
				}
			})
			.catch(() => {
				if (!cancelled) {
					setRemoteError('Failed to fetch license key details');
				}
			});

		return () => {
			cancelled = true;
		};
	}, [key, onValid, valid]);

	return {message: message ?? remoteError, loading: valid && !remoteError};
};

const licenseSkillId = 'remotion-license';

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	gap: 16,
	justifyContent: 'space-between',
	minWidth: 0,
	padding: '0 16px',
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

const confirmation: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	flexWrap: 'wrap',
	justifyContent: 'flex-end',
	gap: 8,
};

const confirmationText: React.CSSProperties = {
	...description,
	flexGrow: 1,
};

const cancellationWarning: React.CSSProperties = {
	color: WARNING_COLOR,
};

const externalDescriptionLink: React.CSSProperties = {
	color: BLUE,
	fontFamily: 'sans-serif',
	lineHeight: 1.5,
};

const externalLinkIndicator: React.CSSProperties = {
	display: 'inline-block',
	height: 12,
	marginLeft: 1,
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
	const [editing, setEditing] = useState(false);
	const [draftKey, setDraftKey] = useState(initialCompanyLicenseKey);
	const [verifiedLicense, setVerifiedLicense] = useState<CompanyLicense | null>(
		null,
	);
	const [pending, setPending] = useState<
		CompanyLicense | 'free-license' | 'delete' | null
	>(null);
	const [error, setError] = useState<string | null>(null);
	const [resetRevision, setResetRevision] = useState(revision);
	const previousKey = useRef(publicLicenseKey);
	const hasSavedKey = initialLicenseType === 'company';
	const pendingLicense = typeof pending === 'object' ? pending : null;
	const currentLicense =
		pendingLicense?.key === publicLicenseKey
			? pendingLicense
			: verifiedLicense?.key === initialCompanyLicenseKey.trim()
				? verifiedLicense
				: null;
	const isSaving = pending !== null && (hasSavedKey || pendingLicense !== null);
	const keyToSave =
		pending === 'delete'
			? null
			: pending === 'free-license'
				? pending
				: (pending?.key ?? publicLicenseKey);

	useEffect(() => {
		if (previousKey.current === publicLicenseKey && settingsError === null) {
			return;
		}

		previousKey.current = publicLicenseKey;
		if (
			(pending === 'free-license' || pending === 'delete') &&
			!hasSavedKey &&
			settingsError === null &&
			!editing
		) {
			if (publicLicenseKey === keyToSave) {
				setPending(null);
			}

			return;
		}

		setVerifiedLicense(currentLicense);
		setLicenseType(initialLicenseType);
		setDraftKey(initialCompanyLicenseKey);
		setEditing(false);
		setPending(null);
		setResetRevision(revision);
		setError(null);
	}, [
		currentLicense,
		editing,
		hasSavedKey,
		initialCompanyLicenseKey,
		initialLicenseType,
		keyToSave,
		pending,
		publicLicenseKey,
		revision,
		settingsError,
	]);

	const savedLookup = useLicenseKeyLookup(
		currentLicense ? '' : initialCompanyLicenseKey.trim(),
		setVerifiedLicense,
	);
	const showSavedLicense = currentLicense !== null || savedLookup.loading;
	const enteringCompanyKey =
		licenseType === 'company' && (editing || !showSavedLicense);
	const sameKey =
		hasSavedKey && draftKey.trim() === initialCompanyLicenseKey.trim();
	const draftLookup = useLicenseKeyLookup(
		enteringCompanyKey && !sameKey && !isSaving && !error
			? draftKey.trim()
			: '',
		setPending,
	);
	const showDraftSkeleton = draftLookup.loading || pendingLicense !== null;
	const showCompanyLicenseDetails =
		showSavedLicense || (!editing && showDraftSkeleton);
	const showLicenseChoices =
		editing || (licenseType !== 'free' && !showCompanyLicenseDetails);
	const inputError =
		sameKey && !editing ? savedLookup.message : draftLookup.message;

	const selectLicenseType = (type: LicenseType) => {
		if (type === licenseType) {
			return;
		}

		setLicenseType(type);
		setError(null);
		if (!hasSavedKey && type === 'free') {
			setPending('free-license');
		}

		if (type === null && licenseType === 'free' && !editing) {
			setPending('delete');
			setDraftKey('');
		}
	};

	const onSaveError = useCallback(
		(message: string | null) => {
			setError(message);
			if (message !== null) {
				setPending(null);
				if (!hasSavedKey) {
					setLicenseType((current) =>
						current === 'company' ? current : initialLicenseType,
					);
				}
			}
		},
		[hasSavedKey, initialLicenseType],
	);

	const updates = useMemo((): ConfigUpdate[] => {
		if (keyToSave === null) {
			return [{setter: 'setPublicLicenseKey', type: 'delete'}];
		}

		return [{setter: 'setPublicLicenseKey', type: 'set', value: keyToSave}];
	}, [keyToSave]);
	useAutoSaveConfig({
		enabled: pending !== null && error === null && settingsError === null,
		onError: onSaveError,
		ready: true,
		syncRevision: resetRevision,
		updates,
	});
	const displayedError = error ?? settingsError;
	const changeLink = isSaving ? (
		<span style={description}>Saving…</span>
	) : editing || licenseType !== null ? (
		<a
			{...licenseLinkProps}
			href="#remotion-license-type"
			onClick={(event) => {
				event.preventDefault();
				if (hasSavedKey) {
					setEditing(!editing);
					setLicenseType(editing ? 'company' : null);
					setDraftKey(editing ? initialCompanyLicenseKey : '');
					setError(null);
				} else {
					selectLicenseType(null);
				}
			}}
		>
			{editing ? 'Cancel' : 'Change'}
		</a>
	) : null;

	return (
		<div style={container}>
			<div>
				<h3 style={sectionTitle}>Please be aware</h3>
				<Spacing y={0.5} block />
				<LicenseExplanation />
				<Spacing y={4} block />
				<h3 style={sectionTitle}>Your License</h3>
				{licenseType === 'free' && !editing ? (
					<span style={description}>
						You have self-declared yourself eligible for the Free License.
						<br />
						Enjoy Remotion! {changeLink}
					</span>
				) : showCompanyLicenseDetails ? (
					<LicenseKeyDetailsDisplay
						details={currentLicense?.details ?? null}
						changeLink={changeLink}
					/>
				) : editing ? (
					<div style={companyLicenseRow}>
						<span style={description}>
							Your current license key is still saved.
						</span>
						{changeLink}
					</div>
				) : null}
				{editing ? <Spacing y={1} block /> : null}
				{showLicenseChoices ? (
					<div
						style={
							enteringCompanyKey && !editing ? companyLicenseRow : undefined
						}
					>
						<div
							id="remotion-license-type"
							aria-label="License type"
							role="radiogroup"
						>
							{editing || licenseType === null ? (
								<RadioButton
									checked={licenseType === 'free'}
									compact
									disabled={isSaving}
									onClick={() => selectLicenseType('free')}
								>
									I am eligible for the Free License
								</RadioButton>
							) : null}
							<RadioButton
								checked={enteringCompanyKey}
								compact
								disabled={isSaving}
								onClick={() => selectLicenseType('company')}
							>
								{editing
									? 'Use a different Company License key'
									: 'I need a Company License'}
							</RadioButton>
						</div>
						{editing ? null : changeLink}
					</div>
				) : null}
				{editing && licenseType === 'free' ? (
					<>
						<Spacing y={1} block />
						<div style={confirmation}>
							<span style={confirmationText}>
								This will replace the license key in your config file.
								<br />
								<span style={cancellationWarning}>
									This will not cancel any license - click &apos;Manage&apos; to
									manage your license.
								</span>
							</span>
							<ModalButton
								size="compact"
								disabled={isSaving}
								onClick={() => {
									setError(null);
									setPending('free-license');
								}}
							>
								Replace
							</ModalButton>
						</div>
					</>
				) : null}
				{editing && showDraftSkeleton ? (
					<>
						<Spacing y={1} block />
						<LicenseKeyDetailsDisplay details={null} changeLink={null} />
					</>
				) : enteringCompanyKey && !showDraftSkeleton ? (
					<>
						<Spacing y={1} block />
						{editing ? null : (
							<>
								<p style={description}>
									Visit{' '}
									<a
										style={externalDescriptionLink}
										href="https://remotion.dev/pricing"
										target="_blank"
										rel="noopener noreferrer"
									>
										remotion.dev/pricing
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
							</>
						)}
						<RemotionInput
							aria-label="Public license key"
							small
							status={inputError ? 'error' : 'ok'}
							rightAlign={false}
							value={draftKey}
							onChange={(event) => {
								setDraftKey(event.target.value);
								setError(null);
							}}
							placeholder="Public License Key starting with rm_pub"
							autoFocus
						/>
						{sameKey && editing ? (
							<>
								<Spacing y={1} block />
								<span style={description}>
									This is your current license key.
								</span>
							</>
						) : null}
						{inputError ? (
							<>
								<Spacing y={1} />
								<ValidationMessage
									message={inputError}
									align="flex-start"
									type="error"
								/>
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
						You can also buy, manage and cancel a Company License with your
						agent.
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
