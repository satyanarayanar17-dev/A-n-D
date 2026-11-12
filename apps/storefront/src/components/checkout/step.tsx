import type { ReactNode } from 'react';

export type StepState = 'todo' | 'active' | 'done';

/** One numbered step of checkout: its state is derived from the order, never stored in the browser. */
export function Step({ id, index, title, state, summary, children }: { id: string; index: number; title: string; state: StepState; summary?: ReactNode; children?: ReactNode }) {
  return (
    <section id={id} className="ad-step" data-state={state} aria-labelledby={`${id}-title`}>
      <header className="ad-step-head">
        <span className="ad-step-no" aria-hidden="true">{state === 'done' ? '✓' : String(index).padStart(2, '0')}</span>
        <h2 id={`${id}-title`} className="ad-h3">{title}</h2>
        {state === 'done' && <span className="ad-visually-hidden">(complete)</span>}
      </header>
      {summary ? <div className="ad-step-summary">{summary}</div> : null}
      {children ? <div className="ad-step-body">{children}</div> : null}
    </section>
  );
}

/** The progress strip above the steps. Links only to steps that can be reached. */
export function Progress({ steps }: { steps: { id: string; label: string; state: StepState }[] }) {
  return (
    <ol className="ad-progress" aria-label="Checkout progress">
      {steps.map((step, position) => (
        <li key={step.id} data-state={step.state}>
          {step.state === 'todo'
            ? <span><span className="ad-progress-no">{String(position + 1).padStart(2, '0')}</span>{step.label}</span>
            : <a href={`#${step.id}`} aria-current={step.state === 'active' ? 'step' : undefined}><span className="ad-progress-no">{step.state === 'done' ? '✓' : String(position + 1).padStart(2, '0')}</span>{step.label}</a>}
        </li>
      ))}
    </ol>
  );
}
