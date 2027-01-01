import type {GetReleaseNotesResponse} from '@remotion/studio-shared';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
	BACKGROUND,
	BLUE,
	BORDER_WHITE_ALPHA_20,
	LIGHT_TEXT,
	WHITE,
	WHITE_ALPHA_15,
} from '../helpers/colors';
import {copyText} from '../helpers/copy-text';
import {studioCssVariables} from '../helpers/studio-css-variables';
import {useCopyFeedback} from '../helpers/use-copy-feedback';
import {CopyIcon} from '../icons/copy';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';
import {KnownBugs} from './KnownBugs';
import {ModalButton} from './ModalButton';
import {ValidationMessage} from './NewComposition/ValidationMessage';
import {showNotification} from './Notifications/NotificationCenter';
import {getReleaseNotes} from './RenderQueue/actions';
import {useSettings} from './SettingsContext';
import {useUpdateStatus} from './UpdateStatusContext';

const container: React.CSSProperties = {
	alignSelf: 'flex-start',
	boxSizing: 'border-box',
	flex: 1,
	minWidth: 0,
	padding: '4px 16px 0',
};

const text: React.CSSProperties = {
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	fontSize: 14,
	lineHeight: 1.5,
};

const title: React.CSSProperties = {
	paddingTop: 12,
	paddingBottom: 8,
	...text,
};

const upgradeRow: React.CSSProperties = {
	...title,
	display: 'flex',
	alignItems: 'center',
	flexWrap: 'wrap',
	gap: '8px 16px',
};

const titleBeforeCommand: React.CSSProperties = {
	...title,
	paddingBottom: 0,
};

const commandField: React.CSSProperties = {
	alignItems: 'center',
	background: WHITE_ALPHA_15,
	borderRadius: 6,
	boxSizing: 'border-box',
	display: 'flex',
	marginBottom: 10,
	marginTop: 10,
	padding: '8px 8px 8px 10px',
	width: '100%',
};

const code: React.CSSProperties = {
	color: WHITE,
	flex: 1,
	fontFamily: 'monospace',
	fontSize: 14,
	lineHeight: 1.5,
	margin: 0,
	minWidth: 0,
	overflowX: 'auto',
	whiteSpace: 'pre',
};

const copyIcon: React.CSSProperties = {
	flexShrink: 0,
	height: 12,
	width: 12,
};

const link: React.CSSProperties = {
	...text,
	fontWeight: 'bold',
	color: BLUE,
	textDecoration: 'none',
};

const releaseNotesFrame: React.CSSProperties = {
	backgroundColor: BACKGROUND,
	border: 0,
	display: 'block',
	marginTop: 8,
	overflow: 'hidden',
	userSelect: 'none',
	width: '100%',
};

const releaseNotesTitle: React.CSSProperties = {
	...title,
	borderBottom: BORDER_WHITE_ALPHA_20,
	width: '100%',
};

const releaseNotesTitleLink: React.CSSProperties = {
	...text,
	cursor: 'pointer',
	textDecoration: 'none',
};

const remotionUpgradeCommand = 'npx remotion upgrade';
const skillsUpdateCommand = 'npx remotion skills update';
const remotionUpgradeSkill = '/remotion-upgrade';

const formatReleaseDate = (publishedAt: string | null) => {
	if (publishedAt === null) {
		return null;
	}

	const date = new Date(publishedAt);
	if (Number.isNaN(date.getTime())) {
		return null;
	}

	const day = date.getDate();
	const lastTwoDigits = day % 100;
	const suffix =
		lastTwoDigits >= 11 && lastTwoDigits <= 13
			? 'th'
			: day % 10 === 1
				? 'st'
				: day % 10 === 2
					? 'nd'
					: day % 10 === 3
						? 'rd'
						: 'th';
	const month = new Intl.DateTimeFormat('en-US', {
		month: 'long',
	}).format(date);

	return `${month} ${day}${suffix}, ${date.getFullYear()}`;
};

