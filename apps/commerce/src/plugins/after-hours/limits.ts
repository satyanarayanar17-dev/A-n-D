import { LocalRequestBudget } from '../local-workflows/request-limits';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/**
 * Per-member action budgets. Every action lists one or more (limit, window) pairs; a request must fit ALL of them.
 * The clock is injectable so the windows are unit-testable without waiting.
 */
export const MEMBER_LIMITS = {
  vote: [{ limit: 30, windowMs: MINUTE }],
  comment: [{ limit: 6, windowMs: MINUTE }, { limit: 60, windowMs: DAY }],
  thread: [{ limit: 3, windowMs: HOUR }],
  fit: [{ limit: 3, windowMs: DAY }],
  upload: [{ limit: 5, windowMs: HOUR }],
  report: [{ limit: 10, windowMs: DAY }],
  idea: [{ limit: 5, windowMs: WEEK }],
  rsvp: [{ limit: 20, windowMs: MINUTE }],
  profile: [{ limit: 10, windowMs: HOUR }],
} as const satisfies Record<string, ReadonlyArray<{ limit: number; windowMs: number }>>;

export type LimitedAction = keyof typeof MEMBER_LIMITS;

export class MemberLimits {
  private readonly budgets = new Map<string, LocalRequestBudget>();
  constructor(private readonly now: () => number = Date.now) {}

  /**
   * Counts one use of `action` for `memberId` and says whether it is allowed. A refused request still counts against
   * the longer windows it already exceeded, which is the point of a limit.
   */
  take(memberId: number | string, action: LimitedAction): boolean {
    let allowed = true;
    MEMBER_LIMITS[action].forEach((rule, index) => {
      const key = `${action}:${index}`;
      let budget = this.budgets.get(key);
      if (!budget) { budget = new LocalRequestBudget(this.now); this.budgets.set(key, budget); }
      // consume() every window so counters stay consistent, but report the conjunction.
      if (!budget.consume(`${memberId}`, rule.limit, rule.windowMs)) allowed = false;
    });
    return allowed;
  }
}

/** Anonymous ceilings, one budget per concern. */
export const ANONYMOUS_LIMITS = {
  invitationPerToken: { limit: 20, windowMs: 15 * MINUTE },
  invitationPerClient: { limit: 30, windowMs: 15 * MINUTE },
  invitationGlobal: { limit: 600, windowMs: 15 * MINUTE },
  teaserPerClient: { limit: 60, windowMs: MINUTE },
  teaserGlobal: { limit: 600, windowMs: MINUTE },
} as const;
