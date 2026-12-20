import {
  initTheme,
  fetchResultados,
  startAutoRefresh,
  formatFechaAR,
  formatDateTimeAR,
  formatPozo,
  pad2,
  showToast,
  computeQuini6PremioExtra,
  getGameLogoHtml
} from '/common.js';
import { saveJugada } from '/storage.js';
import { renderProtectedShadow } from '/proteccion.js';

initTheme();

const ORDER = ['quini6', 'lotoPlus', 'telekino', 'brinco', 'loto5', 'laPoceada', 'quinielaPlus'];
const BALL_COLORS = ['c-green', 'c-red', 'c-blue', 'c-teal', 'c-amber', 'c-purple'];

const HERO_SIM_CONFIG = {
  quini6: { count: 6, min: 0, max: 45, label: 'Quini 6' },
  lotoPlus: { count: 6, min: 0, max: 45, label: 'Loto Plus' },
  brinco: { count: 6, min: 0, max: 39, label: 'Brinco' },
  loto5: { count: 5, min: 0, max: 36, label: 'Loto 5 Plus' },
  laPoceada: { count: 8, min: 0, max: 99, label: 'La Poceada' },
  quinielaPlus: { count: 8, min: 0, max: 99, label: 'Quiniela Plus' }
};

let data = null;
let currentGame = 'quini6';
let currentDrawIndex = 0;
let statsGame = 'quini6';
let heroSimGame = 'quini6';
let heroSimCombo = [4, 12, 18, 27, 33, 41];

function ballClass(idx) {
  return BALL_COLORS[idx % BALL_COLORS.length];
}

function getSortedUniqueDraws(game) {
  if (!game) return [];
  const raw = [game.ultimo, ...(game.historico || [])].filter(d => d && d.sorteo);
  const seen = new Set();
  const unique = [];
  for (const d of raw) {
    const s = Number(d.sorteo);
    if (seen.has(s)) continue;
    seen.add(s);
    unique.push(d);
  }
  return unique.sort((a, b) => Number(b.sorteo) - Number(a.sorteo));
}

function renderPremioRow(p) {
  const gStr = String(p.ganadores ?? '').trim();
  const isVacante = p.ganadores === 0 || gStr === '0' || /^vac/i.test(gStr) || /^sin\s*gan/i.test(gStr);
  const isPending = !isVacante && (!gStr || /^(ver extracto|a confirmar|procesando|-|—)$/i.test(gStr));

  let ganHtml;
  let montoMostrado;
  if (isVacante) {
    ganHtml = '<span class="vacante-pill">Vacante</span>';
    montoMostrado = formatPozo(p.pozo && p.pozo !== 'Vacante' ? p.pozo : 'Vacante');
  } else if (isPending) {
    ganHtml = '<span style="color:var(--muted);">A confirmar</span>';
    montoMostrado = p.pozo && !/ver extracto/i.test(p.pozo) ? formatPozo(p.pozo) : 'A confirmar';
  } else {
    const numGan = Number(String(gStr).replace(/\./g, ''));
    ganHtml = !Number.isNaN(numGan) && /^\d+$/.test(String(gStr).replace(/\./g, ''))
      ? numGan.toLocaleString('es-AR')
      : gStr;
    const ind = p.premioIndividual && !/^(—|-|ver extracto)$/i.test(String(p.premioIndividual).trim())
      ? p.premioIndividual
      : p.pozo;
    montoMostrado = ind ? formatPozo(ind) : '-';
  }

  return `
    <tr>
      <td>${p.aciertos}</td>
      <td class="num">${ganHtml}</td>
      <td class="num"><strong>${montoMostrado}</strong></td>
    </tr>
  `;
}

function updateLastUpdatedBadge() {
  const updEl = document.getElementById('last-updated');
  if (updEl && data?.actualizadoEl) {
    updEl.textContent = `Actualizado: ${formatDateTimeAR(data.actualizadoEl)}`;
  }
}