const RenderedReleaseNotes: React.FC<{
	readonly release: GetReleaseNotesResponse['releases'][number];
}> = ({release}) => {
	const [height, setHeight] = useState(220);
	const frameRef = useRef<HTMLIFrameElement>(null);
	const resizeObserver = useRef<ResizeObserver | null>(null);
	const formattedReleaseDate = formatReleaseDate(release.publishedAt);
	const document = useMemo(() => {
		if (release.releaseNotesHtml === null) {
			return null;
		}

		return `<!doctype html><html><head><base href="https://github.com/remotion-dev/remotion/" target="_blank"><style>
			${studioCssVariables}
			:root { color-scheme: dark; }
			html, body { overflow: hidden; }
			body { background: ${BACKGROUND}; color: ${LIGHT_TEXT}; font-family: sans-serif; font-size: 13px; line-height: 1.5; margin: 0; overflow-wrap: anywhere; }
			h1, h2, h3, h4, h5, h6 { color: ${WHITE}; line-height: 1.25; margin: 16px 0 8px; }
			h1:first-child, h2:first-child, h3:first-child { margin-top: 0; }
			h1 { font-size: 18px; } h2 { font-size: 16px; } h3, h4, h5, h6 { font-size: 14px; }
			p, ul, ol, pre, blockquote { margin: 8px 0; }
			body > p:first-child { margin-top: 0; }
			.changelog-toggle { cursor: default; width: fit-content; margin-top: 8px; }
			.changelog-toggle:hover, .changelog-toggle:focus-visible { color: ${WHITE}; }
			ul, ol { padding-left: 22px; }
			a { color: ${BLUE}; text-decoration: none; }
			code { background: transparent; color: ${LIGHT_TEXT}; font-family: monospace; padding: 0; }
			pre { background: ${WHITE_ALPHA_15}; border-radius: 6px; overflow-x: auto; padding: 10px; }
			pre code { background: transparent; padding: 0; }
			img { max-width: 100%; }
			blockquote { border-left: 3px solid ${WHITE_ALPHA_15}; margin-left: 0; padding-left: 10px; }
			hr { border: 0; border-top: 1px solid ${WHITE_ALPHA_15}; }
		</style></head><body>${release.releaseNotesHtml}</body></html>`;
	}, [release.releaseNotesHtml]);

	useEffect(() => {
		return () => resizeObserver.current?.disconnect();
	}, []);

	const onLoad = useCallback(() => {
		resizeObserver.current?.disconnect();
		const iframeDocument = frameRef.current?.contentDocument;
		if (!iframeDocument?.body) {
			return;
		}

		const {body} = iframeDocument;
		const heading = Array.from(
			body.querySelectorAll(
				':scope > :is(h1, h2, h3, h4, h5, h6, .markdown-heading)',
			),
		).find((element) =>
			/^what['’]s changed$/i.test(element.textContent.trim()),
		);

		if (heading) {
			const intro = iframeDocument.createRange();
			intro.selectNodeContents(body);
			intro.setEndBefore(heading);
			if (intro.toString().trim()) {
				const details = iframeDocument.createElement('details');
				const summary = iframeDocument.createElement('summary');
				summary.className = 'changelog-toggle';
				summary.textContent = 'Full changelog';
				details.append(summary);
				heading.before(details);
				while (details.nextSibling) {
					details.append(details.nextSibling);
				}
			}
		}

		const updateHeight = () => {
			setHeight(body.scrollHeight + 2);
		};

		updateHeight();
		const observer = new ResizeObserver(updateHeight);
		observer.observe(body);
		resizeObserver.current = observer;
	}, []);

	return (
		<>
			<div style={releaseNotesTitle}>
				<a
					style={releaseNotesTitleLink}
					href={`https://github.com/remotion-dev/remotion/releases/tag/v${release.version}`}
					target="_blank"
					rel="noopener noreferrer"
				>
					v{release.version}
					{formattedReleaseDate === null
						? null
						: ` \u2013\u00a0${formattedReleaseDate}`}
				</a>
			</div>
			{document === null ? (
				<div style={text}>
					Release notes could not be loaded.{' '}
					<a
						style={link}
						target="_blank"
						href={`https://github.com/remotion-dev/remotion/releases/tag/v${release.version}`}
					>
						View them on GitHub
					</a>
					.
				</div>
			) : (
				<iframe
					ref={frameRef}
					onLoad={onLoad}
					sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
					scrolling="no"
					srcDoc={document}
					style={{...releaseNotesFrame, height}}
					aria-label={`Release notes for Remotion v${release.version}`}
				/>
			)}
		</>
	);
};

export const UpdatesSettings: React.FC = () => {
	const {remotionSkillsInfo} = useSettings();
	const {error, info, knownBugs, upgradeState, upgradeError, upgrade, restart} =
		useUpdateStatus();
	const [releaseNotes, setReleaseNotes] = useState<
		| (GetReleaseNotesResponse & {
				currentVersion: string;
				latestVersion: string;
		  })
		| null
	>(null);

	useEffect(() => {
		if (!info?.updateAvailable) {
			return;
		}

		const controller = new AbortController();
		getReleaseNotes(info.currentVersion, info.latestVersion, controller.signal)
			.then((response) => {
				setReleaseNotes({
					...response,
					currentVersion: info.currentVersion,
					latestVersion: info.latestVersion,
				});
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setReleaseNotes({
						currentVersion: info.currentVersion,
						hasMore: false,
						latestVersion: info.latestVersion,
						releases: [],
					});
				}
			});

		return () => controller.abort();
	}, [info]);

	const hasKnownBugs = useMemo(() => {
		return (knownBugs?.length ?? 0) > 0;
	}, [knownBugs]);

	const showUpgradeButton =
		info?.updateAvailable && info.packageManager !== 'unknown';
	const updateAction =
		info && !showUpgradeButton
			? remotionSkillsInfo?.remotionUpgradeSkillAvailable
				? remotionUpgradeSkill
				: info.updateAvailable
					? remotionUpgradeCommand
					: skillsUpdateCommand
			: null;
	const updateActionType = remotionSkillsInfo?.remotionUpgradeSkillAvailable
		? 'skill'
		: 'command';
	const {copied, markCopied} = useCopyFeedback();

	const onClick = useCallback(() => {
		if (updateAction === null) {
			return;
		}

		copyText(updateAction)
			.then(markCopied)
			.catch((err) => {
				showNotification('Could not copy: ' + err.message, 2000);
			});
	}, [markCopied, updateAction]);

	const renderCopyAction: RenderInlineAction = useCallback(
		(color) => {
			return <CopyIcon copied={copied} color={color} style={copyIcon} />;
		},
		[copied],
	);

	const onUpgrade = useCallback(() => {
		if (info) {
			upgrade(info.latestVersion);
		}
	}, [info, upgrade]);

	if (upgradeState !== 'idle') {
		return (
			<div style={container}>
				<div style={title}>
					{upgradeState === 'upgrading'
						? 'Upgrading Remotion...'
						: 'Remotion has been upgraded.'}
				</div>
				<div style={text}>
					{upgradeState === 'upgrading'
						? 'This may take a few minutes. You can follow the progress in your terminal.'
						: upgradeState === 'restarting'
							? 'Studio is restarting with the new version.'
							: 'Restart Studio to use the new version.'}
				</div>
				{upgradeState === 'upgraded' || upgradeState === 'restarting' ? (
					<div style={{marginTop: 12}}>
						<ModalButton
							onClick={restart}
							disabled={upgradeState === 'restarting'}
						>
							{upgradeState === 'restarting'
								? 'Restarting...'
								: 'Restart Studio'}
						</ModalButton>
					</div>
				) : null}
				{upgradeError ? (
					<ValidationMessage
						message={upgradeError}
						type="error"
						align="flex-start"
					/>
				) : null}
			</div>
		);
	}

	if (info === null) {
		return (
			<div style={container}>
				{error ? (
					<div style={{paddingTop: 12}}>
						<ValidationMessage
							message={'Could not check for updates: ' + error}
							align="flex-start"
							type="error"
						/>
					</div>
				) : (
					<div style={title}>Checking for updates...</div>
				)}
			</div>
		);
	}

	if (info.timedOut && !info.skillsUpdateAvailable) {
		return (
			<div style={container}>
				<div style={title}>Could not check for updates.</div>
				<div style={text}>The update check timed out. Try again later.</div>
			</div>
		);
	}

	if (!info.updateAvailable && !info.skillsUpdateAvailable) {
		return (
			<div style={container}>
				<div style={title}>You{"'re"} up to date.</div>
				<div style={text}>
					Remotion v{info.currentVersion} and your Remotion Agent Skills are up
					to date.
				</div>
			</div>
		);
	}

	return (
		<div style={container}>
			{info.updateAvailable ? (
				<div style={upgradeRow}>
					<span style={text}>
						You can upgrade Remotion from v{info.currentVersion} → v
						{info.latestVersion}.
					</span>
					{showUpgradeButton ? (
						<div style={{marginLeft: 'auto'}}>
							<ModalButton size="compact" onClick={onUpgrade}>
								Upgrade to v{info.latestVersion}
							</ModalButton>
						</div>
					) : null}
				</div>
			) : null}
			{upgradeError ? (
				<ValidationMessage
					message={upgradeError}
					type="error"
					align="flex-start"
				/>
			) : null}
			{info.skillsUpdateAvailable ? (
				<>
					<div style={title}>Remotion Agent Skills are out of date:</div>
					{info.skillsUpdateDetails ? (
						<ul
							style={{
								...text,
								listStyleType: 'disc',
								margin: 0,
								paddingLeft: 20,
							}}
						>
							{info.skillsUpdateDetails.outdatedSkills.map((skill) => (
								<li
									key={skill.name}
									style={{...text, display: 'list-item', listStyleType: 'disc'}}
								>
									{skill.name}:{' '}
									{skill.reason === 'missing-version'
										? `The installed version is missing or could not be read. Update to match Remotion v${info.currentVersion}.`
										: skill.reason === 'invalid-version'
											? `The installed version "${skill.installedVersion}" is invalid. Update to match Remotion v${info.currentVersion}.`
											: `Installed v${skill.installedVersion} is older than Remotion v${info.currentVersion}.`}
								</li>
							))}
						</ul>
					) : null}
				</>
			) : null}
			{hasKnownBugs && info.updateAvailable ? (
				<>
					<div style={title}>
						The currently installed version v{info.currentVersion} has the
						following known bugs:
					</div>
					<KnownBugs bugs={knownBugs ?? []} />
					<div style={{height: '20px'}} />
				</>
			) : null}
			{updateAction === null ? null : (
				<>
					<div style={titleBeforeCommand}>
						Run the following {updateActionType} in this project to{' '}
						{info.updateAvailable ? 'upgrade Remotion' : 'update your skills'}:
					</div>
					<div style={commandField}>
						<pre style={code}>{updateAction}</pre>
						<InlineAction
							variant={null}
							onClick={onClick}
							renderAction={renderCopyAction}
							aria-label="Copy command"
						/>
					</div>
				</>
			)}
			{info.updateAvailable ? (
				releaseNotes?.currentVersion === info.currentVersion &&
				releaseNotes.latestVersion === info.latestVersion ? (
					releaseNotes.releases.length === 0 ? (
						<>
							<div style={releaseNotesTitle}>
								<a
									style={releaseNotesTitleLink}
									href={`https://github.com/remotion-dev/remotion/releases/tag/v${info.latestVersion}`}
									target="_blank"
									rel="noopener noreferrer"
								>
									v{info.latestVersion}
								</a>
							</div>
							<div style={text}>
								Release notes could not be loaded.{' '}
								<a
									style={link}
									target="_blank"
									href="https://github.com/remotion-dev/remotion/releases"
								>
									View them on GitHub
								</a>
								.
							</div>
						</>
					) : (
						<>
							{releaseNotes.releases.map((release) => (
								<RenderedReleaseNotes key={release.version} release={release} />
							))}
							{releaseNotes.hasMore ? (
								<div style={{...text, paddingTop: 12}}>
									Showing the 5 most recent releases.{' '}
									<a
										style={link}
										target="_blank"
										href="https://github.com/remotion-dev/remotion/releases"
									>
										View all releases on GitHub
									</a>
									.
								</div>
							) : null}
						</>
					)
				) : (
					<div style={text}>Loading release notes...</div>
				)
			) : null}
		</div>
	);
};
