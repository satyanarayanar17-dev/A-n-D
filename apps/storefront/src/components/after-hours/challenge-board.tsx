import { pluralize, winnerLabel, type AhLeaderboard } from '@/lib/community';

/** Angels against Demons for one styling challenge: entries, votes and who is coming, side by side. Live until the team closes it. */
export function ChallengeBoard({ board }: { board: AhLeaderboard }) {
  const verdict = winnerLabel(board.winner);
  const sides = [
    { key: 'angels', name: 'Angels', totals: board.angels },
    { key: 'demons', name: 'Demons', totals: board.demons },
  ] as const;
  return (
    <section className="co-versus" aria-label={`${board.eventTitle}: Angels against Demons`} data-testid="challenge-board">
      <p className="ad-eyebrow">{board.closed ? 'Final result' : 'Live standings'}</p>
      <div className="co-versus-sides">
        {sides.map(side => (
          <div key={side.key} className="co-versus-side" data-line-side={side.key} data-winner={board.winner === side.key || undefined}>
            <p className="co-versus-name"><span className="ad-side-tag">{side.name}</span></p>
            <p className="co-versus-big">{side.totals.votes}<span className="ad-muted"> {side.totals.votes === 1 ? 'vote' : 'votes'}</span></p>
            <p className="ad-muted co-small">{pluralize(side.totals.entries, 'entry', 'entries')} · {side.totals.rsvps} going</p>
          </div>
        ))}
      </div>
      {verdict ? <p className="co-versus-verdict">{verdict}</p> : null}
    </section>
  );
}
