// Keep the RESIDENT storage key for compatibility; its public label is Community User.
export const ROLES = { RESIDENT: 'RESIDENT', CONTRACTOR: 'CONTRACTOR', GOV: 'GOV' };

export const ROLE_META = {
  RESIDENT: {
    label: 'Community User', en: 'Community User',
    isDefault: true,
    scope: 'For residents, businesses, commuters and pedestrians. View approved public notices, follow work updates and submit community feedback.'
  },
  CONTRACTOR: {
    label: 'LRT Project Contractor', en: 'Contractor',
    scope: 'Manage only construction records under your assigned contractor organisation; submissions require authority approval.'
  },
  GOV: {
    label: 'Government Authority', en: 'Authority',
    scope: 'Full visibility across all statuses (including drafts and rejections); every review action is recorded in the audit log.'
  }
};

export const CAPABILITIES = {
  RESIDENT: ['feedback:create', 'subscribe:manage'],
  CONTRACTOR: ['subscribe:manage', 'notice:declare', 'change:request'],
  GOV: ['notice:review', 'change:review', 'feedback:handle', 'data:reset']
};

export const VIEWS_BY_ROLE = {
  RESIDENT: ['home', 'notices', 'traffic', 'feedback'],
  CONTRACTOR: ['home', 'notices', 'traffic', 'workbench'],
  GOV: ['home', 'notices', 'traffic', 'feedback', 'approvals']
};

export const DEFAULT_VIEW_BY_ROLE = {
  RESIDENT: 'home',
  CONTRACTOR: 'workbench',
  GOV: 'approvals'
};
