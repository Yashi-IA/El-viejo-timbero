import { initTheme, fetchNoticias, fetchBlog, formatDateTimeAR, BLOG_PREVIEW_KEY } from '/common.js';

initTheme();

let activeCategory = 'all';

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

function formatLongDateAR(isoDate) {
  if (!isoDate) return '';
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return escapeHtml(isoDate);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(dt);
}

function renderInlineFormatting(text) {
  let safe = escapeHtml(text);
  // Enlaces seguros internos (/ruta.html) o externos (https://...)
  safe = safe.replace(/\[([^\]]+)\]\(((?:\/[a-zA-Z0-9._#/?=&%-]+|https?:\/\/[^\s)]+))\)/g, (_, label, url) => {
    const isExt = /^https?:\/\//i.test(url);
    const attrs = isExt ? ' target="_blank" rel="noopener noreferrer nofollow"' : '';
    return `<a href="${url}"${attrs}>${label}</a>`;
  });
  // Negritas **texto** y cursivas *texto*
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return safe;
}

function renderBodyBlocks(cuerpo) {
  const raw = String(cuerpo || '').trim();
  if (!raw) return '';
  const blocks = raw.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((block) => {
    if (block.startsWith('## ')) {
      return `<h3>${renderInlineFormatting(block.slice(3).trim())}</h3>`;
    }
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length > 0 && lines.every(l => /^[-*]\s+/.test(l))) {
      const items = lines.map(l => `<li>${renderInlineFormatting(l.replace(/^[-*]\s+/, ''))}</li>`).join('');
      return `<ul class="blog-list">${items}</ul>`;
    }
    if (lines.length > 0 && lines.every(l => /^>\s?/.test(l))) {
      const inner = lines.map(l => renderInlineFormatting(l.replace(/^>\s?/, ''))).join('<br>');
      return `<blockquote class="blog-callout">${inner}</blockquote>`;
    }
    return `<p>${renderInlineFormatting(block).replace(/\n/g, '<br>')}</p>`;
  }).join('\n');
}

function isSafeImageSrc(src) {
  if (!src) return false;
  const s = String(src).trim();
  return /^https?:\/\//i.test(s) || /^\/[a-zA-Z0-9._/-]+$/.test(s) || /^data:image\/(jpeg|png|webp|gif);base64,/i.test(s);
}

function badgeClassFor(tipo) {
  if (tipo === 'warn') return 'badge-warn';
  if (tipo === 'ultimo') return 'badge-ultimo';
  return 'badge-info';
}

function renderBlogArticle(post, index) {
  const isLead = index === 0;
  const cats = Array.isArray(post.categorias) && post.categorias.length > 0 ? post.categorias.join(' ') : 'especiales';
  const fechaTexto = formatLongDateAR(post.fecha);
  const bodyHtml = renderBodyBlocks(post.cuerpo);
  const coverHtml = isSafeImageSrc(post.imagenUrl)
    ? `
      <figure class="blog-post-cover">
        <img src="${escapeHtml(post.imagenUrl)}" alt="${escapeHtml(post.imagenAlt || post.titulo)}" loading="${isLead ? 'eager' : 'lazy'}" onerror="this.closest('figure').style.display='none'">
      </figure>
    `
    : '';

  const contentSection = isLead
    ? `
      <p class="blog-lead-p">${renderInlineFormatting(post.bajada)}</p>
      ${bodyHtml}
    `
    : `
      <p>${renderInlineFormatting(post.bajada)}</p>
      ${bodyHtml ? `
        <details class="blog-expand">
          <summary>Seguir leyendo esta nota</summary>
          <div class="blog-expand-body">
            ${bodyHtml}
          </div>
        </details>
      ` : ''}
    `;

  return `
    <article class="blog-post${isLead ? ' blog-post-lead' : ''}" data-cat="${escapeHtml(cats)}">
      ${coverHtml}
      <div class="blog-post-meta">
        <span class="badge ${badgeClassFor(post.etiquetaTipo)}">${escapeHtml(post.etiqueta || 'Actualidad')}</span>
        ${fechaTexto ? `<span>${fechaTexto}</span>` : ''}
        ${post.tiempoLectura ? `<span>·</span><span>${escapeHtml(post.tiempoLectura)}</span>` : ''}
      </div>
      <h2>${escapeHtml(post.titulo)}</h2>
      <p class="blog-byline">Por <strong>${escapeHtml(post.autor || 'Redacción El Viejo Timbero')}</strong></p>
      ${contentSection}
    </article>
  `;
}

function applyCategoryFilter(cat) {
  activeCategory = cat || 'all';
  const pills = document.querySelectorAll('[data-blog-cat]');
  const posts = document.querySelectorAll('.blog-post');

  pills.forEach((p) => p.classList.toggle('active', p.dataset.blogCat === activeCategory));
  posts.forEach((post) => {
    const cats = (post.dataset.cat || '').split(/\s+/);
    const visible = activeCategory === 'all' || cats.includes(activeCategory);
    post.style.display = visible ? '' : 'none';
  });
}

function initEditorialFilters() {
  const pills = document.querySelectorAll('[data-blog-cat]');
  if (pills.length === 0) return;

  pills.forEach((p) => {
    p.addEventListener('click', () => applyCategoryFilter(p.dataset.blogCat));
  });

  const paramCat = new URLSearchParams(window.location.search).get('cat');
  if (paramCat && [...pills].some((p) => p.dataset.blogCat === paramCat)) {
    applyCategoryFilter(paramCat);
  }
}

async function loadEditorialBlog() {
  const container = document.getElementById('blog-articles-col');
  if (!container) return;

  try {
    const data = await fetchBlog();
    const articles = Array.isArray(data?.articulos) ? data.articulos : [];
    if (articles.length === 0) return;

    const previewBanner = data._isPreview
      ? `
        <div class="blog-preview-banner">
          <span><strong>Vista previa local activa</strong> (solo visible en tu navegador).</span>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-exit-blog-preview">Salir de vista previa</button>
        </div>
      `
      : '';

    container.innerHTML = previewBanner + articles.map((post, idx) => renderBlogArticle(post, idx)).join('\n');

    if (data._isPreview) {
      document.getElementById('btn-exit-blog-preview')?.addEventListener('click', () => {
        localStorage.removeItem(BLOG_PREVIEW_KEY);
        window.location.reload();
      });
    }

    applyCategoryFilter(activeCategory);
  } catch (_) {
    // Mantiene el contenido editorial estático embebido en noticias.html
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
loadEditorialBlog();
loadPressWire();
