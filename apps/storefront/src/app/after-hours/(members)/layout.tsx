import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { requireMember } from '@/lib/after-hours';

/**
 * The server gate for everything members-only. A visitor who is not signed in, has no first paid order yet, or is paused
 * is redirected with an explanation (see `gateHref`), before any members' page renders. Layouts are not re-run on
 * in-app navigation between sections, so every page and every data call checks again: a changed session always ends at
 * the same explanation, never at someone else's data.
 */
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function MembersLayout({ children }: { children: ReactNode }) {
  await requireMember();
  return children;
}
