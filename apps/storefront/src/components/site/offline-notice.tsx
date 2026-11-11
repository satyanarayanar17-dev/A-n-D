/** Shown when the commerce service cannot be reached. Browsing stays available. */
export function OfflineNotice() {
  return <div className="ad-notice" role="status">The shop is temporarily unavailable. You can still explore the artwork; prices and bag changes will return when the shop reconnects.</div>;
}
