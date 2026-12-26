'use client';

import { useLayoutEffect } from 'react';
import { house } from './bridge';
import type { Place } from './plan';

/** A page says which place it happens in, and whether it is there to be looked at or read. */
export function InHouse({ place, quiet = false }: { place: Place; quiet?: boolean }) {
  useLayoutEffect(() => { house.ask({ place, quiet }); }, [place, quiet]);
  return null;
}
