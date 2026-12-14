import { SUENOS } from '/suenos-data.js';

const THEME_KEY = 'evt_theme';
const RAW_DATOS_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/resultados.json';
const JSDELIVR_DATOS_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/resultados.json';
const API_DATOS_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/resultados.json?ref=datos';
const RAW_NOTICIAS_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/noticias.json';
const JSDELIVR_NOTICIAS_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/noticias.json';
const API_NOTICIAS_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/noticias.json?ref=datos';
const RAW_BLOG_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/blog.json';
const JSDELIVR_BLOG_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/blog.json';
const API_BLOG_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/blog.json?ref=datos';
export const BLOG_PREVIEW_KEY = 'evt_admin_blog_preview';
export const NOTICIAS_PREVIEW_KEY = 'evt_admin_noticias_preview';

let _chromeInitialized = false;

export function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(saved);
  const btn = document.getElementById('theme-toggle');
  if (btn && !btn.dataset.boundTheme) {
    btn.dataset.boundTheme = '1';
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, next);
      applyTheme(next);
    });
  }
  window.addEventListener('storage', (e) => {
    if (e.key === THEME_KEY && e.newValue) applyTheme(e.newValue);
  });

  initSiteChrome();
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.textContent = theme === 'dark' ? '☀️' : '🌙';
    btn.setAttribute('aria-label', theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
    btn.setAttribute('title', theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
  }
}

export function formatPozo(raw) {
  if (!raw) return 'A confirmar';
  const s = String(raw).trim();
  if (/^\$\s*\d{6,}$/.test(s)) {
    const digits = s.replace(/[^\d]/g, '');
    const formatted = Number(digits).toLocaleString('es-AR');
    return `$ ${formatted}`;
  }
  return s.replace(/^\$\s*/, '$ ');
}

export function updateJackpotTicker(data) {
  const el = document.getElementById('ticker-text');
  if (!el || !data?.poceados) return;

  const q6 = data.poceados.quini6;
  const lp = data.poceados.lotoPlus;
  const tk = data.poceados.telekino;
  const parts = [];

  if (q6?.pozoProximo) parts.push(`Quini 6: <strong>${formatPozo(q6.pozoProximo)}</strong>`);
  if (lp?.pozoProximo) parts.push(`Loto Plus: <strong>${formatPozo(lp.pozoProximo)}</strong>`);
  if (tk?.pozoProximo) parts.push(`Telekino: <strong>${formatPozo(tk.pozoProximo)}</strong>`);

  if (parts.length > 0) {
    el.innerHTML = parts.join('<span class="ticker-sep">•</span>') + '<span class="ticker-sep">•</span>Resultados actualizados';
  }
}

