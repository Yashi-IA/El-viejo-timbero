import {
  initTheme,
  pad2,
  showToast,
  fetchResultados,
  formatFechaAR,
  computeQuini6PremioExtra,
  JUEGO_LOGOS,
  JUEGO_LABELS
} from '/common.js';
import { saveJugada } from '/storage.js';
import { initAgencyFinder } from '/agencias-finder.js?v=20261221c';
import { SUENOS, SUENOS_MAP } from '/suenos-data.js';
import {
  GAME_MATH,
  shuffleUniform,
  hypergeom,
  formatProb,
  analizarExclusividad,
  analizarHistorialJuego,
  analizarHistorialQuiniela,
  simularMonteCarlo,
  simularPackMonteCarlo,
  simularMonteCarloQuiniela,
  generarPackWheeling,
  infoQuinielaCifras,
  interpretarPremonicion
} from '/probabilidad.js';

initTheme();

const ICON_LOCK_SVG = '<svg class="ui-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const ICON_UNLOCK_SVG = '<svg class="ui-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>';

const CONFIGS = {
  quini6: { count: 6, min: 0, max: 45, label: 'Quini 6' },
  lotoPlus: { count: 6, min: 0, max: 45, label: 'Loto Plus' },
  brinco: { count: 6, min: 0, max: 39, label: 'Brinco' },
  loto5: { count: 5, min: 0, max: 36, label: 'Loto 5 Plus' },
  laPoceada: { count: 8, min: 0, max: 99, label: 'La Poceada' },
  quinielaPlus: { count: 8, min: 0, max: 99, label: 'Quiniela Plus' }
};

const QUINIELA_PROV_LABELS = {
  todas: 'Todas las jurisdicciones',
  ciudad: 'Ciudad (CABA)',
  provincia: 'Provincia de Buenos Aires',
  santafe: 'Santa Fe',
  cordoba: 'Córdoba',
  entrerios: 'Entre Ríos',
  mendoza: 'Mendoza',
  corrientes: 'Corrientes'
};

const TURNO_LABELS = {
  previa: 'La Previa',
  primera: 'La Primera',
  matutina: 'Matutina',
  vespertina: 'Vespertina',
  nocturna: 'Nocturna'
};

const ALCANCE_LABELS = {
  1: 'A la cabeza (1º)',
  5: 'A los 5',
  10: 'A los 10',
  20: 'A los 20'
};

const MATCH_TYPE_LABELS = {
  exacto: { label: 'Coincidencia directa', cls: 'badge-ultimo' },
  sinonimo: { label: 'Asociación tradicional', cls: 'badge-info' },
  difuso: { label: 'Búsqueda aproximada', cls: 'badge-warn' },
  cabala: { label: 'Cábala por nombre', cls: 'badge-neutral' }
};

const BALL_COLORS = ['c-green', 'c-red', 'c-blue', 'c-teal', 'c-amber', 'c-purple'];
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

// Estado global del simulador
let activeGame = 'quini6';
let activeTab = 'estrategia';
let locked = [];
let currentCombo = [];

let qCifras = 4;
let qAlcance = 1;
let qNumero = '4825';
let qProv = 'todas';

let lastPremResult = null;
let cachedResultados = null;
let resultadosPromise = null;

let wheelSelected = new Set();
let lastWheelPack = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function randomDigits(len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += shuffleUniform(DIGITS)[0];
  }
  return out;
}

async function getResultadosCached() {
  if (cachedResultados) return cachedResultados;
  if (!resultadosPromise) {
    resultadosPromise = fetchResultados()
      .then((d) => {
        cachedResultados = d;
        return d;
      })
      .catch((err) => {
        resultadosPromise = null;
        throw err;
      });
  }
  return resultadosPromise;
}

function syncGameLogo(gameKey) {
  const logoImg = document.getElementById('sim-game-logo');
  if (!logoImg) return;
  const src = JUEGO_LOGOS[gameKey];
  if (src) {
    logoImg.onerror = () => {
      logoImg.style.display = 'none';
      logoImg.hidden = true;
    };
    logoImg.hidden = false;
    logoImg.style.display = '';
    logoImg.alt = JUEGO_LABELS[gameKey] || gameKey;
    logoImg.src = src;
  } else {
    logoImg.removeAttribute('src');
    logoImg.style.display = 'none';
    logoImg.hidden = true;
  }
}

function calibrateSumSlider(gameKey) {
  const slider = document.getElementById('sim-suma');
  const valEl = document.getElementById('sim-suma-val');
  const hintEl = document.getElementById('sim-suma-hint');
  if (!slider || !valEl) return;

  const math = GAME_MATH[gameKey];
  if (!math) return;

  slider.min = '0';
  slider.max = String(math.sumMax);
  slider.step = math.sumMax > 400 ? '10' : '5';
  slider.value = '0';
  valEl.textContent = 'Sin límite';

  if (hintEl) {
    hintEl.textContent = `Rango: ${math.sumMin}–${math.sumMax} · Zona promedio teórica: ~${math.sumCenter}`;
  }
}

function updateSumSliderLabel() {
  const slider = document.getElementById('sim-suma');
  const valEl = document.getElementById('sim-suma-val');
  if (!slider || !valEl) return;
  const math = GAME_MATH[activeGame];
  const v = Number(slider.value);
  if (v === 0) {
    valEl.textContent = 'Sin límite';
  } else {
    valEl.textContent = math ? `~${v} (± 25) · Teórico ${math.sumCenter}` : `± ${v}`;
  }
}

function setActiveTab(tabKey) {
  if (activeGame === 'quinielas' && tabKey === 'wheeling') {
    tabKey = 'estrategia';
  }
  activeTab = tabKey;

  document.querySelectorAll('.sim-tab-btn[data-tab]').forEach((btn) => {
    const isSelected = btn.dataset.tab === tabKey;
    btn.classList.toggle('active', isSelected);
    btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  });

  ['estrategia', 'radar', 'lab', 'wheeling'].forEach((key) => {
    const panel = document.getElementById(`sim-panel-${key}`);
    if (panel) panel.hidden = key !== tabKey;
  });

  if (tabKey === 'radar') {
    renderRadar();
  } else if (tabKey === 'wheeling' && activeGame !== 'quinielas') {
    renderWheelGrid();
  }
}

function syncModeVisibility() {
  const isQuiniela = activeGame === 'quinielas';

  const poceadosEl = document.getElementById('sim-mode-poceados');
  const quinielaEl = document.getElementById('sim-mode-quiniela');
  if (poceadosEl) poceadosEl.hidden = isQuiniela;
  if (quinielaEl) quinielaEl.hidden = !isQuiniela;

  const estPoc = document.getElementById('sim-estrategia-poceados');
  const estQui = document.getElementById('sim-estrategia-quiniela');
  if (estPoc) estPoc.hidden = isQuiniela;
  if (estQui) estQui.hidden = !isQuiniela;

  const tab1Label = document.getElementById('sim-tab-label-estrategia');
  if (tab1Label) {
    tab1Label.textContent = isQuiniela ? 'Riesgo y Varianza' : 'Estrategias y Filtros';
  }

  const wheelTabBtn = document.getElementById('sim-tab-btn-wheeling');
  if (wheelTabBtn) wheelTabBtn.hidden = isQuiniela;

  const radarQBar = document.getElementById('sim-radar-q-bar');
  if (radarQBar) radarQBar.hidden = !isQuiniela;

  const histDesc = document.getElementById('sim-lab-hist-desc');
  if (histDesc) {
    histDesc.textContent = isQuiniela
      ? 'Evaluá tu número en todas las fechas y turnos recientes de la jurisdicción elegida.'
      : 'Evaluá tu jugada actual contra todos los sorteos disponibles en el historial cargado.';
  }

  if (isQuiniela && activeTab === 'wheeling') {
    setActiveTab('estrategia');
  }

  // Re-render premonición action buttons if a result is already displayed
  if (lastPremResult) {
    renderPremonicionResult(lastPremResult);
  }
}

// ============================================================================
// MODO POCEADOS
// ============================================================================

function readSlots() {
  return [...document.querySelectorAll('#sim-slots input')]
    .map((i) => i.value.trim())
    .filter((v) => v !== '')
    .map(Number)
    .filter((n) => !Number.isNaN(n));
}

function renderSlots() {
  const cfg = CONFIGS[activeGame];
  if (!cfg) return;
  const wrap = document.getElementById('sim-slots');
  if (!wrap) return;

  wrap.innerHTML = Array.from({ length: cfg.count }, (_, i) => `
    <div class="lock-slot">
      <input type="number" min="${cfg.min}" max="${cfg.max}" class="num-box" data-slot="${i}" value="${currentCombo[i] !== '' && currentCombo[i] !== undefined ? pad2(currentCombo[i]) : ''}" placeholder="--" aria-label="Bolilla ${i + 1}">
      <button type="button" class="lock-btn ${locked[i] ? 'locked' : ''}" data-lock="${i}">${locked[i] ? `${ICON_LOCK_SVG} Fijo` : `${ICON_UNLOCK_SVG} Libre`}</button>
    </div>
  `).join('');

  wrap.querySelectorAll('input[data-slot]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.dataset.slot);
      if (inp.value === '') {
        currentCombo[idx] = '';
      } else {
        let val = Number(inp.value);
        if (val < cfg.min) val = cfg.min;
        if (val > cfg.max) val = cfg.max;
        currentCombo[idx] = val;
      }
      updateStatsAndPreview();
    });
  });

  wrap.querySelectorAll('button[data-lock]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.lock);
      const inp = wrap.querySelector(`input[data-slot="${idx}"]`);
      if (inp.value === '' && !locked[idx]) {
        showToast('Ingresá un número antes de bloquearlo.');
        return;
      }
      currentCombo[idx] = inp.value === '' ? '' : Number(inp.value);
      locked[idx] = !locked[idx];
      renderSlots();
      updateStatsAndPreview();
    });
  });
}

