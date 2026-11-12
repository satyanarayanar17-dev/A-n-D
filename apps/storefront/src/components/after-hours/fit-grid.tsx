import { withdrawFitAction } from '@/app/after-hours/actions';
import { agoLabel, canWithdrawFit, fitAlt, fitStatus, mediaSrc, sideName, type AhFit } from '@/lib/community';
import { ActionButton } from './action-button';
import { ReactButton } from './react-button';
import { ReportButton } from './report-button';

/** A photo from the community, with its caption, who shared it and (for other people's fits) the like and report controls. */
function FitCard({ fit, pieces, challengeClosed, now }: { fit: AhFit; pieces: Record<string, string>; challengeClosed: boolean; now: number }) {
  const src = mediaSrc(fit.thumbUrl, 'thumb') ?? mediaSrc(fit.imageUrl, 'thumb');
  const piece = fit.productSlug ? pieces[fit.productSlug] : null;
  const challenge = !!fit.eventId;
  return (
    <article className="co-fit" data-testid="fit-card" data-challenge={challenge || undefined}>
      <figure className="co-fit-photo">
        {src ? <img src={src} alt={fitAlt(fit)} loading="lazy" decoding="async" width={480} height={600} /> : <div className="co-fit-missing" role="img" aria-label="This photo is not available">Photo unavailable</div>}
        {fit.side ? <span className="co-fit-side" data-line-side={fit.side}><span className="ad-side-tag">{sideName(fit.side)}</span></span> : null}
      </figure>
      <div className="co-fit-body">
        <p className="co-fit-name">{fit.mine ? 'You' : fit.memberName}<span className="ad-muted"> · {agoLabel(fit.createdAt, now)}</span></p>
        {piece ? <p className="ad-muted co-small">Wearing {piece}</p> : null}
        {fit.caption ? <p className="co-fit-caption">{fit.caption}</p> : null}
        {challenge ? <p className="ad-eyebrow ad-eyebrow--accent">Challenge entry</p> : null}
        <div className="co-fit-actions">
          {fit.mine && !challenge
            ? <span className="ad-muted co-small">{fit.reactionCount === 1 ? '1 like' : `${fit.reactionCount} likes`}</span>
            : fit.mine ? <span className="ad-muted co-small">{fit.reactionCount === 1 ? '1 vote' : `${fit.reactionCount} votes`}</span>
            : <ReactButton fitId={fit.id} count={fit.reactionCount} reacted={fit.reactedByMe} challenge={challenge} closed={challenge && challengeClosed} />}
          {fit.mine ? null : <ReportButton targetType="FIT" targetId={fit.id} noun="photo" />}
        </div>
      </div>
    </article>
  );
}

/** The community wall: approved fits, newest first. */
export function FitGrid({ fits, pieces, closedChallenges }: { fits: AhFit[]; pieces: Record<string, string>; closedChallenges: string[] }) {
  const now = Date.now();
  return (
    <ul className="co-fits" aria-label="Fits shared by members">
      {fits.map(fit => <li key={fit.id}><FitCard fit={fit} pieces={pieces} challengeClosed={!!fit.eventId && closedChallenges.includes(fit.eventId)} now={now} /></li>)}
    </ul>
  );
}

/** The member's own fits, each with where it stands: waiting for review, live, not approved, withdrawn. */
export function MyFits({ fits }: { fits: AhFit[] }) {
  return (
    <ul className="co-fits co-fits--mine" aria-label="Your fits">
      {fits.map(fit => {
        const status = fitStatus(fit.status);
        const src = mediaSrc(fit.thumbUrl, 'thumb') ?? mediaSrc(fit.imageUrl, 'thumb');
        return (
          <li key={fit.id}>
            <article className="co-fit" data-testid="my-fit" data-status={fit.status}>
              <figure className="co-fit-photo">
                {src ? <img src={src} alt={fitAlt(fit)} loading="lazy" decoding="async" width={480} height={600} /> : <div className="co-fit-missing" role="img" aria-label="This photo is not available">Photo unavailable</div>}
              </figure>
              <div className="co-fit-body">
                <p><span className="co-chip" data-tone={status.tone}>{status.label}</span></p>
                <p className="ad-muted co-small">{status.hint}</p>
                {fit.status === 'REJECTED' && fit.moderationNote ? <p className="co-staffnote"><span className="ad-eyebrow">A note from the team</span>{fit.moderationNote}</p> : null}
                {fit.caption ? <p className="co-fit-caption">{fit.caption}</p> : null}
                {canWithdrawFit(fit.status) ? <ActionButton action={withdrawFitAction} fields={{ id: fit.id }} label="Take it down" confirmLabel="Yes, take it down" /> : null}
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
