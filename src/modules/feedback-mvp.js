import { FEEDBACK_TYPES, FEEDBACK_STATUSES, AREA_PRESETS } from '../data/mutiara.js';
import { bindClick, bindSearch, bindSubmit, preserveFormValues } from '../ui/dom.js';
import { html, heading, panel, field, input, options, status, empty, dateTime, createMessage } from '../ui/view.js';
import { can } from '../domain/access.js';
import { ROLES } from '../domain/roles.js';

export function createFeedbackMvp(ctx) {
  const host = ctx.slots.feedback, message = createMessage(ctx.store);
  let statusFilter = 'ALL', searchQuery = '', accountScope='';
  return {
    mount() {
      bindSubmit(host, '[data-feedback-form]', async () => {
        const r = await ctx.actions.submitFeedback({ type: host.querySelector('#feedbackType').value,
          location: host.querySelector('#feedbackLocation').value, message: host.querySelector('#feedbackMessage').value });
        if(r.ok) host.querySelector('[data-feedback-form]')?.reset();
        message.say(r.ok, r.ok ? `Feedback saved to the database. Tracking reference: ${r.item.id}.` : r.errors.join(' '));
      });
      bindClick(host, '[data-preset-loc]', async (event, el) => { host.querySelector('#feedbackLocation').value = el.dataset.presetLoc; });
      bindClick(host, '[data-update-fb]', async (event, el) => {
        const id = el.dataset.updateFb;
        const r = await ctx.actions.updateFeedbackStatus(id, host.querySelector(`[data-fb-status="${id}"]`).value, host.querySelector(`[data-fb-reply="${id}"]`).value);
        message.say(r.ok, r.msg);
      });
      bindSearch(host, '#fbSearch', value => { searchQuery = value; ctx.store.set({}); });
      host.addEventListener('change', ({ target }) => {
        if (target.id !== 'fbFilterStatus') return;
        statusFilter = target.value;
        ctx.store.set({});
      });
    },
    render() {
      const s = ctx.store.get();
      const nextScope=[s.entered,s.username,s.role].join('|');
      const restore=nextScope===accountScope ? preserveFormValues(host) : ()=>{};
      if(nextScope!==accountScope) {statusFilter='ALL';searchQuery='';}
      accountScope=nextScope;
      const isGov = s.role === ROLES.GOV, canHandle = can(s.role, 'feedback:handle');
      const records = s.feedbacks.filter(f => (statusFilter === 'ALL' || f.status === statusFilter)
        && (!searchQuery || [f.id, f.type, f.location, f.message, f.reply, f.status].join(' ').toLowerCase().includes(searchQuery.toLowerCase())));
      const form = can(s.role, 'feedback:create') && s.entered !== false ? html`<form class="card form-card" data-feedback-form><h2>Submit Community Feedback or Inquiry</h2>
        <div class="field-row">${field('Feedback Category', html`<select id="feedbackType">${options([['', 'Select a category'], ...FEEDBACK_TYPES], '')}</select>`)}
        ${field('Affected Corridor / Location', input('feedbackLocation', 'text', '', 'e.g., Jelutong corridor near bus stop', 100))}</div>
        <div class="preset-chips"><span class="muted">Quick select corridor:</span> ${AREA_PRESETS.slice(0, 5).map(p => html`<button type="button" class="ghost small-btn" data-preset-loc="${p.area}">${p.area.replace(' (demo area)', '')}</button>`)}</div>
        <label>Observation or Suggestion (at least 10 characters)<textarea id="feedbackMessage" maxlength="1000" rows="4" placeholder="Describe the road closure issue, pedestrian barrier concern, or noise schedule question..."></textarea></label>
        <button type="submit" class="primary">Submit Feedback Ticket</button></form>`
        : (!s.entered && s.role===ROLES.RESIDENT ? html`<p>Sign in as a Community User to submit feedback.</p>` : '');
      const filters = html`<div class="filter-grid two-col feedback-filters">
        <label>Filter by Workflow Status<select id="fbFilterStatus">${options([['ALL', `All Statuses (${s.feedbacks.length})`], ...FEEDBACK_STATUSES], statusFilter)}</select></label>
        ${field('Keyword Search', input('fbSearch', 'search', searchQuery, 'Search ID, category, location, or feedback...'))}</div>`;
      const rows = records.map(f => html`<article class="work-row"><div>
        <div class="fb-head"><strong>${f.id} · ${f.type}</strong>${status(f.status)}</div><p><strong>Location:</strong> ${f.location}</p><p>${f.message}</p>
        ${f.reply ? html`<div class="official-reply"><strong>Official Response:</strong> ${f.reply}${f.repliedAt ? html` <small>(${dateTime(f.repliedAt)})</small>` : ''}</div>` : html`<p class="muted"><em>Awaiting official response from the project / authority team.</em></p>`}
        <small>Submitted: ${dateTime(f.createdAt)}</small></div>
        ${canHandle ? html`<div class="review-actions"><label>Workflow Status<select data-fb-status="${f.id}">${options(FEEDBACK_STATUSES, f.status)}</select></label>
          <label>Official Response<textarea data-fb-reply="${f.id}" rows="2" maxlength="400" placeholder="Enter official mitigation or response for community users...">${f.reply || ''}</textarea></label>
          <div><button class="primary" data-update-fb="${f.id}">Save Status &amp; Reply</button></div></div>` : ''}</article>`);
      const recordsPanel = panel(isGov ? `Authority Feedback Queue (${records.length} of ${s.feedbacks.length})` : `My Feedback Records (${records.length})`, html`${filters}${records.length ? rows : empty('No feedback tickets match the selected filters.')}`);
      host.innerHTML = html`${heading(isGov ? 'Public Feedback Handling' : 'Community Feedback & Tracking', isGov
        ? 'Review feedback, update its status and save an official response.'
        : 'Report traffic, access or noise concerns and track official responses.')}
        <p class="demo-note" role="note">Signed-in community users see their own submitted feedback. Authorities can review the full queue. Records are saved to the server database.</p>
        ${message.render()}${isGov ? recordsPanel : html`<div class="feedback-layout">${form}${recordsPanel}</div>`}`;
      restore();
    }
  };
}
