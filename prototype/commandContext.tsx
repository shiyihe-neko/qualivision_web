import {createContext} from 'react';

// Optional: standalone components and legacy module tests keep their old local
// Undo. The full app supplies one shared controller so it cannot execute twice.
export const CommandContext=createContext<{undo:()=>void;canUndoCoding:boolean}|undefined>(undefined);
