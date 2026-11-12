'use client';
import { useActionState, useId } from 'react';
import { reportAction } from '@/app/after-hours/actions';
import { REPORT_REASONS, idleState, LIMITS, type ReportTarget } from '@/lib/community';
import { FormMessage, Submit } from './form-bits';

/**
 * "Report" on a fit, a thread or a comment. Opens a small form in place (no pop-up to get lost in): what is wrong, an
 * optional note, send. A person reads every report; the reporter is never told what happened, which protects everyone.
 */
export function ReportButton({ targetType, targetId, noun }: { targetType: ReportTarget; targetId: string; noun: string }) {
  const [state, send, pending] = useActionState(reportAction, idleState);
  const id = useId();
  return (
    <details className="co-report">
      <summary className="co-linkbutton">Report</summary>
      {state.ok ? <p className="ad-form-message co-message" data-state="ok" role="status">{state.message}</p> : (
        <form action={send} className="ad-form co-report-form">
          <input type="hidden" name="targetType" value={targetType} />
          <input type="hidden" name="targetId" value={targetId} />
          <fieldset disabled={pending}>
            <p className="co-report-title">What is wrong with this {noun}?</p>
            <div className="ad-field">
              <label htmlFor={`${id}-reason`}><span>Reason</span></label>
              <select id={`${id}-reason`} name="reason" required defaultValue={state.fields?.reason ?? ''}>
                <option value="" disabled>Choose a reason</option>
                {REPORT_REASONS.map(reason => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
              </select>
            </div>
            <div className="ad-field">
              <label htmlFor={`${id}-detail`}><span>Anything we should know? (optional)</span></label>
              <textarea id={`${id}-detail`} name="detail" rows={3} maxLength={LIMITS.reportDetail.max} defaultValue={state.fields?.detail ?? ''} />
            </div>
            <Submit label="Send report" pending={pending} pendingLabel="Sending…" small />
          </fieldset>
          <FormMessage state={state} />
        </form>
      )}
    </details>
  );
}
