export function bindClick(root, selector, handler) {
  // Delegate to the stable container so replaced child elements still respond.
  root.addEventListener('click', event => {
    const target = event.target.closest(selector);
    if (target && root.contains(target)) handler(event, target);
  });
}

export function bindSubmit(root, selector, handler) {
  root.addEventListener('submit', event => {
    if (!event.target.matches(selector)) return;
    event.preventDefault();
    handler(event);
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
