import { RealmSurface } from '@/components/realm-surface';
import Link from 'next/link';
import { Footer, Header } from '@/components/shell';

export default function NotFound() {
  return <RealmSurface><Header /><main id="main-content" className="empty-bag"><p className="eyebrow">Page not found</p><h1>This piece of the story<br />is missing.</h1><Link href="/" className="primary-button">Return to the wardrobe ↗</Link></main><Footer /></RealmSurface>;
}
