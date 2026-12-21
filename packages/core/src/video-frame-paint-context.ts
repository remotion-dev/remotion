import {createContext} from 'react';

// A parent canvas can paint before an asynchronous video frame reaches its canvas.
export const VideoFramePaintContext = createContext<(() => void) | null>(null);
