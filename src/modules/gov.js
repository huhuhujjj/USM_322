import { bindClick, preserveFormValues } from '../ui/dom.js';
import { html, heading, panel, status, empty, pdfBadge, dateTime, ownerName, roleLabel, createMessage } from '../ui/view.js';

export function createGov(ctx) {
  const host = ctx.slots.approvals, message = createMessage(ctx.store);
  let confirmingReset = false, previewingReportId = null, accountScope='';
  // The reset confirmation must stay expanded when an action triggers a fresh render.
  const disclosure = (title, body, open = false) => html`<details class="card"${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
  const reviewControls = (id, change = false) => html`<div class="review-actions"><label>Review Note (Required when rejecting, min 5 chars)<textarea data-note="${change ? 'c' : ''}${id}" rows="2" maxlength="300" placeholder="Enter approval note or mandatory rejection reason..."></textarea></label>
    <div>${change ? html`<button class="primary" data-capprove="${id}">Approve Change</button><button class="danger" data-creject="${id}">Reject</button>` : html`<button class="primary" data-approve="${id}">Approve &amp; Publish</button><button class="danger" data-reject="${id}">Reject</button>`}</div></div>`;
  const auditDetail = entry => entry.action === 'Switch Role' && entry.detail === 'Entered as ' + entry.target ? 'Entered as ' + roleLabel(entry.target) : entry.detail;
  return {
    mount() {
      bindClick(host, '[data-print-report]', () => window.print());
      for (const [key, method, approve, prefix] of [['approve', 'reviewDeclaration', true, ''], ['reject', 'reviewDeclaration', false, ''], ['capprove', 'reviewChangeRequest', true, 'c'], ['creject', 'reviewChangeRequest', false, 'c']]) {
        bindClick(host, `[data-${key}]`, async (event, el) => {
          const id = el.dataset[key], note = host.querySelector(`[data-note="${prefix}${id}"]`)?.value.trim() || '';
          const r = await ctx.actions[method](id, approve, note);
          message.say(r.ok, r.msg);
        });
      }
      bindClick(host, '[data-preview-pdf]', async (event, el) => {
        previewingReportId = previewingReportId === el.dataset.previewPdf ? null : el.dataset.previewPdf;
        ctx.store.set({});
      });
      for (const [action, value] of [['ask', true], ['cancel', false]]) bindClick(host, `[data-${action}-reset]`, async () => { confirmingReset = value; ctx.store.set({}); });
      bindClick(host, '[data-confirm-reset]', async () => {
        confirmingReset = false;
        const r = {ok:false,msg:'Shared server records cannot be reset from this screen.'};
        message.say(r.ok, r.msg);
      });
    },
    render() {
      const s = ctx.store.get();
      const nextScope=[s.entered,s.username,s.role].join('|');
      const restore=nextScope===accountScope ? preserveFormValues(host) : ()=>{};
      accountScope=nextScope;
      const pendingWorks = s.notices.filter(n => n.status === 'Pending');
      const pendingChanges = s.changeRequests.filter(c => c.status === 'Pending'), decided = s.changeRequests.filter(c => c.status !== 'Pending').slice(0, 8);
      const workRows = pendingWorks.map(n => html`<article class="work-row"><div><strong>${n.title}</strong><p>${n.area} · ${n.startDate} → ${n.endDate}</p>
        <small>${n.id} · Contractor: ${ownerName(n.ownerId)}</small><p class="muted"><strong>Impact:</strong> ${n.impact}</p>
        ${n.pdfReport?.name ? html`<div class="pdf-badge-row">${pdfBadge(n.pdfReport, 'Attached PDF Report')}<button type="button" class="ghost small-btn" data-preview-pdf="${n.id}">${previewingReportId === n.id ? 'Hide Report Summary' : 'View Report Summary'}</button></div>
          ${previewingReportId === n.id ? html`<div class="pdf-preview-card"><strong>Submitted work summary: ${n.pdfReport.name}</strong><p>Submitted by: ${ownerName(n.ownerId)} · Reference: ${n.id}</p><p>Work period: ${n.startDate} to ${n.endDate}</p><p>${n.impact}</p><p>${n.pdfReport.id ? 'The uploaded PDF is available from the attachment link.' : 'This sample contains metadata only; no PDF was uploaded.'}</p></div>` : ''}` : ''}</div>${reviewControls(n.id)}</article>`);
      const changeRows = pendingChanges.map(c => html`<article class="work-row"><div><strong>${c.kindLabel} · ${c.noticeTitle}</strong><p>Planned End: ${c.previousEnd} → <b>${c.newEnd}</b></p>
        ${pdfBadge(c.pdfReport, 'Supporting PDF')}<small>${c.id} · ${ownerName(c.requestedBy)}${c.timing === 'OVERDUE' ? html` · <span class="warn">Overdue Filing — Flagged for Compliance Review</span>` : ' · On-Time / Advance Filing'}</small><p class="muted">${c.reason}</p></div>${reviewControls(c.id, true)}</article>`);
      const decidedRows = decided.map(c => html`<div class="record"><strong>${c.kindLabel} · ${c.noticeTitle}</strong>${status(c.status)}<p>${c.previousEnd} → ${c.newEnd}</p>
        <small>${dateTime(c.decidedAt || c.createdAt)}${c.decisionNote ? ` · Note: ${c.decisionNote}` : ''}</small></div>`);
      const auditRows = s.auditLog.slice(0, 25).map(a => html`<div class="record"><strong>${a.action}</strong>${status(roleLabel(a.role))}
        <p>${a.action === 'Switch Role' ? roleLabel(a.target) : a.target}${a.detail ? ` · ${auditDetail(a)}` : ''}</p><small>${dateTime(a.at)} · Actor: ${roleLabel(a.actor)}</small></div>`);
      const resetControls = confirmingReset ? html`<div class="inline-confirm"><span>Are you sure you want to wipe all local changes and restore seed data?</span><button class="danger" data-confirm-reset="true">Confirm Reset</button><button class="ghost" data-cancel-reset="true">Cancel</button></div>` : html`<button class="danger" data-ask-reset="true">Reset Demo Data</button>`;
      host.innerHTML = html`${heading('Authority Approvals', 'Review pending works and schedule changes. History and audit records are available below.')}${message.render()}${panel('Construction Analytics', html`<p>Total records: ${s.notices.length} · Published: ${s.notices.filter(n=>n.status==='Published').length} · Pending: ${pendingWorks.length} · Feedback: ${s.feedbacks.length}</p><a class="primary" href="/api/export.csv">Download CSV report</a> <a class="primary" href="/api/export.pdf">Download PDF report</a> <button type="button" data-print-report>Print report</button>`)}
        ${panel(`Pending Work Declarations (${pendingWorks.length})`, pendingWorks.length ? workRows : empty('No pending work declarations are awaiting review.'))}
        ${panel(`Pending Schedule Change Requests (${pendingChanges.length})`, pendingChanges.length ? changeRows : empty('No pending schedule change requests are awaiting review.'))}
        ${disclosure(`Reviewed Schedule Changes (${decided.length})`, decided.length ? decidedRows : empty('No reviewed schedule change requests yet.'))}
        ${disclosure(`System Audit Log (${s.auditLog.length})`, s.auditLog.length ? auditRows : empty('No audit events have been recorded yet.'))}
        `;
      restore();
    }
  };
}
