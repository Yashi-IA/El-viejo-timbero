import { initTheme, fetchNoticias, formatDateTimeAR } from '/common.js';

initTheme();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShortDate(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: 'short'
  }).format(dt);
}

function initEditorialFilters() {
  const pills = document.querySelectorAll('[data-blog-cat]');
  const posts = document.querySelectorAll('.blog-post');
  if (pills.length === 0) return;

  const applyFilter = (cat) => {
    pills.forEach((p) => p.classList.toggle('active', p.dataset.blogCat === cat));
    posts.forEach((post) => {
      const cats = (post.dataset.cat || '').split(/\s+/);
      const visible = cat === 'all' || cats.includes(cat);
      post.style.display = visible ? '' : 'none';
    });
  };

  pills.forEach((p) => {
    p.addEventListener('click', () => applyFilter(p.dataset.blogCat));
  });

  const paramCat = new URLSearchParams(window.location.search).get('cat');
  if (paramCat && [...pills].some((p) => p.dataset.blogCat === paramCat)) {
    applyFilter(paramCat);
  }
}

async function loadPressWire() {
  const list = document.getElementById('press-wire-list');
  const updEl = document.getElementById('wire-updated');
  if (!list) return;

  try {
    const data = await fetchNoticias();
    if (updEl && data?.actualizadoEl) {
      updEl.textContent = formatDateTimeAR(data.actualizadoEl);
    }

    const items = (data?.articulos || []).slice(0, 8);
    if (items.length === 0) {
      list.innerHTML = `<p style="margin:0;font-size:0.84rem;color:var(--muted);">No hay titulares nuevos disponibles por el momento.</p>`;
      return;
    }

    list.innerHTML = items.map((item) => {
      const isExt = /^https?:\/\//i.test(String(item.url || ''));
      const attrs = isExt ? 'target="_blank" rel="noopener noreferrer nofollow"' : '';
      return `
        <a class="press-wire-item" href="${escapeHtml(item.url || '/reglas.html')}" ${attrs}>
          <span class="press-wire-top">
            <span class="press-wire-source">${escapeHtml(item.fuente || 'Prensa Argentina')}</span>
            <time datetime="${escapeHtml(item.fecha || '')}">${formatShortDate(item.fecha)}</time>
          </span>
          <span class="press-wire-title">${escapeHtml(item.titulo)}</span>
        </a>
      `;
    }).join('');
  } catch {
    if (updEl) updEl.textContent = 'Sin conexión';
    list.innerHTML = `<p style="margin:0;font-size:0.84rem;color:var(--muted);">No pudimos actualizar los titulares externos en este momento. Podés leer nuestras crónicas editoriales completas en esta página.</p>`;
  }
}

initEditorialFilters();
loadPressWire();
