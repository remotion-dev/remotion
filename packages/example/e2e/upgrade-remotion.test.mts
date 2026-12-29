import {spawn} from 'node:child_process';
import {expect, test} from '@playwright/test';
import {e2eEntryPoint, exampleDir, remotionBin} from './constants.mts';

test('upgrade progress survives closing settings and offers a restart', async ({
	page,
}) => {
	test.setTimeout(120_000);
	// A fixed port below the ephemeral range (macOS/Windows: 49152+, Linux: 32768+).
	// Probing a free ephemeral port on 127.0.0.1 is not enough: Studio also checks
	// ::1, :: and 0.0.0.0, and outbound IPv6 loopback connections can hold it there.
	const studioPort = 3125;
	const studioUrl = `http://localhost:${studioPort}`;
	const studio = spawn(
		remotionBin,
		[
			'studio',
			e2eEntryPoint,
			'--port',
			String(studioPort),
			'--no-open',
			'--force-new',
		],
		{cwd: exampleDir, stdio: 'pipe'},
	);
	let logs = '';
	studio.stdout.on('data', (data: Buffer) => {
		logs += data.toString();
	});
	studio.stderr.on('data', (data: Buffer) => {
		logs += data.toString();
	});
	const exited = new Promise<number | null>((resolve) =>
		studio.once('exit', resolve),
	);
	try {
		await expect.poll(() => logs, {timeout: 60000}).toContain('Built in');
		await page.route('**/api/update-available', (route) =>
			route.fulfill({
				json: {
					success: true,
					data: {
						currentVersion: '4.0.520',
						latestVersion: '4.0.521',
						updateAvailable: true,
						skillsUpdateAvailable: false,
						timedOut: false,
						packageManager: 'bun',
					},
				},
			}),
		);
		await page.route('**/api/release-notes', (route) =>
			route.fulfill({
				json: {success: true, data: {releases: [], hasMore: false}},
			}),
		);
		await page.route('https://bugs.remotion.dev/**', (route) =>
			route.fulfill({json: {bugs: []}}),
		);
		let restartRequested = false;
		await page.route('**/api/restart-studio', (route) => {
			restartRequested = true;
			return route.fulfill({json: {success: true, data: {}}});
		});
		// Avoid changing the example project's dependencies. The server integration test
		// covers this request through the real CLI and package-manager boundary.
		let finishUpgrade: () => void = () => undefined;
		const upgradeFinished = new Promise<void>((resolve) => {
			finishUpgrade = resolve;
		});
		let attempts = 0;
		await page.route('**/api/upgrade-remotion', async (route) => {
			expect(route.request().postDataJSON()).toEqual({version: '4.0.521'});
			attempts++;
			if (attempts === 1) {
				await route.fulfill({
					json: {success: false, error: 'Installation failed. Try again.'},
				});
				return;
			}
			await upgradeFinished;
			await route.fulfill({json: {success: true, data: {}}});
		});
		await page.goto(studioUrl);
		const settings = page.getByRole('region', {name: 'Settings'});
		const openSettings = async () => {
			await page.keyboard.press('ControlOrMeta+k');
			const switcher = page.getByRole('dialog');
			await switcher.getByRole('textbox').fill('> Settings');
			await switcher.getByText('Settings...', {exact: true}).click();
			await settings.getByText('Updates', {exact: true}).click();
		};
		await openSettings();
		await settings.getByRole('button', {name: 'Upgrade to v4.0.521'}).click();
		await expect(
			settings.getByText('Installation failed. Try again.', {exact: true}),
		).toBeVisible();
		await settings.getByRole('button', {name: 'Upgrade to v4.0.521'}).click();
		await expect(
			settings.getByText('Upgrading Remotion...', {exact: true}),
		).toBeVisible();
		await page.getByRole('button', {name: 'Close Settings tab'}).click();
		await openSettings();
		await expect(
			settings.getByText('Upgrading Remotion...', {exact: true}),
		).toBeVisible();
		finishUpgrade();
		await expect(
			settings.getByText('Remotion has been upgraded.', {exact: true}),
		).toBeVisible();
		await settings
			.getByRole('button', {name: 'Restart Studio', exact: true})
			.click();
		await expect(
			settings.getByText('Studio is restarting with the new version.', {
				exact: true,
			}),
		).toBeVisible();
		expect(restartRequested).toBe(true);
	} finally {
		if (studio.exitCode === null) studio.kill('SIGTERM');
		await exited;
	}
});
