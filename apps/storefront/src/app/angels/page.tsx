import type { Metadata } from 'next';
import { WorldPage } from '@/components/world/world-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Angels', description: 'The side of peace, balance and purpose.' };

export default function AngelsPage() {
  return <WorldPage realm="angels" />;
}
