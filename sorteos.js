import {
  initTheme,
  fetchResultados,
  fetchNoticias,
  startAutoRefresh,
  formatFechaAR,
  formatDateTimeAR,
  formatPozo,
  pad2,
  showToast
} from '/common.js';
import { SUENOS_MAP } from '/suenos-data.js';
import { saveJugada } from '/storage.js';

initTheme();

const ORDER = ['quini6', 'lotoPlus', 'telekino', 'brinco', 'loto5', 'laPoceada', 'quinielaPlus'];
const BALL_COLORS = ['c-green', 'c-red', 'c-blue', 'c-teal', 'c-amber', 'c-purple'];
const TURNO_ORDER = ['previa', 'primera', 'primero', 'matutina', 'vespertina', 'nocturna', 'turista'];
const BENTO_PROVS = [
  { key: 'ciudad', label: 'Ciudad' },
  { key: 'provincia', label: 'Provincia' },
  { key: 'cordoba', label: 'Córdoba' },
  { key: 'santafe', label: 'Santa Fe' }
];

const QC_CONFIG = {
  quini6: { count: 6, min: 0, max: 45, label: 'Tus 6 números (00 al 45)' },
  lotoPlus: { count: 6, min: 0, max: 45, label: 'Tus 6 números (00 al 45)' },
  brinco: { count: 6, min: 0, max: 39, label: 'Tus 6 números (00 al 39)' },
  quinielas: { count: 1, min: 0, max: 9999, label: 'Tu número apostado (1 a 4 cifras)' }
};

const MINI_SIM_CONFIG = {
  quini6: { count: 6, min: 0, max: 45, label: 'Quini 6' },
  lotoPlus: { count: 6, min: 0, max: 45, label: 'Loto Plus' },
  brinco: { count: 6, min: 0, max: 39, label: 'Brinco' },
  loto5: { count: 5, min: 0, max: 36, label: 'Loto 5 Plus' },
  laPoceada: { count: 8, min: 0, max: 99, label: 'La Poceada' }
};

let data = null;
let currentGame = 'quini6';
let currentDrawIndex = 0;

// Bento interactive states
let qcGame = 'quini6';
let bentoProv = 'ciudad';
let bentoTurno = null;
let bentoShowAll20 = false;
let statsGame = 'quini6';
let miniSimCurrent = [4, 12, 18, 27, 33, 41];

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

function ballClass(idx) {
  return BALL_COLORS[idx % BALL_COLORS.length];
}

