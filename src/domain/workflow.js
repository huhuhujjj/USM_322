import { today, uid, diffDays } from '../core/utils.js';
import { CHANGE_KINDS, AREA_PRESETS } from '../data/mutiara.js';

export function validateDeclaration(input) {
  const errors = [];
  const title = (input.title || '').trim();
  const area = (input.area || '').trim();
  if (title.length < 5) errors.push('Please enter a works title of at least 5 characters.');
  if (!area) errors.push('Please provide the affected corridor or area.');
  if (!input.startDate || !input.endDate) errors.push('Please provide both planned start and end dates.');
  else if (input.endDate <= input.startDate) errors.push('The planned end date must be later than the start date.');
  if ((input.impact || '').trim().length < 10) errors.push('Please describe the traffic or community impact in at least 10 characters.');
  if (!input.pdfReport || !input.pdfReport.name) {
    errors.push('Please attach the supporting PDF application report (.pdf) for authority review.');
  } else if (!String(input.pdfReport.name).toLowerCase().endsWith('.pdf')) {
    errors.push('The attached application report must be a PDF file (.pdf).');
  }
  return errors;
}

function resolveCoordinates(input) {
  const areaText = (input.area || '').trim().toLowerCase();
  const preset = AREA_PRESETS.find(p =>
    p.area.toLowerCase() === areaText ||
    areaText.includes(p.id.replace('-', ' ')) ||
    p.area.toLowerCase().includes(areaText)
  );
  if (preset) return { lat: preset.lat, lng: preset.lng };
  // Use a general Penang-area fallback for custom area labels without a preset match.
  return { lat: 5.3850, lng: 100.3080 };
}

export function createDeclaration(input, ownerId) {
  // New declarations stay Pending until the authority approves publication.
  const coords = resolveCoordinates(input);
  return {
    id: 'MN-' + uid('W').split('-')[1].toUpperCase(), title: input.title.trim(), area: input.area.trim(),
    startDate: input.startDate, endDate: input.endDate, status: 'Pending', ownerId,
    impact: input.impact.trim(),
    advice: (input.advice || 'Follow on-site signage and allow extra travel time.').trim(),
    pdfReport: {
      name: input.pdfReport.name,
      sizeKb: Number(input.pdfReport.sizeKb) || 256
    },
    lat: coords.lat, lng: coords.lng, createdAt: Date.now()
  };
}

export function validateChangeRequest(notice, input) {
  if (!notice) return { ok: false, errors: ['The referenced work record does not exist.'] };
  if (notice.status !== 'Published') return { ok: false, errors: ['Only published works can raise a schedule change request.'] };
  if (!Object.prototype.hasOwnProperty.call(CHANGE_KINDS, input.kind)) return { ok: false, errors: ['Please choose a valid change type.'] };
  if (!input.newEnd) return { ok: false, errors: ['Please provide the new planned end date.'] };
  if (!input.reason || input.reason.trim().length < 10) return { ok: false, errors: ['Please provide a reason of at least 10 characters.'] };

  if (input.kind === 'EXTENSION') {
    if (input.newEnd <= notice.endDate) return { ok: false, errors: ['An extension must end later than the current planned end date.'] };
    // Late extension requests remain reviewable, with an overdue flag for the authority.
    const overdue = today() > notice.endDate;
    return {
      ok: true,
      timing: overdue ? 'OVERDUE' : 'ADVANCE',
      timingLabel: overdue
        ? 'Overdue Filing · Submitted after the original planned end date; flagged for authority compliance review.'
        : 'Advance Filing · Submitted ' + diffDays(today(), notice.endDate) + ' day(s) before the planned end date.'
    };
  }

  if (input.newEnd >= notice.endDate) return { ok: false, errors: ['An early-completion date must be earlier than the current planned end date.'] };
  if (input.newEnd < notice.startDate) return { ok: false, errors: ['An early-completion date cannot be earlier than the start date.'] };
  if (input.newEnd > today()) return { ok: false, errors: ['An early-completion date cannot be in the future.'] };
  return { ok: true, timing: 'ONTIME', timingLabel: 'Early completion request submitted for authority review.' };
}

export function createChangeRequest(notice, input, actorId, timing) {
  return {
    id: 'CR-' + uid('R').split('-')[1].toUpperCase(), noticeId: notice.id, noticeTitle: notice.title,
    kind: input.kind, kindLabel: CHANGE_KINDS[input.kind],
    previousEnd: notice.endDate, newEnd: input.newEnd, reason: input.reason.trim(),
    pdfReport: input.pdfReport && input.pdfReport.name ? {
      name: input.pdfReport.name,
      sizeKb: Number(input.pdfReport.sizeKb) || 180
    } : null,
    status: 'Pending', timing, requestedBy: actorId, createdAt: Date.now(), decisionNote: '', decidedAt: null
  };
}

export function applyApprovedChange(change) {
  // Early completion also closes the work; an extension only revises its end date.
  const patch = { endDate: change.newEnd };
  if (change.kind === 'EARLY') {
    patch.status = 'Completed';
    patch.actualEnd = change.newEnd;
  }
  return patch;
}
