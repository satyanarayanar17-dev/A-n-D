import { PageShell } from '@/components/site/page-shell';
import Link from 'next/link';

export default function NotFound() {
  return <PageShell landmark={false}><main id="main-content" className="empty-bag"><p className="eyebrow">Page not found</p><h1>This piece of the story<br />is missing.</h1><Link href="/" className="primary-button">Return to the wardrobe ↗</Link></main></PageShell>;
}
