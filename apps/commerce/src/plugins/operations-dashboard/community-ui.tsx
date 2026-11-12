import {
  api, Badge, Button, FullWidthPageBlock, Input, Page, PageActionBar, PageLayout, PageTitle, Textarea, useAuth, useChannel, usePermissions,
} from '@vendure/dashboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCwIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { permissionFlags, reasonProblem, statusLabel, statusTone, type ModerationAction, type PermissionFlags, type Tone } from './community-model';

// Shared pieces of the After Hours Dashboard pages. Everything here is presentation: the Admin API authorises every call
// with @Allow permissions and enforces every state machine, so hiding a button is a courtesy and never the protection.

export type Result = { ok: boolean; code: string; message: string };

export function usePermissionFlags(): PermissionFlags {
  const { hasPermissions } = usePermissions();
  return permissionFlags(hasPermissions);
}

const toneClasses: Record<Tone, string> = {
  good: 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400',
  warn: 'border-amber-600/40 text-amber-700 dark:text-amber-400',
  bad: 'border-destructive/40 text-destructive',
  neutral: '',
};
export function StatusBadge({ value }: { value: string }) {
  return <Badge variant="outline" className={toneClasses[statusTone(value)]}>{statusLabel(value)}</Badge>;
}

export function Panel({ id, title, description, actions, children }: { id?: string; title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  return <section id={id} className="scroll-mt-20 rounded-lg border bg-card">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5">
      <div><h2 className="font-semibold">{title}</h2>{description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>}</div>
      {actions}
    </div>
    {children}
  </section>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="p-6 text-sm text-muted-foreground">{children}</p>;
}

export function Notice({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  const tone = kind === 'error' ? 'border-destructive/40 text-destructive' : kind === 'success' ? 'border-emerald-600/40' : 'bg-muted/30';
  return <p role={kind === 'error' ? 'alert' : 'status'} className={`rounded-md border px-4 py-3 text-sm ${tone}`}>{children}</p>;
}

/** The page frame: title, refresh, a permission gate, and the DEMO-data reminder for a development store. */
export function CommunityPage({ pageId, title, flags, refresh, busy, children }: { pageId: string; title: string; flags: PermissionFlags; refresh?: () => void; busy?: boolean; children: ReactNode }) {
  return <Page pageId={pageId}>
    <PageTitle>{title}</PageTitle>
    <PageActionBar>
      {refresh && <Button variant="outline" onClick={refresh} disabled={busy || !flags.read}><RefreshCwIcon className="size-4" aria-hidden="true" />{busy ? 'Refreshing…' : 'Refresh'}</Button>}
    </PageActionBar>
    <PageLayout>
      <FullWidthPageBlock blockId={`${pageId}-context`}>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-muted/30 px-5 py-4">
          <div><p className="text-sm font-medium">Angels &amp; Demons <span className="mx-2 text-muted-foreground">/</span> After Hours community</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Local test data. Every image waits for a person to approve it; threads and comments are checked after they are posted. Human moderation is a launch requirement.</p></div>
          <Badge variant="outline">Development only</Badge>
        </div>
      </FullWidthPageBlock>
      {!flags.read
        ? <FullWidthPageBlock blockId={`${pageId}-denied`}><p className="rounded-lg border p-5" role="alert">Your staff role cannot read the community. Ask for the ReadCommunity, ModerateCommunity or ManageCommunity permission.</p></FullWidthPageBlock>
        : children}
    </PageLayout>
  </Page>;
}

/** A query against the Admin API, refreshed every 30 seconds, keyed by user and channel like the operations page. */
export function useCommunityData<T>(name: string, query: string, variables: Record<string, unknown> = {}) {
  const { user, isAuthenticated } = useAuth();
  const { activeChannel } = useChannel();
  const flags = usePermissionFlags();
  const queryClient = useQueryClient();
  const result = useQuery({
    queryKey: ['ad-community', name, variables, user?.id, activeChannel?.id],
    queryFn: () => api.query<T>(query, variables),
    enabled: isAuthenticated && flags.read,
    staleTime: 0, gcTime: 0, retry: 1, refetchInterval: 30_000, refetchIntervalInBackground: false,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['ad-community'] });
  return { ...result, refresh, flags };
}

/** Runs one mutation that answers `{ ok, code, message }`, refreshes every community query on success, and keeps the message. */
export function useStaffAction<V extends Record<string, unknown>>(mutation: string, field: string) {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<{ ok: boolean; message: string } | null>(null);
  const run = useMutation({
    mutationFn: (variables: V) => api.query<Record<string, Result>>(mutation, variables),
    onSuccess: async data => {
      const result = data[field];
      setOutcome({ ok: result.ok, message: result.message });
      if (result.ok) await queryClient.invalidateQueries({ queryKey: ['ad-community'] });
    },
    onError: () => setOutcome({ ok: false, message: 'The change could not be saved. Check your staff permissions and the commerce service, then try again.' }),
  });
  return { run: run.mutate, pending: run.isPending, outcome, clear: () => setOutcome(null) };
}

export function ErrorLine({ error }: { error: unknown }) {
  return error ? <div className="p-5"><Notice kind="error">This list could not be refreshed. Check your staff access and the commerce service, then select Refresh.</Notice></div> : null;
}

/** A reason box and the buttons for the decisions a state allows. The reason is checked here and again by the server. */
export function ModerationControls({ id, actions, busy, onAct, placeholder }: { id: string; actions: ModerationAction[]; busy: boolean; onAct: (action: ModerationAction, reason: string) => void; placeholder?: string }) {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  if (actions.length === 0) return <p className="text-sm text-muted-foreground">No further actions.</p>;
  const anyNeedsReason = actions.some(action => action.needsReason);
  return <div className="space-y-3">
    {anyNeedsReason && <div className="grid gap-2">
      <label htmlFor={`reason-${id}`} className="text-sm font-medium">Reason <span className="font-normal text-muted-foreground">(kept in the audit log; required to hide, remove, reject or suspend)</span></label>
      <Textarea id={`reason-${id}`} rows={2} maxLength={300} value={reason} onChange={event => { setReason(event.target.value); setProblem(null); }} placeholder={placeholder ?? 'What you saw and why you decided this'} disabled={busy} />
    </div>}
    <div className="flex flex-wrap gap-2">{actions.map(action => <Button key={action.action} type="button" variant={action.needsReason ? 'outline' : 'default'} disabled={busy} onClick={() => {
      const issue = reasonProblem(reason, action.needsReason);
      if (issue) { setProblem(issue); return; }
      setProblem(null);
      onAct(action, reason.trim());
      setReason('');
    }}>{action.label}</Button>)}</div>
    {problem && <p className="text-sm text-destructive" role="alert">{problem}</p>}
  </div>;
}

export function OutcomeNotice({ outcome }: { outcome: { ok: boolean; message: string } | null }) {
  return outcome ? <Notice kind={outcome.ok ? 'success' : 'error'}>{outcome.message}</Notice> : null;
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return <div className="grid gap-2"><label htmlFor={htmlFor} className="text-sm font-medium">{label}{hint && <span className="ml-2 font-normal text-muted-foreground">{hint}</span>}</label>{children}</div>;
}

export const selectClass = 'h-10 rounded-md border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2';

export function SelectField({ id, value, onChange, options, disabled }: { id: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }>; disabled?: boolean }) {
  return <select id={id} className={selectClass} value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>;
}

export function TextField({ id, value, onChange, ...rest }: { id: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string; maxLength?: number; disabled?: boolean; required?: boolean }) {
  return <Input id={id} value={value} onChange={event => onChange(event.target.value)} autoComplete="off" {...rest} />;
}

export function Pager({ skip, take, total, onChange }: { skip: number; take: number; total: number; onChange: (skip: number) => void }) {
  if (total <= take) return null;
  return <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
    <span className="text-muted-foreground">{skip + 1} to {Math.min(skip + take, total)} of {total}</span>
    <div className="flex gap-2">
      <Button variant="outline" disabled={skip === 0} onClick={() => onChange(Math.max(0, skip - take))}>Previous</Button>
      <Button variant="outline" disabled={skip + take >= total} onClick={() => onChange(skip + take)}>Next</Button>
    </div>
  </div>;
}

export const SECTIONS = [
  { key: 'members', path: '/community', label: 'Members and levels' },
  { key: 'polls', path: '/community/polls', label: 'Polls and results' },
  { key: 'ideas', path: '/community/ideas', label: 'Idea review' },
  { key: 'events', path: '/community/events', label: 'Events and RSVPs' },
  { key: 'moderation', path: '/community/moderation', label: 'Photos, threads and reports' },
] as const;
export const sectionPath = (key: typeof SECTIONS[number]['key']) => `/dashboard${SECTIONS.find(section => section.key === key)!.path}`;

type PreviewResult = { ahModerationMedia: { mediaId: string; dataUrl: string; width: number; height: number } | null };
/** A member's private image for staff: loaded on request as a data URL of at most 800 px (there is no staff image route). */
export function MediaPreview({ mediaId, label }: { mediaId: string; label: string }) {
  const [shown, setShown] = useState(false);
  const preview = useQuery({
    queryKey: ['ad-community-media', mediaId],
    queryFn: () => api.query<PreviewResult>('query CommunityMedia($mediaId: String!) { ahModerationMedia(mediaId: $mediaId) { mediaId dataUrl width height } }', { mediaId }),
    enabled: shown, staleTime: 60_000, gcTime: 60_000, retry: 0,
  });
  const image = preview.data?.ahModerationMedia;
  return <div className="space-y-2">
    {!shown && <Button type="button" variant="outline" onClick={() => setShown(true)}>Show image</Button>}
    {shown && preview.isPending && <p className="text-sm text-muted-foreground" role="status">Loading image…</p>}
    {shown && preview.isError && <Notice kind="error">The image could not be loaded. Viewing images needs the ModerateCommunity permission.</Notice>}
    {shown && preview.data && !image && <p className="text-sm text-muted-foreground">The image is no longer stored (it was removed or rejected).</p>}
    {image && <img src={image.dataUrl} width={image.width} height={image.height} alt={label} className="max-h-96 w-auto max-w-full rounded border bg-muted" />}
    {shown && <Button type="button" variant="ghost" onClick={() => setShown(false)}>Hide image</Button>}
  </div>;
}

