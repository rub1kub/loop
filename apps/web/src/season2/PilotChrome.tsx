import { createContext, useContext } from 'react';

export const PersonalSeason = createContext(false);
export const usePersonalSeason = () => useContext(PersonalSeason);
