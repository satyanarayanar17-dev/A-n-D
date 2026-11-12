import { BrandMark } from './brand/brand-mark';
import '@/styles/pages/account.css';

/** The sign-in / register side panel: abstract light and the emblem, no figures and no garments. */
export function AccountCampaign() {
  return (
    <aside className="ad-auth-art" aria-label="Angels and Demons: both are you">
      <div className="ad-auth-art-field" aria-hidden="true" />
      <BrandMark className="ad-auth-art-mark" />
      <div className="ad-auth-art-caption">
        <p className="ad-eyebrow">Angels &amp; Demons</p>
        <p className="ad-auth-art-line">Come as<br /><em>you are.</em></p>
      </div>
    </aside>
  );
}
