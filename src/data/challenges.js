/**
 * Currently active challenge: ONLY BILLBOARD TAKEOVER (preserved identically to BillBoardTakeover!).
 */
export const CHALLENGES = [
  {
    id: 'billboard_takeover',
    title: 'BILLBOARD TAKEOVER',
    subtitle: 'Race Garage → Central Billboard',
    targetLabel: 'PAR: 01:15.00',
    parSeconds: 75,
    mode: 'billboard',
    target: { x: 0, z: 0 },
    checkpoints: [
      { x: 0, z: 0, r: 42, label: 'CENTRAL BILLBOARD' },
    ],
  },
];

export function getChallengeById(id) {
  return CHALLENGES.find((c) => c.id === id) || CHALLENGES[0];
}

export function formatTime(sec) {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

export function getBestTime(challengeId) {
  try {
    const val = localStorage.getItem(`iogs_best_${challengeId}`);
    return val ? parseFloat(val) : null;
  } catch {
    return null;
  }
}

export function saveBestTime(challengeId, sec) {
  try {
    const prev = getBestTime(challengeId);
    if (prev === null || sec < prev) {
      localStorage.setItem(`iogs_best_${challengeId}`, String(sec));
      return true;
    }
  } catch {}
  return false;
}
