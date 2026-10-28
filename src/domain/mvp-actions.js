import { createFeedback, canSetFeedbackStatus } from './feedback.js';
import { validateDeclaration, createDeclaration, validateChangeRequest, createChangeRequest, applyApprovedChange } from './workflow.js';
import { can, deny, isKnownRole, defaultViewFor, canOpenView, canOperateNotice } from './access.js';
import { ROLES, ROLE_META } from './roles.js';
import { CONTRACTORS } from '../data/mutiara.js';

export function createMvpActions({ store, repo }) {
  const save = () => repo.save(store.get());

  function audit(action, target, detail) {
    const s = store.get();
    store.update(state => {
      state.auditLog.unshift({
        id: 'AU-' + Date.now().toString(36).toUpperCase(), at: Date.now(),
        role: s.role, actor: s.actorId || s.role, action, target, detail
      });
      // Keep recent history without growing the browser's saved state indefinitely.
      state.auditLog = state.auditLog.slice(0, 100);
    });
  }

  function actorName(actorId) {
    const c = CONTRACTORS.find(x => x.id === actorId);
    return c ? c.name : '—';
  }

  // Check permissions here as well as in the UI before changing records.
  return {
    enterAs(role, actorId) {
      if (!isKnownRole(role)) return { ok: false, msg: 'Unknown role.' };
      const contractorId = actorId || CONTRACTORS[0].id;
      if (role === ROLES.CONTRACTOR && !CONTRACTORS.some(c => c.id === contractorId)) {
        return { ok: false, msg: 'Unknown contractor organisation.' };
      }
      store.set({ role, actorId: role === ROLES.CONTRACTOR ? contractorId : '', entered: true });
      audit('Switch Role', role, 'Entered as ' + (role === ROLES.CONTRACTOR ? actorName(store.get().actorId) : (ROLE_META[role] || {}).label || role));
      save();
      this.navigate(defaultViewFor(role));
      return { ok: true };
    },
    navigate(view) {
      const s = store.get();
      const target = canOpenView(s.role, view) ? view : (s.view === 'entry' ? 'entry' : defaultViewFor(s.role));
      store.set({ view: target });
      if (location.hash !== '#' + target) location.hash = target;
    },

    selectNotice(id) {
      store.set({ selectedNoticeId: id });
    },

    submitFeedback(input) {
      if (!can(store.get().role, 'feedback:create')) return { ok: false, errors: [deny('feedback:create').msg] };
      const result = createFeedback(input);
      if (!result.ok) return result;
      store.update(s => s.feedbacks.unshift(result.item));
      audit('Submit Feedback', result.item.id, result.item.type + ' · ' + result.item.location);
      return save() ? result : { ok: false, errors: ['Your browser could not save the local feedback record.'] };
    },
    toggleSubscribe(noticeId) {
      if (!can(store.get().role, 'subscribe:manage')) return { ok: false, msg: deny('subscribe:manage').msg };
      const on = store.get().subscriptions.includes(noticeId);
      store.update(s => {
        s.subscriptions = on ? s.subscriptions.filter(x => x !== noticeId) : [...s.subscriptions, noticeId];
      });
      audit(on ? 'Unsubscribe Corridor' : 'Subscribe Corridor', noticeId, '');
      save();
      return { ok: true, subscribed: !on };
    },

    declareWork(input) {
      const s = store.get();
      if (!can(s.role, 'notice:declare')) return { ok: false, errors: [deny('notice:declare').msg] };
      const errors = validateDeclaration(input);
      if (errors.length) return { ok: false, errors };
      const notice = createDeclaration(input, s.actorId);
      store.update(state => { state.notices.unshift(notice); });
      audit('Declare Construction Work', notice.id, notice.title + ' (' + notice.area + ')');
      return save()
        ? { ok: true, item: notice, msg: 'Submitted for authority review (' + notice.id + '). Community users cannot see it until approved.' }
        : { ok: false, errors: ['Could not save the local submission.'] };
    },
    submitForReview(noticeId) {
      const s = store.get();
      const notice = s.notices.find(n => n.id === noticeId);
      if (!can(s.role, 'notice:declare') || !canOperateNotice(s.role, notice, s.actorId)) return { ok: false, msg: deny('notice:declare').msg };
      if (notice.status !== 'Draft') return { ok: false, msg: 'Only draft records can be submitted for review.' };
      store.update(state => { state.notices.find(n => n.id === noticeId).status = 'Pending'; });
      audit('Submit Draft for Review', noticeId, notice.title);
      save();
      return { ok: true, msg: 'Draft ' + noticeId + ' submitted for authority review.' };
    },
    submitChangeRequest(noticeId, input) {
      const s = store.get();
      const notice = s.notices.find(n => n.id === noticeId);
      if (!can(s.role, 'change:request')) return { ok: false, errors: [deny('change:request').msg] };
      if (!canOperateNotice(s.role, notice, s.actorId)) return { ok: false, errors: ['You can only raise change requests for your own organisation’s works.'] };
      const check = validateChangeRequest(notice, input);
      if (!check.ok) return { ok: false, errors: check.errors };
      const change = createChangeRequest(notice, input, s.actorId, check.timing);
      store.update(state => { state.changeRequests.unshift(change); });
      audit('Submit ' + change.kindLabel, noticeId, change.previousEnd + ' → ' + change.newEnd + ' · ' + check.timing);
      return save()
        ? { ok: true, item: change, timing: check.timing, msg: check.timingLabel }
        : { ok: false, errors: ['Could not save the local change request.'] };
    },

    reviewDeclaration(noticeId, approve, note) {
      const s = store.get();
      if (!can(s.role, 'notice:review')) return { ok: false, msg: deny('notice:review').msg };
      if (!approve && (!note || note.trim().length < 5)) return { ok: false, msg: 'A rejection reason of at least 5 characters is required.' };
      const notice = s.notices.find(n => n.id === noticeId);
      if (!notice) return { ok: false, msg: 'Work record not found.' };
      if (notice.status !== 'Pending') return { ok: false, msg: 'Only pending submissions can be reviewed.' };
      const next = approve ? 'Published' : 'Rejected';
      store.update(state => {
        const target = state.notices.find(n => n.id === noticeId);
        target.status = next;
        target.decisionNote = approve ? (note || '').trim() : note.trim();
      });
      audit(approve ? 'Approve Declaration' : 'Reject Declaration', noticeId, approve ? 'Published to community users' : 'Reason: ' + note.trim());
      save();
      return { ok: true, msg: approve ? 'Submission ' + noticeId + ' approved and published to community users.' : 'Submission ' + noticeId + ' rejected with a recorded reason.' };
    },
    reviewChangeRequest(changeId, approve, note) {
      const s = store.get();
      if (!can(s.role, 'change:review')) return { ok: false, msg: deny('change:review').msg };
      if (!approve && (!note || note.trim().length < 5)) return { ok: false, msg: 'A rejection reason of at least 5 characters is required.' };
      const change = s.changeRequests.find(c => c.id === changeId);
      if (!change) return { ok: false, msg: 'Change request not found.' };
      if (change.status !== 'Pending') return { ok: false, msg: 'Only pending change requests can be reviewed.' };
      store.update(state => {
        const target = state.changeRequests.find(c => c.id === changeId);
        target.status = approve ? 'Approved' : 'Rejected';
        target.decisionNote = approve ? (note || '').trim() : note.trim();
        target.decidedAt = Date.now();
        // Rejected requests keep the original work schedule unchanged.
        if (approve) Object.assign(state.notices.find(n => n.id === target.noticeId), applyApprovedChange(target));
      });
      audit(
        approve ? 'Approve ' + change.kindLabel : 'Reject ' + change.kindLabel,
        change.noticeId,
        approve ? change.previousEnd + ' → ' + change.newEnd : 'Reason: ' + note.trim()
      );
      save();
      return { ok: true, msg: approve ? 'Change request approved and work record updated.' : 'Change request rejected with a recorded reason.' };
    },
    updateFeedbackStatus(id, status, replyText) {
      const s = store.get();
      if (!can(s.role, 'feedback:handle')) return { ok: false, msg: deny('feedback:handle').msg };
      if (!canSetFeedbackStatus(status)) return { ok: false, msg: 'Invalid feedback status.' };
      const item = s.feedbacks.find(f => f.id === id);
      if (!item) return { ok: false, msg: 'Feedback record not found.' };
      const cleanReply = typeof replyText === 'string' ? replyText.trim() : item.reply || '';
      store.update(state => {
        const target = state.feedbacks.find(f => f.id === id);
        target.status = status;
        if (typeof replyText === 'string') {
          target.reply = cleanReply;
          target.repliedAt = cleanReply ? Date.now() : target.repliedAt;
        }
      });
      audit('Handle Community Feedback', id, 'Status → ' + status + (cleanReply ? ' · Reply updated' : ''));
      return save()
        ? { ok: true, msg: 'Feedback ' + id + ' updated to "' + status + '"' + (cleanReply ? ' with official response.' : '.') }
        : { ok: false, msg: 'Could not save local status.' };
    },
    resetDemoData() {
      if (!can(store.get().role, 'data:reset')) return { ok: false, msg: deny('data:reset').msg };
      const fresh = repo.clearAll();
      store.replace({ ...fresh, view: 'entry', selectedNoticeId: null });
      return { ok: true, msg: 'All local demonstration data was reset.' };
    }
  };
}
