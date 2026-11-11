import type { Metadata, Viewport } from 'next';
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
import '../styles/tokens.css';
import '../styles/icons.css';
import '../styles/chrome.css';
import '../styles/blocks.css';
import '../styles/motion.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://127.0.0.1:3000';
const description = 'Clothing made in Angel and Demon pairs: two expressions of one person. Choose your side. Both are you.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Angels & Demons: Both are you', template: '%s · Angels & Demons' },
  description,
  robots: { index: false, follow: false },
  openGraph: { type: 'website', siteName: 'Angels & Demons', title: 'Angels & Demons: Both are you', description, images: [{ url: '/brand/og-image.png', width: 1200, height: 630, alt: 'The Angels & Demons emblem' }] },
  twitter: { card: 'summary_large_image', title: 'Angels & Demons: Both are you', description, images: ['/brand/og-image.png'] },
};

export const viewport: Viewport = { themeColor: '#0c0a0a', colorScheme: 'dark light' };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [preferences, cart] = await Promise.all([cookies(), getOrder()]);
  const realm = preferences.get('ad-realm')?.value === 'demons' ? 'demons' : 'angels';
  return <html lang="en"><body id="top"><RealmProvider initialRealm={realm}><CartProvider initialCart={cart}><a className="skip-link" href="#main-content">Skip to content</a>{children}</CartProvider></RealmProvider></body></html>;
}
