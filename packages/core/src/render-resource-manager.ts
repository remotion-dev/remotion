import React from 'react';

type RenderResource<T> = {
	resource: T;
	onFrameCommit: (() => void) | null;
	dispose: () => void;
};

export type RenderResourceManager = {
	getOrCreateResource: <T>({
		key,
		create,
	}: {
		key: string;
		create: () => RenderResource<T>;
	}) => T;
	onFrameCommit: () => void;
	dispose: () => void;
};

export const makeRenderResourceManager = (): RenderResourceManager => {
	const resources = new Map<string, RenderResource<unknown>>();
	let disposed = false;

	return {
		getOrCreateResource: <T>({
			key,
			create,
		}: {
			key: string;
			create: () => RenderResource<T>;
		}) => {
			if (disposed) {
				throw new Error('Render resource manager has already been disposed');
			}

			const existing = resources.get(key);
			if (existing) {
				return existing.resource as T;
			}

			const created = create();
			resources.set(key, created);
			return created.resource;
		},
		onFrameCommit: () => {
			for (const resource of resources.values()) {
				resource.onFrameCommit?.();
			}
		},
		dispose: () => {
			if (disposed) {
				return;
			}

			disposed = true;
			const resourcesToDispose = Array.from(resources.values());
			resources.clear();

			let firstError: unknown = null;
			for (const resource of resourcesToDispose) {
				try {
					resource.dispose();
				} catch (error) {
					firstError ??= error;
				}
			}

			if (firstError !== null) {
				throw firstError;
			}
		},
	};
};

export const RenderResourceManagerContext =
	React.createContext<RenderResourceManager | null>(null);