function updateStatsAndPreview() {
  const cfg = CONFIGS[activeGame];
  const math = GAME_MATH[activeGame];
  if (!cfg || !math) return;

  const nums = readSlots();
  const preview = document.getElementById('sim-visual-ticket');
  const stats = document.getElementById('sim-stats');

  if (preview) {
    if (nums.length > 0) {
      const sorted = [...nums].sort((a, b) => a - b);
      preview.innerHTML = `
        <div class="sim-ticket-label">Tu boleta simulada (${cfg.label})</div>
        <div class="bolillas-row compact">
          ${sorted.map((n, idx) => `<span class="bolilla ${BALL_COLORS[idx % BALL_COLORS.length]}">${pad2(n)}</span>`).join('')}
        </div>
      `;
    } else {
      preview.innerHTML = `<div class="sim-ticket-label">Tocá "Armar con filtros" o "Azar puro" para crear tu boleta</div>`;
    }
  }

  if (stats) {
    const uniqueValid = Array.from(new Set(nums.filter((n) => Number.isInteger(n) && n >= cfg.min && n <= cfg.max)));
    if (uniqueValid.length === cfg.count) {
      const suma = uniqueValid.reduce((a, b) => a + b, 0);
      const pares = uniqueValid.filter((n) => n % 2 === 0).length;
      const mid = Math.floor((cfg.min + cfg.max) / 2);
      const altos = uniqueValid.filter((n) => n > mid).length;
      const probMayor = formatProb(hypergeom(math.N, math.k, math.m, math.k));
      const excl = analizarExclusividad(uniqueValid, activeGame);
      const levelClass = excl.nivel === 'Alta' ? 'is-high' : excl.nivel === 'Media' ? 'is-mid' : 'is-low';

      const alertsHtml = excl.alertas.length > 0
        ? `
          <details class="sim-excl-details">
            <summary>Ver ${excl.alertas.length} ${excl.alertas.length === 1 ? 'alerta de sesgo' : 'alertas de sesgo'} detectadas</summary>
            <ul>
              ${excl.alertas.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}
            </ul>
          </details>
        `
        : '';

      stats.innerHTML = `
        <div class="sim-stats-badges">
          <span class="badge badge-info">Suma: ${suma}&nbsp;<small class="sim-teorico-note">(teórico ~${math.sumCenter})</small></span>
          <span class="badge badge-ultimo">Pares ${pares} / Impares ${uniqueValid.length - pares}</span>
          <span class="badge badge-warn">Altos ${altos} / Bajos ${uniqueValid.length - altos}</span>
          <span class="badge badge-neutral">Premio mayor: ${escapeHtml(probMayor.oneIn)}</span>
        </div>
        <div class="sim-excl-box">
          <div class="sim-excl-top">
            <span class="sim-excl-title">Índice de Exclusividad</span>
            <span class="sim-excl-score ${levelClass}">${excl.score}/100 · ${excl.nivel}</span>
          </div>
          <div class="sim-excl-bar" role="progressbar" aria-valuenow="${excl.score}" aria-valuemin="0" aria-valuemax="100" aria-label="Índice de exclusividad">
            <span class="sim-excl-fill ${levelClass}" style="width:${excl.score}%"></span>
          </div>
          <p class="sim-excl-summary">${escapeHtml(excl.resumen)}</p>
          ${alertsHtml}
        </div>
      `;
    } else if (nums.length > 0) {
      stats.innerHTML = `<p class="sim-muted-note" style="margin:0;">Completá ${cfg.count} números distintos entre ${pad2(cfg.min)} y ${pad2(cfg.max)} para ver el análisis matemático.</p>`;
    } else {
      stats.innerHTML = '';
    }
  }
}

function getFixedAndPool() {
  const cfg = CONFIGS[activeGame];
  const exclRaw = document.getElementById('sim-excluir')?.value.trim() || '';
  const excluded = new Set(exclRaw ? exclRaw.split(/[\s,;]+/).map(Number).filter((n) => !Number.isNaN(n)) : []);

  const inputs = [...document.querySelectorAll('#sim-slots input')];
  const fixedMap = new Map();
  const fixedValues = new Set();
  inputs.forEach((inp, idx) => {
    if (locked[idx] && inp.value !== '') {
      const val = Number(inp.value);
      if (Number.isInteger(val) && val >= cfg.min && val <= cfg.max && !fixedValues.has(val)) {
        fixedMap.set(idx, val);
        fixedValues.add(val);
      }
    }
  });

  const pool = [];
  for (let n = cfg.min; n <= cfg.max; n++) {
    if (!excluded.has(n) && !fixedValues.has(n)) pool.push(n);
  }
  return { cfg, fixedMap, pool, needed: cfg.count - fixedMap.size };
}

function buildCandidate(cfg, fixedMap, pick) {
  const candidate = [];
  let pIdx = 0;
  for (let i = 0; i < cfg.count; i++) {
    candidate.push(fixedMap.has(i) ? fixedMap.get(i) : pick[pIdx++]);
  }
  return candidate;
}

function generate(useFilters) {
  if (activeGame === 'quinielas') {
    generateQuinielaRandom();
    return;
  }

  const { cfg, fixedMap, pool, needed } = getFixedAndPool();
  if (pool.length < needed) {
    return showToast('Excluiste demasiados números para completar la jugada.');
  }

  const parityPref = document.getElementById('sim-paridad')?.value || 'any';
  const rangePref = document.getElementById('sim-rango')?.value || 'any';
  const targetSum = Number(document.getElementById('sim-suma')?.value || 0);
  const mid = Math.floor((cfg.min + cfg.max) / 2);

  let best = null;
  const attempts = useFilters ? 400 : 1;

  for (let t = 0; t < attempts; t++) {
    const shuffled = shuffleUniform(pool);
    const pick = shuffled.slice(0, needed);
    const candidate = buildCandidate(cfg, fixedMap, pick);

    if (!useFilters) {
      best = candidate;
      break;
    }

    const pares = candidate.filter((n) => n % 2 === 0).length;
    const altos = candidate.filter((n) => n > mid).length;
    const suma = candidate.reduce((a, b) => a + b, 0);

    const okPar =
      parityPref === 'any' ||
      (parityPref === 'equilibrado' && Math.abs(pares - (cfg.count - pares)) <= 2) ||
      (parityPref === 'mas_pares' && pares > cfg.count / 2) ||
      (parityPref === 'mas_impares' && pares < cfg.count / 2);

    const okRan =
      rangePref === 'any' ||
      (rangePref === 'equilibrado' && Math.abs(altos - (cfg.count - altos)) <= 2) ||
      (rangePref === 'altos' && altos > cfg.count / 2) ||
      (rangePref === 'bajos' && altos < cfg.count / 2);

    const okSum = targetSum === 0 || Math.abs(suma - targetSum) <= 25;

    if (okPar && okRan && okSum) {
      best = candidate;
      break;
    }
    best = candidate;
  }

  currentCombo = best;
  renderSlots();
  updateStatsAndPreview();
}

async function applyStrategyProfile(profile) {
  if (activeGame === 'quinielas') return;
  const { cfg, fixedMap, pool, needed } = getFixedAndPool();
  if (pool.length < needed) {
    return showToast('Excluiste demasiados números para completar la jugada.');
  }

  const parSel = document.getElementById('sim-paridad');
  const ranSel = document.getElementById('sim-rango');
  const sumSlider = document.getElementById('sim-suma');

  if (profile === 'azar') {
    if (parSel) parSel.value = 'any';
    if (ranSel) ranSel.value = 'any';
    if (sumSlider) sumSlider.value = '0';
    updateSumSliderLabel();
    generate(false);
    showToast('Perfil Azar Puro aplicado (aleatoriedad uniforme).');
    return;
  }

  if (profile === 'antisesgos') {
    let bestCand = null;
    let bestScore = -1;
    for (let t = 0; t < 350; t++) {
      const pick = shuffleUniform(pool).slice(0, needed);
      const cand = buildCandidate(cfg, fixedMap, pick);
      const res = analizarExclusividad(cand, activeGame);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestCand = cand;
      }
      if (res.score >= 86) break;
    }
    currentCombo = bestCand;
    renderSlots();
    updateStatsAndPreview();
    showToast(`Perfil Anti-Sesgos aplicado (Exclusividad: ${bestScore}/100).`);
    return;
  }

  if (profile === 'equilibrio') {
    const math = GAME_MATH[activeGame];
    let target = math.sumCenter;
    try {
      const data = await getResultadosCached();
      const hist = analizarHistorialJuego(data?.poceados?.[activeGame], activeGame);
      if (hist.sumaPromedio > 0) target = hist.sumaPromedio;
    } catch {
      // fallback a centro teórico
    }
    const step = Number(sumSlider?.step || 5);
    const snapped = Math.min(math.sumMax, Math.max(step, Math.round(target / step) * step));
    if (parSel) parSel.value = 'equilibrado';
    if (ranSel) ranSel.value = 'equilibrado';
    if (sumSlider) sumSlider.value = String(snapped);
    updateSumSliderLabel();
    generate(true);
    showToast(`Perfil Equilibrio Histórico aplicado (suma objetivo ~${snapped}).`);
    return;
  }

  if (profile === 'mix') {
    try {
      const data = await getResultadosCached();
      const hist = analizarHistorialJuego(data?.poceados?.[activeGame], activeGame);
      const poolSet = new Set(pool);
      const hotPool = shuffleUniform(hist.calientes.map((x) => x.num).filter((n) => poolSet.has(n)));
      const coldPool = shuffleUniform(hist.frios.map((x) => x.num).filter((n) => poolSet.has(n)));
      const half = Math.ceil(needed / 2);
      const picked = [];
      const pickedSet = new Set();

      for (const n of hotPool) {
        if (picked.length >= half) break;
        if (!pickedSet.has(n)) {
          picked.push(n);
          pickedSet.add(n);
        }
      }
      for (const n of coldPool) {
        if (picked.length >= needed) break;
        if (!pickedSet.has(n)) {
          picked.push(n);
          pickedSet.add(n);
        }
      }
      if (picked.length < needed) {
        for (const n of shuffleUniform(pool)) {
          if (picked.length >= needed) break;
          if (!pickedSet.has(n)) {
            picked.push(n);
            pickedSet.add(n);
          }
        }
      }

      currentCombo = buildCandidate(cfg, fixedMap, picked);
      renderSlots();
      updateStatsAndPreview();
      showToast('Perfil Mix Calientes + Fríos aplicado.');
    } catch {
      generate(false);
      showToast('No se pudo cargar el historial; se generó al azar puro.');
    }
  }
}

