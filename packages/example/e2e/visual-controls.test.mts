import {expect, test} from '@playwright/test';
import {EXPANDED_SIDEBAR_STATE, STUDIO_URL} from './constants.mts';
import {startStudio, stopStudio} from './studio-server.mts';

test.use({storageState: EXPANDED_SIDEBAR_STATE});

test.beforeEach(startStudio);
test.afterEach(stopStudio);

test('legacy visual controls render their values and warn once', async ({
	page,
}) => {
	const warnings: string[] = [];
	page.on('console', (message) => {
		if (
			message.type() === 'warning' &&
			message.text().includes('visualControl()')
		) {
			warnings.push(message.text());
		}
	});

	await page.goto(`${STUDIO_URL}/visual-controls`);
	await expect(page.getByText('Hello Remotion', {exact: true})).toBeVisible();
	await expect(page.getByText('Visual Controls', {exact: true})).toHaveCount(0);
	expect(warnings).toHaveLength(1);
});
