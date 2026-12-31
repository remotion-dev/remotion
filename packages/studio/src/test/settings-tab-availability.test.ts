import {expect, test} from 'bun:test';
import {
	canEditStudioConfig,
	canInstallPackagesInStudio,
	getAvailableSettingsTabs,
	getSafeSettingsTab,
} from '../helpers/settings-tab-availability';
import {makeBrowserStudioOperations} from './make-browser-studio-operations';

test('shows every applicable setting in connected interactive Studio', () => {
	const studioMode = {
		browserStudioOperations: null,
		previewServerConnected: true,
		readOnlyStudio: false,
	};

	expect(canEditStudioConfig(studioMode)).toBe(true);
	expect(canInstallPackagesInStudio(studioMode)).toBe(true);
	expect(
		getAvailableSettingsTabs({
			...studioMode,
			packageManagerAvailable: true,
			showUpdates: true,
		}),
	).toEqual([
		'studio',
		'rendering',
		'shortcuts',
		'packages',
		'skills',
		'models',
		'apps',
		'license',
		'updates',
	]);
});

test('keeps only read-only controls when the preview server is detached', () => {
	const studioMode = {
		browserStudioOperations: null,
		previewServerConnected: false,
		readOnlyStudio: false,
	};

	expect(canEditStudioConfig(studioMode)).toBe(false);
	expect(canInstallPackagesInStudio(studioMode)).toBe(false);
	expect(
		getAvailableSettingsTabs({
			...studioMode,
			packageManagerAvailable: true,
			showUpdates: false,
		}),
	).toEqual(['shortcuts', 'models']);
});

test('hides model and server-backed settings in deployed read-only Studio', () => {
	const studioMode = {
		browserStudioOperations: null,
		previewServerConnected: false,
		readOnlyStudio: true,
	};
	const availableTabs = getAvailableSettingsTabs({
		...studioMode,
		packageManagerAvailable: true,
		showUpdates: false,
	});

	expect(canEditStudioConfig(studioMode)).toBe(false);
	expect(canInstallPackagesInStudio(studioMode)).toBe(false);
	expect(availableTabs).toEqual(['shortcuts']);
	expect(getSafeSettingsTab('license', availableTabs)).toBe('shortcuts');
});

test('keeps virtual filesystem actions in remotion.new', () => {
	const studioMode = {
		browserStudioOperations: makeBrowserStudioOperations({
			updateConfig: () => Promise.resolve({success: true, sourceVersion: null}),
		}),
		previewServerConnected: true,
		readOnlyStudio: false,
		packageManagerAvailable: false,
		showUpdates: false,
	};

	expect(canEditStudioConfig(studioMode)).toBe(true);
	expect(canInstallPackagesInStudio(studioMode)).toBe(true);
	expect(getAvailableSettingsTabs(studioMode)).toEqual([
		'studio',
		'rendering',
		'shortcuts',
		'packages',
		'models',
	]);
	expect(
		getAvailableSettingsTabs({...studioMode, readOnlyStudio: true}),
	).toEqual(['shortcuts', 'packages', 'models']);
	expect(
		getAvailableSettingsTabs({
			...studioMode,
			browserStudioOperations: makeBrowserStudioOperations({
				updateConfig: null,
			}),
		}),
	).toEqual(['shortcuts', 'packages', 'models']);
});
