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
import { initAgencyFinder } from '/agencias-finder.js';

initTheme();

const ICON_LOCK_SVG = '<svg class="ui-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const ICON_UNLOCK_SVG = '<svg class="ui-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>';

const CONFIGS = {
  quini6: { count: 6, min: 0, max: 45 },
  lotoPlus: { count: 6, min: 0, max: 45 },
  brinco: { count: 6, min: 0, max: 39 },
  loto5: { count: 5, min: 0, max: 36 },
  laPoceada: { count: 8, min: 0, max: 99 },
  quinielaPlus: { count: 8, min: 0, max: 99 }
};

const BALL_COLORS = ['c-green', 'c-red', 'c-blue', 'c-teal', 'c-amber', 'c-purple'];

let locked = [];
let currentCombo = [];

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

function boot() {
  const gameSel = document.getElementById('sim-juego');
  const sumSlider = document.getElementById('sim-suma');
  const sumVal = document.getElementById('sim-suma-val');

  // Support prefill coming from Home Hero Quick Simulador (?juego=...&nums=...)
  const params = new URLSearchParams(window.location.search);
  const paramGame = params.get('juego');
  const paramNums = params.get('nums');
  if (paramGame && CONFIGS[paramGame]) {
    gameSel.value = paramGame;
  }
  syncGameLogo(gameSel.value);

  sumSlider.addEventListener('input', () => {
    sumVal.textContent = sumSlider.value === '0' ? 'Sin límite' : `± ${sumSlider.value}`;
  });

  const resetSlots = (prefill = []) => {
    const cfg = CONFIGS[gameSel.value];
    syncGameLogo(gameSel.value);
    locked = Array(cfg.count).fill(false);
    currentCombo = Array.from({ length: cfg.count }, (_, i) => {
      const val = prefill[i];
      if (val !== undefined && val !== '' && !Number.isNaN(Number(val))) {
        return Number(val);
      }
      return '';
    });
    renderSlots();
    updateStatsAndPreview();
    const histEl = document.getElementById('sim-history-result');
    if (histEl) histEl.innerHTML = '';
  };

  gameSel.addEventListener('change', () => resetSlots());
  document.getElementById('btn-sim-azar').addEventListener('click', () => generate(false));
  document.getElementById('btn-sim-filtros').addEventListener('click', () => generate(true));
  document.getElementById('btn-sim-guardar').addEventListener('click', () => {
    const nums = readSlots();
    if (nums.length !== CONFIGS[gameSel.value].count) {
      return showToast('Generá o completá todos los números antes de guardar.');
    }
    const nombre = document.getElementById('sim-nombre').value.trim() || `Estrategia ${gameSel.options[gameSel.selectedIndex].text}`;
    saveJugada({ nombre, juego: gameSel.value, numeros: nums.sort((a, b) => a - b) });
    showToast('Guardada en Mis Jugadas. Mirá abajo las 3 agencias más cercanas.');
    document.getElementById('sim-agency-nudge')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  document.getElementById('btn-sim-copiar')?.addEventListener('click', async () => {
    const nums = readSlots();
    if (nums.length === 0) return showToast('Generá o ingresá tus números antes de copiar.');
    const label = gameSel.options[gameSel.selectedIndex].text.split(' (')[0];
    const formatted = `${label}: ${nums.sort((a, b) => a - b).map(pad2).join(' - ')}`;
    try {
      await navigator.clipboard.writeText(formatted);
      showToast(`Copiado: ${formatted}`);
    } catch {
      showToast(formatted);
    }
  });

  document.getElementById('btn-sim-probar')?.addEventListener('click', runHistoricalTest);

  // Buscador de las 3 agencias más cercanas con mapa y ruta marcada
  initAgencyFinder();

  const initialNums = paramNums ? paramNums.split(',').map((s) => s.trim()) : [];
  resetSlots(initialNums);
  if (initialNums.length === 0) {
    generate(true);
  }
}

function updateStatsAndPreview() {
  const nums = readSlots();
  const cfg = CONFIGS[document.getElementById('sim-juego').value];
  const preview = document.getElementById('sim-visual-ticket');
  const stats = document.getElementById('sim-stats');

  if (preview) {
    if (nums.length > 0) {
      const sorted = [...nums].sort((a, b) => a - b);
      preview.innerHTML = `
        <div class="sim-ticket-label">Tu boleta simulada</div>
        <div class="bolillas-row compact">
          ${sorted.map((n, idx) => `<span class="bolilla ${BALL_COLORS[idx % BALL_COLORS.length]}">${pad2(n)}</span>`).join('')}
        </div>
      `;
    } else {
      preview.innerHTML = `<div class="sim-ticket-label">Tocá "Armar con filtros" o "Generar al azar" para crear tu boleta</div>`;
    }
  }

  if (stats) {
    if (nums.length === cfg.count) {
      const suma = nums.reduce((a, b) => a + b, 0);
      const pares = nums.filter(n => n % 2 === 0).length;
      const mid = Math.floor((cfg.min + cfg.max) / 2);
      const altos = nums.filter(n => n > mid).length;
      stats.innerHTML = `
        <span class="badge badge-info">Suma total: ${suma}</span>
        <span class="badge badge-ultimo">Pares: ${pares} / Impares: ${nums.length - pares}</span>
        <span class="badge badge-warn">Altos: ${altos} / Bajos: ${nums.length - altos}</span>
      `;
    } else {
      stats.innerHTML = '';
    }
  }
}

function renderSlots() {
  const cfg = CONFIGS[document.getElementById('sim-juego').value];
  const wrap = document.getElementById('sim-slots');
  wrap.innerHTML = Array.from({ length: cfg.count }, (_, i) => `
    <div class="lock-slot">
      <input type="number" min="${cfg.min}" max="${cfg.max}" class="num-box" data-slot="${i}" value="${currentCombo[i] !== '' ? pad2(currentCombo[i]) : ''}" placeholder="--" aria-label="Bolilla ${i + 1}">
      <button type="button" class="lock-btn ${locked[i] ? 'locked' : ''}" data-lock="${i}">${locked[i] ? `${ICON_LOCK_SVG} Fijo` : `${ICON_UNLOCK_SVG} Libre`}</button>
    </div>
  `).join('');

  wrap.querySelectorAll('input[data-slot]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.dataset.slot);
      currentCombo[idx] = inp.value === '' ? '' : Number(inp.value);
      updateStatsAndPreview();
    });
  });

  wrap.querySelectorAll('button[data-lock]').forEach(btn => {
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

function readSlots() {
  return [...document.querySelectorAll('#sim-slots input')]
    .map(i => i.value.trim())
    .filter(v => v !== '')
    .map(Number);
}

function generate(useFilters) {
  const cfg = CONFIGS[document.getElementById('sim-juego').value];
  const exclRaw = document.getElementById('sim-excluir').value.trim();
  const excluded = new Set(exclRaw ? exclRaw.split(/[\s,;]+/).map(Number).filter(n => !Number.isNaN(n)) : []);
  const parityPref = document.getElementById('sim-paridad').value;
  const rangePref = document.getElementById('sim-rango').value;
  const targetSum = Number(document.getElementById('sim-suma').value);

  const inputs = [...document.querySelectorAll('#sim-slots input')];
  const fixedMap = new Map();
  inputs.forEach((inp, idx) => {
    if (locked[idx] && inp.value !== '') fixedMap.set(idx, Number(inp.value));
  });

  const pool = [];
  for (let n = cfg.min; n <= cfg.max; n++) {
    if (!excluded.has(n) && ![...fixedMap.values()].includes(n)) pool.push(n);
  }
  const needed = cfg.count - fixedMap.size;
  if (pool.length < needed) {
    return showToast('Excluiste demasiados números para completar la jugada.');
  }

  let best = null;
  const attempts = useFilters ? 400 : 1;
  const mid = Math.floor((cfg.min + cfg.max) / 2);

  for (let t = 0; t < attempts; t++) {
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const pick = shuffled.slice(0, needed);
    const candidate = [];
    let pIdx = 0;
    for (let i = 0; i < cfg.count; i++) {
      candidate.push(fixedMap.has(i) ? fixedMap.get(i) : pick[pIdx++]);
    }
    if (!useFilters) { best = candidate; break; }

    const pares = candidate.filter(n => n % 2 === 0).length;
    const altos = candidate.filter(n => n > mid).length;
    const suma = candidate.reduce((a, b) => a + b, 0);

    const okPar = parityPref === 'any' || (parityPref === 'equilibrado' && Math.abs(pares - (cfg.count - pares)) <= 2) || (parityPref === 'mas_pares' && pares > cfg.count / 2) || (parityPref === 'mas_impares' && pares < cfg.count / 2);
    const okRan = rangePref === 'any' || (rangePref === 'equilibrado' && Math.abs(altos - (cfg.count - altos)) <= 2) || (rangePref === 'altos' && altos > cfg.count / 2) || (rangePref === 'bajos' && altos < cfg.count / 2);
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

async function runHistoricalTest() {
  const gameKey = document.getElementById('sim-juego').value;
  const cfg = CONFIGS[gameKey];
  const nums = readSlots();
  const out = document.getElementById('sim-history-result');
  if (!out) return;

  if (nums.length !== cfg.count) {
    return showToast(`Completá los ${cfg.count} números para probar contra el historial.`);
  }

  out.innerHTML = `<div class="result-box">Comparando tu boleta contra los últimos sorteos cargados...</div>`;

  try {
    const data = await fetchResultados();
    const game = data?.poceados?.[gameKey];
    const draws = [game?.ultimo, ...(game?.historico || [])]
      .filter(d => d && d.sorteo)
      .slice(0, 4);

    if (draws.length === 0) {
      out.innerHTML = `<div class="result-box">No hay sorteos históricos cargados para comparar en este juego.</div>`;
      return;
    }

    const rows = draws.map((d) => {
      let bestHits = 0;
      let bestMod = '';
      for (const mod of d.modalidades || []) {
        const set = new Set(mod.bolillas || []);
        const hits = nums.filter(n => set.has(n)).length;
        if (hits > bestHits) {
          bestHits = hits;
          bestMod = mod.nombre;
        }
      }
      let extraText = '';
      if (gameKey === 'quini6') {
        const extra = computeQuini6PremioExtra(d);
        if (extra) {
          const exSet = new Set(extra.bolillas);
          const exHits = nums.filter(n => exSet.has(n)).length;
          extraText = ` · Premio Extra: ${exHits}/6`;
        }
      }
      return `
        <tr>
          <td><strong>Nº ${d.sorteo}</strong> (${formatFechaAR(d.fecha)})</td>
          <td>${bestHits > 0 ? `${bestHits} aciertos (${bestMod})` : 'Sin aciertos'}${extraText}</td>
        </tr>
      `;
    }).join('');

    out.innerHTML = `
      <div class="result-box">
        <h3 style="margin-top:0;font-size:1rem;">Prueba recreativa en los últimos ${draws.length} sorteos de ${game.nombre}</h3>
        <p style="margin:0 0 10px;font-size:0.84rem;color:var(--muted);">Combinación evaluada: <strong>${[...nums].sort((a, b) => a - b).map(pad2).join(' - ')}</strong></p>
        <div class="table-responsive">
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

boot();
