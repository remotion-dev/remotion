import type {RouteWithSrc} from '@vercel/routing-utils';
import {config} from '../../vercel';

export const getHostRoutes = (hostname: string) =>
	config.routes?.filter(
		(route): route is RouteWithSrc =>
			'src' in route &&
			typeof route.src === 'string' &&
			(!('has' in route) ||
				(route.has ?? []).every(
					(condition) =>
						condition.type !== 'host' ||
						(typeof condition.value === 'string' &&
							new RegExp(`^(?:${condition.value})$`).test(hostname)),
				)),
	) ?? [];