function summarizeTopPrize(mod) {
  const first = (mod?.premios || [])[0];
  if (!first) return { text: 'Ver extracto', hasWinners: false };
  const gStr = String(first.ganadores ?? '').trim();
  const isVacante = first.ganadores === 0 || gStr === '0' || /^vac/i.test(gStr) || /^sin\s*gan/i.test(gStr);
  if (isVacante) return { text: 'Vacante', hasWinners: false };
  if (!gStr || /^(ver extracto|a confirmar|procesando|-|—)$/i.test(gStr)) {
    return { text: 'A confirmar', hasWinners: false };
  }
  const num = Number(gStr.replace(/\./g, ''));
  const label = !Number.isNaN(num) && /^\d+$/.test(gStr.replace(/\./g, ''))
    ? `${num.toLocaleString('es-AR')} ganador${num === 1 ? '' : 'es'}`
    : gStr;
  return { text: label, hasWinners: true };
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

function selectGameAndScroll(gameKey) {
  if (!data?.poceados?.[gameKey]) return;
  currentGame = gameKey;
  currentDrawIndex = 0;
  renderPills();
  renderGame();
  document.getElementById('detalle-sorteos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ==========================================================================
   HERO QUICK METADATA & QUICK CHECKER
   ========================================================================== */
function hydrateHeroQuickGames() {
  if (!data?.poceados) return;
  for (const key of ['quini6', 'lotoPlus', 'telekino']) {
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
}

function initQuickChecker() {
  const tabs = document.querySelectorAll('[data-qc-game]');
  tabs.forEach((tab) => {
    if (tab.dataset.boundQc) return;
    tab.dataset.boundQc = '1';
    tab.addEventListener('click', () => {
      qcGame = tab.dataset.qcGame;
      tabs.forEach((t) => {
        const active = t.dataset.qcGame === qcGame;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      renderQuickCheckerFields();
      const res = document.getElementById('qc-result');
      if (res) res.innerHTML = '';
    });
  });

  const btn = document.getElementById('qc-verify-btn');
  if (btn && !btn.dataset.boundQcVerify) {
    btn.dataset.boundQcVerify = '1';
    btn.addEventListener('click', runQuickCheck);
  }

  renderQuickCheckerFields();
}

function renderQuickCheckerFields() {
  const cfg = QC_CONFIG[qcGame];
  const selLabel = document.getElementById('qc-selector-label');
  const sel = document.getElementById('qc-selector');
  const numsLabel = document.getElementById('qc-nums-label');
  const wrap = document.getElementById('qc-inputs');
  const fullLink = document.getElementById('qc-full-link');
  if (!sel || !wrap) return;

  if (numsLabel) numsLabel.textContent = cfg.label;
  if (fullLink) fullLink.href = `/controlar-boleta.html?juego=${encodeURIComponent(qcGame)}`;

  if (qcGame === 'quinielas') {
    if (selLabel) selLabel.textContent = 'Jurisdicción';
    const provKeys = ['ciudad', 'provincia', 'santafe', 'cordoba', 'entrerios', 'mendoza', 'corrientes'];
    sel.innerHTML = provKeys.map((k) => {
      const name = data?.quinielas?.[k]?.nombre || k;
      return `<option value="${k}">${name}</option>`;
    }).join('');
    wrap.style.gridTemplateColumns = '1fr';
    wrap.innerHTML = `<input id="qc-q-input" type="text" inputmode="numeric" maxlength="4" class="qc-num-input" style="text-align:left;padding:0 12px;" placeholder="Ej: 4825 (1 a 4 cifras)" aria-label="Número apostado en Quiniela">`;
  } else {
    if (selLabel) selLabel.textContent = 'Nº de Sorteo';
    const draws = getSortedUniqueDraws(data?.poceados?.[qcGame]);
    sel.innerHTML = draws.length
      ? draws.slice(0, 10).map((d) => `<option value="${d.sorteo}">Nº ${d.sorteo} · ${formatFechaAR(d.fecha).slice(0, 5)}</option>`).join('')
      : '<option value="">Cargando sorteos...</option>';

    const placeholders = ['04', '12', '18', '27', '33', '41'];
    wrap.style.gridTemplateColumns = 'repeat(6, minmax(0, 1fr))';
    wrap.innerHTML = Array.from({ length: cfg.count }, (_, i) => `
      <input type="number" inputmode="numeric" min="${cfg.min}" max="${cfg.max}" class="qc-num-input" data-qc-idx="${i}" placeholder="${placeholders[i] || pad2(i + 1)}" aria-label="Número ${i + 1}">
    `).join('');

    // Auto-advance when typing 2 digits
    const inputs = [...wrap.querySelectorAll('.qc-num-input')];
    inputs.forEach((inp, idx) => {
      inp.addEventListener('input', () => {
        if (inp.value.length >= 2 && inputs[idx + 1]) {
          inputs[idx + 1].focus();
        }
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') runQuickCheck();
      });
    });
  }
}

function runQuickCheck() {
  const out = document.getElementById('qc-result');
  if (!data || !out) return showToast('Esperá un instante a que carguen los resultados.');

  if (qcGame === 'quinielas') {
    const raw = (document.getElementById('qc-q-input')?.value || '').trim();
    if (!/^\d{1,4}$/.test(raw)) {
      return showToast('Ingresá entre 1 y 4 dígitos numéricos.');
    }
    const provKey = document.getElementById('qc-selector')?.value || 'ciudad';
    const prov = data.quinielas?.[provKey];
    const fechas = Object.keys(prov?.fechas || {}).sort().reverse();
    const latestFecha = fechas[0];
    const turnos = latestFecha ? prov.fechas[latestFecha] : null;
    if (!turnos) {
      out.innerHTML = `No hay extractos cargados para ${prov?.nombre || provKey}.`;
      return;
    }
    const hitsSummary = [];
    for (const t of Object.values(turnos)) {
      if (!Array.isArray(t.extracto) || t.extracto.length === 0) continue;
      const hits = t.extracto
        .map((num, idx) => ({ num, pos: idx + 1 }))
        .filter((item) => item.num.endsWith(raw));
      if (hits.length > 0) {
        hitsSummary.push(`<strong>${t.nombre}:</strong> ${hits.map(h => `${h.pos}º (${h.num})`).join(', ')}`);
      }
    }
    if (hitsSummary.length > 0) {
      out.innerHTML = `<div style="color:var(--forest);font-weight:700;margin-bottom:4px;">¡Coincidencias encontradas en ${prov.nombre} (${formatFechaAR(latestFecha)})!</div><div>${hitsSummary.join(' · ')}</div>`;
    } else {
      out.innerHTML = `<div>Sin aciertos para el <strong>${raw}</strong> en ${prov.nombre} (${formatFechaAR(latestFecha)}). <a href="/controlar-boleta.html?juego=quinielas&nums=${encodeURIComponent(raw)}&auto=1">Ver detalle por turno →</a></div>`;
    }
    return;
  }

  const cfg = QC_CONFIG[qcGame];
  const inputs = [...document.querySelectorAll('#qc-inputs .qc-num-input')];
  const vals = inputs.map((i) => i.value.trim()).filter((v) => v !== '').map(Number);

  if (vals.length !== cfg.count) {
    return showToast(`Completá los ${cfg.count} números para verificar.`);
  }
  if (new Set(vals).size !== vals.length) {
    return showToast('No repitas números en la misma jugada.');
  }
  if (vals.some((n) => Number.isNaN(n) || n < cfg.min || n > cfg.max)) {
    return showToast(`Los números deben estar entre ${cfg.min} y ${cfg.max}.`);
  }

  const game = data.poceados[qcGame];
  const draws = getSortedUniqueDraws(game);
  const selectedSorteo = Number(document.getElementById('qc-selector')?.value || 0);
  const draw = draws.find((d) => Number(d.sorteo) === selectedSorteo) || draws[0];

  const rows = (draw.modalidades || []).map((mod) => {
    const set = new Set(mod.bolillas);
    const hits = vals.filter((n) => set.has(n));
    const badgeClass = hits.length >= 4 ? 'badge-ultimo' : 'badge-info';
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid var(--border);">
        <span style="font-weight:600;">${mod.nombre}</span>
        <span class="badge ${badgeClass}">${hits.length} acierto${hits.length === 1 ? '' : 's'}</span>
      </div>
    `;
  }).join('');

  const fullUrl = `/controlar-boleta.html?juego=${encodeURIComponent(qcGame)}&nums=${encodeURIComponent(vals.join(','))}&auto=1`;
  out.innerHTML = `
    <div style="font-weight:800;margin-bottom:6px;color:var(--text);">${game.nombre} — Sorteo Nº ${draw.sorteo} (${formatFechaAR(draw.fecha)})</div>
    ${rows}
    <div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
      <span style="font-size:0.78rem;color:var(--muted);">Tus números: ${vals.map(pad2).join(' - ')}</span>
      <a href="${fullUrl}" style="font-weight:700;">Ver bolillas y premios →</a>
    </div>
  `;
}

/* ==========================================================================
   BENTO GRID: QUINI 6, LOTO PLUS, QUINIELAS EN VIVO, TELEKINO/BRINCO, SIM & STATS
   ========================================================================== */
function renderBentoTop() {
  const q6El = document.getElementById('bento-quini6');
  const lpEl = document.getElementById('bento-lotoplus');
  const q6 = data?.poceados?.quini6;
  const lp = data?.poceados?.lotoPlus;

  if (q6El && q6?.ultimo) {
    const d = q6.ultimo;
    const modRows = (d.modalidades || []).map((mod, mIdx) => {
      const shortName = mod.nombre
        .replace('Tradicional Primer Sorteo', 'Tradicional')
        .replace('La Segunda del Quini', 'La Segunda');
      const status = summarizeTopPrize(mod);
      return `
        <div class="mod-compact-row">
          <span class="mod-compact-name">${shortName}:</span>
          <div class="bolillas-row compact">
            ${(mod.bolillas || []).map((n, bIdx) => `<span class="bolilla sm ${ballClass(bIdx + mIdx)}">${pad2(n)}</span>`).join('')}
          </div>
          <span class="mod-compact-status ${status.hasWinners ? 'has-winners' : ''}">${status.text}</span>
        </div>
      `;
    }).join('');

    q6El.innerHTML = `
      <div class="bento-head">
        <div class="bento-title-wrap">
          <span class="qg-icon q6" aria-hidden="true">Q6</span>
          <div>
            <h2 class="bento-title">QUINI 6 — ÚLTIMO SORTEO</h2>
            <div class="bento-subtitle">Sorteo Nº <strong>${d.sorteo}</strong> · ${formatFechaAR(d.fecha)} · Lotería de Santa Fe</div>
          </div>
        </div>
        <span class="jackpot-pill">${formatPozo(q6.pozoProximo)} · Pozo Estimado</span>
      </div>
      <div class="mod-compact-list">${modRows}</div>
      <div class="bento-footer-link">
        <span style="color:var(--muted);font-weight:600;font-size:0.78rem;">4 modalidades + Premio Extra</span>
        <a href="#detalle-sorteos" data-open-detail="quini6">Ver reparto de premios y extracto oficial →</a>
      </div>
    `;
    q6El.querySelector('[data-open-detail]')?.addEventListener('click', (e) => {
      e.preventDefault();
      selectGameAndScroll('quini6');
    });
  }

  if (lpEl && lp?.ultimo) {
    const d = lp.ultimo;
    const mainMod = (d.modalidades || [])[0];
    const extraMods = (d.modalidades || []).slice(1, 4);
    const plusChip = d.numeroPlus !== undefined
      ? `<span class="bolilla sm plus" title="Número Plus">+${d.numeroPlus}</span>`
      : '';

    lpEl.innerHTML = `
      <div class="bento-head">
        <div class="bento-title-wrap">
          <span class="qg-icon lp" aria-hidden="true">LP</span>
          <div>
            <h2 class="bento-title">LOTO PLUS</h2>
            <div class="bento-subtitle">Sorteo Nº <strong>${d.sorteo}</strong> · ${formatFechaAR(d.fecha)}</div>
          </div>
        </div>
        <span class="jackpot-pill">${formatPozo(lp.pozoProximo)}</span>
      </div>

      <div>
        <div style="font-size:0.78rem;font-weight:700;color:var(--muted);margin-bottom:8px;">${mainMod?.nombre || 'Tradicional'} + Número Plus</div>
        <div class="bolillas-row">
          ${(mainMod?.bolillas || []).map((n, idx) => `<span class="bolilla ${ballClass(idx)}">${pad2(n)}</span>`).join('')}
          ${plusChip}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:6px;">
        ${extraMods.map((m) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:0.8rem;padding:6px 10px;background:var(--surface-2);border-radius:8px;">
            <strong>${m.nombre}</strong>
            <span style="font-family:var(--font-mono);color:var(--text-secondary);">${(m.bolillas || []).map(pad2).join(' · ')}</span>
          </div>
        `).join('')}
      </div>

      <div class="bento-footer-link">
        <span style="color:var(--muted);font-weight:600;font-size:0.78rem;">Miércoles y sábados 22:00 hs</span>
        <a href="#detalle-sorteos" data-open-detail="lotoPlus">Ver extracto completo →</a>
      </div>
    `;
    lpEl.querySelector('[data-open-detail]')?.addEventListener('click', (e) => {
      e.preventDefault();
      selectGameAndScroll('lotoPlus');
    });
  }
}

function sortTurnos(keys) {
  return [...keys].sort((a, b) => {
    const ia = TURNO_ORDER.indexOf(a);
    const ib = TURNO_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

function getLatestPublishedTurno(turnosObj) {
  const keys = sortTurnos(Object.keys(turnosObj || {}));
  for (let i = keys.length - 1; i >= 0; i--) {
    const k = keys[i];
    if (Array.isArray(turnosObj[k]?.extracto) && turnosObj[k].extracto.length > 0) return k;
  }
  return keys[0] || null;
}

function renderBentoQuinielas() {
  const el = document.getElementById('bento-quinielas');
  if (!el || !data?.quinielas) return;

  const prov = data.quinielas[bentoProv] || data.quinielas.ciudad;
  const fechas = Object.keys(prov?.fechas || {}).sort().reverse();
  const latestFecha = fechas[0];
  const turnosObj = latestFecha ? prov.fechas[latestFecha] : {};
  const turnoKeys = sortTurnos(Object.keys(turnosObj));

  if (!bentoTurno || !turnosObj[bentoTurno]) {
    bentoTurno = getLatestPublishedTurno(turnosObj);
  }
  const turno = turnosObj[bentoTurno] || turnosObj[turnoKeys[0]];
  const extracto = turno?.extracto || [];

  const provTabs = BENTO_PROVS.map((p) => `
    <button type="button" class="mini-tab ${p.key === bentoProv ? 'active' : ''}" data-bento-prov="${p.key}">${p.label}</button>
  `).join('');

  const turnoTabs = turnoKeys.slice(0, 5).map((k) => {
    const t = turnosObj[k];
    const shortLabel = (t.nombre || k).replace('La ', '').replace('El ', '');
    return `
      <button type="button" class="turno-btn ${k === bentoTurno ? 'active' : ''}" data-bento-turno="${k}">
        ${shortLabel}
        <span>${t.hora || ''}</span>
      </button>
    `;
  }).join('');

  let bodyHtml = `<p style="margin:0;color:var(--muted);font-size:0.86rem;">Sorteo pendiente de publicación oficial.</p>`;
  if (extracto.length > 0) {
    const cabeza = String(extracto[0]);
    const dos = cabeza.padStart(2, '0').slice(-2);
    const sueno = SUENOS_MAP[dos] || '';
    const sliceCount = bentoShowAll20 ? 20 : 5;
    const otherPositions = extracto.slice(1, sliceCount).map((val, idx) => `
      <div class="q-pos-chip"><span>${idx + 2}º</span><span>${val}</span></div>
    `).join('');

    bodyHtml = `
      <div class="q-cabeza-mini">
        <div>
          <div style="font-size:0.72rem;font-weight:700;color:var(--emerald);text-transform:uppercase;">1º A la Cabeza</div>
          <div class="q-cabeza-num">${cabeza}</div>
        </div>
        <div class="q-cabeza-dream">
          <div style="font-weight:700;color:var(--text);">El ${dos}: ${sueno}</div>
          <div style="font-size:0.74rem;color:var(--muted);">${formatFechaAR(latestFecha)}</div>
        </div>
      </div>
      <div class="q-top5-grid">${otherPositions}</div>
      <button type="button" id="bento-toggle-20" class="btn btn-outline btn-sm btn-block">
        ${bentoShowAll20 ? 'Ocultar extracto completo ▲' : 'Ver extracto completo de 20 premios ▼'}
      </button>
    `;
  }

  el.innerHTML = `
    <div class="bento-head">
      <div class="bento-title-wrap">
        <h2 class="bento-title">QUINIELAS EN VIVO</h2>
        <span class="live-badge"><span class="live-dot"></span>HOY</span>
      </div>
    </div>
    <div class="mini-tabs" role="tablist" aria-label="Jurisdicciones de Quiniela">${provTabs}</div>
    <div class="turno-strip" role="tablist" aria-label="Turnos de Quiniela">${turnoTabs}</div>
    ${bodyHtml}
    <div class="bento-footer-link">
      <span style="color:var(--muted);font-size:0.76rem;font-weight:600;">7 provincias + Tabla de Sueños</span>
      <a href="/quinielas.html?prov=${encodeURIComponent(bentoProv)}">Ir a Quinielas →</a>
    </div>
  `;

  el.querySelectorAll('[data-bento-prov]').forEach((btn) => {
    btn.addEventListener('click', () => {
      bentoProv = btn.dataset.bentoProv;
      bentoTurno = null;
      bentoShowAll20 = false;
      renderBentoQuinielas();
    });
  });

  el.querySelectorAll('[data-bento-turno]').forEach((btn) => {
    btn.addEventListener('click', () => {
      bentoTurno = btn.dataset.bentoTurno;
      renderBentoQuinielas();
    });
  });

  el.querySelector('#bento-toggle-20')?.addEventListener('click', () => {
    bentoShowAll20 = !bentoShowAll20;
    renderBentoQuinielas();
  });
}

function renderBentoSecundarios() {
  const el = document.getElementById('bento-secundarios');
  if (!el || !data?.poceados) return;

  const tk = data.poceados.telekino;
  const br = data.poceados.brinco;
  const tkMod = tk?.ultimo?.modalidades?.[0];
  const brMod = br?.ultimo?.modalidades?.[0];

  el.innerHTML = `
    <div class="bento-head">
      <h2 class="bento-title">TELEKINO, BRINCO Y MÁS</h2>
    </div>

    ${tk?.ultimo ? `
      <div class="mini-game-block sky">
        <div class="mini-game-head">
          <span class="mini-game-title">TELEKINO · Nº ${tk.ultimo.sorteo}</span>
          <span class="mini-game-meta">${formatPozo(tk.pozoProximo)}</span>
        </div>
        <div class="bolillas-row compact" style="margin-bottom:8px;">
          ${(tkMod?.bolillas || []).slice(0, 8).map((n, i) => `<span class="bolilla sm ${ballClass(i)}">${pad2(n)}</span>`).join('')}
          ${(tkMod?.bolillas?.length || 0) > 8 ? `<span class="badge badge-info">+${tkMod.bolillas.length - 8} más</span>` : ''}
        </div>
        <a href="#detalle-sorteos" data-open-sec="telekino" style="font-size:0.8rem;font-weight:700;">Ver las 15 bolillas y Rekino →</a>
      </div>
    ` : ''}

    ${br?.ultimo ? `
      <div class="mini-game-block amber">
        <div class="mini-game-head">
          <span class="mini-game-title">BRINCO · Nº ${br.ultimo.sorteo}</span>
          <span class="mini-game-meta">${formatPozo(br.pozoProximo)}</span>
        </div>
        <div class="bolillas-row compact" style="margin-bottom:8px;">
          ${(brMod?.bolillas || []).map((n, i) => `<span class="bolilla sm ${ballClass(i + 2)}">${pad2(n)}</span>`).join('')}
        </div>
        <a href="#detalle-sorteos" data-open-sec="brinco" style="font-size:0.8rem;font-weight:700;">Ver Brinco y Junior Siempre Sale →</a>
      </div>
    ` : ''}

    <div class="mini-game-block">
      <div class="mini-game-head" style="margin-bottom:6px;">
        <span class="mini-game-title">Otros poceados oficiales</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        <button type="button" class="mini-tab" data-open-sec="loto5">Loto 5 Plus</button>
        <button type="button" class="mini-tab" data-open-sec="laPoceada">La Poceada</button>
        <button type="button" class="mini-tab" data-open-sec="quinielaPlus">Quiniela Plus</button>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-open-sec]').forEach((node) => {
    node.addEventListener('click', (e) => {
      e.preventDefault();
      selectGameAndScroll(node.dataset.openSec);
    });
  });
}

function initMiniSimulador() {
  const gameSel = document.getElementById('mini-sim-game');
  const genBtn = document.getElementById('mini-sim-gen');
  const saveBtn = document.getElementById('mini-sim-save');
  const ballsWrap = document.getElementById('mini-sim-balls');
  if (!gameSel || !genBtn || !ballsWrap) return;

  const generateRandom = () => {
    const cfg = MINI_SIM_CONFIG[gameSel.value] || MINI_SIM_CONFIG.quini6;
    const pool = [];
    for (let n = cfg.min; n <= cfg.max; n++) pool.push(n);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    miniSimCurrent = pool.slice(0, cfg.count).sort((a, b) => a - b);
    ballsWrap.innerHTML = miniSimCurrent
      .map((n, idx) => `<span class="bolilla sm ${ballClass(idx)}">${pad2(n)}</span>`)
      .join('');
  };

  if (!genBtn.dataset.boundMiniSim) {
    genBtn.dataset.boundMiniSim = '1';
    genBtn.addEventListener('click', generateRandom);
    gameSel.addEventListener('change', generateRandom);
    saveBtn?.addEventListener('click', () => {
      const cfg = MINI_SIM_CONFIG[gameSel.value] || MINI_SIM_CONFIG.quini6;
      saveJugada({
        nombre: `Suerte rápida ${cfg.label}`,
        juego: gameSel.value,
        numeros: [...miniSimCurrent]
      });
      showToast('Combinación guardada en Mis Jugadas.');
    });
  }
}

function renderEstadisticas() {
  const root = document.getElementById('stats-bars-root');
  if (!root || !data?.poceados) return;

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

  const game = data.poceados[statsGame];
  const draws = getSortedUniqueDraws(game);
  const freq = new Map();
  for (const d of draws) {
    for (const mod of d.modalidades || []) {
      for (const n of mod.bolillas || []) {
        freq.set(n, (freq.get(n) || 0) + 1);
      }
    }
  }

  const top = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 6);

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

/* ==========================================================================
   DETAILED GAME EXPLORER (#game-pills & #sorteos-root)
   ========================================================================== */
function renderPills() {
  const wrap = document.getElementById('game-pills');
  if (!wrap || !data?.poceados) return;
  wrap.innerHTML = ORDER.map(key => {
    const g = data.poceados[key];
    if (!g) return '';
    return `<button type="button" class="game-pill ${key === currentGame ? 'active' : ''}" data-game="${key}">${g.nombre}</button>`;
  }).join('') + `<a class="game-pill" href="/quinielas.html">Quinielas (7 provincias) →</a>`;

  wrap.querySelectorAll('button[data-game]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentGame = btn.dataset.game;
      currentDrawIndex = 0;
      renderPills();
      renderGame();
    });
  });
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

  const bannerHtml = `
    <section class="game-banner">
      <div class="banner-left">
        <h2>${game.nombre}</h2>
        <div class="banner-meta">
          <span>Sorteo Nº <strong>${draw.sorteo}</strong></span>
          <span>•</span>
          <span>${formatFechaAR(draw.fecha)}</span>
          ${isLatest ? '<span class="badge badge-ultimo">Último</span>' : '<span class="badge badge-info">Histórico</span>'}
          <span>• Fuente: <a href="${game.fuenteUrl}" target="_blank" rel="noopener noreferrer">${game.fuente}</a></span>
        </div>
      </div>
      <div class="banner-right">
        <div>
          <label for="historico-select" style="display:block;font-size:0.74rem;font-weight:700;color:var(--muted);margin-bottom:4px;">Ver sorteos anteriores</label>
          <select id="historico-select" class="select-control">${optionsHtml}</select>
        </div>
        <div class="pozo-box">
          <span class="pozo-label">Pozo Próximo Estimado</span>
          <span class="pozo-value">${formatPozo(game.pozoProximo)}</span>
        </div>
      </div>
    </section>
  `;

  const plusChip = draw.numeroPlus !== undefined
    ? `<span class="bolilla plus" title="Número Plus">+${draw.numeroPlus}</span>`
    : '';

  const cardsHtml = `
    <div class="cards-grid-2">
      ${(draw.modalidades || []).map((mod, idx) => `
        <article class="card" id="mod-card-${idx}">
          <div class="card-header">
            <h3 class="card-title">${mod.nombre}</h3>
            <button type="button" class="collapse-btn" aria-label="Plegar o desplegar modalidad">^</button>
          </div>
          <div class="card-body">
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
          </div>
        </article>
      `).join('')}
    </div>
  `;

  root.innerHTML = bannerHtml + cardsHtml;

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

function renderAllViews() {
  updateLastUpdatedBadge();
  hydrateHeroQuickGames();
  initQuickChecker();
  renderBentoTop();
  renderBentoQuinielas();
  renderBentoSecundarios();
  initMiniSimulador();
  renderEstadisticas();
  renderPills();
  renderGame();
}

function renderErrorState() {
  const errorHtml = `
    <div class="error-state-card">
      <h3>No pudimos cargar los últimos resultados</h3>
      <p>La fuente de datos tardó más de lo esperado o no hay conexión en este momento.</p>
      <button type="button" class="btn btn-primary" data-retry-load>Reintentar ahora</button>
    </div>
  `;
  const root = document.getElementById('sorteos-root');
  if (root) root.innerHTML = errorHtml;
  const q6El = document.getElementById('bento-quini6');
  if (q6El) q6El.innerHTML = errorHtml;

  document.querySelectorAll('[data-retry-load]').forEach((btn) => {
    btn.addEventListener('click', () => boot(true));
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadHomeNewsPreview() {
  const grid = document.getElementById('home-news-grid');
  if (!grid) return;
  try {
    const news = await fetchNoticias();
    const top3 = (news.articulos || []).slice(0, 3);
    if (top3.length === 0) return;

    grid.innerHTML = top3.map((item) => {
      const external = /^https?:\/\//i.test(String(item.url || ''));
      const attrs = external ? 'target="_blank" rel="noopener noreferrer"' : '';
      const dt = item.fecha ? new Date(item.fecha) : null;
      const dateStr = dt && !Number.isNaN(dt.getTime())
        ? new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: 'short' }).format(dt)
        : '';

      return `
        <article class="news-card ${item.destacada ? 'featured' : ''}">
          <div class="news-card-meta">
            <span class="badge ${item.destacada ? 'badge-warn' : 'badge-info'}">${escapeHtml(item.etiqueta || 'Actualidad')}</span>
            <time datetime="${escapeHtml(item.fecha || '')}">${dateStr}</time>
          </div>
          <h3 class="news-card-title">
            <a href="${escapeHtml(item.url || '/noticias.html')}" ${attrs}>${escapeHtml(item.titulo)}</a>
          </h3>
          <p class="news-card-summary">${escapeHtml(item.resumen)}</p>
          <div class="news-card-footer">
            <span class="news-source">${escapeHtml(item.fuente || 'Prensa Argentina')}</span>
            <a class="news-read-more" href="${escapeHtml(item.url || '/noticias.html')}" ${attrs}>${external ? 'Leer nota ↗' : 'Ver guía →'}</a>
          </div>
        </article>
      `;
    }).join('');
  } catch {
    grid.innerHTML = `
      <div class="card" style="grid-column:1 / -1;">
        <p style="margin:0;color:var(--muted);">Consultá las novedades y sorteos especiales de fin de año en la sección de <a href="/noticias.html">Noticias</a>.</p>
      </div>
    `;
  }
}

async function boot(force = false) {
  const params = new URLSearchParams(window.location.search);
  const paramJuego = params.get('juego');
  if (paramJuego && ORDER.includes(paramJuego)) {
    currentGame = paramJuego;
  }

  loadHomeNewsPreview();

  try {
    data = await fetchResultados({ force });
    renderAllViews();
    if (!force) {
      startAutoRefresh((freshData) => {
        data = freshData;
        renderAllViews();
      });
    }
  } catch (err) {
    renderErrorState();
  }
}

boot();
