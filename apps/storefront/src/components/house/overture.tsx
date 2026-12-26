'use client';

import { useHouse } from '@/house/bridge';

/** While the first room is being lit: a still picture of it, and a line that fills. */
export function Overture() {
  const mode = useHouse(news => news.mode), progress = useHouse(news => Math.round(news.progress * 50) / 50);
  return (
    <>
      <div className="house-still" aria-hidden="true" />
      {mode === 'waiting' && <div className="house-wait" aria-hidden="true"><span>Opening the house</span><i style={{ transform: `scaleX(${Math.max(.04, progress)})` }} /></div>}
    </>
  );
}
