import { Injectable } from '@nestjs/common';
import { LocalRequestBudget } from '../local-workflows/request-limits';
import { MemberLimits } from './limits';

/** One shared set of in-memory budgets per process (single-process, resets on restart: a documented development limit). */
@Injectable()
export class CommunityLimits {
  readonly member = new MemberLimits();
  readonly invitationPerToken = new LocalRequestBudget();
  readonly invitationPerClient = new LocalRequestBudget();
  readonly invitationGlobal = new LocalRequestBudget();
  readonly teaserPerClient = new LocalRequestBudget();
  readonly teaserGlobal = new LocalRequestBudget();
  /** Uploads being decoded right now (a concurrency cap, not a rate). */
  processing = 0;
}
