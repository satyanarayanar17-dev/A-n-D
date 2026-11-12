import { Button, FullWidthPageBlock, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import { useState } from 'react';
import { dateLabel, LEVELS, memberActions, statusLabel, summaryCards, type Summary } from './community-model';
import {
  CommunityPage, Empty, ErrorLine, Field, ModerationControls, OutcomeNotice, Pager, Panel, SelectField, sectionPath, StatusBadge, TextField,
  useCommunityData, usePermissionFlags, useStaffAction,
} from './community-ui';

type Member = {
  id: string; customerId: string; email: string; name: string; displayName: string; level: string; status: string; side: string | null; city: string | null;
  joinedAt: string; suspendedAt: string | null; suspendedReason: string | null; conductAccepted: boolean;
};
type MembersResult = { ahMembers: { totalItems: number; items: Member[] }; ahCommunitySummary: Summary & { membersByLevel: Array<{ key: string; count: number }> } };

const query = `query CommunityMembers($search: String, $level: String, $status: String, $take: Int, $skip: Int) {
  ahMembers(search: $search, level: $level, status: $status, take: $take, skip: $skip) {
    totalItems items { id customerId email name displayName level status side city joinedAt suspendedAt suspendedReason conductAccepted }
  }
  ahCommunitySummary {
    members activeMembers suspendedMembers pendingInvitations openPolls ideasToReview upcomingEvents pendingFits openReports hiddenThreads hiddenComments membersByLevel { key count }
  }
}`;
const setLevelMutation = `mutation SetMemberLevel($memberId: ID!, $level: String!, $reason: String!) { ahSetMemberLevel(memberId: $memberId, level: $level, reason: $reason) { ok code message } }`;
const suspendMutation = `mutation SuspendMember($memberId: ID!, $reason: String!) { ahSuspendMember(memberId: $memberId, reason: $reason) { ok code message } }`;
const restoreMutation = `mutation RestoreMember($memberId: ID!, $reason: String!) { ahRestoreMember(memberId: $memberId, reason: $reason) { ok code message } }`;
const TAKE = 25;

export function MembersPage() {
  const flags = usePermissionFlags();
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState('');
  const [skip, setSkip] = useState(0);
  const data = useCommunityData<MembersResult>('members', query, { search: search || null, level: level || null, status: status || null, take: TAKE, skip });
  const members = data.data?.ahMembers;
  const summary = data.data?.ahCommunitySummary;
  const reset = (apply: () => void) => { apply(); setSkip(0); };

  return <CommunityPage pageId="angels-demons-community-members" title="After Hours: members and levels" flags={flags} refresh={data.refresh} busy={data.isFetching}>
    {summary && <FullWidthPageBlock blockId="community-summary"><Panel title="Needs attention" description="The queues that need a person come first. Select a card to open its page.">
      <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-3">{summaryCards(summary).map(card => <a key={card.key} href={sectionPath(card.section)} className="block bg-card p-5 hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2">
        <p className="text-sm text-muted-foreground">{card.label}</p>
        <p className={`mt-2 text-3xl font-semibold tabular-nums ${card.attention ? 'text-amber-700 dark:text-amber-400' : ''}`}>{card.value}</p>
      </a>)}</div>
      <p className="border-t px-5 py-3 text-xs text-muted-foreground">Members by level: {summary.membersByLevel.map(entry => `${statusLabel(entry.key)} ${entry.count}`).join(' · ')}. Everyone becomes a member automatically with their first paid order; only staff change levels.</p>
    </Panel></FullWidthPageBlock>}
    <FullWidthPageBlock blockId="community-members"><Panel title="Members" description="Search by display name, name or email. Setting a level is a manager action; suspending and restoring are moderator actions. Every change is written to the audit log with your reason.">
      <div className="grid gap-4 border-b p-5 sm:grid-cols-3">
        <Field label="Search" htmlFor="member-search"><TextField id="member-search" value={search} onChange={value => reset(() => setSearch(value))} placeholder="Name or email" maxLength={80} /></Field>
        <Field label="Level" htmlFor="member-level-filter"><SelectField id="member-level-filter" value={level} onChange={value => reset(() => setLevel(value))} options={[{ value: '', label: 'All levels' }, ...LEVELS.map(entry => ({ value: entry, label: statusLabel(entry) }))]} /></Field>
        <Field label="Status" htmlFor="member-status-filter"><SelectField id="member-status-filter" value={status} onChange={value => reset(() => setStatus(value))} options={[{ value: '', label: 'Any status' }, { value: 'ACTIVE', label: 'Active' }, { value: 'SUSPENDED', label: 'Suspended' }]} /></Field>
      </div>
      <ErrorLine error={data.isError} />
      {!members ? <Empty>{data.isPending ? 'Loading members…' : 'No data.'}</Empty> : members.items.length === 0 ? <Empty>No members match. Members appear after a customer's first paid order.</Empty> : <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Member</TableHead><TableHead>Account</TableHead><TableHead>Level</TableHead><TableHead>Status</TableHead><TableHead>Joined</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
        <TableBody>{members.items.map(member => <MemberRow key={`${member.id}:${member.level}:${member.status}`} member={member} canManage={flags.manage} canModerate={flags.moderate} />)}</TableBody>
      </Table></div>}
      {members && <Pager skip={skip} take={TAKE} total={members.totalItems} onChange={setSkip} />}
    </Panel></FullWidthPageBlock>
  </CommunityPage>;
}

