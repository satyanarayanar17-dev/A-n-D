import { withdrawIdeaAction } from '@/app/after-hours/actions';
import { canWithdrawIdea, formatDay, ideaKindLabel, ideaStatus, mediaSrc, type AhIdea } from '@/lib/community';
import { ActionButton } from './action-button';

/** The member's own submissions and what happened to each. The reviewer's note is written for the author, so it is shown. */
export function IdeaList({ ideas }: { ideas: AhIdea[] }) {
  return (
    <ul className="co-list" aria-label="Your ideas">
      {ideas.map(idea => {
        const status = ideaStatus(idea.status);
        const image = mediaSrc(idea.mediaUrl, 'thumb') ?? (idea.mediaId ? mediaSrc(`/community/media/${idea.mediaId}?size=thumb`) : null);
        return (
          <li key={idea.id} className="co-row" data-testid="idea-row">
            <div className="co-row-main">
              <div className="co-tags">
                <span className="co-chip" data-tone={status.tone}>{status.label}</span>
                <span className="co-chip">{ideaKindLabel(idea.kind)}</span>
                <span className="ad-muted co-small">{formatDay(idea.createdAt)}</span>
              </div>
              <h3 className="co-row-title">{idea.title}</h3>
              <p className="ad-muted co-clamp">{idea.body}</p>
              {idea.staffNote ? <p className="co-staffnote"><span className="ad-eyebrow">A note from the team</span>{idea.staffNote}</p> : null}
              {canWithdrawIdea(idea.status) ? <ActionButton action={withdrawIdeaAction} fields={{ id: idea.id }} label="Withdraw" /> : null}
            </div>
            {image ? <img className="co-row-thumb" src={image} alt={`Reference image for your idea: ${idea.title}`} loading="lazy" width={96} height={96} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