const SEARCH_CATALOG = [
  { title: 'Quini 6 — Resultados y Pozo', meta: 'Sorteo Poceado', url: '/index.html?juego=quini6#detalle-sorteos', keywords: 'quini 6 quini6 tradicional segunda revancha siempre sale santa fe' },
  { title: 'Loto Plus — Resultados y Pozo', meta: 'Sorteo Poceado', url: '/index.html?juego=lotoPlus#detalle-sorteos', keywords: 'loto plus match desquite sale o sale numero plus ciudad' },
  { title: 'Telekino y Rekino', meta: 'Sorteo Poceado', url: '/index.html?juego=telekino#detalle-sorteos', keywords: 'telekino rekino carton domingo' },
  { title: 'Brinco y Brinco Junior', meta: 'Sorteo Poceado', url: '/index.html?juego=brinco#detalle-sorteos', keywords: 'brinco junior santa fe domingo' },
  { title: 'Loto 5 Plus', meta: 'Sorteo Poceado', url: '/index.html?juego=loto5#detalle-sorteos', keywords: 'loto 5 loto5 sabado' },
  { title: 'La Poceada de la Ciudad', meta: 'Sorteo Poceado', url: '/index.html?juego=laPoceada#detalle-sorteos', keywords: 'la poceada poceada ciudad' },
  { title: 'Quiniela Plus (Provincia)', meta: 'Sorteo Poceado', url: '/index.html?juego=quinielaPlus#detalle-sorteos', keywords: 'quiniela plus super chance provincia' },
  { title: 'Quiniela de la Ciudad (CABA)', meta: 'Quiniela En Vivo', url: '/quinielas.html?prov=ciudad', keywords: 'quiniela ciudad caba nacional previa primera matutina vespertina nocturna' },
  { title: 'Quiniela de Provincia de Buenos Aires', meta: 'Quiniela En Vivo', url: '/quinielas.html?prov=provincia', keywords: 'quiniela provincia buenos aires pba bonaerense' },
  { title: 'Quiniela de Córdoba', meta: 'Quiniela En Vivo', url: '/quinielas.html?prov=cordoba', keywords: 'quiniela cordoba' },
  { title: 'Quiniela de Santa Fe', meta: 'Quiniela En Vivo', url: '/quinielas.html?prov=santafe', keywords: 'quiniela santa fe santafe' },
  { title: 'Quiniela de Entre Ríos / Mendoza / Corrientes', meta: 'Quinielas Provinciales', url: '/quinielas.html', keywords: 'entre rios mendoza corrientes quinielas provincias' },
  { title: 'Noticias y Sorteos Especiales (Fin de Año)', meta: 'Actualidad', url: '/noticias.html', keywords: 'noticias novedades sorteo especial navidad fin de ano gordo pozo record ganadores' },
  { title: 'Reglas, Cómo Jugar y Probabilidades', meta: 'Guía Oficial', url: '/reglas.html', keywords: 'reglas como jugar modalidades probabilidades impuestos ley 20630 redoblona' },
  { title: 'Controlar Boleta Online', meta: 'Verificador', url: '/controlar-boleta.html', keywords: 'controlar boleta verificar ticket aciertos premios' },
  { title: 'Simulador de Combinaciones', meta: 'Herramienta', url: '/simulador.html', keywords: 'simulador generador suerte azar combinaciones filtros' },
  { title: 'Estadísticas — Números más salidores', meta: 'Datos Históricos', url: '/index.html#estadisticas', keywords: 'estadisticas salidores frecuentes atrasados numeros' },
  { title: 'Mis Jugadas Guardadas', meta: 'Tus Boletas', url: '/mis-jugadas.html', keywords: 'mis jugadas guardadas favoritas boletas' },
  { title: 'Tabla de los Sueños (00 al 99)', meta: 'Quiniela', url: '/quinielas.html#tabla-suenos', keywords: 'suenos significados tabla quiniela' }
];

function bindQuickSearch(inputId, dropdownId) {
  const input = document.getElementById(inputId);
  const dropdown = document.getElementById(dropdownId);
  if (!input || !dropdown || input.dataset.boundSearch) return;
  input.dataset.boundSearch = '1';

  const renderResults = (rawQuery) => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) {
      dropdown.classList.remove('open');
      dropdown.innerHTML = '';
      return;
    }

    const matches = [];
    for (const item of SEARCH_CATALOG) {
      if (item.title.toLowerCase().includes(q) || item.keywords.includes(q)) {
        matches.push({ title: item.title, meta: item.meta, url: item.url });
      }
    }

    // Also match Tabla de los Sueños (2-digit numbers or dream names)
    const dreamMatches = SUENOS.filter(
      (s) => s.num === q.padStart(2, '0') || s.num.includes(q) || s.nombre.toLowerCase().includes(q)
    ).slice(0, 4);

    for (const d of dreamMatches) {
      matches.push({
        title: `${d.num} — ${d.nombre}`,
        meta: 'Sueño Quiniela',
        url: `/quinielas.html?sueno=${encodeURIComponent(d.num)}#tabla-suenos`
      });
    }

    if (/^\d{1,4}$/.test(q)) {
      matches.push({
        title: `Controlar número ${q} en Quinielas`,
        meta: 'Controlador',
        url: `/controlar-boleta.html?juego=quinielas&nums=${encodeURIComponent(q)}&auto=1`
      });
    }

    const top = matches.slice(0, 7);
    if (top.length === 0) {
      dropdown.innerHTML = `<div class="search-result-item"><span>Sin coincidencias para "${rawQuery.replace(/[<>&"]/g, '')}"</span></div>`;
    } else {
      dropdown.innerHTML = top.map((m) => `
        <a class="search-result-item" href="${m.url}">
          <span>${m.title}</span>
          <span class="search-result-meta">${m.meta}</span>
        </a>
      `).join('');
    }
    dropdown.classList.add('open');
  };

  input.addEventListener('input', (e) => renderResults(e.target.value));
  input.addEventListener('focus', (e) => {
    if (e.target.value.trim()) renderResults(e.target.value);
  });
  document.addEventListener('click', (e) => {
    if (!dropdown.contains(e.target) && e.target !== input) {
      dropdown.classList.remove('open');
    }
  });
}

