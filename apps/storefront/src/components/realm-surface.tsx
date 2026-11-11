'use client';

import { useEffect, type ReactNode } from 'react';
import { useRealm, type Realm } from './realm-provider';

export function RealmSurface({ realm: explicitRealm, children, className = '' }: { realm?: Realm; children: ReactNode; className?: string }) {
  const { realm, setRealm } = useRealm();
  useEffect(() => { if (explicitRealm) setRealm(explicitRealm); }, [explicitRealm, setRealm]);
  return <div className={`realm-root ${className}`.trim()} data-realm={explicitRealm ?? realm}>{children}</div>;
}
