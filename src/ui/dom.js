export function bindClick(root, selector, handler) {
  // Delegate to the stable container so replaced child elements still respond.
  root.addEventListener('click', event => {
    const target = event.target.closest(selector);
    if (target && root.contains(target)) handler(event, target);
  });
}

export function bindSubmit(root, selector, handler) {
  root.addEventListener('submit', async event => {
    if (!event.target.matches(selector)) return;
    event.preventDefault();
    const form=event.target;
    if(form.dataset.pending==='true') return;
    form.dataset.pending='true';
    const button=form.querySelector('[type="submit"]');
    if(button) button.disabled=true;
    try { await handler(event); }
    finally { form.dataset.pending='false'; if(button) button.disabled=false; }
  });
}

export function bindSearch(root, selector, onChange) {
  root.addEventListener('input', event => {
    if (!event.target.matches(selector)) return;
    const { value, selectionStart, selectionEnd } = event.target;
    onChange(value);
    // Rendering replaces the input; restore its focus and cursor position.
    const input = root.querySelector(selector);
    if (!input) return;
    input.focus();
    if (selectionStart !== null) input.setSelectionRange(selectionStart, selectionEnd);
  });
}

// Re-rendering status messages must not erase an unfinished form. File inputs and
// passwords are deliberately excluded; callers discard drafts on account changes.
export function preserveFormValues(root) {
  const fields = root.querySelectorAll?.('form input:not([type="file"]):not([type="password"]), form textarea, form select, textarea[data-note], textarea[data-fb-reply], select[data-fb-status]') || [];
  const draft = Array.from(fields).filter(el => {
    if (el.hasAttribute('data-fb-reply')) return el.value !== el.defaultValue;
    if (el.hasAttribute('data-fb-status')) return Array.from(el.options).some(option => option.defaultSelected && option.value !== el.value);
    return el.id || el.hasAttribute('data-note');
  }).map(el => ({
    selector: el.id ? '#' + el.id : (() => {const key=['data-note','data-fb-reply','data-fb-status'].find(key=>el.hasAttribute(key));return '['+key+'='+JSON.stringify(el.getAttribute(key))+']';})(),
    value: el.value, checked: el.checked, type: el.type
  }));
  return () => {
    for (const field of draft) {
      const el = root.querySelector(field.selector);
      if (!el || (el.tagName === 'SELECT' && !Array.from(el.options).some(option => option.value === field.value))) continue;
      el.value = field.value;
      if (field.type === 'checkbox') el.checked = field.checked;
    }
  };
}
