'use client';

/** Footer newsletter signup. Wired to the double opt-in mutation in the content-pages phase. */
export function NewsletterForm() {
  return (
    <form className="ad-newsletter" onSubmit={event => event.preventDefault()}>
      <label className="ad-eyebrow" htmlFor="newsletter-email">Email</label>
      <div className="ad-newsletter-row">
        <input id="newsletter-email" type="email" name="email" autoComplete="email" placeholder="you@example.com" disabled />
        <button type="submit" className="ad-button" disabled>Join</button>
      </div>
    </form>
  );
}