export function initSiteChrome() {
  if (_chromeInitialized) return;
  _chromeInitialized = true;

  const menuBtn = document.getElementById('mobile-menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.textContent = open ? '✕' : '☰';
    });
  }

  bindQuickSearch('header-search', 'header-search-dropdown');
  bindQuickSearch('mobile-search', 'mobile-search-dropdown');

  // If resultados aren't loaded yet by the page script (e.g. legal pages), hydrate ticker softly
  if (document.getElementById('ticker-text')) {
    fetchResultados().then((d) => updateJackpotTicker(d)).catch(() => {});
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json || typeof json !== 'object' || !json.poceados || !json.quinielas) {
      throw new Error('Estructura de resultados.json inválida');
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

let _cacheResultados = null;
export async function fetchResultados({ force = false } = {}) {
  if (!force && _cacheResultados) return _cacheResultados;

  const ts = Date.now();
  const sources = [
    fetchJsonWithTimeout(
      API_DATOS_URL,
      { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json' } },
      6000
    ),
    fetchJsonWithTimeout(
      `${RAW_DATOS_URL}?t=${ts}`,
      { cache: 'no-store' },
      5500
    ),
    fetchJsonWithTimeout(
      `${JSDELIVR_DATOS_URL}?t=${ts}`,
      { cache: 'no-store' },
      5000
    )
  ];

  const settled = await Promise.allSettled(sources);
  const valid = settled
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value);

  if (valid.length > 0) {
    valid.sort((a, b) => {
      const ta = new Date(a.actualizadoEl || 0).getTime() || 0;
      const tb = new Date(b.actualizadoEl || 0).getTime() || 0;
      return tb - ta;
    });
    _cacheResultados = valid[0];
    updateJackpotTicker(_cacheResultados);
    return _cacheResultados;
  }

  // Fallback: Copia estática local
  try {
    _cacheResultados = await fetchJsonWithTimeout(
      `/resultados.json?t=${Date.now()}`,
      { cache: 'no-store' },
      5000
    );
    updateJackpotTicker(_cacheResultados);
    return _cacheResultados;
  } catch (err) {
    throw new Error(`No se pudo cargar resultados.json (${err.message})`);
  }
}

async function fetchGenericJson(url, validator, timeoutMs = 4500, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!validator(json)) throw new Error('Estructura JSON inválida');
    return json;
  } finally {
    clearTimeout(timer);
  }
}

let _cacheNoticias = null;
export async function fetchNoticias({ force = false, ignorePreview = false } = {}) {
  if (!ignorePreview) {
    try {
      const rawPreview = localStorage.getItem(NOTICIAS_PREVIEW_KEY);
      if (rawPreview) {
        const parsed = JSON.parse(rawPreview);
        if (parsed && Array.isArray(parsed.articulos)) {
          return { ...parsed, _isPreview: true };
        }
      }
    } catch (_) {
      // Ignorar borrador local corrupto
    }
  }

  if (!force && _cacheNoticias) return _cacheNoticias;
  const isValid = (j) => j && typeof j === 'object' && Array.isArray(j.articulos);
  const ts = Date.now();

  const settled = await Promise.allSettled([
    fetchGenericJson(API_NOTICIAS_URL, isValid, 5500, { headers: { Accept: 'application/vnd.github.raw+json' } }),
    fetchGenericJson(`${RAW_NOTICIAS_URL}?t=${ts}`, isValid, 5000),
    fetchGenericJson(`${JSDELIVR_NOTICIAS_URL}?t=${ts}`, isValid, 4500)
  ]);

  const valid = settled
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value);

  if (valid.length > 0) {
    valid.sort((a, b) => (new Date(b.actualizadoEl || 0).getTime() || 0) - (new Date(a.actualizadoEl || 0).getTime() || 0));
    _cacheNoticias = valid[0];
    return _cacheNoticias;
  }

  _cacheNoticias = await fetchGenericJson(`/noticias.json?t=${Date.now()}`, isValid, 4500);
  return _cacheNoticias;
}

