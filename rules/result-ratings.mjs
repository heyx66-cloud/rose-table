// Seat numbers are one-based. Keep the version even after withdrawing a vote,
// so a delayed request cannot recreate it.
export function setResultRating(match, voter, {target, choice, version}) {
  if (!match.winner || match.aborted || match.step.kind !== 'end') return 'ended';
  if (!Number.isInteger(target) || target < 1 || target > match.hands.length || target === voter) return 'forbiddenChoice';
  const previous = match.ratings?.[voter]?.[target];
  const current = previous?.version ?? 0;
  if (version !== current) {
    return version + 1 === current && previous.choice === choice ? 'replay' : 'stale';
  }
  if (choice === (previous?.choice ?? null)) return 'replay';
  match.ratings ??= {};
  match.ratings[voter] ??= {};
  match.ratings[voter][target] = {choice, version: current + 1};
  return 'accepted';
}

export function resultRatings(match, voter) {
  return match.hands.map((_, index) => {
    const target = index + 1;
    const own = match.ratings?.[voter]?.[target];
    const row = {rose: 0, poop: 0, mine: own?.choice ?? null, version: own?.version ?? 0};
    for (const choices of Object.values(match.ratings ?? {})) {
      const choice = choices[target]?.choice;
      if (choice) row[choice]++;
    }
    return row;
  });
}
