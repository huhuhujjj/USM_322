import { escapeHtml, fmtDateTime } from '../core/utils.js';
import { CONTRACTORS } from '../data/mutiara.js';
import { ROLE_META } from '../domain/roles.js';

// Keep nested templates identifiable while preserving normal string behaviour.
class Markup extends String {}
function content(value) {
  if (value instanceof Markup) return String(value);
  if (Array.isArray(value)) return value.map(content).join('');
  return escapeHtml(value);
}
// Only nested templates bypass escaping; user-provided text is always escaped.
export function html(parts, ...values) {
  return new Markup(parts.map((part, index) => part + (index < values.length ? content(values[index]) : '')).join(''));
}
export const empty = text => html`<div class="empty">${text}</div>`;
export const status = label => html`<span class="status ${label.toLowerCase().replaceAll(' ', '-')}">${label}</span>`;
export const field = (label, control) => html`<label>${label}${control}</label>`;
export const panel = (title, body, extra = '') => html`<section class="card ${extra}"><h2>${title}</h2>${body}</section>`;
export const heading = (title, description) => html`<div class="page-heading"><h1>${title}</h1><p>${description}</p></div>`;
export const ownerName = id => CONTRACTORS.find(c => c.id === id)?.name || id;
export const roleLabel = role => ROLE_META[role]?.label || role;
export const dateTime = value => fmtDateTime(new Date(value));
export const options = (items, selected) => items.map(item => {
  const [value, label] = Array.isArray(item) ? item : [item, item];
  return html`<option value="${value}"${value === selected ? ' selected' : ''}>${label}</option>`;
});
export function input(id, type = 'text', value = '', placeholder = '', maxLength = 0) {
  return html`<input id="${id}" type="${type}" value="${value}" placeholder="${placeholder}"${maxLength ? html` maxlength="${maxLength}"` : ''}>`;
}
export function pdfBadge(file, label = 'Application Report') {
  return file?.name ? html`<p class="pdf-badge">${label}: <strong>${file.name}</strong> (${file.sizeKb || 320} KB)${file.id ? html` <a href="/api/files/${file.id}">Download PDF</a>` : ' · Sample metadata only'}</p>` : '';
}
export function createMessage(store) {
  let text = '', level = 'ok';
  return {
    say(ok, value) {
      text = value;
      level = ok ? 'ok' : 'error';
      store.set({});
    },
    render() { return text ? html`<div class="form-message ${level}" role="status">${text}</div>` : ''; }
  };
}
