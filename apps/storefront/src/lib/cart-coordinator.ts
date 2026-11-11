/** Coordinates bag reads and mutations independently of rendering or network timing. */
export function createCartCoordinator() {
  let revision = 0;
  let mutating = false;
  return {
    startRead(): number | null { return mutating ? null : ++revision; },
    acceptsRead(request: number): boolean { return request === revision && !mutating; },
    invalidateReads() { revision += 1; },
    beginMutation(): boolean {
      if (mutating) return false;
      mutating = true;
      revision += 1;
      return true;
    },
    endMutation() { mutating = false; },
    isMutating(): boolean { return mutating; },
  };
}
