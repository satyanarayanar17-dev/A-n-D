'use client';
import { useActionState, useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { castVoteAction } from '@/app/after-hours/actions';
import { idleState, levelName, optionHref, optionKindLabel, pollLockMessage, pollPhase, pollResults, pluralize, selectionProblem, voteRule, type AhPoll } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';

/**
 * One poll. Before you vote you see the options; after you vote (or once it has closed) you see how everyone voted.
 * You may change your vote while the poll is open. The one-vote rules are the API's: this card only explains them and
 * stops an obviously wrong choice before it is sent. `closes` is worded on the server so it matches in the browser.
 */
export function PollCard({ poll, closes, closesOn }: { poll: AhPoll; closes: string; closesOn: string }) {
  const [state, vote, pending] = useActionState(castVoteAction, idleState);
  const [chosen, setChosen] = useState<string[]>(poll.myOptionIds);
  const [changing, setChanging] = useState(false);
  const phase = pollPhase(poll);
  const results = pollResults(poll);
  const voted = poll.myOptionIds.length > 0;
  const lock = pollLockMessage(poll);
  const single = poll.maxChoices <= 1;
  const showResults = !!results && (!poll.canVote || (voted && !changing));
  const problem = chosen.length ? selectionProblem(poll, chosen) : null;
  const options = [...poll.options].sort((a, b) => a.position - b.position);

  useEffect(() => { if (state.ok) setChanging(false); }, [state.ok, state.stamp]);
  const mine = poll.myOptionIds.join(',');
  useEffect(() => { setChosen(mine ? mine.split(',') : []); }, [mine]);

  function toggle(id: string) {
    setChosen(current => {
      if (single) return [id];
      if (current.includes(id)) return current.filter(item => item !== id);
      return current.length >= poll.maxChoices ? current : [...current, id];
    });
  }

  return (
    <article className="co-card co-poll" data-phase={phase} aria-labelledby={`poll-${poll.id}`} data-testid="poll-card">
      <header className="co-card-head">
        <div className="co-tags">
          <span className="co-chip" data-tone={phase === 'open' ? 'ok' : phase === 'soon' ? 'wait' : 'quiet'}>{phase === 'open' ? 'Open' : phase === 'soon' ? 'Opens soon' : 'Closed'}</span>
          {poll.minLevel !== 'MEMBER' ? <span className="co-chip">{levelName(poll.minLevel)} and above</span> : null}
          {voted ? <span className="co-chip" data-tone="ok">You voted</span> : null}
        </div>
        <h3 id={`poll-${poll.id}`} className="ad-h3">{poll.title}</h3>
        {poll.description ? <p className="ad-muted">{poll.description}</p> : null}
        <p className="co-meta">
          <span>{phase === 'closed' ? 'Closed' : closes}</span>
          {phase !== 'closed' ? <span className="ad-muted">{closesOn}</span> : null}
          {poll.totalVoters != null ? <span className="ad-muted">{pluralize(poll.totalVoters, 'member')} voted</span> : null}
        </p>
      </header>

      {showResults && results ? (
        <>
          <ol className="co-results" aria-label="Results">
            {results.map(row => (
              <li key={row.id} className="co-result" data-leading={row.leading || undefined} data-mine={row.mine || undefined} style={{ '--share': `${row.share}%` } as CSSProperties}>
                <span className="co-result-label">{row.label}{row.mine ? <span className="co-chip" data-tone="ok">Your vote</span> : null}</span>
                <span className="co-result-value">{row.share}% <span className="ad-muted">{pluralize(row.votes, 'vote')}</span></span>
                <span className="co-result-bar" aria-hidden="true" />
              </li>
            ))}
          </ol>
          {poll.canVote ? (
            <div className="co-card-foot">
              <button type="button" className="ad-button co-button--small" onClick={() => setChanging(true)}>Change my vote</button>
              <span className="ad-muted">You can change it until the poll closes.</span>
            </div>
          ) : null}
        </>
      ) : lock && !poll.canVote ? (
        <>
          <ol className="co-options co-options--plain" aria-label="Options">
            {options.map(option => <li key={option.id}><span>{option.label}</span>{optionKindLabel(option.refType) ? <span className="co-chip">{optionKindLabel(option.refType)}</span> : null}</li>)}
          </ol>
          <p className="co-lock" role="note">{lock}</p>
        </>
      ) : (
        <form action={vote} className="ad-form co-form">
          <input type="hidden" name="pollId" value={poll.id} />
          <fieldset disabled={pending}>
            <legend className="co-legend">{voteRule(poll.maxChoices)}{poll.resultsVisibility === 'AFTER_VOTE' ? ' \u00b7 results appear when you vote' : ' \u00b7 results appear when the poll closes'}</legend>
            <ul className="co-options">
              {options.map(option => {
                const checked = chosen.includes(option.id);
                const full = !single && !checked && chosen.length >= poll.maxChoices;
                const href = optionHref(option);
                const kind = optionKindLabel(option.refType);
                return (
                  <li key={option.id} className="co-option" data-checked={checked || undefined} data-disabled={full || undefined}>
                    <label>
                      <input type={single ? 'radio' : 'checkbox'} name="optionId" value={option.id} checked={checked} disabled={full} onChange={() => toggle(option.id)} />
                      <span className="co-option-mark" aria-hidden="true" />
                      <span className="co-option-label">{option.label}</span>
                    </label>
                    {kind ? <span className="co-chip">{kind}</span> : null}
                    {href ? <Link className="co-option-link" href={href} aria-label={`See the drop: ${option.label}`}>See the drop <span aria-hidden="true">{'\u2197'}</span></Link> : null}
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <div className="co-card-foot">
            <Submit label={voted ? 'Update my vote' : 'Cast my vote'} pending={pending} pendingLabel="Sending…" disabled={!chosen.length || !!problem} small />
            {voted && results ? <button type="button" className="co-linkbutton" onClick={() => setChanging(false)}>Keep my vote</button> : null}
          </div>
          <FormMessage state={problem && !pending ? { ok: false, message: problem } : state} pending={pending} />
        </form>
      )}
    </article>
  );
}
