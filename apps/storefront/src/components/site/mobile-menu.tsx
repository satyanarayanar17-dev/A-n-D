'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { UiIcon } from '@/components/ui-icon';
import { linksByGroup, primaryLinks } from '@/lib/site-map';

/** Full-screen menu for small screens. The ANGELS | DEMONS switch stays in the bar, outside this dialog. */
export function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  const small = [...linksByGroup('help'), ...linksByGroup('legal')];
  return (
    <dialog ref={dialog} className="ad-menu" aria-label="Menu" onClose={onClose} onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="ad-menu-inner">
        <div className="ad-menu-head">
          <span className="ad-wordmark">Angels <i>&amp;</i> Demons</span>
          <button type="button" className="ad-link" onClick={onClose} aria-label="Close menu"><UiIcon name="close" /></button>
        </div>
        <nav className="ad-menu-links" aria-label="Menu">
          {primaryLinks().map(link => <Link key={link.id} href={link.href} onClick={onClose}>{link.label}<UiIcon name="arrow" /></Link>)}
          <Link href="/account" onClick={onClose}>Account<UiIcon name="arrow" /></Link>
          <Link href="/cart" onClick={onClose}>Your bag<UiIcon name="arrow" /></Link>
        </nav>
        {small.length > 0 && <div className="ad-menu-small">{small.map(link => <Link key={link.id} href={link.href} onClick={onClose}>{link.label}</Link>)}</div>}
      </div>
    </dialog>
  );
}
