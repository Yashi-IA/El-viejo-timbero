import { initTheme, fetchNoticias, formatDateTimeAR } from '/common.js';

initTheme();

const CAT_LABELS = {
  all: 'Todas',
  especiales: 'Sorteos Especiales',
  quini6: 'Quini 6',
  lotoPlus: 'Loto Plus',
  telekino: 'Telekino',
  brinco: 'Brinco',
  quinielas: 'Quinielas'
};

let noticiasData = null;
let currentCat = 'all';
let searchTerm = '';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isExternalUrl(url) {
  return /^https?:\/\//i.test(String(url || ''));
}

function formatNewsDate(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(dt);
}

function renderSpotlight() {
  const el = document.getElementById('news-spotlight');
  const esp = noticiasData?.destacadoEspecial;
  if (!el || !esp) return;

  const external = isExternalUrl(esp.url);
  const linkAttrs = external ? 'target="_blank" rel="noopener noreferrer"' : '';
  const ctaLabel = external ? 'Leer nota completa ↗' : 'Ver guía y reglas del sorteo →';

  el.innerHTML = `
    <div class="news-spotlight-inner">
      <div class="news-spotlight-content">
        <span class="badge badge-warn">${escapeHtml(esp.etiqueta || 'Sorteo Especial')}</span>
        <h2>${escapeHtml(esp.titulo)}</h2>
        <p>${escapeHtml(esp.descripcion)}</p>
        <div class="news-spotlight-actions">
          <a class="btn btn-primary" href="${escapeHtml(esp.url || '/reglas.html')}" ${linkAttrs}>${ctaLabel}</a>
          <a class="btn btn-outline" href="/controlar-boleta.html?juego=${encodeURIComponent(esp.juegoRelacionado || 'quini6')}">Controlar mi boleta</a>
        </div>
      </div>
      <div class="news-spotlight-meta">
        <div class="spotlight-stat">
          <span>Actualización</span>
          <strong>Automática vía GitHub</strong>
        </div>
        <div class="spotlight-stat">
          <span>Fuente principal</span>
          <strong>${escapeHtml(esp.fuente || 'Prensa Argentina')}</strong>
        </div>
      </div>
    </div>
  `;
}

function renderCategoryPills() {
  const wrap = document.getElementById('news-cats');
  if (!wrap) return;
  wrap.innerHTML = Object.entries(CAT_LABELS).map(([key, label]) => `
    <button type="button" class="game-pill ${key === currentCat ? 'active' : ''}" data-news-cat="${key}">${label}</button>
  `).join('');

  wrap.querySelectorAll('[data-news-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentCat = btn.dataset.newsCat;
      renderCategoryPills();
      renderNewsGrid();
    });
  });
}

function renderNewsGrid() {
  const grid = document.getElementById('news-grid');
  if (!grid || !noticiasData) return;

  const q = searchTerm.trim().toLowerCase();
  const filtered = (noticiasData.articulos || []).filter((item) => {
    const matchCat = currentCat === 'all' || item.categoria === currentCat || (currentCat === 'especiales' && item.destacada);
    const matchQ = !q || `${item.titulo} ${item.resumen} ${item.fuente} ${item.etiqueta}`.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="card" style="grid-column:1 / -1;">
        <p style="margin:0;color:var(--muted);">No encontramos noticias para ese filtro. Probá eligiendo <strong>Todas</strong> o limpiando el buscador.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map((item) => {
    const external = isExternalUrl(item.url);
    const attrs = external ? 'target="_blank" rel="noopener noreferrer"' : '';
    const catName = CAT_LABELS[item.categoria] || 'Loterías';
    const badgeClass = item.destacada ? 'badge-warn' : 'badge-info';

    return `
      <article class="news-card ${item.destacada ? 'featured' : ''}">
        <div class="news-card-meta">
          <span class="badge ${badgeClass}">${escapeHtml(item.etiqueta || catName)}</span>
          <time datetime="${escapeHtml(item.fecha)}">${formatNewsDate(item.fecha)}</time>
        </div>
        <h3 class="news-card-title">
          <a href="${escapeHtml(item.url)}" ${attrs}>${escapeHtml(item.titulo)}</a>
        </h3>
        <p class="news-card-summary">${escapeHtml(item.resumen)}</p>
        <div class="news-card-footer">
          <span class="news-source">${escapeHtml(item.fuente || 'Prensa Argentina')}</span>
          <a class="news-read-more" href="${escapeHtml(item.url)}" ${attrs}>${external ? 'Leer nota ↗' : 'Ver guía →'}</a>
        </div>
      </article>
    `;
  }).join('');
}

async function boot(force = false) {
  const updEl = document.getElementById('news-updated');
  const searchInput = document.getElementById('news-search');

  if (searchInput && !searchInput.dataset.boundNewsSearch) {
    searchInput.dataset.boundNewsSearch = '1';
    searchInput.addEventListener('input', (e) => {
      searchTerm = e.target.value;
      renderNewsGrid();
    });
  }

  const params = new URLSearchParams(window.location.search);
  const paramCat = params.get('cat');
  if (paramCat && CAT_LABELS[paramCat]) {
    currentCat = paramCat;
  }

  try {
    noticiasData = await fetchNoticias({ force });
    if (updEl && noticiasData?.actualizadoEl) {
      updEl.textContent = `Actualizado: ${formatDateTimeAR(noticiasData.actualizadoEl)}`;
    }
    renderSpotlight();
    renderCategoryPills();
    renderNewsGrid();
  } catch (err) {
    const grid = document.getElementById('news-grid');
    if (grid) {
      grid.innerHTML = `
        <div class="error-state-card" style="grid-column:1 / -1;">
          <h3>No pudimos cargar las noticias en este momento</h3>
          <p>Verificá tu conexión o intentá recargar la sección.</p>
          <button type="button" class="btn btn-primary" id="btn-retry-news">Reintentar</button>
        </div>
      `;
      document.getElementById('btn-retry-news')?.addEventListener('click', () => boot(true));
    }
  }
}

boot();
