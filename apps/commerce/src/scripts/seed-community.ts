import { Customer, CustomerService, RequestContext, TransactionalConnection } from '@vendure/core';
import { AhEvent, AhIdea, AhMember, AhPoll, AhPollOption } from '../plugins/after-hours/entities';
import { displayKey } from '../plugins/after-hours/text';

// A small, clearly labelled demo community so the storefront and the Dashboard have something to show.
// Everything is idempotent (keyed by slug or title) and every visible string starts with "DEMO". It is development
// fixture data: archive the poll and cancel the event from the Dashboard before any real use.

const DAY = 24 * 3_600_000;
export const DEMO_MEMBER_EMAIL = 'demo-community@example.invalid';
export const DEMO_POLL_SLUG = 'demo-next-drop';
export const DEMO_EVENT_SLUG = 'demo-after-hours-meetup';
const DEMO_IDEA_TITLE = 'DEMO: A quiet-luxury capsule';

export async function seedDemoCommunity(connection: TransactionalConnection, ctx: RequestContext, customers: CustomerService): Promise<string> {
  const raw = connection.rawConnection;
  const now = new Date();
  const notes: string[] = [];

  // The demo member is backed by a guest customer (no login): it exists only to author the demo idea.
  let customer = await raw.getRepository(Customer).findOne({ where: { emailAddress: DEMO_MEMBER_EMAIL } });
  if (!customer) {
    const created = await customers.create(ctx, { emailAddress: DEMO_MEMBER_EMAIL, firstName: 'Demo', lastName: 'Member' });
    if ('errorCode' in created) throw new Error(`Demo community customer could not be created: ${created.errorCode}`);
    customer = created as Customer;
  }
  const members = raw.getRepository(AhMember);
  let member = await members.findOne({ where: { customerId: Number(customer.id) } });
  if (!member) {
    member = await members.save(members.create({ customerId: Number(customer.id), level: 'MEMBER', status: 'ACTIVE', displayName: 'DEMO Member', displayKey: displayKey('DEMO Member'), notifyReplies: false }));
    notes.push('demo member');
  }

  const polls = raw.getRepository(AhPoll);
  let poll = await polls.findOne({ where: { slug: DEMO_POLL_SLUG } });
  if (!poll) {
    poll = await polls.save(polls.create({
      slug: DEMO_POLL_SLUG, title: 'DEMO: Which drop should we open next?', description: 'Demo data for the local community. Vote for the idea you would wear first.',
      status: 'OPEN', opensAt: new Date(now.getTime() - DAY), closesAt: new Date(now.getTime() + 30 * DAY), minLevel: 'MEMBER', maxChoices: 1, resultsVisibility: 'AFTER_VOTE',
    }));
    await raw.getRepository(AhPollOption).insert([
      { pollId: Number(poll.id), position: 1, label: 'DEMO: Identity', refType: 'DROP', refSlug: 'identity' },
      { pollId: Number(poll.id), position: 2, label: 'DEMO: Desire', refType: 'DROP', refSlug: 'desire' },
      { pollId: Number(poll.id), position: 3, label: 'DEMO: Control', refType: 'DROP', refSlug: 'control' },
    ]);
    notes.push('demo poll');
  } else if (poll.status === 'OPEN' && poll.closesAt.getTime() < now.getTime() + 7 * DAY) {
    // Keep the demo usable: an open demo poll that is about to lapse is extended (a closed one stays closed).
    await polls.update({ id: poll.id }, { closesAt: new Date(now.getTime() + 30 * DAY), updatedAt: now });
    notes.push('demo poll extended');
  }

  const events = raw.getRepository(AhEvent);
  const event = await events.findOne({ where: { slug: DEMO_EVENT_SLUG } });
  const starts = new Date(now.getTime() + 14 * DAY);
  if (!event) {
    await events.save(events.create({
      slug: DEMO_EVENT_SLUG, title: 'DEMO: After Hours meetup', description: 'Demo data for the local community. A relaxed evening for members: nothing real is planned.', kind: 'OTHER', status: 'PUBLISHED',
      startsAt: starts, endsAt: new Date(starts.getTime() + 3 * 3_600_000), city: 'Demo City', venueDetails: 'DEMO: the venue address would appear here for people who are going.',
      capacity: 12, minLevel: 'MEMBER', isChallenge: false, challengeResult: null,
    }));
    notes.push('demo event');
  } else if (event.status === 'PUBLISHED' && event.endsAt.getTime() < now.getTime()) {
    await events.update({ id: event.id }, { startsAt: starts, endsAt: new Date(starts.getTime() + 3 * 3_600_000), updatedAt: now });
    notes.push('demo event moved forward');
  }

  const ideas = raw.getRepository(AhIdea);
  if (!(await ideas.findOne({ where: { memberId: Number(member.id), title: DEMO_IDEA_TITLE } }))) {
    await ideas.save(ideas.create({
      memberId: Number(member.id), kind: 'IDEA', title: DEMO_IDEA_TITLE, status: 'SUBMITTED',
      body: 'DEMO idea for the local community: a small capsule in soft neutrals, one piece for each side. Demo data only.',
    }));
    notes.push('demo idea');
  }
  return notes.length
    ? `DEMO community seeded (${notes.join(', ')}). All demo records start with "DEMO" and exist only in this local database.`
    : 'DEMO community already present (nothing changed).';
}
