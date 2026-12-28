export function renderLayout(root) {
  root.innerHTML = `
    <header class="site-header"><a class="brand" href="#home">Mutiara Connect<span>Penang LRT Mutiara Line · Coursework prototype</span></a><nav data-slot="nav" aria-label="Main navigation"></nav><div class="portal-shortcut" data-slot="quickportal"></div></header>
    <div class="role-bar" data-slot="rolebar"></div>
    <main class="page-shell"><div class="demo-note">All content in this prototype is simulated for coursework. It is not an official Mutiara Line information service.</div><section data-slot="entry"></section><section data-slot="home"></section><section data-slot="notices" hidden></section><section data-slot="traffic" hidden></section><section data-slot="feedback" hidden></section><section data-slot="workbench" hidden></section><section data-slot="account" hidden></section><section data-slot="approvals" hidden></section></main>
    <footer>Penang LRT Mutiara Line · Coursework demonstration</footer>
  `;
  const main=root.querySelector('main');for(const name of ['public','identity','identities','events','eventmanage','eventstaff']){const section=document.createElement('section');section.dataset.slot=name;section.hidden=true;main.appendChild(section);}
  const slots = {};
  root.querySelectorAll('[data-slot]').forEach(el => { slots[el.dataset.slot] = el; });
  return slots;
}
