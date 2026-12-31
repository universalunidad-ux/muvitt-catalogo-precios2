
export function attachProductDocument(title, documentRef) {
  if (!title || documentRef?.kind !== 'individual-sheet' || documentRef.page != null ||
      documentRef.status !== "verified" ||
      !documentRef.url) return null;

  if (title.querySelector(".mv-document-link")) return null;

  let url;
  try {
    url = new URL(documentRef.url, document.baseURI);
  } catch {
    return null;
  }

  if (!["http:", "https:"].includes(url.protocol)) return null;

  if (/catalog/i.test(url.pathname.split('/').pop()) || /^#page=/i.test(url.hash)) return null;

  const link = document.createElement("a");
  link.className = "mv-document-link";
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.title = "Consultar ficha técnica";
  link.setAttribute("aria-label",
    "Consultar ficha técnica de " +
    (documentRef.model || "este producto") +
    " (nueva pestaña)");

  link.innerHTML = `<svg viewBox="0 0 24 24"
    width="19" height="19" fill="none"
    stroke="currentColor" stroke-width="1.5"
    stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">
    <path d="M6 3h8l4 4v14H6z"/>
    <path d="M14 3v5h4M9 12h6M9 15h6M9 18h4"/>
  </svg>`;

  link.addEventListener("click", e => e.stopPropagation());
  title.append(link);
  return link;
}

function placeSelector(title, refs) {
  const icon = attachProductDocument(title, refs[0]);
  if (!icon) return;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = icon.className;
  trigger.append(...icon.childNodes);
  trigger.title = 'Fichas de ' + refs[0].model;
  trigger.setAttribute('aria-label', trigger.title);
  trigger.setAttribute('aria-expanded', 'false');
  icon.replaceWith(trigger);
  const panel = document.createElement('div');
  panel.className = 'mv-documents';
  panel.popover = 'auto';
  panel.id = 'documents-' + title.closest('article').id;
  trigger.setAttribute('aria-controls', panel.id);
  panel.setAttribute('role','group');
  panel.setAttribute('aria-label', trigger.title);
  trigger.popoverTargetElement = panel;
  for (const ref of refs) {
    const row = document.createElement('div');
    const link = attachProductDocument(row, ref);
    if (!link) continue;
    const label = ref.label || (/\.pdf$/i.test(link.pathname) ? 'Ficha técnica PDF' : 'Ficha técnica');
    link.append(label);
    link.setAttribute('aria-label', label + ', ' + ref.model + ' (nueva pestaña)');
    link.addEventListener('click', () => panel.hidePopover());
    panel.append(row);
  }
  const position = () => {
    const rect = trigger.getBoundingClientRect();
    const rotated = matchMedia('(orientation:portrait) and (any-pointer:coarse) and (max-width:820px)').matches;
    const w = panel.offsetWidth, h = panel.offsetHeight;
    panel.style.left = (rotated ? Math.max(h+6,rect.left-4) : Math.max(6,Math.min(innerWidth-w-6,rect.left)))+'px';
    panel.style.top = Math.max(6, Math.min(innerHeight-(rotated?w:h)-6, rotated?rect.top:rect.bottom+4))+'px';
  };
  panel.addEventListener('beforetoggle', event => {
    if (event.newState === 'open') panel.style.visibility = 'hidden';
  });
  panel.addEventListener('toggle', event => {
    const open = event.newState === 'open';
    trigger.setAttribute('aria-expanded', String(open));
    if (!open) return;
    position();
    panel.style.visibility = 'visible';
    panel.querySelector('a').focus({preventScroll:true});
  });
  panel.addEventListener('keydown', event => event.stopPropagation());
  window.addEventListener('resize', () => { if (panel.matches(':popover-open')) panel.hidePopover(); });
  document.body.append(panel);
}
async function init() {
  const data = await (await fetch(new URL('./product-documents.json', import.meta.url))).json();
  for (const card of document.querySelectorAll('#catalog > article')) {
    const refs = data[card.id]?.filter(r => r.kind === 'individual-sheet' && r.page == null && r.status === 'verified' && r.model === card.dataset.model);
    if (refs?.length) placeSelector(card.querySelector('h2'), refs);
  }
}
init().catch(e => console.warn('Fichas MUVITT', e));