function syncHeroNavActive() {
  document.querySelectorAll('#hero-quick-games [data-jump-game]').forEach((btn) => {
    const active = btn.dataset.jumpGame === currentGame;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function selectGameAndScroll(gameKey) {
  if (!data?.poceados?.[gameKey]) return;
  currentGame = gameKey;
  currentDrawIndex = 0;
  syncHeroNavActive();
  renderGame();
  const target = document.getElementById('detalle-sorteos');
  if (target) {
    const rect = target.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.72 || rect.top < -80) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}

/* ==========================================================================
   HERO QUICK METADATA & BOLILLERO DEL TIMBERO
   ========================================================================== */
function hydrateHeroQuickGames() {
  if (!data?.poceados) return;
  for (const key of ORDER) {
    const metaEl = document.getElementById(`qg-meta-${key}`);
    const g = data.poceados[key];
    if (metaEl && g?.ultimo?.sorteo) {
      metaEl.textContent = `Nº ${g.ultimo.sorteo}`;
    }
  }
  document.querySelectorAll('[data-jump-game]').forEach((btn) => {
    if (btn.dataset.boundJump) return;
    btn.dataset.boundJump = '1';
    btn.addEventListener('click', () => selectGameAndScroll(btn.dataset.jumpGame));
  });
  syncHeroNavActive();
}

function renderHeroSim(animate = false) {
  const ballsWrap = document.getElementById('hero-sim-balls');
  const metaWrap = document.getElementById('hero-sim-meta');
  const labLink = document.getElementById('hero-sim-lab-link');
  if (!ballsWrap) return;

  ballsWrap.classList.toggle('is-8-reels', heroSimCombo.length >= 8);
  ballsWrap.innerHTML = heroSimCombo
    .map((n, idx) => `<div class="slot-reel${animate ? ' is-stopped' : ''}"${animate ? ` style="animation-delay:${idx * 55}ms"` : ''}><span class="slot-reel-num">${pad2(n)}</span></div>`)
    .join('');

  if (metaWrap) {
    const suma = heroSimCombo.reduce((a, b) => a + b, 0);
    const pares = heroSimCombo.filter((n) => n % 2 === 0).length;
    metaWrap.innerHTML = `
      <span class="badge badge-info">Suma: ${suma}</span>
      <span class="badge badge-ultimo">Pares: ${pares} / Impares: ${heroSimCombo.length - pares}</span>
    `;
  }

  if (labLink) {
    labLink.href = `/simulador.html?juego=${encodeURIComponent(heroSimGame)}&nums=${encodeURIComponent(heroSimCombo.join(','))}`;
  }
}

let slotSpinTimer = null;

function generateHeroSimCombo() {
  const cfg = HERO_SIM_CONFIG[heroSimGame] || HERO_SIM_CONFIG.quini6;
  const pool = [];
  for (let n = cfg.min; n <= cfg.max; n++) pool.push(n);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const nextCombo = pool.slice(0, cfg.count).sort((a, b) => a - b);

  const machine = document.getElementById('slot-machine');
  const statusEl = document.getElementById('slot-status');
  const genBtn = document.getElementById('hero-sim-gen');
  const leverBtn = document.getElementById('slot-lever-btn');

  if (!machine) {
    heroSimCombo = nextCombo;
    renderHeroSim(true);
    return;
  }

  clearTimeout(slotSpinTimer);
  machine.classList.add('is-spinning');
  if (statusEl) statusEl.textContent = 'GIRANDO...';
  if (genBtn) genBtn.disabled = true;
  if (leverBtn) leverBtn.disabled = true;

  // Placeholder spinning slots matching target count immediately
  const ballsWrap = document.getElementById('hero-sim-balls');
  if (ballsWrap) {
    ballsWrap.classList.toggle('is-8-reels', cfg.count >= 8);
    ballsWrap.innerHTML = nextCombo
      .map((_, idx) => `<div class="slot-reel is-rolling" style="animation-delay:${idx * 35}ms"><span class="slot-reel-num">${pad2((idx * 13 + Math.floor(Math.random() * 10)) % (cfg.max + 1))}</span></div>`)
      .join('');
  }

  slotSpinTimer = setTimeout(() => {
    heroSimCombo = nextCombo;
    renderHeroSim(true);
    machine.classList.remove('is-spinning');
    if (statusEl) statusEl.textContent = '¡LISTA!';
    if (genBtn) genBtn.disabled = false;
    if (leverBtn) leverBtn.disabled = false;
  }, 520);
}

function initHeroSimulador() {
  const tabs = document.querySelectorAll('[data-hsim-game]');
  tabs.forEach((tab) => {
    if (tab.dataset.boundHsim) return;
    tab.dataset.boundHsim = '1';
    tab.addEventListener('click', () => {
      heroSimGame = tab.dataset.hsimGame;
      tabs.forEach((t) => {
        const active = t.dataset.hsimGame === heroSimGame;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      generateHeroSimCombo();
    });
  });

  const genBtn = document.getElementById('hero-sim-gen');
  if (genBtn && !genBtn.dataset.boundGen) {
    genBtn.dataset.boundGen = '1';
    genBtn.addEventListener('click', generateHeroSimCombo);
  }

  const leverBtn = document.getElementById('slot-lever-btn');
  if (leverBtn && !leverBtn.dataset.boundLever) {
    leverBtn.dataset.boundLever = '1';
    leverBtn.addEventListener('click', generateHeroSimCombo);
  }

  const saveBtn = document.getElementById('hero-sim-save');
  if (saveBtn && !saveBtn.dataset.boundSave) {
    saveBtn.dataset.boundSave = '1';
    saveBtn.addEventListener('click', () => {
      const cfg = HERO_SIM_CONFIG[heroSimGame] || HERO_SIM_CONFIG.quini6;
      saveJugada({
        nombre: `Simulada ${cfg.label}`,
        juego: heroSimGame,
        numeros: [...heroSimCombo]
      });
      showToast('Combinación guardada en Mis Jugadas.');
    });
  }

  renderHeroSim(false);
}

/* ==========================================================================
   PANEL ÚNICO DE RESULTADOS POCEADOS (#hero-quick-games & #sorteos-root)
   Incluye tarjeta oficial de PREMIO EXTRA para Quini 6
   ========================================================================== */
function renderPills() {
  syncHeroNavActive();
}

function renderQuini6ExtraCard(draw) {
  const extra = computeQuini6PremioExtra(draw);
  if (!extra) return { html: '', shadowHtml: '' };

  const repInfo = extra.repetidos.length > 0
    ? `Repetidos entre sorteos (contabilizados una vez): <strong>${extra.repetidos.map(pad2).join(', ')}</strong>.`
    : 'No hubo números repetidos entre las tres modalidades (18 bolillas únicas).';

  const shadowHtml = `
    <div class="bolillas-row">
      ${extra.bolillas.map((n, idx) => `<span class="bolilla sm ${ballClass(idx)}">${pad2(n)}</span>`).join('')}
    </div>
  `;

  const html = `
    <article class="card premio-extra-card" id="mod-card-premio-extra">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h3 class="card-title">Premio Extra (Números combinados)</h3>
            <span class="badge badge-warn">${extra.bolillas.length} números únicos</span>
          </div>
          <p style="margin:4px 0 0;font-size:0.84rem;color:var(--muted);">
            Reúne las 18 bolillas de Tradicional Primer Sorteo, La Segunda y Revancha sin repetir. Participás gratis con los mismos 6 números.
          </p>
        </div>
        <a class="btn btn-outline btn-sm" href="/controlar-boleta.html?juego=quini6">Controlar Premio Extra</a>
      </div>
      <div id="extra-shadow-host"></div>
      <p style="margin:0;font-size:0.82rem;color:var(--text-secondary);">${repInfo}</p>
    </article>
  `;

  return { html, shadowHtml };
}

function renderTelekinoCuponesCard(draw) {
  const cupones = Array.isArray(draw?.cuponesGanadores) ? draw.cuponesGanadores : [];
  if (cupones.length === 0) return { html: '', shadowHtml: '' };

  const shadowHtml = `
    <div class="cupones-grid">
      ${cupones.map((c, idx) => {
        const carton = typeof c === 'object' ? (c.carton ?? c.numero ?? '-') : String(c);
        const premio = typeof c === 'object' && c.premio ? formatPozo(c.premio) : 'Premio especial';
        return `
          <div class="cupon-card">
            <span style="font-size:0.72rem;font-weight:700;color:var(--muted);">Cupón #${idx + 1}</span>
            <span class="cupon-num">Nº ${carton}</span>
            <span class="cupon-premio">${premio}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const html = `
    <article class="card cupones-card" id="mod-card-cupones" style="margin-top:16px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">Cupones Ganadores (Número de Cartón)</h3>
          <p style="margin:4px 0 0;font-size:0.84rem;color:var(--muted);">
            Premios sorteados por número de cartón impreso en el boleto de Telekino.
          </p>
        </div>
      </div>
      <div id="cupones-shadow-host"></div>
    </article>
  `;

  return { html, shadowHtml };
}

function renderGame() {
  const root = document.getElementById('sorteos-root');
  const game = data?.poceados?.[currentGame];
  if (!root || !game) return;

  const draws = getSortedUniqueDraws(game);
  if (draws.length === 0) {
    root.innerHTML = `<div class="card">No hay sorteos disponibles para ${game.nombre}.</div>`;
    return;
  }
  const draw = draws[currentDrawIndex] || draws[0];
  const isLatest = currentDrawIndex === 0;

  const optionsHtml = draws.map((d, idx) =>
    `<option value="${idx}" ${idx === currentDrawIndex ? 'selected' : ''}>Sorteo Nº ${d.sorteo} — ${formatFechaAR(d.fecha)}${idx === 0 ? ' (Último)' : ''}</option>`
  ).join('');

  const desgloseText = typeof game.pozoDesglose === 'string'
    ? game.pozoDesglose
    : (game.pozoDesglose && typeof game.pozoDesglose === 'object'
      ? [
          game.pozoDesglose.plus ? `Plus: ${formatPozo(game.pozoDesglose.plus)}` : '',
          game.pozoDesglose.chance ? `Chance: ${formatPozo(game.pozoDesglose.chance)}` : ''
        ].filter(Boolean).join(' + ')
      : '');

  const pozoShadowHtml = `
    <div class="pozo-box">
      <span class="pozo-label">Pozo Próximo Estimado</span>
      <span class="pozo-value">${formatPozo(game.pozoProximo)}</span>
      ${desgloseText ? `<span class="pozo-breakdown">${desgloseText}</span>` : ''}
    </div>
  `;

  const bannerHtml = `
    <section class="game-banner">
      <div class="banner-left">
        <div class="banner-title-row">
          ${getGameLogoHtml(currentGame, 46, 'game-logo-lg')}
          <h2>${game.nombre}</h2>
        </div>
        <div class="banner-meta">
          <span>Sorteo Nº <strong>${draw.sorteo}</strong></span>
          <span>•</span>
          <span>${formatFechaAR(draw.fecha)}</span>
          ${isLatest ? '<span class="badge badge-ultimo">Último</span>' : '<span class="badge badge-info">Histórico</span>'}
          <span>• Fuente: <a href="${game.fuenteUrl}" target="_blank" rel="noopener noreferrer nofollow">${game.fuente}</a></span>
        </div>
      </div>
      <div class="banner-right">
        <div>
          <label for="historico-select" style="display:block;font-size:0.74rem;font-weight:700;color:var(--muted);margin-bottom:4px;">Ver sorteos anteriores</label>
          <select id="historico-select" class="select-control">${optionsHtml}</select>
        </div>
        <div id="pozo-shadow-host"></div>
      </div>
    </section>
  `;

  const plusChip = draw.numeroPlus !== undefined
    ? `<span class="bolilla plus" title="Número Plus">+${draw.numeroPlus}</span>`
    : '';

  const modShadowPayloads = [];
  const cardsHtml = `
    <div class="cards-grid-2">
      ${(draw.modalidades || []).map((mod, idx) => {
        const modShadowHtml = `
          <div class="bolillas-row">
            ${(mod.bolillas || []).map((n, bIdx) => `<span class="bolilla ${ballClass(bIdx + idx)}">${pad2(n)}</span>`).join('')}
            ${idx === 0 ? plusChip : ''}
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Categoría</th>
                  <th class="num">Ganadores</th>
                  <th class="num">Pozo / Premio</th>
                </tr>
              </thead>
              <tbody>
                ${(mod.premios || []).map(renderPremioRow).join('')}
              </tbody>
            </table>
          </div>
        `;
        modShadowPayloads.push({ idx, html: modShadowHtml });

        return `
          <article class="card" id="mod-card-${idx}">
            <div class="card-header">
              <h3 class="card-title">${mod.nombre}</h3>
              <button type="button" class="collapse-btn" aria-label="Plegar o desplegar modalidad">^</button>
            </div>
            <div class="card-body">
              <div class="mod-shadow-host" data-mod-idx="${idx}"></div>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;

  const extraCard = currentGame === 'quini6' ? renderQuini6ExtraCard(draw) : { html: '', shadowHtml: '' };
  const cuponesCard = currentGame === 'telekino' ? renderTelekinoCuponesCard(draw) : { html: '', shadowHtml: '' };

  root.innerHTML = bannerHtml + cardsHtml + cuponesCard.html + extraCard.html;

  renderProtectedShadow(document.getElementById('pozo-shadow-host'), pozoShadowHtml);
  for (const item of modShadowPayloads) {
    const host = root.querySelector(`.mod-shadow-host[data-mod-idx="${item.idx}"]`);
    if (host) renderProtectedShadow(host, item.html);
  }
  if (extraCard.shadowHtml) {
    renderProtectedShadow(document.getElementById('extra-shadow-host'), extraCard.shadowHtml);
  }
  if (cuponesCard.shadowHtml) {
    renderProtectedShadow(document.getElementById('cupones-shadow-host'), cuponesCard.shadowHtml);
  }

  const sel = document.getElementById('historico-select');
  if (sel) {
    sel.addEventListener('change', (e) => {
      currentDrawIndex = Number(e.target.value);
      renderGame();
    });
  }
  root.querySelectorAll('.collapse-btn').forEach(btn => {
    btn.addEventListener('click', () => btn.closest('.card').classList.toggle('collapsed'));
  });
}

/* ==========================================================================
   ESTADÍSTICAS HISTÓRICAS (#estadisticas)
   ========================================================================== */
function renderEstadisticas() {
  const root = document.getElementById('stats-bars-root');
  const subtitleEl = document.getElementById('stats-subtitle');
  if (!root || !data) return;

  const tabs = document.querySelectorAll('[data-stats-game]');
  tabs.forEach((t) => {
    if (t.dataset.boundStats) return;
    t.dataset.boundStats = '1';
    t.addEventListener('click', () => {
      statsGame = t.dataset.statsGame;
      tabs.forEach((x) => x.classList.toggle('active', x.dataset.statsGame === statsGame));
      renderEstadisticas();
    });
  });

  const freq = new Map();
  if (statsGame === 'quinielas') {
    const qData = data.quinielas || {};
    let totalExtractos = 0;
    for (const prov of Object.values(qData)) {
      const fechas = prov?.fechas;
      if (!fechas || typeof fechas !== 'object') continue;
      for (const dia of Object.values(fechas)) {
        if (!dia || typeof dia !== 'object') continue;
        for (const turno of Object.values(dia)) {
          const ext = Array.isArray(turno?.extracto) ? turno.extracto : [];
          if (ext.length) totalExtractos += 1;
          for (const raw of ext) {
            const digits = String(raw).replace(/\D/g, '');
            if (digits.length < 2) continue;
            const n = Number(digits.slice(-2));
            if (Number.isNaN(n)) continue;
            freq.set(n, (freq.get(n) || 0) + 1);
          }
        }
      }
    }
    if (subtitleEl) {
      subtitleEl.textContent = `Terminaciones de 2 cifras (00–99) en ${totalExtractos} extractos de las 7 provincias cargadas`;
    }
  } else {
    const game = data.poceados?.[statsGame];
    const draws = getSortedUniqueDraws(game);
    for (const d of draws) {
      for (const mod of d.modalidades || []) {
        for (const n of mod.bolillas || []) {
          freq.set(Number(n), (freq.get(Number(n)) || 0) + 1);
        }
      }
    }
    if (subtitleEl) {
      const gName = game?.nombre || statsGame;
      subtitleEl.textContent = `Frecuencia real de ${gName} calculada sobre ${draws.length} sorteos históricos cargados`;
    }
  }

  const top = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 8);

  if (top.length === 0) {
    root.innerHTML = `<p style="margin:0;color:var(--muted);font-size:0.84rem;">Sin datos suficientes para estadísticas.</p>`;
    return;
  }

  const maxCount = top[0][1] || 1;
  root.innerHTML = top.map(([num, count], idx) => `
    <div class="stat-num-row">
      <span class="bolilla sm ${ballClass(idx)}">${pad2(num)}</span>
      <div class="stat-bar-track">
        <div class="stat-bar-fill" style="width:${Math.round((count / maxCount) * 100)}%;"></div>
      </div>
      <span class="stat-count">${count}x</span>
    </div>
  `).join('');
}

function renderAllViews() {
  updateLastUpdatedBadge();
  hydrateHeroQuickGames();
  renderPills();
  renderGame();
  renderEstadisticas();
}

function renderErrorState() {
  const root = document.getElementById('sorteos-root');
  if (root) {
    root.innerHTML = `
      <div class="error-state-card">
        <h3>No pudimos cargar los últimos resultados</h3>
        <p>La fuente de datos tardó más de lo esperado o no hay conexión en este momento.</p>
        <button type="button" class="btn btn-primary" data-retry-load>Reintentar ahora</button>
      </div>
    `;
    root.querySelector('[data-retry-load]')?.addEventListener('click', () => boot(true));
  }
}

function applyFreshSorteosData(freshData) {
  const prevGame = data?.poceados?.[currentGame];
  const prevDraws = getSortedUniqueDraws(prevGame);
  const prevSelectedSorteo = prevDraws[currentDrawIndex]?.sorteo || null;
  const wasViewingLatest = currentDrawIndex === 0;

  data = freshData;

  const nextGame = data?.poceados?.[currentGame];
  const nextDraws = getSortedUniqueDraws(nextGame);
  if (wasViewingLatest || !prevSelectedSorteo) {
    currentDrawIndex = 0;
  } else {
    const idx = nextDraws.findIndex((d) => Number(d.sorteo) === Number(prevSelectedSorteo));
    currentDrawIndex = idx >= 0 ? idx : 0;
  }

  renderAllViews();
}

function bindRefreshButton() {
  const btn = document.getElementById('btn-refresh-resultados');
  if (!btn || btn.dataset.boundRefresh) return;
  btn.dataset.boundRefresh = '1';
  btn.addEventListener('click', () => {
    window.location.reload();
  });
}

async function boot(force = false) {
  initHeroSimulador();
  bindRefreshButton();

  const params = new URLSearchParams(window.location.search);
  const paramJuego = params.get('juego');
  if (paramJuego && ORDER.includes(paramJuego)) {
    currentGame = paramJuego;
  }

  try {
    data = await fetchResultados({ force });
    renderAllViews();
    if (!force) {
      startAutoRefresh((freshData) => {
        applyFreshSorteosData(freshData);
      });
    }
  } catch (err) {
    renderErrorState();
  }
}

boot();
