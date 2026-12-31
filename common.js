import { SUENOS } from '/suenos-data.js';
import { decodeResultadosDat, renderProtectedShadow, initAntiCopyProtection } from '/proteccion.js';

const THEME_KEY = 'evt_theme';
const RAW_DAT_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/resultados.dat';
const JSDELIVR_DAT_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/resultados.dat';
const API_DAT_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/resultados.dat?ref=datos';
const RAW_DATOS_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/resultados.json';
const JSDELIVR_DATOS_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/resultados.json';
const API_DATOS_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/resultados.json?ref=datos';
const RAW_NOTICIAS_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/noticias.json';
const JSDELIVR_NOTICIAS_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/noticias.json';
const API_NOTICIAS_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/noticias.json?ref=datos';
const RAW_BLOG_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/blog.json';
const JSDELIVR_BLOG_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/blog.json';
const API_BLOG_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/blog.json?ref=datos';
const RAW_AGENCIAS_URL = 'https://raw.githubusercontent.com/Yashi-IA/El-viejo-timbero/datos/agencias.json';
const JSDELIVR_AGENCIAS_URL = 'https://cdn.jsdelivr.net/gh/Yashi-IA/El-viejo-timbero@datos/agencias.json';
const API_AGENCIAS_URL = 'https://api.github.com/repos/Yashi-IA/El-viejo-timbero/contents/agencias.json?ref=datos';
export const BLOG_PREVIEW_KEY = 'evt_admin_blog_preview';
export const NOTICIAS_PREVIEW_KEY = 'evt_admin_noticias_preview';
export const AGENCIAS_PREVIEW_KEY = 'evt_admin_agencias_preview';

export const ICON_MOON_SVG = '<svg class="ui-icon icon-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
export const ICON_SUN_SVG = '<svg class="ui-icon icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
export const ICON_MENU_SVG = '<svg class="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>';
export const ICON_CLOSE_SVG = '<svg class="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';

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
  initAntiCopyProtection();
}

function applyTheme(theme) {
  const root = document.documentElement;
  const normalized = theme === 'dark' ? 'dark' : 'light';
  root.setAttribute('data-theme', normalized);
  root.style.colorScheme = normalized;
  root.style.backgroundColor = normalized === 'dark' ? '#0B1120' : '#F8F9FA';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', normalized === 'dark' ? '#0B1120' : '#0F766E');
  }
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    if (!btn.querySelector('.icon-sun')) {
      btn.innerHTML = `${ICON_MOON_SVG}${ICON_SUN_SVG}`;
    }
    btn.setAttribute('aria-label', normalized === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
    btn.setAttribute('title', normalized === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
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

  const order = [
    ['quini6', 'Quini 6'],
    ['lotoPlus', 'Loto Plus'],
    ['telekino', 'Telekino'],
    ['brinco', 'Brinco'],
    ['loto5', 'Loto 5 Plus'],
    ['laPoceada', 'La Poceada'],
    ['quinielaPlus', 'Quiniela Plus']
  ];

  const parts = [];
  for (const [key, fallbackLabel] of order) {
    const g = data.poceados[key];
    if (!g) continue;
    const label = g.nombre || fallbackLabel;
    const pozo = g.pozoProximo ? formatPozo(g.pozoProximo) : '';
    const fecha = g.ultimo?.fecha ? formatFechaAR(g.ultimo.fecha) : '';
    const dateHtml = fecha ? `<span class="ticker-date">(${fecha})</span>` : '';
    if (pozo) {
      parts.push(`<span class="ticker-item">${label}: <strong>${pozo}</strong> ${dateHtml}</span>`);
    } else if (fecha) {
      parts.push(`<span class="ticker-item">${label}: <strong>Último ${fecha}</strong></span>`);
    }
  }

  if (parts.length > 0) {
    const groupHtml = parts.join('<span class="ticker-sep">•</span>') + '<span class="ticker-sep">•</span>';
    const marqueeHtml = `<span class="ticker-marquee-track"><span class="ticker-group">${groupHtml}</span><span class="ticker-group" aria-hidden="true">${groupHtml}</span></span>`;
    el.textContent = '';
    renderProtectedShadow(el, marqueeHtml, { inline: true });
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
    menuBtn.innerHTML = ICON_MENU_SVG;
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.innerHTML = open ? ICON_CLOSE_SVG : ICON_MENU_SVG;
    });
  }

  bindQuickSearch('header-search', 'header-search-dropdown');
  bindQuickSearch('mobile-search', 'mobile-search-dropdown');

  // If resultados aren't loaded yet by the page script (e.g. legal pages), hydrate ticker softly
  if (document.getElementById('ticker-text')) {
    fetchResultados().then((d) => updateJackpotTicker(d)).catch(() => {});
  }
}

