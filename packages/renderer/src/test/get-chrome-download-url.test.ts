import {expect, test} from 'bun:test';
import path from 'node:path';
import {getRevisionInfo} from '../browser/BrowserFetcher';
import {
	getChromeDownloadUrl,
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

test('uses a single Headless Shell folder for the same Chrome version', () => {
	const {versionFolder} = getRevisionInfo({
		version: null,
		chromeMode: 'headless-shell',
	});
	expect(path.basename(versionFolder)).toBe(TESTED_VERSION);
	expect(path.basename(path.dirname(versionFolder))).toBe(
		'chrome-headless-shell',
	);
	expect(
		getRevisionInfo({
			version: TESTED_VERSION,
			chromeMode: 'headless-shell',
		}).versionFolder,
	).toBe(versionFolder);
});
