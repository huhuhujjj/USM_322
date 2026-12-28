// Keep the RESIDENT storage key for compatibility; its public label is Community User.
export const ROLES = { RESIDENT: 'RESIDENT', CONTRACTOR: 'CONTRACTOR', GOV: 'GOV', ADMIN:'ADMIN' };

export const ROLE_META = {
  ADMIN: {label:'System Administrator',en:'Administrator',scope:'Review identity applications and assign approved project access.'},
  RESIDENT: {
    label: 'Community User', en: 'Community User',
    isDefault: true,
    scope: 'For residents, businesses, commuters and pedestrians. View approved public notices, follow work updates and submit community feedback. Register for project events and access your QR e-pass.'
  },
  CONTRACTOR: {
    label: 'LRT Project Contractor', en: 'Contractor',
    scope: 'Manage only construction records under your assigned contractor organisation; submissions require authority approval. Appointed event leads manage activities, teams and logistics.'
  },
  GOV: {
    label: 'Government Authority', en: 'Authority',
    scope: 'Full visibility across all statuses (including drafts and rejections); every review action is recorded in the audit log. Review event publication and export activity analytics.'
  }
};

export const CAPABILITIES = {
  ADMIN: ['identity:review'],
  RESIDENT: ['feedback:create', 'subscribe:manage'],
  CONTRACTOR: ['subscribe:manage', 'notice:declare', 'change:request'],
  GOV: ['notice:review', 'change:review', 'feedback:handle', 'data:reset']
};

export const VIEWS_BY_ROLE = {
  RESIDENT: ['events','eventstaff','home', 'notices', 'traffic', 'feedback', 'identity', 'account'],
  CONTRACTOR: ['eventmanage','eventstaff','events','home', 'notices', 'traffic', 'workbench', 'identity', 'account'],
  GOV: ['eventmanage','events','home', 'notices', 'traffic', 'feedback', 'approvals', 'identity', 'account'],
  ADMIN: ['identities','account']
};

export const DEFAULT_VIEW_BY_ROLE = {
  ADMIN:'identities',
  RESIDENT: 'events',
  CONTRACTOR: 'eventmanage',
  GOV: 'eventmanage'
};
