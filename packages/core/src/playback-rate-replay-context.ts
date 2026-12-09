import {createContext} from 'react';

// Null disables timing tracking. True indicates a prefix frame with no media extraction.
export const PlaybackRateReplayContext = createContext<boolean | null>(null);
