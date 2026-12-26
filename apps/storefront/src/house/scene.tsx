'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect } from 'react';
import { house } from './bridge';
import { readingView, type Place } from './plan';

/** The corner of the hall that a page which is read opens onto. */
export function useReading(given?: string) { const path = usePathname(); return given ?? readingView(path); }

/** A page says which place it happens in, and whether it is there to be looked at or read. */
export function InHouse({ place, quiet = false, reads }: { place: Place; quiet?: boolean; reads?: string }) {
  const opening = useReading(reads);
  useLayoutEffect(() => { house.ask({ place, quiet, opening }); }, [place, quiet, opening]);
  return null;
}
