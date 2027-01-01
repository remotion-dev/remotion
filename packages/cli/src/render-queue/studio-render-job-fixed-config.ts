import type {
	BundlerOverrideFn,
	RspackOverrideFn,
	WebpackOverrideFn,
} from '@remotion/bundler';
import type {CommandLineFor} from '../command-flags';

export type StudioRenderJobFixedConfig = {
	readonly commandLine: CommandLineFor<'studio'>;
	readonly bundlerOverride: BundlerOverrideFn;
	readonly publicDir: string | null;
	readonly rendererPort: number | null;
	readonly rspackOverride: RspackOverrideFn;
	readonly rspack: boolean;
	readonly webpackOverride: WebpackOverrideFn;
};
