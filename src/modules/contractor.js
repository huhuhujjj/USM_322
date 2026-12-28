import { bindClick, bindSubmit, preserveFormValues } from '../ui/dom.js';
import { html, heading, panel, field, input, options, status, empty, pdfBadge, dateTime, createMessage } from '../ui/view.js';
import { today, addDays } from '../core/utils.js';
import { CHANGE_KINDS } from '../data/mutiara.js';
import { canOperateNotice } from '../domain/access.js';

export function createContractor(ctx) {
  const host = ctx.slots.workbench, message = createMessage(ctx.store);
  const val = id => host.querySelector('#' + id)?.value || '';
  let attachedPdf = null, changePdf = null, accountScope = '';
  const uploadVersion = {wPdf:0,cPdf:0}, uploading = {wPdf:false,cPdf:false};
  const attachment = (id, file, label) => html`<label>${label}<input id="${id}Pdf" type="file" accept=".pdf,application/pdf"><small id="${id}PdfStatus" class="muted">${file ? `Attached: ${file.name} (${file.sizeKb} KB)` : 'Upload a PDF up to 5 MB.'}</small></label>`;
  return {
    mount() {
      bindSubmit(host, '[data-declare-form]', async () => {
        if (uploading.wPdf) { message.say(false, 'Wait for the PDF upload to finish.'); return; }
        const r = await ctx.actions.declareWork({ title: val('wTitle'), area: val('wArea'), startDate: val('wStart'),
          endDate: val('wEnd'), impact: val('wImpact'), advice: val('wAdvice'), pdfReport: attachedPdf });
        if (r.ok) { attachedPdf = null; host.querySelector('[data-declare-form]')?.reset(); }
        message.say(r.ok, r.ok ? r.msg : r.errors.join(' '));
      });
      bindClick(host, '[data-submit-review]', async (event, el) => {
        const r = await ctx.actions.submitForReview(el.dataset.submitReview);
        message.say(r.ok, r.msg);
      });
      bindSubmit(host, '[data-change-form]', async () => {
        if (uploading.cPdf) { message.say(false, 'Wait for the PDF upload to finish.'); return; }
        const r = await ctx.actions.submitChangeRequest(val('cNotice'), { kind: val('cKind'), newEnd: val('cEnd'), reason: val('cReason'), pdfReport: changePdf });
        if (r.ok) { changePdf = null; host.querySelector('[data-change-form]')?.reset(); }
        message.say(r.ok, r.ok ? r.msg : r.errors.join(' '));
      });
      host.addEventListener('change', async ({ target }) => {
        if (!['wPdf','cPdf'].includes(target.id)) return;
        const id=target.id, version=++uploadVersion[id], scope=accountScope, source=target.files?.[0];
        if (id==='wPdf') attachedPdf=null; else changePdf=null;
        uploading[id]=false;
        const show=text=>{ const el=host.querySelector('#'+id+'Status'); if(el) el.textContent=text; };
        if (!source) { show('No PDF selected.'); return; }
        if (source.size > 5*1024*1024) { show('PDF must be at most 5 MB.'); return; }
        uploading[id]=true; show('Uploading…');
        try {
          const bytes=new Uint8Array(await source.arrayBuffer());
          let binary=''; for (let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
          const file=await ctx.api.request('upload',{name:source.name,base64:btoa(binary)});
          if (scope!==accountScope || version!==uploadVersion[id]) return;
          if (!file.id) { show(file.msg || 'Upload failed.'); return; }
          if (id==='wPdf') attachedPdf=file; else changePdf=file;
          show('Uploaded: '+file.name+' ('+file.sizeKb+' KB)');
        } catch { if(scope===accountScope && version===uploadVersion[id]) show('Upload failed. Please select the file again.'); }
        finally { if(scope===accountScope && version===uploadVersion[id]) uploading[id]=false; }
      });
    },
    render() {
      const s = ctx.store.get();
      const nextScope=[s.entered,s.username,s.role,s.actorId].join('|');
      const restore=nextScope===accountScope ? preserveFormValues(host) : ()=>{};
      if(nextScope!==accountScope) { attachedPdf=null; changePdf=null; uploadVersion.wPdf++; uploadVersion.cPdf++; uploading.wPdf=false; uploading.cPdf=false; }
      accountScope=nextScope;
      const works = s.notices.filter(n => canOperateNotice(s.role, n, s.actorId));
      const mine = s.changeRequests.filter(c => c.requestedBy === s.actorId), published = works.filter(n => n.status === 'Published');
      const worksList = works.map(n => html`<article class="work-row"><div><strong>${n.title}</strong><p>${n.area} · ${n.startDate} → ${n.endDate}</p>
        ${pdfBadge(n.pdfReport)}<small>${n.id} · Status: ${n.status}${n.decisionNote ? ` · Authority Note: ${n.decisionNote}` : ''}</small></div>
        ${n.status === 'Draft' ? html`<button class="primary" data-submit-review="${n.id}">Submit for Review</button>` : status(n.status)}</article>`);
      const changeForm = published.length ? html`<form class="form-card" data-change-form>
        <label>Published Work Record<select id="cNotice">${options(published.map(n => [n.id, `${n.id} · ${n.title} (Current planned end: ${n.endDate})`]))}</select></label>
        <div class="field-row"><label>Change Request Type<select id="cKind">${options(Object.entries(CHANGE_KINDS))}</select></label>${field('Revised End / Completion Date', input('cEnd', 'date', addDays(today(), 21)))}</div>
        ${attachment('c', changePdf, 'Supporting PDF Report (Optional, .pdf)')}
        <label>Justification (at least 10 characters)<textarea id="cReason" rows="3" maxlength="500" placeholder="Explain the engineering or site reason for extending the schedule or completing early..."></textarea></label>
        <button type="submit" class="primary">Submit Change Request</button></form>` : empty('Only published construction records can raise an extension or early-completion request.');
      const changes = mine.map(c => html`<article class="work-row"><div><strong>${c.kindLabel} · ${c.noticeTitle}</strong>
        <p>Schedule Change: ${c.previousEnd} → <strong>${c.newEnd}</strong></p>${pdfBadge(c.pdfReport, 'Supporting PDF')}
        <small>${c.id} · ${c.status}${c.timing === 'OVERDUE' ? html` · <span class="warn">Overdue Filing</span>` : ' · Advance / On-Time Filing'} · ${dateTime(c.createdAt)}
        ${c.decisionNote ? html`<br>Authority Decision Note: ${c.decisionNote}` : ''}</small></div>${status(c.status)}</article>`);
      const declaration = html`<form class="form-card" data-declare-form><div class="pdf-upload-box">
        ${attachment('w', attachedPdf, 'Supporting PDF Application Report (Required, .pdf)')}
        </div>
        <div class="field-row">${field('Works Title (min 5 chars)', input('wTitle', 'text', '', 'e.g., Jelutong Station Utility Diversion', 120))}${field('Affected Area', input('wArea', 'text', '', 'e.g., Jelutong corridor (demo area)', 120))}</div>
        <div class="field-row">${field('Planned Start Date', input('wStart', 'date', today()))}${field('Planned End Date', input('wEnd', 'date', addDays(today(), 14)))}</div>
        <label>Traffic &amp; Community Impact Summary (min 10 chars)<textarea id="wImpact" rows="3" maxlength="600" placeholder="Brief public summary of lane reductions or diversions..."></textarea></label>
        <label>Recommended Community Advisory<textarea id="wAdvice" rows="2" maxlength="400" placeholder="Follow on-site signage and use designated pedestrian crossings."></textarea></label>
        <button type="submit" class="primary">Submit for Authority Review</button></form>`;
      host.innerHTML = html`${heading('Contractor Workbench', 'Declare works or request schedule changes. PDF attachments are securely stored on the server.')}${message.render()}
        ${panel('Declare Construction Work', declaration)}
        ${panel(`My Organisation’s Construction Records (${works.length})`, works.length ? worksList : empty('No construction records belong to this contractor organisation yet.'))}
        ${panel('File Extension Request / Early Completion', changeForm)}${panel(`My Schedule Change Requests (${mine.length})`, mine.length ? changes : empty('No schedule change requests have been submitted by your organisation yet.'))}`;
      restore();
    }
  };
}
