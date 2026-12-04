/** Presentation follows verified duel state; this never resolves a financial action. */
export function pilotDuelReaction(state: {
  status: 'idle' | 'searching' | 'matched' | 'result';
  reveal: boolean;
  won: boolean;
  pending: boolean;
  boosting: boolean;
  lastBoost?: 'you' | 'opponent';
}) {
  if (state.status === 'result') return state.reveal ? (state.won ? 'proud' : 'gentle') : null;
  if (state.pending) return 'think';
  if (state.status === 'idle') return null;
  if (state.status === 'searching') return 'wait';
  if (!state.boosting || state.lastBoost === 'opponent') return 'watch';
  return state.lastBoost === 'you' ? 'ready' : 'hello';
}