function MemberRow({ member, canManage, canModerate }: { member: Member; canManage: boolean; canModerate: boolean }) {
  const [level, setLevel] = useState(member.level);
  const [levelReason, setLevelReason] = useState('');
  const levelAction = useStaffAction<{ memberId: string; level: string; reason: string }>(setLevelMutation, 'ahSetMemberLevel');
  const suspend = useStaffAction<{ memberId: string; reason: string }>(suspendMutation, 'ahSuspendMember');
  const restore = useStaffAction<{ memberId: string; reason: string }>(restoreMutation, 'ahRestoreMember');
  const busy = levelAction.pending || suspend.pending || restore.pending;
  const outcome = levelAction.outcome ?? suspend.outcome ?? restore.outcome;
  return <TableRow>
    <TableCell><p className="font-medium">{member.displayName}</p><p className="text-xs text-muted-foreground">#{member.id}{member.side ? ` · ${statusLabel(member.side)}` : ''}{member.city ? ` · ${member.city}` : ''}{member.conductAccepted ? ' · conduct accepted' : ''}</p></TableCell>
    <TableCell><p className="break-all text-sm">{member.email}</p><p className="text-xs text-muted-foreground">{member.name}</p></TableCell>
    <TableCell>{canManage ? <div className="grid min-w-44 gap-2">
      <SelectField id={`level-${member.id}`} value={level} onChange={setLevel} options={LEVELS.map(entry => ({ value: entry, label: statusLabel(entry) }))} disabled={busy} />
      {level !== member.level && <>
        <TextField id={`level-reason-${member.id}`} value={levelReason} onChange={setLevelReason} placeholder="Reason (5 to 300 characters)" maxLength={300} disabled={busy} />
        <Button type="button" disabled={busy || levelReason.trim().length < 5} onClick={() => levelAction.run({ memberId: member.id, level, reason: levelReason.trim() })}>{levelAction.pending ? 'Saving…' : 'Save level'}</Button>
      </>}
    </div> : <StatusBadge value={member.level} />}</TableCell>
    <TableCell><StatusBadge value={member.status} />{member.suspendedReason && <p className="mt-1 max-w-48 text-xs text-muted-foreground">{member.suspendedReason}</p>}</TableCell>
    <TableCell className="whitespace-nowrap text-muted-foreground">{dateLabel(member.joinedAt)}</TableCell>
    <TableCell className="min-w-64">{canModerate
      ? <ModerationControls id={`member-${member.id}`} actions={memberActions(member.status)} busy={busy} onAct={(action, reason) => (action.action === 'SUSPEND' ? suspend : restore).run({ memberId: member.id, reason })} />
      : <span className="text-sm text-muted-foreground">Needs ModerateCommunity</span>}
      <div className="mt-2"><OutcomeNotice outcome={outcome} /></div></TableCell>
  </TableRow>;
}