function fixNumberInPoceados(num, labelText) {
  const cfg = CONFIGS[activeGame];
  if (!cfg) return;
  if (num < cfg.min || num > cfg.max) {
    showToast(`El ${pad2(num)} está fuera del rango de ${cfg.label} (${pad2(cfg.min)}–${pad2(cfg.max)}).`);
    return;
  }

  const existingIdx = currentCombo.findIndex((v) => v !== '' && Number(v) === num);
  if (existingIdx !== -1) {
    locked[existingIdx] = true;
    renderSlots();
    updateStatsAndPreview();
    showToast(`El ${pad2(num)} ya estaba en tu boleta y quedó fijado con candado.`);
    return;
  }

  // Buscar primer casillero vacío o primer casillero libre (sin candado)
  let targetIdx = currentCombo.findIndex((v, i) => !locked[i] && (v === '' || v === undefined));
  if (targetIdx === -1) {
    targetIdx = locked.findIndex((isLocked) => !isLocked);
  }
  if (targetIdx === -1) {
    showToast('Todos los casilleros están bloqueados con candado. Liberá uno primero.');
    return;
  }

  currentCombo[targetIdx] = num;
  locked[targetIdx] = true;
  renderSlots();
  updateStatsAndPreview();
  showToast(labelText || `Fijaste el ${pad2(num)} en tu boleta.`);
}

// ============================================================================
// MODO QUINIELA TRADICIONAL
// ============================================================================

function syncQuinielaUI() {
  document.querySelectorAll('#sim-q-cifras-group .sim-seg-btn').forEach((btn) => {
    const isAct = Number(btn.dataset.cifras) === qCifras;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
  });

  const alcanceSel = document.getElementById('sim-q-alcance');
  if (alcanceSel) alcanceSel.value = String(qAlcance);

  const displayEl = document.getElementById('sim-q-display');
  if (displayEl) displayEl.textContent = qNumero || '—';

  const inputEl = document.getElementById('sim-q-input');
  if (inputEl && document.activeElement !== inputEl) {
    inputEl.value = qNumero;
  }

  renderQuinielaStats();
  if (activeGame === 'quinielas') {
    renderQuinielaVarianza();
  }
}

function setQuinielaCifras(newCifras) {
  qCifras = Math.max(1, Math.min(4, Number(newCifras) || 4));
  const clean = String(qNumero || '').replace(/\D/g, '');
  if (clean.length > qCifras) {
    qNumero = clean.slice(-qCifras);
  } else if (clean.length < qCifras) {
    qNumero = randomDigits(qCifras - clean.length) + clean;
  } else {
    qNumero = clean;
  }
  syncQuinielaUI();
}

function generateQuinielaRandom() {
  qNumero = randomDigits(qCifras);
  syncQuinielaUI();
}

function invertOrRedoblonaQuiniela() {
  const clean = String(qNumero || '').replace(/\D/g, '');
  if (!clean) {
    generateQuinielaRandom();
    return;
  }
  if (clean.length === 1) {
    const companion = randomDigits(1);
    qCifras = 2;
    qNumero = clean + companion;
    syncQuinielaUI();
    showToast(`Armado de 2 cifras: ${qNumero} (${SUENOS_MAP[qNumero] || 'Quiniela'}).`);
    return;
  }

  const reversed = clean.split('').reverse().join('');
  if (reversed !== clean) {
    const prev = qNumero;
    qNumero = reversed;
    syncQuinielaUI();
    showToast(`Número invertido: ${prev} → ${qNumero}`);
  } else {
    // Palíndromo: generar redoblona recreativa de 2 cifras
    let companion = randomDigits(2);
    if (companion === clean.slice(-2)) companion = randomDigits(2);
    const main2 = clean.slice(-2);
    showToast(`Capicúa (${clean}). Redoblona sugerida: ${main2} (${SUENOS_MAP[main2] || ''}) con ${companion} (${SUENOS_MAP[companion] || ''}).`);
  }
}

