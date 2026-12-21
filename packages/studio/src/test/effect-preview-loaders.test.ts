import {expect, test} from 'bun:test';
import {getEffectCatalog} from '@remotion/sdk';
import {
	effectPreviewLoaders,
	type EffectPreviewFactory,
} from '../components/effect-preview-loaders';

test.each(getEffectCatalog().map((item) => [item.label, item] as const))(
	'loads %s for effect previews',
	async (_label, item) => {
		const loader = effectPreviewLoaders[item.effect.importPath];
		expect(loader).toBeFunction();

		const module = await loader();
		const factory = module[item.effect.name] as EffectPreviewFactory;
		expect(factory).toBeFunction();
		const original = await import(item.effect.importPath);
		expect(factory).not.toBe(original[item.effect.name]);

		const effect = factory(item.effect.config);
		expect(effect.definition.label).toBe(item.label);
	},
);
