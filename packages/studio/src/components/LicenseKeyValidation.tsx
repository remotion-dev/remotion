import React from 'react';
import {
	FAIL_COLOR,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_15,
} from '../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../helpers/hoverable';
import {CheckCircleFilled} from '../icons/check-circle-filled';
import {COMPACT_CONTROL_ROW_HEIGHT} from './layout';

const LICENSE_KEY_LENGTH = 55;
const LICENSE_KEY_PREFIX = 'rm_pub_';
const PRO_HOST = 'https://www.remotion.pro';

export type LicenseKeyDetails = {
	readonly isValid: boolean;
	readonly hasActiveSubscription: boolean | null;
	readonly projectName: string;
	readonly projectSlug: string;
};

export const hasActiveCompanyLicense = (details: LicenseKeyDetails) => {
	return details.hasActiveSubscription === true;
};

export type LicenseKeyValidationResult = {
	readonly valid: boolean;
	readonly message: string | null;
};

export const validateLicenseKey = (key: string): LicenseKeyValidationResult => {
	if (key.length === 0) {
		return {valid: false, message: null};
	}

	if (!key.startsWith(LICENSE_KEY_PREFIX)) {
		return {
			valid: false,
			message: `License key must start with "${LICENSE_KEY_PREFIX}"`,
		};
	}

	const afterPrefix = key.slice(LICENSE_KEY_PREFIX.length);
	if (!/^[a-zA-Z0-9]*$/.test(afterPrefix)) {
		return {
			valid: false,
			message:
				'License key must contain only alphanumeric characters after the prefix',
		};
	}

	if (key.length !== LICENSE_KEY_LENGTH) {
		return {
			valid: false,
			message: `License key must be ${LICENSE_KEY_LENGTH} characters long`,
		};
	}

	return {valid: true, message: null};
};

export const fetchLicenseKeyDetails = async (
	licenseKey: string,
): Promise<LicenseKeyDetails> => {
	const response = await fetch(`${PRO_HOST}/api/validate-license-key`, {
		method: 'POST',
		body: JSON.stringify({
			licenseKey,
		}),
		headers: {
			'Content-Type': 'application/json',
		},
	});

	return response.json();
};

export const licenseLinkProps: {
	readonly className: string;
	readonly style: React.CSSProperties;
} = {
	className: `${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`,
	style: {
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
	},
};

const detailRow: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	flexWrap: 'wrap',
	gap: '6px 16px',
	minHeight: COMPACT_CONTROL_ROW_HEIGHT,
};

const licenseStatus: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	flex: '1 1 220px',
	gap: 8,
	minWidth: 0,
};

const licenseActions: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	gap: 16,
	marginLeft: 'auto',
};

const skeletonBar: React.CSSProperties = {
	backgroundColor: WHITE_ALPHA_15,
	borderRadius: 3,
	height: 10,
};

const detailText: React.CSSProperties = {
	color: LIGHT_TEXT,
	flex: 1,
	fontFamily: 'sans-serif',
	lineHeight: 1.5,
	minWidth: 0,
	overflowWrap: 'anywhere',
};

const projectNameStyle: React.CSSProperties = {
	color: 'inherit',
	fontFamily: 'inherit',
	fontWeight: 'bold',
	lineHeight: 'inherit',
};

const iconStyle: React.CSSProperties = {
	fill: LIGHT_TEXT,
	width: 14,
	height: 14,
	flexShrink: 0,
};

const ErrorIcon: React.FC = () => {
	return (
		<svg style={iconStyle} viewBox="0 0 512 512">
			<path
				fill={FAIL_COLOR}
				d="M0 160V352L160 512H352L512 352V160L352 0H160L0 160zm353.9 32l-17 17-47 47 47 47 17 17L320 353.9l-17-17-47-47-47 47-17 17L158.1 320l17-17 47-47-47-47-17-17L192 158.1l17 17 47 47 47-47 17-17L353.9 192z"
			/>
		</svg>
	);
};

export const LicenseKeyDetailsDisplay: React.FC<{
	readonly details: LicenseKeyDetails | null;
	readonly changeLink: React.ReactNode;
}> = ({details, changeLink}) => {
	const actions = (
		<div style={licenseActions}>
			{details ? (
				<a
					{...licenseLinkProps}
					href={`${PRO_HOST}/projects/${details.projectSlug}`}
					target="_blank"
					rel="noopener noreferrer"
					aria-label="Manage Company License"
				>
					Manage
				</a>
			) : (
				<span
					className="__remotion-license-skeleton"
					style={{...skeletonBar, width: 44}}
				/>
			)}
			{changeLink}
		</div>
	);

	if (details === null) {
		return (
			<div style={detailRow}>
				<div
					role="status"
					aria-label="Loading license key details"
					className="__remotion-license-skeleton"
					style={licenseStatus}
				>
					<span style={{...skeletonBar, ...iconStyle, borderRadius: '50%'}} />
					<span style={{...skeletonBar, flex: 1, maxWidth: 240}} />
				</div>
				{actions}
			</div>
		);
	}

	const hasActiveLicense = hasActiveCompanyLicense(details);

	return (
		<div style={detailRow}>
			<div style={licenseStatus}>
				{hasActiveLicense ? (
					<CheckCircleFilled style={iconStyle} />
				) : (
					<ErrorIcon />
				)}
				<span style={detailText}>
					<strong style={projectNameStyle}>{details.projectName}</strong>{' '}
					{hasActiveLicense
						? 'has an active Company License.'
						: 'has no active Company License.'}
				</span>
			</div>
			{actions}
		</div>
	);
};
