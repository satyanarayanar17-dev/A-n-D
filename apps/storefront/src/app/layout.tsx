import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getOrder } from '@/lib/commerce';
import { RealmProvider } from '@/components/realm-provider';
import { CartProvider } from '@/components/cart-provider';
import './globals.css';
import './shared-shell.css';
import './customer-pages.css';
import './realm-experience.css';
import './eclipse.css';
import './instinct.css';

export const metadata: Metadata = {
  title: { default: 'Angels & Demons — The living wardrobe', template: '%s · Angels & Demons' },
  description: 'One wardrobe. Two natures. Explore the Angels & Demons collection.',
  robots: { index: false, follow: false },
  icons: { icon: '/legacy/assets/angels-demons-brand/mark-angels.svg' },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [preferences, cart] = await Promise.all([cookies(), getOrder()]);
  const realm = preferences.get('ad-realm')?.value === 'demons' ? 'demons' : 'angels';
  return <html lang="en"><body id="top"><RealmProvider initialRealm={realm}><CartProvider initialCart={cart}><a className="skip-link" href="#main-content">Skip to content</a>{children}</CartProvider></RealmProvider></body></html>;
}
