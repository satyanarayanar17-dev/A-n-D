'use client';

import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';
import { house } from '@/house/bridge';
import type { Place } from '@/house/plan';
import { sideCookie, type Realm } from '@/lib/side';

/** A link that starts the walk the moment it is pressed, while the next page is still on its way. */
export function DoorLink({ to, onClick, ...props }: ComponentProps<typeof Link> & { to: Place }) {
  return <Link {...props} onClick={(event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (to !== 'hall') { try { document.cookie = sideCookie(to as Realm, location.protocol === 'https:'); } catch { /* A visual preference only. */ } }
    if (house.news.ready) house.ask({ place: to, quiet: false });
  }} />;
}
