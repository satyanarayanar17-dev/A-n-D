import { Injectable } from '@nestjs/common';
import { ChannelService, RequestContext, RequestContextService } from '@vendure/core';

/** A request context for work that has no request: event handlers' fallbacks, the sweep, seeds. */
@Injectable()
export class CommunitySystem {
  constructor(private readonly channels: ChannelService, private readonly contexts: RequestContextService) {}
  async context(): Promise<RequestContext> {
    const channel = await this.channels.getDefaultChannel();
    return this.contexts.create({ apiType: 'admin', channelOrToken: channel });
  }
}
