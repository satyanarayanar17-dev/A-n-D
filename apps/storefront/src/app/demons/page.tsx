import type { Metadata } from 'next';
import { WorldPage } from '@/components/world/world-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Demons', description: 'The side of passion, rebellion and power.' };

export default function DemonsPage() {
  return <WorldPage realm="demons" />;
}
