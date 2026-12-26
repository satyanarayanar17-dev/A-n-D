import type { Metadata, Viewport } from 'next';
import { getOrder } from '@/lib/commerce';
import { robotsMetadata } from '@/lib/indexing';
import { CartProvider } from '@/components/cart-provider';
import { Overture } from '@/components/house/overture';
import { HouseStage } from '@/house/stage';
import '../styles/base.css';
import '../styles/tokens.css';
import '../styles/icons.css';
import '../styles/chrome.css';
import '../styles/blocks.css';
import '../styles/motion.css';
import '../styles/house.css';

/** Said before anything is drawn, so a page is laid out for the room from its first moment; the stage takes it back where there can be none (src/house/stage.tsx). */
const WAITING = "try{if(!/[?&]house=still(&|$)/.test(location.search)&&!(navigator.connection&&navigator.connection.saveData))document.documentElement.dataset.house='waiting'}catch(e){}";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://127.0.0.1:3000';
const description = 'Clothing made in Angel and Demon pairs: two expressions of one person. Choose your side. Both are you.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Angels & Demons: Both are you', template: '%s · Angels & Demons' },
  description,
  // Not indexable unless SITE_INDEXING=on; robots.txt follows the same switch (src/lib/indexing.ts).
  robots: robotsMetadata(),
  openGraph: { type: 'website', siteName: 'Angels & Demons', title: 'Angels & Demons: Both are you', description, images: [{ url: '/brand/og-image.png', width: 1200, height: 630, alt: 'The Angels & Demons emblem' }] },
  twitter: { card: 'summary_large_image', title: 'Angels & Demons: Both are you', description, images: ['/brand/og-image.png'] },
};

export const viewport: Viewport = { themeColor: '#0c0a0a', colorScheme: 'dark light' };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const cart = await getOrder();
  // Every page frames itself with <PageShell> (which owns the side and its tokens); this wrapper carries the neutral tokens for what sits outside a page: the skip link and the bag drawer.
  return <html lang="en" suppressHydrationWarning><body id="top"><script dangerouslySetInnerHTML={{ __html: WAITING }} /><Overture /><HouseStage /><div className="storefront-root" data-side="both"><CartProvider initialCart={cart}><a className="ad-skip" href="#main-content">Skip to content</a>{children}</CartProvider></div></body></html>;
}
