import { clone } from '../core/utils.js';
import { isKnownRole } from '../domain/access.js';
import { ROLES } from '../domain/roles.js';
import { feedbackSeed } from './mutiara.js';

const STORAGE_KEY = 'mutiara-connect.roles.v1';

const emptyState = (notices, feedbacks = feedbackSeed) => ({
  notices: clone(notices), feedbacks: clone(feedbacks), changeRequests: [],
  auditLog: [], subscriptions: [], role: ROLES.RESIDENT, actorId: '', entered: false
});

export class MvpRepository {
  constructor(notices, feedbacks = feedbackSeed) {
    this.notices = notices;
    this.feedbacks = feedbacks;
  }

  load() {
    const base = emptyState(this.notices, this.feedbacks);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const saved = JSON.parse(raw);
      // Restore supported fields; missing or invalid fields use demo defaults.
      return {
        notices: Array.isArray(saved.notices) && saved.notices.length ? saved.notices : base.notices,
        feedbacks: Array.isArray(saved.feedbacks) && saved.feedbacks.length ? saved.feedbacks : base.feedbacks,
        changeRequests: Array.isArray(saved.changeRequests) ? saved.changeRequests : [],
        auditLog: Array.isArray(saved.auditLog) ? saved.auditLog : [],
        subscriptions: Array.isArray(saved.subscriptions) ? saved.subscriptions : [],
        role: isKnownRole(saved.role) ? saved.role : ROLES.RESIDENT,
        actorId: typeof saved.actorId === 'string' ? saved.actorId : '',
        entered: saved.entered === true
      };
    } catch (error) {
      console.warn('Could not read local demo data, starting fresh.', error);
      return base;
    }
  }

  save(state) {
    // Persist browser-local records only; view and selection are temporary UI state.
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        notices: state.notices, feedbacks: state.feedbacks, changeRequests: state.changeRequests,
        auditLog: state.auditLog, subscriptions: state.subscriptions,
        role: state.role, actorId: state.actorId, entered: state.entered === true
      }));
      return true;
    } catch (error) {
      console.warn('Could not save local demo data.', error);
      return false;
    }
  }

  clearAll() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.warn('Could not clear local demo data.', error);
    }
    return emptyState(this.notices, this.feedbacks);
  }
}