let _cacheBlog = null;
export async function fetchBlog({ force = false, ignorePreview = false } = {}) {
  if (!ignorePreview) {
    try {
      const rawPreview = localStorage.getItem(BLOG_PREVIEW_KEY);
      if (rawPreview) {
        const parsed = JSON.parse(rawPreview);
        if (parsed && Array.isArray(parsed.articulos)) {
          return { ...parsed, _isPreview: true };
        }
      }
    } catch (_) {
      // Ignorar borrador local corrupto
    }
  }

  if (!force && _cacheBlog) return _cacheBlog;
  const isValid = (j) => j && typeof j === 'object' && Array.isArray(j.articulos);
  const ts = Date.now();

  const settled = await Promise.allSettled([
    fetchGenericJson(API_BLOG_URL, isValid, 5500, { headers: { Accept: 'application/vnd.github.raw+json' } }),
    fetchGenericJson(`${RAW_BLOG_URL}?t=${ts}`, isValid, 5000),
    fetchGenericJson(`${JSDELIVR_BLOG_URL}?t=${ts}`, isValid, 4500)
  ]);

  const valid = settled
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value);

  if (valid.length > 0) {
    valid.sort((a, b) => (new Date(b.actualizadoEl || 0).getTime() || 0) - (new Date(a.actualizadoEl || 0).getTime() || 0));
    _cacheBlog = valid[0];
    return _cacheBlog;
  }

  _cacheBlog = await fetchGenericJson(`/blog.json?t=${Date.now()}`, isValid, 4500);
  return _cacheBlog;
}

export function startAutoRefresh(onUpdate, intervalMs = 60000) {
  let lastUpdated = _cacheResultados?.actualizadoEl || null;
  let lastSnapshot = _cacheResultados
    ? JSON.stringify({ poceados: _cacheResultados.poceados, quinielas: _cacheResultados.quinielas })
    : null;
  let lastCheckAt = Date.now();
  let checking = false;

  const checkNow = async () => {
    if (checking) return;
    checking = true;
    lastCheckAt = Date.now();
    try {
      const nextData = await fetchResultados({ force: true });
      const nextUpdated = nextData?.actualizadoEl || null;
      const nextSnapshot = JSON.stringify({ poceados: nextData?.poceados, quinielas: nextData?.quinielas });
      if (nextUpdated !== lastUpdated || nextSnapshot !== lastSnapshot) {
        lastUpdated = nextUpdated;
        lastSnapshot = nextSnapshot;
        if (typeof onUpdate === 'function') {
          onUpdate(nextData);
        }
        showToast('Resultados actualizados automáticamente');
      }
    } catch (_) {
      // Ignorar errores de red silenciosamente en polling
    } finally {
      checking = false;
    }
  };

  const timer = setInterval(checkNow, intervalMs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheckAt >= 25000) {
      checkNow();
    }
  });

  return () => clearInterval(timer);
}

export function formatFechaAR(isoDate) {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeAR(isoString) {
  if (!isoString) return '-';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    timeStyle: 'short'
  }).format(dt);
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function showToast(msg) {
  let el = document.getElementById('evt-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'evt-toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window.__evtToastTimer);
  window.__evtToastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

export const JUEGO_LABELS = {
  quini6: 'Quini 6',
  lotoPlus: 'Loto Plus',
  telekino: 'Telekino',
  brinco: 'Brinco',
  loto5: 'Loto 5 Plus',
  laPoceada: 'La Poceada',
  quinielaPlus: 'Quiniela Plus',
  quinielas: 'Quinielas'
};

/**
 * Calcula los números oficiales del Premio Extra del Quini 6:
 * reúne las 18 bolillas de Tradicional Primer Sorteo, La Segunda y Revancha,
 * elimina duplicados (registrando cuáles se repitieron) y los ordena de menor a mayor.
 */
export function computeQuini6PremioExtra(draw) {
  const mods = Array.isArray(draw?.modalidades) ? draw.modalidades : [];
  const baseMods = mods.filter((m) => !/siempre\s*sale|premio\s*extra/i.test(String(m?.nombre || ''))).slice(0, 3);
  if (baseMods.length < 3) return null;

  const counts = new Map();
  for (const m of baseMods) {
    for (const raw of m.bolillas || []) {
      const n = Number(raw);
      if (Number.isNaN(n)) continue;
      counts.set(n, (counts.get(n) || 0) + 1);
    }
  }
  const bolillas = [...counts.keys()].sort((a, b) => a - b);
  const repetidos = [...counts.entries()]
    .filter(([, c]) => c > 1)
    .map(([n]) => n)
    .sort((a, b) => a - b);

  if (bolillas.length === 0) return null;
  return { bolillas, repetidos, totalExtraidos: 18 };
}