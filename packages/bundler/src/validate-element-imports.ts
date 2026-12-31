import type {Compiler} from 'webpack';

export class ValidateElementImportsPlugin {
	apply(compiler: Compiler) {
		const {name} = this.constructor;
		compiler.hooks.normalModuleFactory.tap(name, (factory) => {
			factory.hooks.beforeResolve.tap(name, ({request, contextInfo}) => {
				if (
					request.includes('!') &&
					/\.element\.tsx(?:[?#]|$)/i.test(contextInfo.issuer)
				) {
					throw new Error('Element imports must not use inline loaders');
				}
			});
		});

		// Rspack's context module factory does not expose the issuing file.
		compiler.hooks.contextModuleFactory.tap(name, (factory) => {
			factory.hooks.beforeResolve.tap(name, (data) => {
				if (data && data.request.includes('!')) {
					throw new Error('Context imports must not use inline loaders');
				}
			});
		});
	}
}
