import { createContext, useContext } from 'react';
import { LoopMascot } from '../components/LoopMascot';

export const PersonalSeason = createContext(false);
export const usePersonalSeason = () => useContext(PersonalSeason);
export function PilotGuide({ world }: { world: 'duel' | 'rating' | 'teams' | 'profile' }) {
  if (!useContext(PersonalSeason)) return null;
  return (
    <div className="s2-guide">
      <LoopMascot
        className="s2-guide-actor"
        mood={
          ({ duel: 'watch', rating: 'proud', teams: 'hello', profile: 'gentle' } as const)[world]
        }
      />
    </div>
  );
}
