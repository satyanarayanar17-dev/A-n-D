/** The deliberate realm event has different emotional pacing in each direction. */
export const realmMotion = {
  demons: { cover: .65, reveal: .95 },
  angels: { cover: .85, reveal: 1.05 },
} as const;

export type RealmPhase = 'idle' | 'cover' | 'reveal';
