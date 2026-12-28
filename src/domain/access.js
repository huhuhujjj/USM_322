// Shared role rules: server/server.mjs applies these to authenticated accounts; the UI mirrors them.

import { ROLES, CAPABILITIES, VIEWS_BY_ROLE, DEFAULT_VIEW_BY_ROLE } from './roles.js';

const PUBLIC_STATUSES = ['Published', 'Completed'];

export const isKnownRole = role => Object.prototype.hasOwnProperty.call(CAPABILITIES, role);

export const can = (role, capability) => (CAPABILITIES[role] || []).includes(capability);

export const deny = capability => ({ ok: false, msg: 'Access denied: current role does not have "' + capability + '" permission.' });

export const viewsFor = role => VIEWS_BY_ROLE[role] || VIEWS_BY_ROLE[ROLES.RESIDENT];

export const defaultViewFor = role => DEFAULT_VIEW_BY_ROLE[role] || 'home';

export const canOpenView = (role, view) => view === 'entry' || view === 'public' || viewsFor(role).includes(view);

// Community users see Published/Completed; Contractors also see their organisation's records; Authority sees all.
export function visibleNotices(role, notices, actorId) {
  if (role === ROLES.GOV) return notices;
  if (role === ROLES.CONTRACTOR) return notices.filter(n => n.ownerId === actorId || PUBLIC_STATUSES.includes(n.status));
  return notices.filter(n => PUBLIC_STATUSES.includes(n.status));
}

export function canOperateNotice(role, notice, actorId) {
  if (!notice) return false;
  if (role === ROLES.GOV) return true;
  return role === ROLES.CONTRACTOR && notice.ownerId === actorId;
}
