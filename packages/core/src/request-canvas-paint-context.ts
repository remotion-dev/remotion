import {createContext} from 'react';

// A child can finish drawing after the parent has already captured its pixels.
export const RequestCanvasPaintContext = createContext<(() => void) | null>(
	null,
);
