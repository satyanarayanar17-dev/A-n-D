import { defineDashboardExtension } from '@vendure/dashboard';
import { CalendarDaysIcon, LightbulbIcon, ShieldAlertIcon, UsersIcon, VoteIcon } from 'lucide-react';
import { EventsPage } from './community-events';
import { IdeasPage } from './community-ideas';
import { MembersPage } from './community-members';
import { ModerationPage } from './community-moderation';
import { PollsPage } from './community-polls';

// Navigation `isVisible` is presentation only. Every Admin API call behind these pages is authorised by @Allow
// permissions on the server (ReadCommunity, ModerateCommunity, ManageCommunity), and the pages check the same
// permissions to decide what to offer.
const community = (permissions: string[]) => (context: { isSuperAdmin: boolean; hasPermissions: (permissions: string[]) => boolean }) => context.isSuperAdmin || context.hasPermissions(permissions);
const anyCommunityPermission = ['ReadCommunity', 'ModerateCommunity', 'ManageCommunity'];

defineDashboardExtension({
  navSections: [{ id: 'angels-demons-community', title: 'After Hours', icon: UsersIcon, order: 2 }],
  routes: [
    { path: '/community', component: () => <MembersPage />, navMenuItem: { sectionId: 'angels-demons-community', title: 'Members and levels', icon: UsersIcon, isVisible: community(anyCommunityPermission) } },
    { path: '/community/polls', component: () => <PollsPage />, navMenuItem: { sectionId: 'angels-demons-community', title: 'Polls and results', icon: VoteIcon, isVisible: community(anyCommunityPermission) } },
    { path: '/community/ideas', component: () => <IdeasPage />, navMenuItem: { sectionId: 'angels-demons-community', title: 'Idea review', icon: LightbulbIcon, isVisible: community(anyCommunityPermission) } },
    { path: '/community/events', component: () => <EventsPage />, navMenuItem: { sectionId: 'angels-demons-community', title: 'Events and RSVPs', icon: CalendarDaysIcon, isVisible: community(anyCommunityPermission) } },
    { path: '/community/moderation', component: () => <ModerationPage />, navMenuItem: { sectionId: 'angels-demons-community', title: 'Photos, threads and reports', icon: ShieldAlertIcon, isVisible: community(anyCommunityPermission) } },
  ],
});
