export const TESTED_VERSION = '159.0.8154.112';
export const REMOTION_CHROME_VERSION = `${TESTED_VERSION}-remotion-v3`;

const base = 'https://remotion.media/chromium-headless-shell';
export const REMOTION_CHROME_URLS = {
	'mac-arm64': `${base}-mac-arm64-${TESTED_VERSION}.zip`,
	win64: `${base}-win-x64-${TESTED_VERSION}.zip`,
	linux64: `${base}-linux-x64-${TESTED_VERSION}.zip`,
	'linux-arm64': `${base}-linux-arm64-${TESTED_VERSION}.zip`,
	'amazon-linux2023-x64': `${base}-amazon-linux-x64-${TESTED_VERSION}.zip`,
	'amazon-linux2023-arm64': `${base}-amazon-linux-arm64-${TESTED_VERSION}.zip`,
};
