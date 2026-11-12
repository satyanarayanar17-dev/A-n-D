import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { assertLocalDevelopment } from '../../environment';
import { MediaService } from './media.service';
import { MembershipService } from './membership.service';
import { PollService } from './poll.service';
import { CommunitySystem } from './system.service';

/** The hourly worker task: every part is an idempotent backstop. One failing part never stops the others. */
@Injectable()
export class CommunitySweep {
  constructor(private readonly membership: MembershipService, private readonly polls: PollService, private readonly media: MediaService, private readonly system: CommunitySystem) {}

  async run() {
    assertLocalDevelopment('After Hours sweep');
    const ctx = await this.system.context();
    const result: Record<string, unknown> = {};
    const attempt = async (name: string, work: () => Promise<unknown>) => {
      try { result[name] = await work(); } catch (error) {
        result[name] = { error: true };
        Logger.error(`After Hours sweep step "${name}" failed: ${error instanceof Error ? error.message : 'unknown error'}`, 'AfterHoursSweep');
      }
    };
    await attempt('membership', () => this.membership.sweep());
    await attempt('polls', () => this.polls.closeExpired(ctx));
    await attempt('media', () => this.media.sweepOrphans(ctx));
    return result;
  }
}
