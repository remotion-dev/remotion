import {expect, test} from 'bun:test';
import path from 'node:path';
import {getBrowserDownload} from '../browser/BrowserFetcher';
import {
	canUseRemotionMediaBinaries,
	getChromeDownloadUrl,
	isAmazonLinux2023,
	TESTED_VERSION,
} from '../browser/get-chrome-download-url';

test('downloads the Remotion Chromium fork by default on Apple Silicon', () => {
	expect(
		getChromeDownloadUrl({
			platform: 'mac-arm64',
			version: null,
			chromeMode: 'headless-shell',
		}),
	).toBe(
		`https://remotion.media/chromium-headless-shell-mac-arm64-${TESTED_VERSION}.zip`,
	);
});

test('keeps explicit Apple Silicon Chromium versions on the official CDN', () => {
	expect(
		getChromeDownloadUrl({
			platform: 'mac-arm64',
			version: '148.0.0.0',
			chromeMode: 'headless-shell',
		}),
	).toBe(
		'https://storage.googleapis.com/chrome-for-testing-public/148.0.0.0/mac-arm64/chrome-headless-shell-mac-arm64.zip',
	);
});

test('keeps Chrome for Testing on the official CDN', () => {
	expect(
		getChromeDownloadUrl({
			platform: 'mac-arm64',
			version: null,
			chromeMode: 'chrome-for-testing',
		}),
	).toBe(
		`https://storage.googleapis.com/chrome-for-testing-public/${TESTED_VERSION}/mac-arm64/chrome-mac-arm64.zip`,
	);
});

test('keeps Remotion and Google builds of the same Chrome version in separate folders', () => {
	const remotion = getBrowserDownload({
		platform: 'mac-arm64',
		version: null,
		chromeMode: 'headless-shell',
	});
	const google = getBrowserDownload({
		platform: 'mac-arm64',
		version: TESTED_VERSION,
		chromeMode: 'headless-shell',
	});

	expect(path.basename(remotion.versionFolder)).toBe(TESTED_VERSION);
	expect(path.basename(google.versionFolder)).toBe(TESTED_VERSION);
	expect(remotion.versionFolder).not.toBe(google.versionFolder);

	const linux = getBrowserDownload({
		platform: 'linux64',
		version: null,
		chromeMode: 'headless-shell',
	});
	expect(path.basename(path.dirname(linux.versionFolder))).toBe(
		canUseRemotionMediaBinaries() || isAmazonLinux2023()
			? 'chromium-headless-shell'
			: 'chrome-headless-shell',
	);
});
