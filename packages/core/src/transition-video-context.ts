import {createContext} from 'react';

// A transition can paint before an asynchronous video frame reaches its canvas.
export const TransitionVideoContext = createContext<(() => void) | null>(null);
