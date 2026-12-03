export function randomIndex(range) {
  const sample = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % range);
  do crypto.getRandomValues(sample);
  while (sample[0] >= limit);
  return sample[0] % range;
}

export function newMatch(profile, seatCount) {
  if (profile.create) {
    const match = profile.create(seatCount);
    startActionClock(match, profile, Date.now());
    return match;
  }
  const deck = profile.deck.slice();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  if (!Number.isInteger(profile.handSize) || profile.handSize < 1 || deck.length < seatCount * profile.handSize) {
    throw new Error('Match profile cannot deal to the current seat count');
  }
  return {
    profile: profile.id,
    deck,
    hands: Array.from({ length: seatCount }, () => deck.splice(-profile.handSize)),
    step: profile.initial(seatCount),
    phase: 1,
    notices: Array(seatCount).fill(null),
    replies: Array(seatCount).fill(null),
  };
}

export function applyMatchChoice(match, profile, seat, input, now = Date.now(), automated = false) {
  const previous = match.replies[seat];
  if (previous?.phase === input.phase && previous.choice === input.choice) return 'replay';
  if (match.phase !== input.phase) return 'oldPhase';
  const prompt = promptForSeat(match, seat, profile);
  if (!prompt || !prompt.choices.some(choice => choice.id === input.choice)) return 'forbiddenChoice';
  if (previous?.phase === match.phase) return 'alreadyChosen';

  // The room's revision check may retry this transition on a fresh snapshot.
  const { next, messages } = profile.advance(match, seat, input.choice, now, automated);
  match.replies[seat] = { phase: match.phase, choice: input.choice };
  for (const { to, text } of messages ?? []) match.notices[to] = text;
  if (next) {
    match.step = next;
    match.phase++;
    startActionClock(match, profile, now);
  }
  return 'accepted';
}

function promptForSeat(match, seat, profile) {
  return profile?.canRespond && !profile.canRespond(match, seat) ? null : match.step.prompts[seat];
}

export function pendingSeats(match, profile) {
  return match.step.prompts.flatMap((_, seat) =>
    match.replies[seat]?.phase !== match.phase && promptForSeat(match, seat, profile)?.choices.length ? [seat] : []);
}

function startActionClock(match, profile, now) {
  if (!profile.actionTime || match.step.deadline || !pendingSeats(match, profile).length) return false;
  match.step.deadline = now + profile.actionTime;
  return true;
}

export function randomMatchChoice(match, profile, seat, now) {
  const choices = promptForSeat(match, seat, profile).choices;
  return applyMatchChoice(match, profile, seat, {
    phase: match.phase, choice: choices[randomIndex(choices.length)].id,
  }, now, true);
}

export function advanceMatchClock(match, profile, now) {
  const next = profile.tick?.(match, now);
  if (!next) {
    const restored = profile.restorePrompt?.(match);
    return startActionClock(match, profile, now) || Boolean(restored);
  }
  match.step = next;
  match.phase++;
  startActionClock(match, profile, now);
  return true;
}

export function matchView(match, seat, profile) {
  const prompt = promptForSeat(match, seat, profile);
  const handled = match.replies[seat]?.phase === match.phase;
  const scoped = profile?.view?.(match, seat);
  const timers = match.step.deadline ? (scoped?.board?.night
    ? (prompt && !handled ? [seat] : []) : pendingSeats(match, profile)) : [];
  return {
    ...scoped,
    ...(timers.length > 0 && {deadline: match.step.deadline, timerSeats: timers.map(i => i + 1)}),
    // Labels and optional turn numbers are public. Prompts and notices are scoped to this seat.
    phase: match.phase,
    label: match.step.label,
    ...(match.step.turn !== undefined && { turn: match.step.turn }),
    hand: match.hands[seat].map(({ id, label, tone }) => ({ id, label, tone })),
    notice: match.notices[seat],
    prompt: prompt && !handled ? {
      text: prompt.text,
      choices: prompt.choices.map(({ id, label }) => ({ id, label })),
    } : null,
  };
}
