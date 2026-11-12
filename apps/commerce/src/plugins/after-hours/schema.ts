import gql from 'graphql-tag';

// GraphQL SDL for the After Hours community. The contract the storefront builds against is
// docs/development/after-hours-api.md: change both together.
//
// Conventions:
//  * Every enum-like value is a String (never a GraphQL enum), so an unexpected value from a client becomes a typed
//    `{ ok: false, code: "INVALID_INPUT" }` payload instead of a GraphQL validation error ("the shop is offline").
//  * Shop operations are Public at the GraphQL layer and decide membership themselves: they never throw for
//    anything a visitor can cause (not signed in, not a member, suspended, limits, bad input).
//  * `side` is always lowercase `angels` | `demons`, the same as the catalogue `Realm`.

const shared = gql`
  type AhActionResult { ok: Boolean!, code: String!, message: String! }
`;

export const shopSchema = gql`
  ${shared}

  type AhMember {
    id: ID!, displayName: String!, level: String!, status: String!, side: String, city: String, bio: String,
    notifyReplies: Boolean!, conductAccepted: Boolean!, joinedAt: DateTime!, capabilities: [String!]!
  }
  type AhMyCommunityResult { ok: Boolean!, code: String!, message: String!, member: AhMember, eligible: Boolean! }
  # Empty string clears side, city or bio. Omitted or null leaves a field unchanged.
  input AhProfileInput { displayName: String, side: String, city: String, bio: String, notifyReplies: Boolean }

  type AhInvitationClaim { emailAddress: String!, firstName: String!, lastName: String! }
  type AhInvitation {
    status: String!, accountRequired: Boolean!, emailMasked: String!, displayName: String, expiresAt: DateTime, claim: AhInvitationClaim
  }
  type AhInvitationResult { ok: Boolean!, code: String!, message: String!, invitation: AhInvitation }

  type AhTeaserPoll { title: String!, closesAt: DateTime!, optionCount: Int! }
  type AhTeaserEvent { slug: String!, title: String!, kind: String!, startsAt: DateTime!, city: String, isChallenge: Boolean! }
  type AhTeaser { memberCount: Int!, openPolls: [AhTeaserPoll!]!, upcomingEvents: [AhTeaserEvent!]! }
  type AhTeaserResult { ok: Boolean!, code: String!, message: String!, teaser: AhTeaser }

  type AhPollOption { id: ID!, position: Int!, label: String!, refType: String!, refSlug: String, votes: Int, sharePercent: Int }
  type AhPoll {
    id: ID!, slug: String!, title: String!, description: String, status: String!, opensAt: DateTime!, closesAt: DateTime!,
    minLevel: String!, maxChoices: Int!, resultsVisibility: String!, resultsVisible: Boolean!, totalVoters: Int,
    options: [AhPollOption!]!, myOptionIds: [ID!]!, canVote: Boolean!, lockedReason: String
  }
  type AhPollResult { ok: Boolean!, code: String!, message: String!, poll: AhPoll }
  type AhPollsResult { ok: Boolean!, code: String!, message: String!, polls: [AhPoll!]! }

  type AhIdea {
    id: ID!, kind: String!, title: String!, body: String!, status: String!, staffNote: String,
    mediaId: String, mediaUrl: String, createdAt: DateTime!, updatedAt: DateTime!
  }
  input AhIdeaInput { kind: String!, title: String!, body: String!, mediaId: String }
  type AhIdeaResult { ok: Boolean!, code: String!, message: String!, idea: AhIdea }
  type AhIdeasResult { ok: Boolean!, code: String!, message: String!, ideas: [AhIdea!]! }

  type AhHost { memberId: ID!, displayName: String! }
  type AhRsvp { id: ID!, status: String!, side: String, guests: Int!, queuedAt: DateTime!, waitlistPosition: Int }
  type AhEvent {
    id: ID!, slug: String!, title: String!, description: String, kind: String!, status: String!, startsAt: DateTime!, endsAt: DateTime!,
    city: String, capacity: Int, minLevel: String!, isChallenge: Boolean!, host: AhHost, seatsTaken: Int!, seatsLeft: Int,
    waitlistCount: Int!, myRsvp: AhRsvp, canRsvp: Boolean!, lockedReason: String, venueDetails: String,
    challengeClosed: Boolean!, challengeResult: JSON
  }
  type AhEventResult { ok: Boolean!, code: String!, message: String!, event: AhEvent }
  type AhEventsResult { ok: Boolean!, code: String!, message: String!, events: [AhEvent!]! }
  type AhRsvpResult { ok: Boolean!, code: String!, message: String!, rsvp: AhRsvp, event: AhEvent }

  type AhSideTotals { entries: Int!, votes: Int!, rsvps: Int!, attendees: Int! }
  type AhLeaderboard { eventId: ID!, eventTitle: String!, closed: Boolean!, winner: String, closedAt: DateTime, angels: AhSideTotals!, demons: AhSideTotals! }
  type AhLeaderboardResult { ok: Boolean!, code: String!, message: String!, leaderboard: AhLeaderboard }

  type AhFit {
    id: ID!, caption: String, productSlug: String, pairSlug: String, side: String, eventId: ID, status: String!,
    consentToFeature: Boolean!, imageUrl: String!, thumbUrl: String!, memberName: String!, reactionCount: Int!,
    reactedByMe: Boolean!, mine: Boolean!, moderationNote: String, createdAt: DateTime!
  }
  input AhFitInput { mediaId: String!, caption: String, productSlug: String, pairSlug: String, side: String, eventId: ID, consentToFeature: Boolean! }
  type AhFitResult { ok: Boolean!, code: String!, message: String!, fit: AhFit, votesRemaining: Int }
  type AhFitsResult { ok: Boolean!, code: String!, message: String!, fits: [AhFit!]!, total: Int! }

  type AhThread {
    id: ID!, category: String!, city: String, title: String!, body: String!, status: String!, pinned: Boolean!,
    authorName: String!, mine: Boolean!, commentCount: Int!, lastPostAt: DateTime!, createdAt: DateTime!
  }
  input AhThreadInput { category: String!, city: String, title: String!, body: String! }
  type AhThreadResult { ok: Boolean!, code: String!, message: String!, thread: AhThread }
  type AhThreadsResult { ok: Boolean!, code: String!, message: String!, threads: [AhThread!]!, total: Int! }
  type AhComment {
    id: ID!, threadId: ID!, parentId: ID, authorName: String!, body: String, status: String!, mine: Boolean!,
    canEdit: Boolean!, editedAt: DateTime, createdAt: DateTime!
  }
  type AhCommentResult { ok: Boolean!, code: String!, message: String!, comment: AhComment }
  type AhCommentsResult { ok: Boolean!, code: String!, message: String!, comments: [AhComment!]!, total: Int! }

  extend type Query {
    ahMyCommunity: AhMyCommunityResult!
    ahPublicTeaser: AhTeaserResult!
    ahInvitation(token: String!): AhInvitationResult!
    ahPolls: AhPollsResult!
    ahPoll(slug: String!): AhPollResult!
    ahEvents(scope: String): AhEventsResult!
    ahEvent(slug: String!): AhEventResult!
    ahFits(side: String, eventId: ID, take: Int, skip: Int): AhFitsResult!
    ahMyFits: AhFitsResult!
    ahThreads(category: String, city: String, take: Int, skip: Int): AhThreadsResult!
    ahThread(id: ID!): AhThreadResult!
    ahComments(threadId: ID!, take: Int, skip: Int): AhCommentsResult!
    ahMyIdeas: AhIdeasResult!
    ahLeaderboard(eventId: ID!): AhLeaderboardResult!
  }
  extend type Mutation {
    ahUpdateProfile(input: AhProfileInput!): AhMyCommunityResult!
    ahAcceptConduct: AhMyCommunityResult!
    ahCastVote(pollId: ID!, optionIds: [ID!]!): AhPollResult!
    ahSubmitIdea(input: AhIdeaInput!): AhIdeaResult!
    ahWithdrawIdea(id: ID!): AhIdeaResult!
    ahRsvp(eventId: ID!, status: String!, side: String, guests: Int): AhRsvpResult!
    ahSubmitFit(input: AhFitInput!): AhFitResult!
    ahWithdrawFit(id: ID!): AhFitResult!
    ahReactToFit(fitId: ID!, on: Boolean!): AhFitResult!
    ahCreateThread(input: AhThreadInput!): AhThreadResult!
    ahPostComment(threadId: ID!, parentId: ID, body: String!): AhCommentResult!
    ahEditComment(id: ID!, body: String!): AhCommentResult!
    ahDeleteComment(id: ID!): AhCommentResult!
    ahReport(targetType: String!, targetId: ID!, reason: String!, detail: String): AhActionResult!
  }
`;

