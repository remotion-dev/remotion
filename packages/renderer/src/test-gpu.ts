import type {BrowserExecutable} from './browser-executable';
import type {OnLog} from './browser/BrowserPage';
import {getPageAndCleanupFn} from './get-browser-instance';
import type {LogLevel} from './log-level';
import type {ChromiumOptions} from './open-browser';
import type {ChromeMode} from './options/chrome-mode';
import type {OnBrowserDownload} from './options/on-browser-download';
import {puppeteerEvaluateWithCatch} from './puppeteer-evaluate';

type Item = {
	feature: string;
	status: string;
};

export const getChromiumGpuInformation = async ({
	browserExecutable,
	indent,
	logLevel,
	chromiumOptions,
	timeoutInMilliseconds,
	onBrowserDownload,
	chromeMode,
	onLog,
}: {
	browserExecutable: BrowserExecutable;
	indent: boolean;
	logLevel: LogLevel;
	chromiumOptions: ChromiumOptions;
	timeoutInMilliseconds: number;
	onBrowserDownload: OnBrowserDownload;
	chromeMode: ChromeMode;
	onLog: OnLog;
}) => {
	const {page, cleanupPage: cleanup} = await getPageAndCleanupFn({
		passedInInstance: undefined,
		browserExecutable,
		chromiumOptions,
		forceDeviceScaleFactor: undefined,
		indent,
		logLevel,
		onBrowserDownload,
		chromeMode,
		pageIndex: 0,
		onBrowserLog: null,
		onLog,
	});

	try {
		if (chromeMode === 'headless-shell') {
			const {
				value: {gpu},
			} = await page.browser.connection.send('SystemInfo.getInfo');

			const statuses: Item[] = [
				{
					feature: 'GL renderer',
					status: gpu.auxAttributes?.glRenderer || 'Unavailable',
				},
			];

			for (const [feature, status] of Object.entries(gpu.featureStatus ?? {})) {
				statuses.push({feature, status});
			}

			return statuses;
		}

		await page.goto({url: 'chrome://gpu', timeout: 12000});

		const {value} = await puppeteerEvaluateWithCatch<Item[]>({
			pageFunction: (): Item[] => {
				const statuses: Item[] = [];
				const items = document
					.querySelector('info-view')
					?.shadowRoot?.querySelector('ul')
					?.querySelectorAll('li');

				items?.forEach((item) => {
					const [feature, status] = item.innerText.split(': ');
					statuses.push({feature, status});
				});

				return statuses;
			},
			frame: null,
			args: [],
			page,
			timeoutInMilliseconds,
		});

		return value;
	} finally {
		await cleanup();
	}
};
