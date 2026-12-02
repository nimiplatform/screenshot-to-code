import { createContext, useContext } from 'react';

export const GenerationAccess = createContext(false);
export const useGenerationAccess = () => useContext(GenerationAccess);