export const adminSchema = gql`
  ${shared}

  type AhAdminMember {
    id: ID!, customerId: ID!, email: String!, name: String!, displayName: String!, level: String!, status: String!,
    side: String, city: String, joinedAt: DateTime!, suspendedAt: DateTime, suspendedReason: String, conductAccepted: Boolean!
  }
  type AhAdminMemberList { items: [AhAdminMember!]!, totalItems: Int! }

  type AhAdminPollOption { id: ID!, position: Int!, label: String!, refType: String!, refSlug: String, votes: Int! }
  type AhAdminPoll {
    id: ID!, slug: String!, title: String!, description: String, status: String!, opensAt: DateTime!, closesAt: DateTime!,
    minLevel: String!, maxChoices: Int!, resultsVisibility: String!, totalVoters: Int!, options: [AhAdminPollOption!]!, createdAt: DateTime!
  }
  input AhPollOptionInput { label: String!, refType: String, refSlug: String }
  input AhPollInput {
    id: ID, slug: String, title: String!, description: String, opensAt: DateTime!, closesAt: DateTime!, minLevel: String,
    maxChoices: Int, resultsVisibility: String, options: [AhPollOptionInput!]!
  }
  type AhSavePollResult { ok: Boolean!, code: String!, message: String!, poll: AhAdminPoll }

  type AhAdminIdea {
    id: ID!, memberId: ID!, memberName: String!, kind: String!, title: String!, body: String!, status: String!,
    staffNote: String, mediaId: String, createdAt: DateTime!, updatedAt: DateTime!
  }
  type AhAdminIdeaList { items: [AhAdminIdea!]!, totalItems: Int! }

  type AhAdminEvent {
    id: ID!, slug: String!, title: String!, description: String, kind: String!, status: String!, startsAt: DateTime!, endsAt: DateTime!,
    city: String, venueDetails: String, capacity: Int, minLevel: String!, hostMemberId: ID, hostName: String, isChallenge: Boolean!,
    challengeResult: JSON, seatsTaken: Int!, going: Int!, waitlist: Int!, createdAt: DateTime!
  }
  input AhEventInput {
    id: ID, slug: String, title: String!, description: String, kind: String!, startsAt: DateTime!, endsAt: DateTime!, city: String,
    venueDetails: String, capacity: Int, minLevel: String, hostMemberId: ID, isChallenge: Boolean
  }
  type AhSaveEventResult { ok: Boolean!, code: String!, message: String!, event: AhAdminEvent }
  type AhAdminRsvp {
    id: ID!, eventId: ID!, memberId: ID!, memberName: String!, email: String!, status: String!, side: String, guests: Int!,
    queuedAt: DateTime!, createdAt: DateTime!
  }

  type AhAdminFit {
    id: ID!, memberId: ID!, memberName: String!, caption: String, productSlug: String, pairSlug: String, side: String, eventId: ID,
    status: String!, consentToFeature: Boolean!, mediaId: String!, reactionCount: Int!, openReports: Int!, moderationNote: String, createdAt: DateTime!
  }
  type AhAdminFitList { items: [AhAdminFit!]!, totalItems: Int! }
  type AhAdminThread {
    id: ID!, authorId: ID!, authorName: String!, category: String!, city: String, title: String!, body: String!, status: String!,
    pinned: Boolean!, commentCount: Int!, openReports: Int!, lastPostAt: DateTime!, createdAt: DateTime!
  }
  type AhAdminThreadList { items: [AhAdminThread!]!, totalItems: Int! }
  type AhAdminComment {
    id: ID!, threadId: ID!, threadTitle: String!, parentId: ID, authorId: ID!, authorName: String!, body: String!, status: String!,
    openReports: Int!, createdAt: DateTime!
  }
  type AhAdminCommentList { items: [AhAdminComment!]!, totalItems: Int! }
  type AhAdminReport {
    id: ID!, reporterId: ID!, reporterName: String!, targetType: String!, targetId: ID!, reason: String!, detail: String,
    status: String!, resolutionNote: String, preview: String, createdAt: DateTime!, resolvedAt: DateTime
  }
  type AhAdminReportList { items: [AhAdminReport!]!, totalItems: Int! }
  type AhModerationMedia { mediaId: String!, status: String!, width: Int!, height: Int!, bytes: Int!, dataUrl: String! }

  type AhAuditEntry {
    id: ID!, createdAt: DateTime!, actorUserId: ID, actorMemberId: ID, actorName: String, action: String!, targetType: String, targetId: ID, detail: JSON
  }
  type AhAuditPage { items: [AhAuditEntry!]!, totalItems: Int! }

  type AhCount { key: String!, count: Int! }
  type AhCommunitySummary {
    asOf: DateTime!, members: Int!, activeMembers: Int!, suspendedMembers: Int!, pendingInvitations: Int!, openPolls: Int!,
    ideasToReview: Int!, upcomingEvents: Int!, pendingFits: Int!, openReports: Int!, hiddenThreads: Int!, hiddenComments: Int!,
    membersByLevel: [AhCount!]!
  }
  type AhDropNotifyCount { topic: String!, confirmed: Int!, pending: Int!, unsubscribed: Int! }
  type MarketingSummary {
    asOf: DateTime!, newsletterConfirmed: Int!, newsletterPending: Int!, newsletterUnsubscribed: Int!, dropNotify: [AhDropNotifyCount!]!
  }
  type AhDropNotificationResult { ok: Boolean!, code: String!, message: String!, total: Int!, queued: Int!, alreadyQueued: Int! }

  extend type Query {
    ahMembers(search: String, level: String, status: String, take: Int, skip: Int): AhAdminMemberList!
    ahPollResults(status: String, take: Int): [AhAdminPoll!]!
    ahIdeas(status: String, take: Int, skip: Int): AhAdminIdeaList!
    ahAdminEvents(status: String, take: Int): [AhAdminEvent!]!
    ahEventRsvps(eventId: ID!): [AhAdminRsvp!]!
    ahFitQueue(status: String, take: Int, skip: Int): AhAdminFitList!
    ahThreadQueue(status: String, take: Int, skip: Int): AhAdminThreadList!
    ahCommentQueue(status: String, take: Int, skip: Int): AhAdminCommentList!
    ahReports(status: String, take: Int, skip: Int): AhAdminReportList!
    ahModerationMedia(mediaId: String!): AhModerationMedia
    ahAuditLog(action: String, targetType: String, take: Int, skip: Int): AhAuditPage!
    ahCommunitySummary: AhCommunitySummary!
    marketingSummary: MarketingSummary!
  }
  extend type Mutation {
    ahSetMemberLevel(memberId: ID!, level: String!, reason: String!): AhActionResult!
    ahSuspendMember(memberId: ID!, reason: String!): AhActionResult!
    ahRestoreMember(memberId: ID!, reason: String!): AhActionResult!
    ahSavePoll(input: AhPollInput!): AhSavePollResult!
    ahSetPollStatus(id: ID!, status: String!): AhSavePollResult!
    ahReviewIdea(id: ID!, status: String!, staffNote: String): AhActionResult!
    ahSaveEvent(input: AhEventInput!): AhSaveEventResult!
    ahSetEventStatus(id: ID!, status: String!): AhSaveEventResult!
    ahMarkAttendance(rsvpId: ID!, status: String!): AhActionResult!
    ahCloseChallenge(eventId: ID!): AhActionResult!
    ahModerateFit(id: ID!, decision: String!, reason: String): AhActionResult!
    ahModerateThread(id: ID!, action: String!, reason: String): AhActionResult!
    ahModerateComment(id: ID!, action: String!, reason: String): AhActionResult!
    ahResolveReport(id: ID!, resolution: String!, note: String): AhActionResult!
    ahSendDropNotification(dropSlug: String!, dropName: String): AhDropNotificationResult!
  }
`;