function parseIsoTimestamp(iso) {
  if (!iso) return 0;
  const normalized = String(iso).trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

let _githubApiBlockedUntil = 0;

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 8500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      if ((res.status === 403 || res.status === 429) && String(url).includes('api.github.com')) {
        _githubApiBlockedUntil = Date.now() + 15 * 60 * 1000;
      }
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    if (!json || typeof json !== 'object' || !json.poceados || !json.quinielas) {
      throw new Error('Estructura de resultados.json inválida');
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDatWithTimeout(url, options = {}, timeoutMs = 8500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      if ((res.status === 403 || res.status === 429) && String(url).includes('api.github.com')) {
        _githubApiBlockedUntil = Date.now() + 15 * 60 * 1000;
      }
      throw new Error(`HTTP ${res.status}`);
    }
    const rawText = await res.text();
    const json = decodeResultadosDat(rawText);
    if (!json || typeof json !== 'object' || !json.poceados || !json.quinielas) {
      throw new Error('Estructura de resultados.dat inválida');
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function getMaxDataFreshnessKey(data) {
  let maxPoceadoDate = '';
  let sumPoceadoSorteos = 0;
  let poceadoCompleteness = 0;

  for (const g of Object.values(data?.poceados || {})) {
    const u = g?.ultimo;
    const f = String(u?.fecha || '');
    const s = Number(u?.sorteo || 0) || 0;
    if (f > maxPoceadoDate) maxPoceadoDate = f;
    sumPoceadoSorteos += s;
    if (g?.pozoProximo && !/confirmar/i.test(String(g.pozoProximo))) poceadoCompleteness += 1;
    if (u?.numeroPlus !== undefined) poceadoCompleteness += 2;
    for (const mod of u?.modalidades || []) {
      poceadoCompleteness += 5;
      for (const p of mod?.premios || []) {
        const gan = String(p?.ganadores ?? '');
        if (gan && !/ver extracto|a confirmar/i.test(gan)) poceadoCompleteness += 3;
        if (p?.pozo && !/a confirmar/i.test(String(p.pozo))) poceadoCompleteness += 1;
      }
    }
  }

  let maxQuinielaDate = '';
  let totalQuinielaTurnos = 0;
  for (const p of Object.values(data?.quinielas || {})) {
    for (const [f, turnosObj] of Object.entries(p?.fechas || {})) {
      if (f > maxQuinielaDate) maxQuinielaDate = f;
      for (const t of Object.values(turnosObj || {})) {
        if (Array.isArray(t?.extracto) && t.extracto.length === 20) {
          totalQuinielaTurnos += 1;
        }
      }
    }
  }

  let latestDateTurnosCount = 0;
  if (maxQuinielaDate) {
    for (const p of Object.values(data?.quinielas || {})) {
      const turnos = p?.fechas?.[maxQuinielaDate] || {};
      for (const t of Object.values(turnos)) {
        if (Array.isArray(t?.extracto) && t.extracto.length === 20) {
          latestDateTurnosCount += 1;
          if (t?.letras) latestDateTurnosCount += 0.1;
        }
      }
    }
  }

  const ts = parseIsoTimestamp(data?.actualizadoEl);
  return {
    maxPoceadoDate,
    sumPoceadoSorteos,
    poceadoCompleteness,
    maxQuinielaDate,
    latestDateTurnosCount,
    totalQuinielaTurnos,
    ts
  };
}

function compareResultadosFreshnessDesc(a, b) {
  const ka = getMaxDataFreshnessKey(a);
  const kb = getMaxDataFreshnessKey(b);
  if (kb.maxPoceadoDate !== ka.maxPoceadoDate) return kb.maxPoceadoDate.localeCompare(ka.maxPoceadoDate);
  if (kb.sumPoceadoSorteos !== ka.sumPoceadoSorteos) return kb.sumPoceadoSorteos - ka.sumPoceadoSorteos;
  if (kb.maxQuinielaDate !== ka.maxQuinielaDate) return kb.maxQuinielaDate.localeCompare(ka.maxQuinielaDate);
  if (kb.latestDateTurnosCount !== ka.latestDateTurnosCount) return kb.latestDateTurnosCount - ka.latestDateTurnosCount;
  if (kb.totalQuinielaTurnos !== ka.totalQuinielaTurnos) return kb.totalQuinielaTurnos - ka.totalQuinielaTurnos;
  if (kb.poceadoCompleteness !== ka.poceadoCompleteness) return kb.poceadoCompleteness - ka.poceadoCompleteness;
  return kb.ts - ka.ts;
}

function sanitizeClientDraw(gameKey, draw) {
  if (!draw || !Array.isArray(draw.modalidades)) return draw;
  let cuponesGanadores = Array.isArray(draw.cuponesGanadores) ? [...draw.cuponesGanadores] : [];
  const modalidades = draw.modalidades.map((mod) => {
    const mName = String(mod?.nombre || '');
    const seen = new Set();
    let premios = (Array.isArray(mod?.premios) ? mod.premios : []).filter((p) => {
      if (!p || typeof p !== 'object') return false;
      const k = String(p.aciertos || '').trim().toLowerCase();
      if (k && seen.has(k)) return false;
      if (seen.size > 0 && /a confirmar/i.test(String(p.ganadores ?? '')) && /a confirmar/i.test(String(p.premioIndividual ?? ''))) return false;
      if (k) seen.add(k);
      return true;
    });

    if (gameKey === 'brinco' && /tradicional/i.test(mName)) {
      const reg = [];
      const est = [];
      for (const p of premios) {
        if (/cupones\s*ganadores|sueldos?\s*1\s*a[ñn]o|est[íi]mulo/i.test(String(p.aciertos || ''))) {
          est.push({ ...p, aciertos: 'Estímulo Agenciero' });
        } else {
          reg.push(p);
        }
      }
      premios = [...reg, ...est];
    } else if (gameKey === 'brinco' && /junior/i.test(mName)) {
      premios = premios.map((p) => {
        const hasPozo = p.pozo && !/^(vacante|a confirmar|-|—)$/i.test(String(p.pozo).trim());
        const isVac = p.ganadores === 0 || /^vac/i.test(String(p.ganadores ?? '').trim());
        if (isVac && hasPozo) {
          return {
            ...p,
            ganadores: 'A confirmar',
            premioIndividual: p.premioIndividual && !/^vac/i.test(String(p.premioIndividual).trim()) ? p.premioIndividual : 'A confirmar'
          };
        }
        return p;
      });
    } else if (gameKey === 'telekino' && /rekino/i.test(mName)) {
      const main = premios[0] ? { ...premios[0] } : null;
      if (main && /^15\s+aciertos$/i.test(String(main.aciertos || '').trim())) {
        main.aciertos = '14 aciertos';
      }
      if (cuponesGanadores.length === 0 && premios.length > 1) {
        const cands = [];
        for (let i = 1; i < premios.length && cands.length < 5; i++) {
          const r = premios[i];
          const n = Number(String(r?.ganadores ?? '').replace(/\./g, '').trim());
          if (Number.isInteger(n) && n >= 10000 && r?.pozo && !/a confirmar|vacante/i.test(String(r.pozo))) {
            cands.push({
              carton: String(n).padStart(6, '0'),
              premio: r.premioIndividual && !/a confirmar|vacante/i.test(String(r.premioIndividual)) ? r.premioIndividual : r.pozo
            });
          }
        }
        if (cands.length === 5) cuponesGanadores = cands;
      }
      premios = main ? [main] : [];
    }

    return { ...mod, premios };
  });

  return {
    ...draw,
    ...(cuponesGanadores.length > 0 ? { cuponesGanadores } : {}),
    modalidades
  };
}

function sanitizeResultadosClient(data) {
  if (!data?.poceados) return data;
  for (const [k, g] of Object.entries(data.poceados)) {
    if (!g || typeof g !== 'object') continue;
    if (g.ultimo) g.ultimo = sanitizeClientDraw(k, g.ultimo);
    if (Array.isArray(g.historico)) {
      g.historico = g.historico.map(h => sanitizeClientDraw(k, h));
    }
  }
  return data;
}

let _cacheResultados = null;
let _inflightResultados = null;

export async function fetchResultados({ force = false, includeApi = true } = {}) {
  if (!force && _cacheResultados) return _cacheResultados;
  if (!force && _inflightResultados) return _inflightResultados;

  const loadPromise = (async () => {
    const ts = Date.now();
    const datSources = [
      fetchDatWithTimeout(`${RAW_DAT_URL}?t=${ts}`, { cache: 'no-store' }, 8500),
      fetchDatWithTimeout(`${JSDELIVR_DAT_URL}?t=${ts}`, { cache: 'no-store' }, 7500)
    ];
    const jsonSources = [
      fetchJsonWithTimeout(`${RAW_DATOS_URL}?t=${ts}`, { cache: 'no-store' }, 8500),
      fetchJsonWithTimeout(`${JSDELIVR_DATOS_URL}?t=${ts}`, { cache: 'no-store' }, 7500)
    ];

    if (force && includeApi && Date.now() >= _githubApiBlockedUntil) {
      datSources.unshift(
        fetchDatWithTimeout(
          API_DAT_URL,
          { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json' } },
          7500
        )
      );
      jsonSources.unshift(
        fetchJsonWithTimeout(
          API_DATOS_URL,
          { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json' } },
          7500
        )
      );
    }

    const [datSettled, jsonSettled] = await Promise.all([
      Promise.allSettled(datSources),
      Promise.allSettled(jsonSources)
    ]);

    const candidates = [
      ...datSettled
        .filter(r => r.status === 'fulfilled' && r.value)
        .map(r => ({ data: r.value, isDat: true })),
      ...jsonSettled
        .filter(r => r.status === 'fulfilled' && r.value)
        .map(r => ({ data: r.value, isDat: false }))
    ];

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const diff = compareResultadosFreshnessDesc(a.data, b.data);
        if (diff !== 0) return diff;
        return a.isDat === b.isDat ? 0 : (a.isDat ? -1 : 1);
      });
      _cacheResultados = sanitizeResultadosClient(candidates[0].data);
      updateJackpotTicker(_cacheResultados);
      return _cacheResultados;
    }

    if (!force && includeApi && Date.now() >= _githubApiBlockedUntil) {
      const apiSettled = await Promise.allSettled([
        fetchDatWithTimeout(
          API_DAT_URL,
          { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json' } },
          7500
        ),
        fetchJsonWithTimeout(
          API_DATOS_URL,
          { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json' } },
          7500
        )
      ]);
      const apiCandidates = [
        ...(apiSettled[0].status === 'fulfilled' && apiSettled[0].value ? [{ data: apiSettled[0].value, isDat: true }] : []),
        ...(apiSettled[1].status === 'fulfilled' && apiSettled[1].value ? [{ data: apiSettled[1].value, isDat: false }] : [])
      ];
      if (apiCandidates.length > 0) {
        apiCandidates.sort((a, b) => {
          const diff = compareResultadosFreshnessDesc(a.data, b.data);
          if (diff !== 0) return diff;
          return a.isDat === b.isDat ? 0 : (a.isDat ? -1 : 1);
        });
        _cacheResultados = sanitizeResultadosClient(apiCandidates[0].data);
        updateJackpotTicker(_cacheResultados);
        return _cacheResultados;
      }
    }

    // Fallback: copias estáticas locales (.dat y .json), eligiendo la más fresca
    const localSettled = await Promise.allSettled([
      fetchDatWithTimeout(`/resultados.dat?t=${Date.now()}`, { cache: 'no-store' }, 5000),
      fetchJsonWithTimeout(`/resultados.json?t=${Date.now()}`, { cache: 'no-store' }, 6000)
    ]);
    const localCandidates = [
      ...(localSettled[0].status === 'fulfilled' && localSettled[0].value ? [{ data: localSettled[0].value, isDat: true }] : []),
      ...(localSettled[1].status === 'fulfilled' && localSettled[1].value ? [{ data: localSettled[1].value, isDat: false }] : [])
    ];

    if (localCandidates.length > 0) {
      localCandidates.sort((a, b) => {
        const diff = compareResultadosFreshnessDesc(a.data, b.data);
        if (diff !== 0) return diff;
        return a.isDat === b.isDat ? 0 : (a.isDat ? -1 : 1);
      });
      if (!_cacheResultados) _cacheResultados = sanitizeResultadosClient(localCandidates[0].data);
      updateJackpotTicker(_cacheResultados);
      return _cacheResultados;
    }

    if (_cacheResultados) return _cacheResultados;
    throw new Error('No se pudo cargar resultados desde ninguna fuente');
  })();

  if (!force) {
    _inflightResultados = loadPromise.finally(() => {
      _inflightResultados = null;
    });
    return _inflightResultados;
  }

  return loadPromise;
}

async function fetchGenericJson(url, validator, timeoutMs = 7000, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', ...options, signal: controller.signal });
    if (!res.ok) {
      if ((res.status === 403 || res.status === 429) && String(url).includes('api.github.com')) {
        _githubApiBlockedUntil = Date.now() + 15 * 60 * 1000;
      }
      throw new Error(`HTTP ${res.status}`);
    }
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

  const reqs = [
    fetchGenericJson(`${RAW_NOTICIAS_URL}?t=${ts}`, isValid, 7000),
    fetchGenericJson(`${JSDELIVR_NOTICIAS_URL}?t=${ts}`, isValid, 6000)
  ];
  if (Date.now() >= _githubApiBlockedUntil) {
    reqs.unshift(fetchGenericJson(API_NOTICIAS_URL, isValid, 6500, { headers: { Accept: 'application/vnd.github.raw+json' } }));
  }

  const settled = await Promise.allSettled(reqs);

  const valid = settled
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value);

  if (valid.length > 0) {
    valid.sort((a, b) => parseIsoTimestamp(b.actualizadoEl) - parseIsoTimestamp(a.actualizadoEl));
    _cacheNoticias = valid[0];
    return _cacheNoticias;
  }

  _cacheNoticias = await fetchGenericJson(`/noticias.json?t=${Date.now()}`, isValid, 5000);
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

  const reqs = [
    fetchGenericJson(`${RAW_BLOG_URL}?t=${ts}`, isValid, 7000),
    fetchGenericJson(`${JSDELIVR_BLOG_URL}?t=${ts}`, isValid, 6000)
  ];
  if (Date.now() >= _githubApiBlockedUntil) {
    reqs.unshift(fetchGenericJson(API_BLOG_URL, isValid, 6500, { headers: { Accept: 'application/vnd.github.raw+json' } }));
  }

  const settled = await Promise.allSettled(reqs);

  const valid = settled
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value);

  if (valid.length > 0) {
    valid.sort((a, b) => parseIsoTimestamp(b.actualizadoEl) - parseIsoTimestamp(a.actualizadoEl));
    _cacheBlog = valid[0];
    return _cacheBlog;
  }

  _cacheBlog = await fetchGenericJson(`/blog.json?t=${Date.now()}`, isValid, 5000);
  return _cacheBlog;
}

let _cacheAgencias = null;
export async function fetchAgencias({ force = false, ignorePreview = false } = {}) {
  if (!ignorePreview) {
    try {
      const rawPreview = localStorage.getItem(AGENCIAS_PREVIEW_KEY);
      if (rawPreview) {
        const parsed = JSON.parse(rawPreview);
        if (parsed && Array.isArray(parsed.agencias)) {
          return { ...parsed, _isPreview: true };
        }
      }
    } catch (_) {
      // Ignorar borrador local corrupto
    }
  }

  if (!force && _cacheAgencias) return _cacheAgencias;
  const isValid = (j) => j && typeof j === 'object' && Array.isArray(j.agencias);
  const ts = Date.now();

  const reqs = [
    fetchGenericJson(`${RAW_AGENCIAS_URL}?t=${ts}`, isValid, 6000),
    fetchGenericJson(`${JSDELIVR_AGENCIAS_URL}?t=${ts}`, isValid, 5000)
  ];
  if (Date.now() >= _githubApiBlockedUntil) {
    reqs.unshift(fetchGenericJson(API_AGENCIAS_URL, isValid, 6000, { headers: { Accept: 'application/vnd.github.raw+json' } }));
  }

  const settled = await Promise.allSettled(reqs);

  const valid = settled
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value);

  if (valid.length > 0) {
    valid.sort((a, b) => parseIsoTimestamp(b.actualizadoEl) - parseIsoTimestamp(a.actualizadoEl));
    _cacheAgencias = valid[0];
    return _cacheAgencias;
  }

  try {
    _cacheAgencias = await fetchGenericJson(`/agencias.json?t=${Date.now()}`, isValid, 5000);
    return _cacheAgencias;
  } catch (_) {
    return { actualizadoEl: null, agencias: [] };
  }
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
      const nextData = await fetchResultados({ force: true, includeApi: false });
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

  const timer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      checkNow();
    }
  }, intervalMs);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheckAt >= 15000) {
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

export const JUEGO_LOGOS = {
  quini6: '/assets/logos/quini6.svg',
  lotoPlus: '/assets/logos/loto-plus.svg',
  telekino: '/assets/logos/telekino.svg',
  brinco: '/assets/logos/brinco.svg',
  loto5: '/assets/logos/loto5.svg',
  laPoceada: '/assets/logos/la-poceada.svg',
  quinielaPlus: '/assets/logos/quiniela-plus.svg',
  quinielas: '/assets/logos/quinielas.svg'
};

export function getGameLogoHtml(gameKey, size = 24, cls = 'game-logo-badge') {
  const src = JUEGO_LOGOS[gameKey];
  if (!src) return '';
  const alt = JUEGO_LABELS[gameKey] || gameKey;
  return `<img class="${cls}" src="${src}" alt="${alt}" width="${size}" height="${size}" loading="lazy" decoding="async">`;
}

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