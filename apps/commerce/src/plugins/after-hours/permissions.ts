import { PermissionDefinition } from '@vendure/core';

/** Custom Vendure permissions (assignable to a role like any other). SuperAdmin passes every `@Allow`. */
export const readCommunity = new PermissionDefinition({
  name: 'ReadCommunity',
  description: 'After Hours: read members, polls, ideas, events, moderation queues and the audit log',
});
export const moderateCommunity = new PermissionDefinition({
  name: 'ModerateCommunity',
  description: 'After Hours: approve or remove fits, moderate threads and comments, resolve reports, review ideas, suspend members',
});
export const manageCommunity = new PermissionDefinition({
  name: 'ManageCommunity',
  description: 'After Hours: change member levels, run polls and events, close challenges, send drop notifications',
});

export const communityPermissions = [readCommunity, moderateCommunity, manageCommunity];

/** Reads accept any of the three: a moderator or manager must be able to see what they act on. */
export const READ_ACCESS = [readCommunity.Permission, moderateCommunity.Permission, manageCommunity.Permission];
export const MODERATE_ACCESS = [moderateCommunity.Permission];
export const MANAGE_ACCESS = [manageCommunity.Permission];
