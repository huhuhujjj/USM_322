const DAY = 86400000;

const pad = n => String(n).padStart(2, '0');
const fmtDate = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const fmtTime = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
export const fmtDateTime = d => fmtDate(d) + ' ' + fmtTime(d);
export const today = () => fmtDate(new Date());
const parseDate = s => new Date(s + 'T00:00:00');
export const addDays = (dateStr, n) => {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + n);
  return fmtDate(d);
};
export const diffDays = (from, to) => Math.round((parseDate(to) - parseDate(from)) / DAY);
export const uid = prefix => prefix + '-' + Math.random().toString(36).slice(2, 8);
export const clone = v => JSON.parse(JSON.stringify(v));
export const escapeHtml = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

