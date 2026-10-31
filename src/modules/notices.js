import { bindClick, bindSearch } from '../ui/dom.js';
import { html, heading, status, empty, options, ownerName } from '../ui/view.js';
import { visibleNotices, canOperateNotice } from '../domain/access.js';
import { filterNotices } from '../domain/notices.js';
import { ROLES } from '../domain/roles.js';

const STATUS_NOTE = {
  Draft: 'Draft · Not yet submitted for review; hidden from community users',
  Pending: 'Pending Review · Awaiting government approval before public release',
  Published: 'Published · Visible to all community stakeholders',
  Rejected: 'Rejected · Returned to contractor; hidden from community users',
  Completed: 'Completed · Corridor works concluded'
};
export function createNotices(ctx) {
  const host = ctx.slots.notices;
  const filters = { query: '', status: 'ALL', subscribedOnly: false, affectedOn: '' };
  return {
    mount() {
      bindClick(host, '[data-notice]', (event, el) => {
        ctx.actions.selectNotice(el.dataset.notice);
        // Move keyboard focus with the viewport so the selected details can be read immediately.
        const detail = host.querySelector('.detail'); detail?.focus(); detail?.scrollIntoView({ block: 'start' });
      });
      bindClick(host, '[data-subscribe]', (event, el) => ctx.actions.toggleSubscribe(el.dataset.subscribe));
      bindClick(host, '[data-results]', () => { host.querySelector('#noticeSearch').focus(); host.querySelector('.filter-bar').scrollIntoView({ block: 'start' }); });
      bindClick(host, '[data-reset-filter]', () => {
        Object.assign(filters, { query: '', status: 'ALL', subscribedOnly: false, affectedOn: '' });
        ctx.store.set({});
      });
      bindClick(host, '[data-jump]', (event, el) => {
        ctx.actions.navigate('traffic');
        ctx.actions.selectNotice(el.dataset.id);
      });
      bindSearch(host, '#noticeSearch', value => { filters.query = value; ctx.store.set({}); });
      host.addEventListener('change', ({ target }) => {
        const key = { noticeStatusFilter: 'status', noticeSubOnly: 'subscribedOnly', noticeDateFilter: 'affectedOn' }[target.id];
        if (!key) return;
        filters[key] = target.type === 'checkbox' ? target.checked : target.value;
        ctx.store.set({});
      });
    },
    render() {
      const s = ctx.store.get(), base = visibleNotices(s.role, s.notices, s.actorId);
      const statuses = [...new Set(base.map(n => n.status))];
      if (!statuses.includes(filters.status)) filters.status = 'ALL';
      const list = filterNotices(base, s.subscriptions, filters), selected = list.find(n => n.id === s.selectedNoticeId);
      const showOwner = s.role !== ROLES.RESIDENT, canFollow = s.role !== ROLES.GOV;
      const cards = list.map(n => html`<article class="notice${n.id === selected?.id ? ' is-selected' : ''}">
        <div class="notice-main"><h2>${n.title}</h2>
        <p><strong>Area:</strong> ${n.area} · <strong>Schedule:</strong> ${n.startDate} to ${n.endDate}</p>
        ${showOwner ? html`<p class="muted">Contractor: ${ownerName(n.ownerId)}</p>${n.pdfReport?.name ? html`<p class="muted">${n.pdfReport.name}</p>` : ''}<p class="status-note">${STATUS_NOTE[n.status] || n.status}</p>` : ''}</div>
        <div class="notice-side"><p class="notice-meta">${status(n.status)} <span>${n.id}</span></p><div class="notice-actions"><button class="primary" data-notice="${n.id}">View Details</button>
        ${canFollow ? html`<button class="ghost" data-subscribe="${n.id}">${s.subscriptions.includes(n.id) ? 'Following ✓' : 'Follow Corridor'}</button>` : ''}</div></div></article>`);
      const details = selected ? html`<article class="card detail" tabindex="-1">
        <div class="detail-head"><h2>${selected.title}</h2>${status(selected.status)}</div><dl>
        ${[['Reference ID', selected.id], ['Corridor Area', selected.area], ['Schedule Window', `${selected.startDate} to ${selected.endDate}`], ['Traffic Impact', selected.impact], ['Travel Advisory', selected.advice],
          ...(showOwner ? [['Contractor', ownerName(selected.ownerId)]] : []),
          ...(selected.pdfReport?.name ? [['PDF Report', `${selected.pdfReport.name} (${selected.pdfReport.sizeKb || 320} KB)`]] : []),
          ...(selected.decisionNote ? [['Authority Note', selected.decisionNote]] : [])].map(([label, value]) => html`<dt>${label}</dt><dd>${value}</dd>`)}</dl>
        <div class="notice-actions"><button data-jump="traffic" data-id="${selected.id}">View on traffic map</button><button class="ghost" data-results>Back to results</button></div>
        ${s.role === ROLES.CONTRACTOR && canOperateNotice(s.role, selected, s.actorId) ? html`<p class="muted">To file an extension or report early completion for this record, open the Contractor Workbench.</p>` : ''}</article>` : '';
      host.innerHTML = html`${heading('Construction Notices', s.role === ROLES.RESIDENT
        ? 'Community User: browse approved or completed works by corridor, status or affected date.'
        : 'Inspect the work records visible to your role. Search by corridor or keyword, and filter by status or affected date.')}
        <div class="card filter-bar"><div class="filter-grid">
        <label>Keyword Search<input id="noticeSearch" type="search" placeholder="Search title, ID, corridor, or impact..." value="${filters.query}"></label>
        <label>Notice Status<select id="noticeStatusFilter">${options([['ALL', 'All Visible Statuses'], ...statuses], filters.status)}</select></label>
        <label>Affected on Date<input id="noticeDateFilter" type="date" aria-describedby="noticeDateHelp" value="${filters.affectedOn}"></label></div>
        <p id="noticeDateHelp" class="muted">Shows works affecting the selected day, including start and end dates. Completed works use the actual end date if recorded. Blank means all dates.</p>
        <div class="filter-meta"><span>Showing <strong>${list.length}</strong> of ${base.length} visible notice(s)</span>
        ${canFollow ? html`<label class="inline-check"><input id="noticeSubOnly" type="checkbox"${filters.subscribedOnly ? ' checked' : ''}> Following only (${s.subscriptions.length})</label>` : ''}
        ${filters.query || filters.status !== 'ALL' || filters.subscribedOnly || filters.affectedOn ? html`<button class="ghost small-btn" data-reset-filter="true">Reset Filters</button>` : ''}</div></div>
        <div class="notice-grid">${list.length ? cards : empty('No construction notices match your current search or filter criteria.')}</div>${details}`;
    }
  };
}