function renderQuinielaStats() {
  const container = document.getElementById('sim-quiniela-stats');
  if (!container) return;

  const info = infoQuinielaCifras(qNumero, qAlcance);
  if (!info) {
    container.innerHTML = `<p class="sim-muted-note" style="margin:0;">Ingresá un número válido de 1 a 4 cifras para calcular pagos y probabilidades.</p>`;
    return;
  }

  const suenoText = info.ultimasDosCifras
    ? `${info.ultimasDosCifras} — ${SUENOS_MAP[info.ultimasDosCifras] || 'Sin referencia'}`
    : 'Disponible desde 2 cifras';

  const pagoStr = Number.isInteger(info.pagoEfectivo)
    ? `$ ${info.pagoEfectivo.toLocaleString('es-AR')}`
    : `$ ${info.pagoEfectivo.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  container.innerHTML = `
    <div class="sim-q-kpi-grid">
      <div class="sim-q-kpi">
        <span class="sim-q-kpi-label">Pago por cada $1</span>
        <strong class="sim-q-kpi-val">${pagoStr}</strong>
        <span class="sim-q-kpi-sub">${escapeHtml(ALCANCE_LABELS[info.ubicaciones])}</span>
      </div>
      <div class="sim-q-kpi">
        <span class="sim-q-kpi-label">RTP teórico real</span>
        <strong class="sim-q-kpi-val">${info.rtpPct}%</strong>
        <span class="sim-q-kpi-sub">Ventaja banca: ${info.ventajaBancaPct}%</span>
      </div>
      <div class="sim-q-kpi">
        <span class="sim-q-kpi-label">Probabilidad exacta</span>
        <strong class="sim-q-kpi-val">${escapeHtml(info.probAlMenosUno.oneIn)}</strong>
        <span class="sim-q-kpi-sub">${escapeHtml(info.probAlMenosUno.pct)} por sorteo</span>
      </div>
      <div class="sim-q-kpi">
        <span class="sim-q-kpi-label">Tabla de los Sueños</span>
        <strong class="sim-q-kpi-val sim-q-kpi-dream">${escapeHtml(suenoText)}</strong>
        <span class="sim-q-kpi-sub">Últimas 2 cifras</span>
      </div>
    </div>
  `;
}

function renderQuinielaVarianza() {
  const container = document.getElementById('sim-q-varianza-content');
  if (!container) return;

  const currentInfo = infoQuinielaCifras(qNumero || '0'.repeat(qCifras), qAlcance);
  const rows = [1, 2, 3, 4].map((c) => {
    const sample = '0'.repeat(c);
    const inf = infoQuinielaCifras(sample, qAlcance);
    const isCurr = c === qCifras;
    return `
      <tr class="${isCurr ? 'sim-row-highlight' : ''}">
        <td><strong>${c} ${c === 1 ? 'cifra' : 'cifras'}</strong>${isCurr ? ' <span class="badge badge-ultimo">Activa</span>' : ''}</td>
        <td>${inf.pagoCabeza.toLocaleString('es-AR')}x</td>
        <td>${escapeHtml(inf.pagoFmt)}</td>
        <td><strong>${inf.rtpPct}%</strong></td>
        <td>${inf.ventajaBancaPct}%</td>
        <td>${escapeHtml(inf.probAlMenosUno.oneIn)} (${escapeHtml(inf.probAlMenosUno.pct)})</td>
      </tr>
    `;
  }).join('');

  const rachasHtml = currentInfo
    ? currentInfo.rachasSinAcertar.map((r) => {
        const pctBar = Math.max(0, Math.min(100, Math.round(r.p * 1000) / 10));
        return `
          <div class="sim-racha-row">
            <div class="sim-racha-meta">
              <span><strong>${r.sorteos} sorteos seguidos</strong> sin acertar</span>
              <span class="sim-mono-val">${escapeHtml(r.pct)}</span>
            </div>
            <div class="sim-excl-bar">
              <span class="sim-excl-fill is-mid" style="width:${pctBar}%"></span>
            </div>
          </div>
        `;
      }).join('')
    : '';

  container.innerHTML = `
    <div class="sim-varianza-grid">
      <div>
        <h3 style="margin:0 0 6px;font-size:1rem;">Eficiencia comparativa por cantidad de cifras</h3>
        <p class="sim-muted-note" style="margin:0 0 12px;">El RTP (retorno teórico al jugador) depende de la cantidad de cifras, no del alcance: jugar a 1 o 2 cifras devuelve 70% a largo plazo, mientras que a 4 cifras baja a 35%.</p>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Modalidad</th>
                <th>Cabeza</th>
                <th>En ${escapeHtml(ALCANCE_LABELS[qAlcance])}</th>
                <th>RTP</th>
                <th>Banca</th>
                <th>Prob. de acierto</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>

      <div class="sim-racha-box">
        <h3 style="margin:0 0 6px;font-size:1rem;">Calculadora de rachas sin acertar</h3>
        <p class="sim-muted-note" style="margin:0 0 12px;">Probabilidad matemática de atravesar una racha negativa jugando <strong>${qCifras} ${qCifras === 1 ? 'cifra' : 'cifras'}</strong> ${escapeHtml(ALCANCE_LABELS[qAlcance].toLowerCase())}:</p>
        <div class="sim-racha-list">${rachasHtml}</div>
      </div>
    </div>
  `;
}

// ============================================================================
// LECTOR DE PREMONICIONES Y SUEÑOS
// ============================================================================

function getSuenoSvg(numRaw) {
  const num = pad2(Number(numRaw) || 0);
  const st = 'stroke="#6b4423" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"';
  const fl = 'fill="#6b4423"';
  const map = {
    '01': `<path d="M24 10c0 0-9 10.5-9 17a9 9 0 0 0 18 0c0-6.5-9-17-9-17Z" ${st}/><path d="M20 27a4 4 0 0 0 4 4" ${st}/>`,
    '05': `<path d="M15 24l-1-9 6 4h8l6-4-1 9a9 9 0 0 1-18 0Z" ${st}/><circle cx="20.5" cy="24.5" r="1.3" ${fl}/><circle cx="27.5" cy="24.5" r="1.3" ${fl}/><path d="M22.5 28h3l-1.5 1.8L22.5 28Z" ${fl}/>`,
    '06': `<circle cx="16.5" cy="19.5" r="2.6" ${st}/><circle cx="21.5" cy="14.5" r="2.6" ${st}/><circle cx="26.5" cy="14.5" r="2.6" ${st}/><circle cx="31.5" cy="19.5" r="2.6" ${st}/><path d="M24 23c-4 0-7.5 3.6-7.5 7.4 0 2.5 1.8 4.1 4 4.1 1.4 0 2.3-.8 3.5-.8s2.1.8 3.5.8c2.2 0 4-1.6 4-4.1C31.5 26.6 28 23 24 23Z" ${st}/>`,
    '14': `<path d="M16 12h16l-2 13a6 6 0 0 1-12 0l-2-13Z" ${st}/><path d="M24 31v7M19 38h10" ${st}/><path d="M17.5 19h13" ${st}/>`,
    '15': `<circle cx="24" cy="17" r="5.5" ${st}/><path d="M14 36a10 10 0 0 1 20 0" ${st}/>`,
    '16': `<circle cx="24" cy="28" r="8.5" ${st}/><path d="M24 11l4.5 5-4.5 3.5L19.5 16 24 11Z" ${st}/>`,
    '21': `<circle cx="24" cy="16" r="5" ${st}/><path d="M15 36l9-12 9 12H15Z" ${st}/>`,
    '24': `<path d="M24 11l9 7-3 14H18l-3-14 9-7Z" ${st}/><path d="M21 21h6M20 27h8" ${st}/>`,
    '31': `<circle cx="24" cy="24" r="5.5" ${st}/><path d="M24 11v3M24 34v3M11 24h3M34 24h3M14.8 14.8l2.1 2.1M31.1 31.1l2.1 2.1M33.2 14.8l-2.1 2.1M16.9 31.1l-2.1 2.1" ${st}/>`,
    '32': `<rect x="11" y="16" width="26" height="16" rx="2.5" ${st}/><circle cx="24" cy="24" r="3.5" ${st}/><circle cx="15.5" cy="20" r="1" ${fl}/><circle cx="32.5" cy="28" r="1" ${fl}/>`,
    '45': `<path d="M16 12h16l-1.5 11.5a6.5 6.5 0 0 1-13 0L16 12Z" ${st}/><path d="M24 30v8M18.5 38h11" ${st}/>`,
    '48': `<path d="M24 12a9 9 0 0 0-9 9c0 3 1.4 5.5 3.5 7.2V33h11v-4.8c2.1-1.7 3.5-4.2 3.5-7.2a9 9 0 0 0-9-9Z" ${st}/><circle cx="20.5" cy="21" r="1.6" ${fl}/><circle cx="27.5" cy="21" r="1.6" ${fl}/><path d="M22 33v3M26 33v3" ${st}/>`,
    '50': `<path d="M12 28c0-7 5.5-11 12-11s12 4 12 11a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4Z" ${st}/><path d="M19 20l2 3M24 18l1 4M29 20l-1 3" ${st}/>`,
    '79': `<rect x="12" y="19" width="24" height="10" rx="5" ${st}/><circle cx="19" cy="24" r="1.8" ${fl}/><circle cx="29" cy="24" r="1.8" ${fl}/>`,
    '81': `<circle cx="24" cy="20" r="2.8" ${st}/><circle cx="24" cy="14" r="2.8" ${st}/><circle cx="18.8" cy="17.8" r="2.8" ${st}/><circle cx="29.2" cy="17.8" r="2.8" ${st}/><circle cx="20.8" cy="23.5" r="2.8" ${st}/><circle cx="27.2" cy="23.5" r="2.8" ${st}/><path d="M24 27v10" ${st}/>`,
    '92': `<path d="M24 13v22M13 24h22" stroke="#7c2d3e" stroke-width="3.2" stroke-linecap="round"/>`,
    '95': `<circle cx="17.5" cy="24.5" r="5" ${st}/><circle cx="30.5" cy="24.5" r="5" ${st}/><path d="M22.5 24.5h3M12.5 23l-1.5-3M35.5 23l1.5-3" ${st}/>`
  };
  const inner = map[num] || `<path d="M24 12l3.3 6.7 7.4 1.1-5.3 5.2 1.2 7.4L24 28.9l-6.6 3.5 1.2-7.4-5.3-5.2 7.4-1.1L24 12Z" ${st}/>`;
  return `<span class="sim-sueno-medallion" aria-hidden="true"><svg class="sim-sueno-svg" viewBox="0 0 48 48" width="44" height="44">${inner}</svg></span>`;
}

function renderPremonicionResult(res) {
  lastPremResult = res;
  const box = document.getElementById('sim-prem-result');
  if (!box || !res) return;

  const { principal, sugerencias } = res;
  const numInt = Number(principal.num);
  const tag = MATCH_TYPE_LABELS[principal.matchType] || MATCH_TYPE_LABELS.cabala;

  let actionsHtml = '';
  if (activeGame === 'quinielas') {
    const combo4 = (() => {
      const curr2 = String(qNumero || '00').replace(/\D/g, '').slice(-2).padStart(2, '0');
      return `${curr2}${principal.num}`;
    })();
    actionsHtml = `
      <div class="sim-prem-actions">
        <button type="button" class="btn btn-amber sim-prem-fix-full" data-prem-action="q-term" data-num="${principal.num}">Cargar terminación (${principal.num})</button>
        <button type="button" class="btn btn-outline btn-sm" data-prem-action="q-4" data-num="${principal.num}">Combinar en 4 cifras (${combo4})</button>
      </div>
    `;
  } else {
    const cfg = CONFIGS[activeGame];
    if (numInt <= cfg.max) {
      actionsHtml = `
        <div class="sim-prem-actions">
          <button type="button" class="btn btn-amber sim-prem-fix-full" data-prem-action="poc-fix" data-num="${numInt}">Fijar ${principal.num} en mi boleta</button>
        </div>
      `;
    } else {
      const reduced = numInt % (cfg.max + 1);
      const reducedStr = pad2(reduced);
      actionsHtml = `
        <div class="sim-prem-range-warn">
          El <strong>${principal.num}</strong> supera el máximo de ${escapeHtml(cfg.label)} (${pad2(cfg.max)}).
        </div>
        <div class="sim-prem-actions">
          <button type="button" class="btn btn-amber sim-prem-fix-full" data-prem-action="poc-fix" data-num="${reduced}">Fijar equivalente (${reducedStr})</button>
          <button type="button" class="btn btn-outline btn-sm" data-prem-action="go-quiniela" data-num="${principal.num}">Pasar a Quiniela (${principal.num})</button>
        </div>
      `;
    }
  }

  const sugsHtml = (sugerencias || []).length > 0
    ? `
      <div class="sim-prem-sugs-ref">
        <span class="sim-prem-sugs-title">Significado de los sueños</span>
        <div class="sim-prem-sugs-table">
          ${sugerencias.slice(0, 4).map((s) => `
            <button type="button" class="sim-prem-sugs-row" data-prem-sug="${escapeHtml(s.num)}" title="${escapeHtml(s.motivo || '')}">
              <strong>${escapeHtml(s.num)}</strong>
              <span>${escapeHtml(s.nombre)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `
    : '';

  box.innerHTML = `
    <div class="sim-prem-card-ref">
      <div class="sim-prem-ref-head">
        <div>
          <div class="sim-prem-ref-title">${escapeHtml(principal.num)} — ${escapeHtml(principal.nombre)}</div>
          <span class="sim-prem-ref-sub">${escapeHtml(tag.label)}</span>
        </div>
        ${getSuenoSvg(principal.num)}
      </div>
      ${actionsHtml}
    </div>
    ${sugsHtml}
  `;
}

function handlePremonicionQuery(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) {
    showToast('Escribí una palabra, objeto, animal o sueño para interpretar.');
    return;
  }
  const res = interpretarPremonicion(text, SUENOS);
  renderPremonicionResult(res);
}

// ============================================================================
// PESTAÑA 2: RADAR HISTÓRICO
// ============================================================================

async function renderRadar() {
  const box = document.getElementById('sim-radar-content');
  if (!box) return;
  box.innerHTML = `<div class="sim-loading-note">Analizando extractos históricos...</div>`;

  try {
    const data = await getResultadosCached();
    if (activeGame === 'quinielas') {
      renderRadarQuiniela(box, data);
    } else {
      renderRadarPoceado(box, data);
    }
  } catch {
    box.innerHTML = `<div class="result-box">No se pudieron cargar los datos históricos en este momento.</div>`;
  }
}

function renderRadarPoceado(box, data) {
  const cfg = CONFIGS[activeGame];
  const gameData = data?.poceados?.[activeGame];
  if (!gameData) {
    box.innerHTML = `<div class="result-box">No hay historial cargado para ${escapeHtml(cfg.label)}.</div>`;
    return;
  }

  const stats = analizarHistorialJuego(gameData, activeGame);
  const chi = stats.chiCuadrado;

  box.innerHTML = `
    <div class="sim-radar-meta-line">
      <span>Muestra analizada: <strong>${stats.totalSorteos} sorteos</strong> (${stats.totalExtracciones} extracciones de ${escapeHtml(cfg.label)}). Tocá cualquier número para fijarlo en tu boleta.</span>
    </div>

    <div class="sim-radar-grid">
      <div class="sim-radar-card">
        <h4>Números calientes (más frecuentes)</h4>
        <div class="sim-radar-chips">
          ${stats.calientes.map((item) => `
            <button type="button" class="sim-radar-chip is-hot" data-radar-num="${item.num}">
              <strong>${pad2(item.num)}</strong>
              <span>${item.count}x</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="sim-radar-card">
        <h4>Números fríos (menos frecuentes)</h4>
        <div class="sim-radar-chips">
          ${stats.frios.map((item) => `
            <button type="button" class="sim-radar-chip is-cold" data-radar-num="${item.num}">
              <strong>${pad2(item.num)}</strong>
              <span>${item.count}x</span>
            </button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="sim-radar-metrics-grid">
      <div class="sim-radar-card">
        <h4>Distribución Pares vs. Impares</h4>
        <div class="sim-split-bar" aria-label="Pares ${stats.paresPct}% vs Impares ${stats.imparesPct}%">
          <div class="sim-split-left" style="width:${stats.paresPct}%">Pares ${stats.paresPct}%</div>
          <div class="sim-split-right" style="width:${stats.imparesPct}%">Impares ${stats.imparesPct}%</div>
        </div>
        <p class="sim-muted-note" style="margin:8px 0 0;">Referencia teórica en un bolillero uniforme: ~50% / 50%.</p>
      </div>

      <div class="sim-radar-card">
        <h4>Promedio de suma histórico vs. teórico</h4>
        <div class="sim-radar-sum-row">
          <div>
            <div class="sim-radar-big">${stats.sumaPromedio}</div>
            <span class="sim-muted-note">Histórico (teórico: ${stats.sumaTeorica})</span>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="btn-radar-apply-sum" data-sum="${stats.sumaPromedio}">Aplicar al slider</button>
        </div>
        ${stats.escalaSumaNota ? `<p class="sim-muted-note" style="margin:8px 0 0;">${escapeHtml(stats.escalaSumaNota)}</p>` : ''}
      </div>
    </div>

    <div class="sim-chi-box">
      <div class="sim-chi-head">
        <strong>Prueba de uniformidad Chi-Cuadrado (χ²)</strong>
        <span class="badge ${chi.esNormal ? 'badge-ultimo' : 'badge-warn'}">${chi.esNormal ? 'Dentro del ruido normal' : 'Variación muestral'}</span>
      </div>
      <p style="margin:6px 0 0;font-size:0.86rem;color:var(--text-secondary);">
        ${escapeHtml(chi.lectura)} <span class="sim-mono-inline">(χ² = ${chi.stat}, gl = ${chi.df}, p ≈ ${chi.pApprox})</span>
      </p>
    </div>
  `;
}

function renderRadarQuiniela(box, data) {
  const stats = analizarHistorialQuiniela(data?.quinielas, qProv);
  const provLabel = QUINIELA_PROV_LABELS[qProv] || qProv;

  if (stats.totalTurnos === 0) {
    box.innerHTML = `<div class="result-box">No hay extractos recientes disponibles para ${escapeHtml(provLabel)}.</div>`;
    return;
  }

  box.innerHTML = `
    <div class="sim-radar-meta-line">
      <span>Muestra analizada en <strong>${escapeHtml(provLabel)}</strong>: <strong>${stats.totalTurnos} turnos</strong> en ${stats.totalFechas} fechas recientes. Tocá cualquier terminación para cargarla en tu jugada.</span>
    </div>

    <div class="sim-radar-grid">
      <div class="sim-radar-card">
        <h4>Calientes a la cabeza (1º premio)</h4>
        <div class="sim-radar-chips">
          ${stats.calientesCabeza.map((item) => `
            <button type="button" class="sim-radar-chip is-hot" data-radar-qnum="${item.num}" title="${escapeHtml(SUENOS_MAP[item.num] || '')}">
              <strong>${item.num}</strong>
              <span>${item.count}x</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="sim-radar-card">
        <h4>Fríos a la cabeza (menos salidas)</h4>
        <div class="sim-radar-chips">
          ${stats.friosCabeza.map((item) => `
            <button type="button" class="sim-radar-chip is-cold" data-radar-qnum="${item.num}" title="${escapeHtml(SUENOS_MAP[item.num] || '')}">
              <strong>${item.num}</strong>
              <span>${item.count}x</span>
            </button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="sim-radar-metrics-grid">
      <div class="sim-radar-card">
        <h4>Calientes a los 20 premios</h4>
        <div class="sim-radar-chips">
          ${stats.calientes20.map((item) => `
            <button type="button" class="sim-radar-chip is-hot" data-radar-qnum="${item.num}" title="${escapeHtml(SUENOS_MAP[item.num] || '')}">
              <strong>${item.num}</strong>
              <span>${item.count}x</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="sim-radar-card">
        <h4>Pares vs. Impares (Cabezas)</h4>
        <div class="sim-split-bar">
          <div class="sim-split-left" style="width:${stats.paresCabezaPct}%">Pares ${stats.paresCabezaPct}%</div>
          <div class="sim-split-right" style="width:${stats.imparesCabezaPct}%">Impares ${stats.imparesCabezaPct}%</div>
        </div>
        <p class="sim-muted-note" style="margin:8px 0 0;">Las extracciones de Quiniela son independientes: las frecuencias pasadas sirven solo como registro histórico y no alteran la probabilidad futura.</p>
      </div>
    </div>
  `;
}

// ============================================================================
// PESTAÑA 3: LABORATORIO (PRUEBA HISTÓRICA COMPLETA + MONTE CARLO)
// ============================================================================

async function runHistoricalTest() {
  const out = document.getElementById('sim-history-result');
  if (!out) return;

  if (activeGame === 'quinielas') {
    await runHistoricalTestQuiniela(out);
    return;
  }

  const cfg = CONFIGS[activeGame];
  const nums = readSlots();
  if (nums.length !== cfg.count) {
    showToast(`Completá los ${cfg.count} números para probar contra el historial.`);
    return;
  }

  out.innerHTML = `<div class="result-box">Comparando tu boleta contra todos los sorteos históricos cargados...</div>`;

  try {
    const data = await getResultadosCached();
    const game = data?.poceados?.[activeGame];

    // Deduplicar por número de sorteo sin limitar a 4
    const drawsMap = new Map();
    const rawList = [game?.ultimo, ...(game?.historico || [])].filter((d) => d && d.sorteo);
    for (const d of rawList) {
      const key = String(d.sorteo);
      if (!drawsMap.has(key)) drawsMap.set(key, d);
    }
    const draws = Array.from(drawsMap.values());

    if (draws.length === 0) {
      out.innerHTML = `<div class="result-box">No hay sorteos históricos cargados para comparar en este juego.</div>`;
      return;
    }

    let maxHitOverall = 0;
    let conTresOMas = 0;

    const rows = draws.map((d) => {
      let bestHits = 0;
      let bestMod = '';
      for (const mod of d.modalidades || []) {
        const set = new Set((mod.bolillas || []).map(Number));
        const hits = nums.filter((n) => set.has(n)).length;
        if (hits > bestHits) {
          bestHits = hits;
          bestMod = mod.nombre;
        }
      }
      if (bestHits > maxHitOverall) maxHitOverall = bestHits;
      if (bestHits >= 3) conTresOMas++;

      let extraText = '';
      if (activeGame === 'quini6') {
        const extra = computeQuini6PremioExtra(d);
        if (extra) {
          const exSet = new Set(extra.bolillas);
          const exHits = nums.filter((n) => exSet.has(n)).length;
          extraText = ` · Premio Extra: ${exHits}/6`;
        }
      }
      return `
        <tr>
          <td><strong>Nº ${escapeHtml(d.sorteo)}</strong> (${escapeHtml(formatFechaAR(d.fecha))})</td>
          <td>${bestHits > 0 ? `<strong>${bestHits} aciertos</strong> (${escapeHtml(bestMod)})` : 'Sin aciertos'}${extraText}</td>
        </tr>
      `;
    }).join('');

    out.innerHTML = `
      <div class="result-box">
        <div class="sim-lab-summary-pills">
          <span class="badge badge-info">Evaluados: ${draws.length} sorteos</span>
          <span class="badge badge-ultimo">Mejor marca: ${maxHitOverall} aciertos</span>
          <span class="badge badge-neutral">Con ≥ 3 aciertos: ${conTresOMas}</span>
        </div>
        <p style="margin:0 0 10px;font-size:0.84rem;color:var(--muted);">Combinación evaluada en ${escapeHtml(game.nombre)}: <strong>${[...nums].sort((a, b) => a - b).map(pad2).join(' - ')}</strong></p>
        <div class="table-responsive sim-table-scroll">
          <table class="data-table">
            <thead><tr><th>Sorteo</th><th>Mejor resultado simulado</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  } catch {
    out.innerHTML = `<div class="result-box">No se pudo consultar el historial de sorteos en este momento.</div>`;
  }
}

async function runHistoricalTestQuiniela(out) {
  const clean = String(qNumero || '').replace(/\D/g, '');
  if (clean.length < 1 || clean.length > 4) {
    showToast('Ingresá un número de Quiniela de 1 a 4 cifras.');
    return;
  }

  out.innerHTML = `<div class="result-box">Buscando apariciones de ${escapeHtml(clean)} en extractos recientes...</div>`;

  try {
    const data = await getResultadosCached();
    const quinielas = data?.quinielas || {};
    const provKeys = qProv === 'todas' ? Object.keys(quinielas) : (quinielas[qProv] ? [qProv] : []);
    const cifras = clean.length;

    let totalTurnos = 0;
    const hitsEnAlcance = [];
    const hitsFueraAlcance = [];

    for (const pk of provKeys) {
      const prov = quinielas[pk];
      if (!prov?.fechas) continue;
      const provNombre = prov.nombre || QUINIELA_PROV_LABELS[pk] || pk;
      const fechasOrdenadas = Object.keys(prov.fechas).sort((a, b) => b.localeCompare(a));

      for (const fecha of fechasOrdenadas) {
        const turnosObj = prov.fechas[fecha] || {};
        for (const [turnoKey, turno] of Object.entries(turnosObj)) {
          if (!turno || !Array.isArray(turno.extracto) || turno.extracto.length === 0) continue;
          totalTurnos++;
          for (let idx = 0; idx < Math.min(20, turno.extracto.length); idx++) {
            const raw = String(turno.extracto[idx] ?? '').replace(/\D/g, '').padStart(4, '0');
            if (raw.slice(-cifras) === clean) {
              const entry = {
                fecha,
                prov: provNombre,
                turno: TURNO_LABELS[turnoKey] || turnoKey,
                pos: idx + 1,
                extracto: raw
              };
              if (idx < qAlcance) hitsEnAlcance.push(entry);
              else hitsFueraAlcance.push(entry);
            }
          }
        }
      }
    }

    const rowsHtml = hitsEnAlcance.slice(0, 60).map((h) => `
      <tr>
        <td>${escapeHtml(formatFechaAR(h.fecha))}</td>
        <td>${escapeHtml(h.prov)}</td>
        <td>${escapeHtml(h.turno)}</td>
        <td><strong>${h.pos}º</strong></td>
        <td class="sim-mono-val">${escapeHtml(h.extracto)}</td>
      </tr>
    `).join('');

    out.innerHTML = `
      <div class="result-box">
        <div class="sim-lab-summary-pills">
          <span class="badge badge-info">Turnos revisados: ${totalTurnos}</span>
          <span class="badge badge-ultimo">Aciertos en ${escapeHtml(ALCANCE_LABELS[qAlcance])}: ${hitsEnAlcance.length}</span>
          ${qAlcance < 20 ? `<span class="badge badge-neutral">En posiciones ${qAlcance + 1}º–20º: ${hitsFueraAlcance.length}</span>` : ''}
        </div>
        <p style="margin:0 0 10px;font-size:0.84rem;color:var(--muted);">Jurisdicción: <strong>${escapeHtml(QUINIELA_PROV_LABELS[qProv] || qProv)}</strong> · Número evaluado: <strong>${escapeHtml(clean)}</strong> (${cifras} ${cifras === 1 ? 'cifra' : 'cifras'}).</p>
        ${hitsEnAlcance.length > 0 ? `
          <div class="table-responsive sim-table-scroll">
            <table class="data-table">
              <thead><tr><th>Fecha</th><th>Jurisdicción</th><th>Turno</th><th>Pos.</th><th>Número</th></tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        ` : `<p style="margin:0;font-size:0.86rem;color:var(--text-secondary);">No registró apariciones dentro del alcance elegido en los extractos recientes cargados.</p>`}
      </div>
    `;
  } catch {
    out.innerHTML = `<div class="result-box">No se pudieron consultar los extractos de Quiniela en este momento.</div>`;
  }
}

function runMonteCarlo() {
  const out = document.getElementById('sim-mc-result');
  if (!out) return;

  if (activeGame === 'quinielas') {
    const clean = String(qNumero || '').replace(/\D/g, '');
    if (clean.length < 1 || clean.length > 4) {
      showToast('Ingresá un número válido de 1 a 4 cifras.');
      return;
    }
    const res = simularMonteCarloQuiniela(clean, qAlcance, 1000);
    out.innerHTML = `
      <div class="result-box">
        <div class="sim-q-kpi-grid">
          <div class="sim-q-kpi">
            <span class="sim-q-kpi-label">Aciertos totales</span>
            <strong class="sim-q-kpi-val">${res.aciertosTotales}</strong>
            <span class="sim-q-kpi-sub">En ${res.sorteosConAcierto} de 1.000 sorteos</span>
          </div>
          <div class="sim-q-kpi">
            <span class="sim-q-kpi-label">Retorno simulado</span>
            <strong class="sim-q-kpi-val">${res.retornoSimuladoPct}%</strong>
            <span class="sim-q-kpi-sub">RTP teórico: ${res.rtpTeoricoPct}%</span>
          </div>
          <div class="sim-q-kpi">
            <span class="sim-q-kpi-label">Balance neto ($1/sorteo)</span>
            <strong class="sim-q-kpi-val">${res.gananciaNetaTotal >= 0 ? '+' : ''}$ ${res.gananciaNetaTotal.toLocaleString('es-AR')}</strong>
            <span class="sim-q-kpi-sub">Sobre $ 1.000 apostados</span>
          </div>
          <div class="sim-q-kpi">
            <span class="sim-q-kpi-label">Racha negativa máx.</span>
            <strong class="sim-q-kpi-val">${res.rachaNegativaMax}</strong>
            <span class="sim-q-kpi-sub">Sorteos seguidos sin acierto</span>
          </div>
        </div>
        <p class="sim-muted-note" style="margin:10px 0 0;">Simulación recreativa de 1.000 sorteos independientes de 20 extracciones (0000–9999) con número <strong>${escapeHtml(res.numero)}</strong> ${escapeHtml(ALCANCE_LABELS[res.ubicaciones].toLowerCase())}.</p>
      </div>
    `;
    return;
  }

  const cfg = CONFIGS[activeGame];
  const nums = readSlots();
  if (nums.length !== cfg.count) {
    showToast(`Completá los ${cfg.count} números antes de correr Monte Carlo.`);
    return;
  }

  const res = simularMonteCarlo(activeGame, nums, 1000);
  const rows = res.distribucion.map((r) => `
    <tr>
      <td><strong>${r.aciertos} ${r.aciertos === 1 ? 'acierto' : 'aciertos'}</strong></td>
      <td>${r.veces}</td>
      <td>${r.simuladoPct}%</td>
      <td>${r.teoricoPct}%</td>
      <td>${r.esperadoEnN}</td>
    </tr>
  `).join('');

  out.innerHTML = `
    <div class="result-box">
      <div class="sim-lab-summary-pills">
        <span class="badge badge-info">1.000 sorteos simulados</span>
        <span class="badge badge-ultimo">Máximo alcanzado: ${res.maxAciertos} aciertos</span>
        <span class="badge badge-neutral">Con ≥ 3 aciertos: ${res.totalConAlMenos(3)} veces</span>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Aciertos</th>
              <th>Simulado (veces)</th>
              <th>Simulado (%)</th>
              <th>Teórico (%)</th>
              <th>Esperado en 1.000</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;
}

// ============================================================================
// PESTAÑA 4: PACK MULTI-BOLETA (WHEELING)
// ============================================================================

function renderWheelGrid() {
  if (activeGame === 'quinielas') return;
  const cfg = CONFIGS[activeGame];
  const grid = document.getElementById('sim-wheel-grid');
  const counter = document.getElementById('sim-wheel-counter');
  if (!grid || !counter) return;

  // Limpiar números fuera de rango al cambiar de juego
  for (const n of Array.from(wheelSelected)) {
    if (n < cfg.min || n > cfg.max) wheelSelected.delete(n);
  }

  const minNeed = cfg.count + 1;
  const maxAllowed = 16;
  counter.innerHTML = `
    <span>Seleccionados: <strong>${wheelSelected.size}</strong> (mínimo ${minNeed}, máximo ${maxAllowed} para ${escapeHtml(cfg.label)})</span>
  `;

  grid.classList.toggle('compact-100', cfg.max - cfg.min + 1 > 50);
  let html = '';
  for (let n = cfg.min; n <= cfg.max; n++) {
    const active = wheelSelected.has(n);
    html += `<button type="button" class="sim-wheel-num ${active ? 'selected' : ''}" data-wheel-num="${n}" aria-pressed="${active ? 'true' : 'false'}">${pad2(n)}</button>`;
  }
  grid.innerHTML = html;
}

function suggestWheelUniverse() {
  if (activeGame === 'quinielas') return;
  const cfg = CONFIGS[activeGame];
  const targetSize = Math.min(16, Math.max(cfg.count + 3, cfg.count === 8 ? 12 : 10));
  const next = new Set();

  // Incluir primero los números bloqueados de la Mesa Principal
  currentCombo.forEach((v, i) => {
    if (locked[i] && v !== '' && Number.isInteger(Number(v))) {
      next.add(Number(v));
    }
  });

  const pool = [];
  for (let n = cfg.min; n <= cfg.max; n++) {
    if (!next.has(n)) pool.push(n);
  }
  for (const n of shuffleUniform(pool)) {
    if (next.size >= targetSize) break;
    next.add(n);
  }

  wheelSelected = next;
  lastWheelPack = null;
  const resEl = document.getElementById('sim-wheel-result');
  if (resEl) resEl.innerHTML = '';
  renderWheelGrid();
  showToast(`Universo sugerido de ${wheelSelected.size} números para ${cfg.label}.`);
}

function generateWheelPackUI() {
  if (activeGame === 'quinielas') return;
  const cfg = CONFIGS[activeGame];
  const minNeed = cfg.count + 1;
  if (wheelSelected.size < minNeed) {
    showToast(`Elegí al menos ${minNeed} números favoritos en la grilla.`);
    return;
  }

  const count = Number(document.getElementById('sim-wheel-count')?.value || 3);
  const universo = Array.from(wheelSelected).sort((a, b) => a - b);
  const pack = generarPackWheeling(activeGame, universo, count);
  lastWheelPack = { gameKey: activeGame, pack };

  const paresPct = pack.paresTotales > 0
    ? Math.round((pack.paresCubiertos / pack.paresTotales) * 1000) / 10
    : 0;

  const out = document.getElementById('sim-wheel-result');
  if (!out) return;

  out.innerHTML = `
    <div class="result-box sim-wheel-result-box">
      <div class="sim-lab-summary-pills">
        <span class="badge badge-ultimo">Cobertura de universo: ${pack.coberturaPct}%</span>
        <span class="badge badge-info">Pares cubiertos: ${pack.paresCubiertos}/${pack.paresTotales} (${paresPct}%)</span>
        <span class="badge badge-neutral">Superposición prom.: ${pack.superposicionPromedioPct}%</span>
      </div>

      <div class="sim-wheel-tickets">
        ${pack.boletas.map((b, idx) => `
          <div class="sim-wheel-ticket-row">
            <span class="sim-wheel-ticket-idx">Boleta ${idx + 1}</span>
            <div class="bolillas-row compact">
              ${b.map((n, bi) => `<span class="bolilla ${BALL_COLORS[bi % BALL_COLORS.length]}">${pad2(n)}</span>`).join('')}
            </div>
          </div>
        `).join('')}
      </div>

      <div class="sim-actions-bar" style="margin-top:14px;margin-bottom:0;">
        <button type="button" class="btn btn-outline btn-sm" id="btn-wheel-copiar">Copiar pack</button>
        <button type="button" class="btn btn-amber btn-sm" id="btn-wheel-guardar">Guardar boletas en Mis Jugadas</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-wheel-mc">Simular pack en 1.000 sorteos (Monte Carlo)</button>
      </div>
      <div id="sim-wheel-mc-out"></div>
    </div>
  `;
}

// ============================================================================
// BOOT Y BINDING ÚNICO DE EVENTOS
// ============================================================================

function boot() {
  const gameSel = document.getElementById('sim-juego');
  const sumSlider = document.getElementById('sim-suma');

  // Prefill desde URL (?juego=...&nums=...)
  const params = new URLSearchParams(window.location.search);
  const paramGame = params.get('juego');
  const paramNums = params.get('nums');

  if (paramGame === 'quinielas' || (paramGame && CONFIGS[paramGame])) {
    gameSel.value = paramGame;
  }
  activeGame = gameSel.value;
  syncGameLogo(activeGame);

  const resetForGame = (prefill = []) => {
    activeGame = gameSel.value;
    syncGameLogo(activeGame);
    syncModeVisibility();

    const histEl = document.getElementById('sim-history-result');
    if (histEl) histEl.innerHTML = '';
    const mcEl = document.getElementById('sim-mc-result');
    if (mcEl) mcEl.innerHTML = '';
    const wheelResEl = document.getElementById('sim-wheel-result');
    if (wheelResEl) wheelResEl.innerHTML = '';
    lastWheelPack = null;

    if (activeGame === 'quinielas') {
      if (prefill.length > 0) {
        const digits = String(prefill[0] ?? '').replace(/\D/g, '').slice(0, 4);
        if (digits.length >= 1) {
          qCifras = digits.length;
          qNumero = digits;
        } else {
          qNumero = randomDigits(qCifras);
        }
      } else {
        qNumero = randomDigits(qCifras);
      }
      syncQuinielaUI();
    } else {
      const cfg = CONFIGS[activeGame];
      calibrateSumSlider(activeGame);
      locked = Array(cfg.count).fill(false);
      currentCombo = Array.from({ length: cfg.count }, (_, i) => {
        const val = prefill[i];
        if (val !== undefined && val !== '' && !Number.isNaN(Number(val))) {
          return Math.min(cfg.max, Math.max(cfg.min, Number(val)));
        }
        return '';
      });
      renderSlots();
      updateStatsAndPreview();
      if (activeTab === 'wheeling') renderWheelGrid();
    }

    if (activeTab === 'radar') {
      renderRadar();
    }
  };

  // Cambio de juego
  gameSel.addEventListener('change', () => {
    resetForGame();
    if (activeGame !== 'quinielas') {
      generate(true);
    }
  });

  // Slider de suma
  sumSlider?.addEventListener('input', updateSumSliderLabel);

  // Botones Poceados
  document.getElementById('btn-sim-azar')?.addEventListener('click', () => generate(false));
  document.getElementById('btn-sim-filtros')?.addEventListener('click', () => generate(true));
  document.getElementById('btn-sim-guardar')?.addEventListener('click', () => {
    const cfg = CONFIGS[activeGame];
    if (!cfg) return;
    const nums = readSlots();
    if (nums.length !== cfg.count) {
      return showToast('Generá o completá todos los números antes de guardar.');
    }
    const nombre = document.getElementById('sim-nombre').value.trim() || `Estrategia ${cfg.label}`;
    saveJugada({ nombre, juego: activeGame, numeros: nums.sort((a, b) => a - b) });
    showToast('Guardada en Mis Jugadas. Mirá abajo las 3 agencias más cercanas.');
    document.getElementById('sim-agency-nudge')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  document.getElementById('btn-sim-copiar')?.addEventListener('click', async () => {
    const nums = readSlots();
    if (nums.length === 0) return showToast('Generá o ingresá tus números antes de copiar.');
    const label = CONFIGS[activeGame]?.label || activeGame;
    const formatted = `${label}: ${nums.sort((a, b) => a - b).map(pad2).join(' - ')}`;
    try {
      await navigator.clipboard.writeText(formatted);
      showToast(`Copiado: ${formatted}`);
    } catch {
      showToast(formatted);
    }
  });

  // Botones Quiniela
  document.getElementById('sim-q-cifras-group')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-cifras]');
    if (!btn) return;
    setQuinielaCifras(Number(btn.dataset.cifras));
  });

  document.getElementById('sim-q-alcance')?.addEventListener('change', (e) => {
    qAlcance = Number(e.target.value) || 1;
    syncQuinielaUI();
  });

  document.getElementById('sim-q-input')?.addEventListener('input', (e) => {
    const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = clean;
    if (clean.length >= 1) {
      qCifras = clean.length;
      qNumero = clean;
      syncQuinielaUI();
    } else {
      qNumero = '';
      const displayEl = document.getElementById('sim-q-display');
      if (displayEl) displayEl.textContent = '—';
      renderQuinielaStats();
    }
  });

  document.getElementById('btn-q-azar')?.addEventListener('click', generateQuinielaRandom);
  document.getElementById('btn-q-invertir')?.addEventListener('click', invertOrRedoblonaQuiniela);
  document.getElementById('btn-q-guardar')?.addEventListener('click', () => {
    const clean = String(qNumero || '').replace(/\D/g, '');
    if (clean.length < 1 || clean.length > 4) {
      return showToast('Ingresá un número de 1 a 4 cifras antes de guardar.');
    }
    const nombre = document.getElementById('sim-nombre').value.trim() || `Quiniela ${clean} (${ALCANCE_LABELS[qAlcance]})`;
    saveJugada({ nombre, juego: 'quinielas', numeros: [clean] });
    showToast('Guardada en Mis Jugadas. Mirá abajo las 3 agencias más cercanas.');
    document.getElementById('sim-agency-nudge')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  document.getElementById('btn-q-copiar')?.addEventListener('click', async () => {
    const clean = String(qNumero || '').replace(/\D/g, '');
    if (!clean) return showToast('Generá o ingresá un número antes de copiar.');
    const formatted = `Quiniela (${ALCANCE_LABELS[qAlcance]}): ${clean}`;
    try {
      await navigator.clipboard.writeText(formatted);
      showToast(`Copiado: ${formatted}`);
    } catch {
      showToast(formatted);
    }
  });

  // Lector de Premoniciones y Sueños
  const premForm = document.getElementById('sim-prem-form');
  const premInput = document.getElementById('sim-prem-input');
  premForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    handlePremonicionQuery(premInput?.value || '');
  });

  document.querySelector('.sim-prem-examples')?.addEventListener('click', (e) => {
    const chip = e.target.closest('button[data-prem-example]');
    if (!chip) return;
    const word = chip.dataset.premExample;
    if (premInput) premInput.value = word;
    handlePremonicionQuery(word);
  });

  document.getElementById('sim-prem-result')?.addEventListener('click', (e) => {
    const sugBtn = e.target.closest('button[data-prem-sug]');
    if (sugBtn) {
      const num = sugBtn.dataset.premSug;
      if (premInput) premInput.value = `${num} (${SUENOS_MAP[num] || ''})`;
      handlePremonicionQuery(num);
      return;
    }

    const actBtn = e.target.closest('button[data-prem-action]');
    if (!actBtn) return;
    const action = actBtn.dataset.premAction;
    const rawNum = actBtn.dataset.num;

    if (action === 'poc-fix') {
      fixNumberInPoceados(Number(rawNum));
    } else if (action === 'go-quiniela') {
      gameSel.value = 'quinielas';
      qCifras = 2;
      qNumero = String(rawNum).padStart(2, '0');
      resetForGame([qNumero]);
      showToast(`Cambiaste a Quiniela Tradicional con el ${qNumero}.`);
    } else if (action === 'q-term') {
      const term = String(rawNum).padStart(2, '0');
      if (qCifras <= 2) {
        qCifras = 2;
        qNumero = term;
      } else {
        const prefix = String(qNumero || '0000').replace(/\D/g, '').padStart(qCifras, '0').slice(0, qCifras - 2);
        qNumero = prefix + term;
      }
      syncQuinielaUI();
      showToast(`Cargaste ${term} como terminación → ${qNumero}.`);
    } else if (action === 'q-4') {
      const term = String(rawNum).padStart(2, '0');
      const prev2 = String(qNumero || '00').replace(/\D/g, '').slice(-2).padStart(2, '0');
      qCifras = 4;
      qNumero = prev2 + term;
      syncQuinielaUI();
      showToast(`Combinación de 4 cifras armada: ${qNumero}.`);
    }
  });

  // Tabs del Banco de Pruebas (delegado único)
  document.querySelector('.sim-tablist')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    setActiveTab(btn.dataset.tab);
  });

  // Perfiles de 1 clic (Pestaña 1)
  document.querySelector('.sim-profiles-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-profile]');
    if (!btn) return;
    applyStrategyProfile(btn.dataset.profile);
  });

  // Radar Histórico (Pestaña 2)
  document.getElementById('sim-radar-prov')?.addEventListener('change', (e) => {
    qProv = e.target.value;
    renderRadar();
  });

  document.getElementById('sim-radar-content')?.addEventListener('click', (e) => {
    const pocChip = e.target.closest('button[data-radar-num]');
    if (pocChip) {
      const num = Number(pocChip.dataset.radarNum);
      fixNumberInPoceados(num, `Fijaste el ${pad2(num)} desde el Radar Histórico.`);
      return;
    }

    const qChip = e.target.closest('button[data-radar-qnum]');
    if (qChip) {
      const term = qChip.dataset.radarQnum;
      if (qCifras <= 2) {
        qCifras = 2;
        qNumero = term;
      } else {
        const prefix = String(qNumero || '0000').replace(/\D/g, '').padStart(qCifras, '0').slice(0, qCifras - 2);
        qNumero = prefix + term;
      }
      syncQuinielaUI();
      showToast(`Cargaste el ${term} (${SUENOS_MAP[term] || 'Quiniela'}) en tu jugada.`);
      return;
    }

    const applySumBtn = e.target.closest('#btn-radar-apply-sum');
    if (applySumBtn && sumSlider) {
      const raw = Number(applySumBtn.dataset.sum);
      const step = Number(sumSlider.step || 5);
      const max = Number(sumSlider.max || 255);
      const snapped = Math.min(max, Math.max(step, Math.round(raw / step) * step));
      sumSlider.value = String(snapped);
      updateSumSliderLabel();
      showToast(`Suma objetivo ajustada a ~${snapped}.`);
    }
  });

  // Laboratorio (Pestaña 3)
  document.getElementById('btn-sim-probar')?.addEventListener('click', runHistoricalTest);
  document.getElementById('btn-sim-mc')?.addEventListener('click', runMonteCarlo);

  // Wheeling (Pestaña 4)
  document.getElementById('sim-wheel-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-wheel-num]');
    if (!btn) return;
    const num = Number(btn.dataset.wheelNum);
    if (wheelSelected.has(num)) {
      wheelSelected.delete(num);
    } else {
      if (wheelSelected.size >= 16) {
        showToast('Máximo 16 números favoritos en el universo Wheeling.');
        return;
      }
      wheelSelected.add(num);
    }
    renderWheelGrid();
  });

  document.getElementById('btn-wheel-sugerir')?.addEventListener('click', suggestWheelUniverse);
  document.getElementById('btn-wheel-limpiar')?.addEventListener('click', () => {
    wheelSelected.clear();
    lastWheelPack = null;
    const out = document.getElementById('sim-wheel-result');
    if (out) out.innerHTML = '';
    renderWheelGrid();
  });
  document.getElementById('btn-wheel-generar')?.addEventListener('click', generateWheelPackUI);

  document.getElementById('sim-wheel-result')?.addEventListener('click', async (e) => {
    if (!lastWheelPack) return;
    const { gameKey, pack } = lastWheelPack;
    const label = CONFIGS[gameKey]?.label || gameKey;

    if (e.target.closest('#btn-wheel-copiar')) {
      const text = pack.boletas
        .map((b, i) => `${label} #${i + 1}: ${b.map(pad2).join(' - ')}`)
        .join('\n');
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Pack de ${pack.boletas.length} boletas copiado.`);
      } catch {
        showToast('Pack listo para copiar.');
      }
      return;
    }

    if (e.target.closest('#btn-wheel-guardar')) {
      const baseName = document.getElementById('sim-nombre').value.trim() || `Pack ${label}`;
      pack.boletas.forEach((b, i) => {
        saveJugada({ nombre: `${baseName} #${i + 1}`, juego: gameKey, numeros: [...b].sort((a, b2) => a - b2) });
      });
      showToast(`Se guardaron ${pack.boletas.length} boletas en Mis Jugadas.`);
      return;
    }

    if (e.target.closest('#btn-wheel-mc')) {
      const mcOut = document.getElementById('sim-wheel-mc-out');
      if (!mcOut) return;
      const sim = simularPackMonteCarlo(gameKey, pack.boletas, 1000);
      const rows = sim.distribucionMejor.map((r) => `
        <tr>
          <td><strong>${r.aciertos} ${r.aciertos === 1 ? 'acierto' : 'aciertos'}</strong></td>
          <td>${r.veces}</td>
          <td>${r.simuladoPct}%</td>
        </tr>
      `).join('');
      mcOut.innerHTML = `
        <div class="sim-wheel-mc-card">
          <div class="sim-lab-summary-pills">
            <span class="badge badge-info">Pack de ${sim.cantidadBoletas} boletas · 1.000 sorteos</span>
            <span class="badge badge-ultimo">Mejor marca del pack: ${sim.maxAciertos} aciertos</span>
            <span class="badge badge-neutral">Promedio mejor boleta: ${sim.promedioMejor}</span>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead><tr><th>Mejor acierto por sorteo</th><th>Veces en 1.000</th><th>Frecuencia (%)</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    }
  });

  // Buscador de las 3 agencias más cercanas con mapa y ruta marcada
  initAgencyFinder();

  // Horóscopo Timbero del Día (rincón místico)
  initHoroscopoTimbero();

  // Inicialización con prefill o generación inicial
  const initialNums = paramNums ? paramNums.split(',').map((s) => s.trim()).filter(Boolean) : [];
  resetForGame(initialNums);
  if (activeGame !== 'quinielas' && initialNums.length === 0) {
    generate(true);
  }
}

/* ============================================================================
   HORÓSCOPO TIMBERO DEL DÍA (determinístico por fecha local Argentina)
   ============================================================================ */
const SIGNOS_TIMBEROS = [
  { id: 'aries', nombre: 'Aries', simbolo: '♈', fechas: '21/03 – 19/04' },
  { id: 'tauro', nombre: 'Tauro', simbolo: '♉', fechas: '20/04 – 20/05' },
  { id: 'geminis', nombre: 'Géminis', simbolo: '♊', fechas: '21/05 – 20/06' },
  { id: 'cancer', nombre: 'Cáncer', simbolo: '♋', fechas: '21/06 – 22/07' },
  { id: 'leo', nombre: 'Leo', simbolo: '♌', fechas: '23/07 – 22/08' },
  { id: 'virgo', nombre: 'Virgo', simbolo: '♍', fechas: '23/08 – 22/09' },
  { id: 'libra', nombre: 'Libra', simbolo: '♎', fechas: '23/09 – 22/10' },
  { id: 'escorpio', nombre: 'Escorpio', simbolo: '♏', fechas: '23/10 – 21/11' },
  { id: 'sagitario', nombre: 'Sagitario', simbolo: '♐', fechas: '22/11 – 21/12' },
  { id: 'capricornio', nombre: 'Capricornio', simbolo: '♑', fechas: '22/12 – 19/01' },
  { id: 'acuario', nombre: 'Acuario', simbolo: '♒', fechas: '20/01 – 18/02' },
  { id: 'piscis', nombre: 'Piscis', simbolo: '♓', fechas: '19/02 – 20/03' }
];

const CABALAS_DIARIAS = [
  'Buen día para escuchar esa corazonada que venís pateando.',
  'Si te cruzás con una moneda o un boleto viejo, tomá nota.',
  'Hoy rinde la constancia: mejor una boleta simple que volarse.',
  'Ideal para combinar una fecha propia con un número alto.',
  'Un café tranquilo antes de elegir siempre aclara la mente.',
  'Prestá atención a los números que se repiten en la calle.',
  'Jornada propicia para probar un perfil equilibrado y soltar.',
  'Confiá en la calma: las mejores cábalas aparecen sin apuro.',
  'Un número impensado puede darle color a tu jugada de hoy.',
  'Si hoy te reís de una coincidencia, anotála en la libreta.',
  'Día de balance: mitad cabeza fría, mitad chispa timbera.',
  'Cerrá el ojo y elegí sin dudar; el resto es puro azar.'
];

function getDailySeedAR() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
  const digits = fmt.replace(/\D/g, '');
  return { seed: Number(digits) || 20261220, label: fmt };
}

function getLuckyForSign(seed, idx) {
  const raw = (seed * 31 + (idx + 7) * 97 + idx * idx * 13) % 100;
  const numStr = pad2(raw);
  const sueno = SUENOS_MAP[numStr] || 'Cábala del día';
  const cabala = CABALAS_DIARIAS[(seed + idx * 5) % CABALAS_DIARIAS.length];
  return { num: raw, numStr, sueno, cabala };
}

function initHoroscopoTimbero() {
  const signsWrap = document.getElementById('sim-horoscopo-signs');
  const resultWrap = document.getElementById('sim-horoscopo-result');
  const fechaEl = document.getElementById('sim-horoscopo-fecha');
  if (!signsWrap || !resultWrap) return;

  const { seed, label } = getDailySeedAR();
  if (fechaEl) fechaEl.textContent = `Números y cábalas de hoy (${label}) · Uso recreativo.`;

  let selectedIdx = 0;

  const renderResult = () => {
    const signo = SIGNOS_TIMBEROS[selectedIdx];
    const lucky = getLuckyForSign(seed, selectedIdx);
    const isQuiniela = activeGame === 'quinielas';
    const cfg = CONFIGS[activeGame] || CONFIGS.quini6;
    const fitsPoceado = !isQuiniela && lucky.num <= cfg.max;
    const targetNum = fitsPoceado ? lucky.num : (lucky.num % (cfg.max + 1));

    const btnLabel = isQuiniela
      ? `Cargar ${lucky.numStr} en Quiniela`
      : fitsPoceado
        ? `Fijar ${lucky.numStr} con candado`
        : `Fijar reducido (${pad2(targetNum)})`;

    resultWrap.innerHTML = `
      <div class="sim-prem-card-ref">
        <div class="sim-prem-ref-head">
          <div>
            <div class="sim-prem-ref-title">${escapeHtml(lucky.numStr)} — ${escapeHtml(lucky.sueno)}</div>
            <span class="sim-prem-ref-sub">${escapeHtml(signo.simbolo)} ${escapeHtml(signo.nombre)} · ${escapeHtml(lucky.cabala)}</span>
          </div>
          ${getSuenoSvg(lucky.numStr)}
        </div>
        <button type="button" class="btn btn-amber sim-prem-fix-full sim-horo-apply" data-horo-num="${lucky.num}" data-horo-target="${targetNum}">
          ${escapeHtml(btnLabel)}
        </button>
      </div>
    `;
  };

  signsWrap.innerHTML = SIGNOS_TIMBEROS.map((s, idx) => `
    <button type="button" class="sim-sign-btn${idx === 0 ? ' active' : ''}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" data-sign-idx="${idx}">
      <span class="sign-sym" aria-hidden="true">${s.simbolo}</span>
      <span class="sign-name">${s.nombre}</span>
    </button>
  `).join('');

  signsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sign-idx]');
    if (!btn) return;
    selectedIdx = Number(btn.dataset.signIdx) || 0;
    signsWrap.querySelectorAll('.sim-sign-btn').forEach((b, i) => {
      const act = i === selectedIdx;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    renderResult();
  });

  resultWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-horo-apply], .sim-horo-apply');
    if (!btn) return;
    const rawNum = Number(btn.dataset.horoNum);
    const targetNum = Number(btn.dataset.horoTarget);
    if (activeGame === 'quinielas') {
      const term = pad2(rawNum);
      qCifras = 2;
      qNumero = term;
      resetForGame([term]);
      showToast(`Cargaste el ${term} de tu signo en Quiniela.`);
    } else {
      fixNumberInPoceados(targetNum);
    }
    document.getElementById('timbero-estadisticas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const gameSel = document.getElementById('sim-juego');
  if (gameSel) {
    gameSel.addEventListener('change', () => setTimeout(renderResult, 0));
  }

  renderResult();
}

boot();
