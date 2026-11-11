import {
  api, Badge, Button, FullWidthPageBlock, Input, Page, PageActionBar,
  PageLayout, PageTitle, Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow, Textarea, useAuth, useChannel, usePermissions,
} from '@vendure/dashboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowUpRightIcon, RefreshCwIcon, ShieldCheckIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { graphql } from '../../gql/graphql';
import { localAccountLink, moneyLabel, returnTransitions, statusLabel, type ReturnStatus } from './operations-model';

type Summary = {
  asOf: string; mode: string; currencyCode: string;
  customerRecords: number; verifiedCustomers: number; paidOrders: number;
  capturedMinor: number; refundedMinor: number; netCapturedMinor: number;
  lowStockVariants: number; failedJobs: number; queuedJobs: number; pendingReturns: number;
};
type RecentOrder = {
  id: string; code: string; state: string; orderPlacedAt: string | null;
  createdAt: string; totalWithTax: number; currencyCode: string;
  customer: { firstName: string; lastName: string } | null;
};
type ReturnRequest = {
  id: string; orderId: string; orderCode: string; customerId: string;
  reason: string; status: ReturnStatus; staffNote: string | null;
  createdAt: string; updatedAt: string;
};
type DevelopmentMessage = {
  id: string; createdAt: string; kind: string; recipient: string;
  subject: string; body: string; url: string | null;
};
type OverviewResult = {
  localOperationsSummary: Summary;
  orders: { items: RecentOrder[]; totalItems: number };
  localReturnRequests: ReturnRequest[];
};

const overviewDocument = graphql(`query LocalOperationsOverview {
  localOperationsSummary {
    asOf mode currencyCode customerRecords verifiedCustomers paidOrders
    capturedMinor refundedMinor netCapturedMinor lowStockVariants failedJobs queuedJobs pendingReturns
  }
  orders(options: {take: 8, sort: {createdAt: DESC}, filter: {active: {eq: false}}}) {
    totalItems
    items {id code state orderPlacedAt createdAt totalWithTax currencyCode customer {firstName lastName}}
  }
  localReturnRequests(take: 25) {id orderId orderCode customerId reason status staffNote createdAt updatedAt}
}`);
const returnDocument = graphql(`mutation UpdateLocalReturn($id: ID!, $status: String!, $staffNote: String) {
  updateLocalReturnRequest(id: $id, status: $status, staffNote: $staffNote) {
    id orderId orderCode customerId reason status staffNote createdAt updatedAt
  }
}`);
const inboxDocument = graphql(`query LocalDevelopmentInbox {
  localDevelopmentMessages(take: 50) {id createdAt kind recipient subject body url}
}`);

function dateLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return 'Unknown time';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function Metric({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return <div className="min-w-0 border-b border-r p-5 last:border-r-0">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="mt-2 break-words text-3xl font-semibold tracking-tight tabular-nums">{value}</dd>
    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{detail}</p>
  </div>;
}

function PanelHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5">
    <div><h2 className="font-semibold">{title}</h2><p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p></div>
    {children}
  </div>;
}

