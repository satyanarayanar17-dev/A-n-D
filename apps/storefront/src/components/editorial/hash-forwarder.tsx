'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { forwardTarget } from '@/lib/help-anchors';

/**
 * Old bookmarks such as /help#sizing now live on their own pages. A URL fragment never reaches the
 * server, so the redirect happens here, in the browser, as soon as the hub loads (and if the
 * fragment changes while it is open). The hub itself stays complete for anyone without script.
 */
export function HelpAnchorForwarder() {
  const router = useRouter();
  useEffect(() => {
    const forward = () => {
      const target = forwardTarget(window.location.hash);
      if (target) router.replace(target);
    };
    forward();
    window.addEventListener('hashchange', forward);
    return () => window.removeEventListener('hashchange', forward);
  }, [router]);
  return null;
}
