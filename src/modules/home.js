import { bindClick } from '../ui/dom.js';
import { html, status } from '../ui/view.js';
import { visibleNotices } from '../domain/access.js';
const COPY = {
  RESIDENT: ['Construction updates for your daily route.', 'Browse approved notices, check traffic advisories and send feedback about access, noise or safety.'],
  CONTRACTOR: ['Manage your organisation’s construction works.', 'Submit work declarations, attach PDF file details and request schedule changes.'],
  GOV: ['Review works and community feedback.', 'Review work declarations, decide schedule changes and respond to feedback.']
};
const SHORTCUTS = {
  RESIDENT: [['notices', 'Browse Notices'], ['traffic', 'Interactive Map'], ['feedback', 'Submit Feedback']],
  CONTRACTOR: [['workbench', 'Open Contractor Workbench'], ['notices', 'View Corridor Notices'], ['traffic', 'View Impact Map']],
  GOV: [['approvals', 'Open Authority Approvals'], ['feedback', 'Manage Public Feedback'], ['notices', 'All Notices']]
};
export function createHome(ctx) {
  const host = ctx.slots.home;
  return {
    mount() { bindClick(host, '[data-go]', (event, el) => { event.preventDefault(); ctx.actions.navigate(el.dataset.go); }); },
    render() {
      const s = ctx.store.get(), copy = COPY[s.role] || COPY.RESIDENT;
      const notices = visibleNotices(s.role, s.notices, s.actorId), latest = notices[0];
      host.innerHTML = html`<div class="hero"><h1>${copy[0]}</h1><p>${copy[1]}</p>
        <div class="actions">${(SHORTCUTS[s.role] || SHORTCUTS.RESIDENT).map(([view, label], index) => html`<a class="button${index === 0 ? ' primary' : ''}" href="#${view}" data-go="${view}">${label}</a>`)}</div></div>
        <p class="muted">${notices.length} notices available · ${notices.filter(n => n.status === 'Published').length} published</p>
        ${latest ? html`<section class="home-overview"><h2>Work overview</h2><p><strong>${latest.title}</strong> · ${status(latest.status)}</p><p>${latest.area} · ${latest.startDate} to ${latest.endDate}</p><p>${latest.impact}</p></section>` : ''}`;
    }
  };
}