export function OperationsPage() {
  const { user, isAuthenticated } = useAuth();
  const { activeChannel } = useChannel();
  const { hasPermissions } = usePermissions();
  const queryClient = useQueryClient();
  const canRead = hasPermissions(['ReadOrder', 'SuperAdmin']);
  const canUpdate = hasPermissions(['UpdateOrder', 'SuperAdmin']);
  const isOwner = hasPermissions(['SuperAdmin']);
  const queryKey = ['ad-operations', user?.id, activeChannel?.id] as const;
  const overview = useQuery({
    queryKey,
    queryFn: () => api.query<OverviewResult>(overviewDocument),
    enabled: isAuthenticated && canRead,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    retry: 1,
  });
  const summary = overview.data?.localOperationsSummary;
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  return <Page pageId="angels-demons-operations">
    <PageTitle>Store operations</PageTitle>
    <PageActionBar>
      <Button variant="outline" onClick={() => void refresh()} disabled={overview.isFetching || !canRead}>
        <RefreshCwIcon className="size-4" aria-hidden="true" />{overview.isFetching ? 'Refreshing…' : 'Refresh'}
      </Button>
    </PageActionBar>
    <PageLayout>
      <FullWidthPageBlock blockId="operations-context">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-muted/30 px-5 py-4">
          <div><p className="text-sm font-medium">Angels &amp; Demons <span className="mx-2 text-muted-foreground">/</span> Local test store</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Simulator transactions and fixture inventory. No money is collected and no carrier is contacted.</p></div>
          <Badge variant="outline">Development only</Badge>
        </div>
      </FullWidthPageBlock>
      {!canRead && <FullWidthPageBlock blockId="operations-denied"><p className="rounded-lg border p-5" role="alert">Your staff role cannot read order operations.</p></FullWidthPageBlock>}
      {canRead && overview.isError && <FullWidthPageBlock blockId="operations-error"><p className="rounded-lg border border-destructive/40 p-5 text-sm" role="alert">Operations could not be refreshed. Check your staff access and the commerce service, then select Refresh.{overview.data ? ' The values below are from the last successful refresh.' : ''}</p></FullWidthPageBlock>}
      {canRead && !summary && overview.isPending && <FullWidthPageBlock blockId="operations-loading"><p className="p-5 text-sm text-muted-foreground" role="status">Loading store operations…</p></FullWidthPageBlock>}
      {canRead && summary && <FullWidthPageBlock blockId="operations-metrics">
            <section className="overflow-hidden rounded-lg border bg-card" aria-label="Store totals">
              <div className="flex flex-wrap justify-between gap-2 border-b px-5 py-3 text-xs text-muted-foreground"><span>All-time totals · {summary.currencyCode} · {activeChannel?.code ?? 'Current channel'}</span><span>Updated {dateLabel(summary.asOf)} · refreshes every 30 seconds</span></div>
              <dl className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <Metric label="Verified accounts" value={summary.verifiedCustomers} detail="Customers with verified user accounts" />
                <Metric label="Customer records" value={summary.customerRecords} detail="Includes guest and unverified records" />
                <Metric label="Paid orders" value={summary.paidOrders} detail="Confirmed simulator payments" />
                <Metric label="Captured" value={moneyLabel(summary.capturedMinor, summary.currencyCode)} detail="Payment captures; not bank payouts" />
                <Metric label="Refunded" value={moneyLabel(summary.refundedMinor, summary.currencyCode)} detail="Confirmed simulator refunds" />
                <Metric label="Net captured" value={moneyLabel(summary.netCapturedMinor, summary.currencyCode)} detail="Captures less confirmed refunds" />
              </dl>
            </section>
          </FullWidthPageBlock>}
      {canRead && summary && <FullWidthPageBlock blockId="operations-attention">
            <section className="rounded-lg border bg-card" aria-labelledby="attention-title">
              <div className="border-b px-5 py-4"><h2 id="attention-title" className="font-semibold">Needs attention</h2></div>
              <div className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-4">
                <div><p className="text-2xl font-semibold tabular-nums">{summary.pendingReturns}</p><a href="#return-requests" className="text-sm underline underline-offset-4">Open return requests</a></div>
                <div><p className="text-2xl font-semibold tabular-nums">{summary.lowStockVariants}</p><Link to="/product-variants" className="text-sm underline underline-offset-4">Low-stock variants · inspect inventory</Link><p className="mt-1 text-xs text-muted-foreground">At or below 10 available units per location</p></div>
                <div><p className="text-2xl font-semibold tabular-nums">{summary.failedJobs}</p><p className="text-sm text-muted-foreground">Failed background jobs</p><p className="mt-1 text-xs text-muted-foreground">Service-wide</p></div>
                <div><p className="text-2xl font-semibold tabular-nums">{summary.queuedJobs}</p><p className="text-sm text-muted-foreground">Queued background jobs</p><p className="mt-1 text-xs text-muted-foreground">Service-wide</p></div>
              </div>
            </section>
          </FullWidthPageBlock>}
      {canRead && summary && <FullWidthPageBlock blockId="operations-orders">
            <section className="rounded-lg border bg-card">
              <PanelHeader title="Recent orders" description="Latest placed orders. Open an order to manage fulfillment, cancellation or a refund."><Link to="/orders" className="inline-flex items-center gap-1 text-sm underline underline-offset-4">All orders <ArrowUpRightIcon className="size-4" aria-hidden="true" /></Link></PanelHeader>
              {!overview.data?.orders.items.length ? <p className="p-6 text-sm text-muted-foreground">No orders placed yet. Complete a simulator checkout in the storefront to see the full order lifecycle here.</p> : <div className="overflow-x-auto"><Table>
                <TableHeader><TableRow><TableHead>Order</TableHead><TableHead>Customer</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Placed</TableHead></TableRow></TableHeader>
                <TableBody>{overview.data.orders.items.map(order => <TableRow key={order.id}>
                  <TableCell><Link to="/orders/$id" params={{ id: order.id }} className="font-medium underline underline-offset-4">{order.code}</Link></TableCell>
                  <TableCell>{order.customer ? `${order.customer.firstName} ${order.customer.lastName}`.trim() : 'Guest'}</TableCell>
                  <TableCell><Badge variant="outline">{statusLabel(order.state)}</Badge></TableCell>
                  <TableCell className="text-right tabular-nums">{moneyLabel(order.totalWithTax, order.currencyCode)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{dateLabel(order.orderPlacedAt ?? order.createdAt)}</TableCell>
                </TableRow>)}</TableBody>
              </Table></div>}
            </section>
          </FullWidthPageBlock>}
      {canRead && summary && <FullWidthPageBlock blockId="operations-returns">
            <section id="return-requests" className="scroll-mt-20 rounded-lg border bg-card">
              <PanelHeader title="Return requests" description="Review the latest 25 requests. Receiving a return does not issue a refund or restock a garment; manage those actions on the order after inspection." />
              {!overview.data?.localReturnRequests.length ? <p className="p-6 text-sm text-muted-foreground">No return requests yet.</p> : <div className="divide-y">{overview.data.localReturnRequests.map(request => <ReturnRow key={`${request.id}:${request.updatedAt}`} request={request} canUpdate={canUpdate} onUpdated={refresh} />)}</div>}
            </section>
          </FullWidthPageBlock>}
      {isAuthenticated && isOwner && <FullWidthPageBlock blockId="operations-inbox"><LocalInbox key={`${user?.id}:${activeChannel?.id}`} /></FullWidthPageBlock>}
    </PageLayout>
  </Page>;
}

function ReturnRow({ request, canUpdate, onUpdated }: { request: ReturnRequest; canUpdate: boolean; onUpdated: () => Promise<unknown> }) {
  const choices = returnTransitions[request.status] ?? [];
  const [status, setStatus] = useState<ReturnStatus | ''>('');
  const [note, setNote] = useState(request.staffNote ?? '');
  const save = useMutation({
    mutationFn: () => api.query<{ updateLocalReturnRequest: ReturnRequest }>(returnDocument, { id: request.id, status, staffNote: note.trim() }),
    onSuccess: async () => { await onUpdated(); },
  });
  return <article className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
    <div>
      <div className="flex flex-wrap items-center gap-3"><Link to="/orders/$id" params={{ id: request.orderId }} className="font-medium underline underline-offset-4">{request.orderCode}</Link><Badge variant="outline">{statusLabel(request.status)}</Badge></div>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm">{request.reason}</p>
      <p className="mt-3 text-xs text-muted-foreground">Requested {dateLabel(request.createdAt)}</p>
      {!choices.length && request.staffNote && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">Customer-visible note: {request.staffNote}</p>}
    </div>
    {canUpdate && choices.length > 0 && <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (status && choices.includes(status)) save.mutate(); }}>
      <div className="grid gap-2"><label htmlFor={`return-status-${request.id}`} className="text-sm font-medium">Next status</label>
        <select id={`return-status-${request.id}`} className="h-10 rounded-md border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2" value={status} onChange={event => setStatus(event.target.value as ReturnStatus)} required disabled={save.isPending}>
          <option value="">Choose an action</option>{choices.map(choice => <option key={choice} value={choice}>{statusLabel(choice)}</option>)}
        </select></div>
      <div className="grid gap-2"><label htmlFor={`return-note-${request.id}`} className="text-sm font-medium">Customer-visible note</label><Textarea id={`return-note-${request.id}`} value={note} onChange={event => setNote(event.target.value)} maxLength={1000} rows={2} disabled={save.isPending} placeholder="Explain the review or inspection outcome to the customer" /></div>
      <Button type="submit" disabled={!status || save.isPending}>{save.isPending ? 'Saving…' : 'Save return status'}</Button>
      {save.isError && <p className="text-sm text-destructive" role="alert">The return could not be updated. Refresh to check its latest status and your permissions.</p>}
      {save.isSuccess && <p className="text-sm text-muted-foreground" role="status">Return status saved.</p>}
    </form>}
  </article>;
}

