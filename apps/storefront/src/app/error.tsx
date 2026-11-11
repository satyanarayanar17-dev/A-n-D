'use client';
import Link from 'next/link';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main id="main-content" className="empty-bag"><p className="eyebrow">A moment of pause</p><h1>We could not open<br />this page.</h1><p>Please try again. If you were changing your bag, check it before repeating the change.</p><button className="primary-button" onClick={reset}>Try again ↗</button><Link href="/cart">Check your bag</Link></main>;
}
