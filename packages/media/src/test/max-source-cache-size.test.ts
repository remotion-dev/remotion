import {expect, test} from 'vitest';
import {
	getMaxSourceCacheSize,
	getMaxSourceCacheSizeFromBudget,
	getMaxVideoCacheSize,
} from '../max-cache-size';

const MIB = 1024 * 1024;

test('browser defaults to a 1.5 GB budget and a 62.5 MB per-resource read cache', () => {
	expect(getMaxVideoCacheSize('info')).toBe(1_500_000_000);
	expect(getMaxSourceCacheSize('info')).toBe(62_500_000);
});

test('a small configured budget shrinks the source cache', () => {
	expect(getMaxSourceCacheSizeFromBudget(240 * MIB)).toBe(15 * MIB);
});

test('a large configured budget is capped at the mediabunny default', () => {
	expect(getMaxSourceCacheSizeFromBudget(20_000 * MIB)).toBe(64 * MIB);
});

test('budgets below the floor are clamped to 8 MiB', () => {
	expect(getMaxSourceCacheSizeFromBudget(MIB)).toBe(8 * MIB);
});