function LocalInbox() {
  const [opened, setOpened] = useState(false);
  const [messages, setMessages] = useState<DevelopmentMessage[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);

  async function load() {
    const current = ++generation.current;
    setOpened(true); setLoading(true); setFailed(false);
    try {
      const result = await api.query<{ localDevelopmentMessages: DevelopmentMessage[] }>(inboxDocument);
      if (current === generation.current) setMessages(result.localDevelopmentMessages);
    } catch {
      if (current === generation.current) { setMessages([]); setFailed(true); }
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  function close() { generation.current += 1; setOpened(false); setMessages([]); setFilter(''); setLoading(false); setFailed(false); }
  const visible = messages.filter(message => `${message.recipient} ${message.subject} ${message.kind}`.toLowerCase().includes(filter.toLowerCase()));

  return <section className="rounded-lg border bg-card" aria-labelledby="local-inbox-title">
    <div className="flex flex-wrap items-start justify-between gap-4 p-5">
      <div><h2 id="local-inbox-title" className="flex items-center gap-2 font-semibold"><ShieldCheckIcon className="size-4" aria-hidden="true" />Local email inbox</h2><p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">SuperAdmin only. Test verification and password-reset messages contain account access links. Open them only for your test customers; no email is sent externally.</p></div>
      <div className="flex gap-2">{opened && <Button variant="outline" onClick={close}>Hide messages</Button>}<Button variant="outline" disabled={loading} onClick={() => void load()}>{loading ? 'Loading…' : opened ? 'Refresh messages' : 'Show test messages'}</Button></div>
    </div>
    {opened && <div className="border-t p-5">
      <label htmlFor="local-email-filter" className="mb-2 block text-sm font-medium">Filter latest 50 messages</label>
      <Input id="local-email-filter" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Recipient, subject or message type" autoComplete="off" />
      {loading && <p className="mt-4 text-sm text-muted-foreground" role="status">Loading test messages…</p>}
      {failed && <p className="mt-4 text-sm text-destructive" role="alert">Messages could not be loaded. SuperAdmin access and the local development service are required.</p>}
      {!loading && !failed && !visible.length && <p className="mt-4 text-sm text-muted-foreground">{filter ? 'No messages match this filter.' : 'No test emails yet. Register a test customer or request a password reset in the storefront.'}</p>}
      <div className="mt-4 space-y-3">{visible.map(message => {
        const link = localAccountLink(message.url);
        return <details key={message.id} className="rounded-md border">
          <summary className="cursor-pointer space-y-1 p-4 text-sm focus-visible:outline-2"><span className="font-medium">{message.subject}</span><span className="block break-all text-muted-foreground">{message.recipient} · {dateLabel(message.createdAt)}</span></summary>
          <div className="space-y-3 border-t px-4 py-4"><Badge variant="outline">{statusLabel(message.kind)}</Badge><p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>{link && <a href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium underline underline-offset-4">Open local account link <ArrowUpRightIcon className="size-4" aria-hidden="true" /></a>}</div>
        </details>;
      })}</div>
    </div>}
  </section>;
}
