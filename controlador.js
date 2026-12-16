import { initTheme, fetchResultados, startAutoRefresh, formatFechaAR, pad2, showToast, computeQuini6PremioExtra, JUEGO_LOGOS, JUEGO_LABELS } from '/common.js';
import { saveJugada } from '/storage.js';
import {
  GAME_MATH,
  hypergeom,
  formatProb,
  analizarExclusividad,
  calcularNetoLey20630,
  infoQuinielaCifras,
} from '/probabilidad.js';
import { SUENOS_MAP } from '/suenos-data.js';

initTheme();

let data = null;

const SIMULADOR_POCEADOS = new Set(['quini6', 'lotoPlus', 'brinco', 'loto5', 'laPoceada', 'quinielaPlus']);

const GAME_CONFIG = {
  quini6: { count: 6, min: 0, max: 45, hint: 'Ingresá 6 números del 00 al 45.' },
  lotoPlus: { count: 6, min: 0, max: 45, hint: 'Ingresá 6 números del 00 al 45.' },
  telekino: { count: 15, min: 1, max: 25, hint: 'Ingresá los 15 números de tu cartón (01 al 25).' },
  brinco: { count: 6, min: 0, max: 39, hint: 'Ingresá 6 números del 00 al 39.' },
  loto5: { count: 5, min: 0, max: 36, hint: 'Ingresá 5 números del 00 al 36.' },
  laPoceada: { count: 8, min: 0, max: 99, hint: 'Ingresá 8 números de dos cifras (00 al 99).' },
  quinielaPlus: { count: 8, min: 0, max: 99, hint: 'Ingresá 8 números de dos cifras (00 al 99).' },
  quinielas: { count: 1, min: 0, max: 9999, hint: 'Ingresá tu número apostado (1 a 4 cifras) y elegí jurisdicción.' }
};

function formatPesosCompact(val) {
  const isInt = Number.isInteger(val);
  const fixed = val.toFixed(isInt ? 0 : 2);
  const [intPart, decPart] = fixed.split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart !== undefined ? `$${withDots},${decPart}` : `$${withDots}`;
}

function getPoceadoDraws(gameKey) {
  const game = data?.poceados?.[gameKey];
  if (!game) return [];
  const raw = [game.ultimo, ...(game.historico || [])].filter(d => d && d.sorteo);
  const seen = new Set();
  const list = [];
  for (const d of raw) {
    const s = Number(d.sorteo);
    if (seen.has(s)) continue;
    seen.add(s);
    list.push(d);
  }
  return list.sort((a, b) => Number(b.sorteo) - Number(a.sorteo));
}

function populateDrawSelectors() {
  const g = document.getElementById('ctrl-juego')?.value;
  const sorteoWrap = document.getElementById('ctrl-sorteo-wrap');
  const sorteoSel = document.getElementById('ctrl-sorteo');
  const provWrap = document.getElementById('ctrl-prov-wrap');
  const provSel = document.getElementById('ctrl-prov');
  const fechaWrap = document.getElementById('ctrl-fecha-wrap');
  const fechaSel = document.getElementById('ctrl-fecha');

  if (!g) return;

  if (g === 'quinielas') {
    if (sorteoWrap) sorteoWrap.style.display = 'none';
    if (provWrap) provWrap.style.display = 'block';
    if (fechaWrap) fechaWrap.style.display = 'block';

    const prov = data?.quinielas?.[provSel?.value];
    const fechas = Object.keys(prov?.fechas || {}).sort().reverse();
    if (fechaSel) {
      fechaSel.innerHTML = fechas.length
        ? fechas.map((f, idx) => `<option value="${f}">${formatFechaAR(f)}${idx === 0 ? ' (Última)' : ''}</option>`).join('')
        : '<option value="">Sin fechas</option>';
    }
  } else {
    if (sorteoWrap) sorteoWrap.style.display = 'block';
    if (provWrap) provWrap.style.display = 'none';
    if (fechaWrap) fechaWrap.style.display = 'none';

    const draws = getPoceadoDraws(g);
    if (sorteoSel) {
      sorteoSel.innerHTML = draws.length
        ? draws.map((d, idx) => `<option value="${d.sorteo}">Nº ${d.sorteo} — ${formatFechaAR(d.fecha)}${idx === 0 ? ' (Último)' : ''}</option>`).join('')
        : '<option value="">Sin sorteos</option>';
    }
  }
}

function findMatchedPremio(mod, hitsCount) {
  if (!Number.isInteger(hitsCount) || hitsCount <= 0) return null;
  const premios = Array.isArray(mod?.premios) ? mod.premios : [];
  for (const p of premios) {
    const m = String(p.aciertos || '').match(/^\s*(\d{1,2})\s*aciertos?\b/i);
    if (m && Number(m[1]) === hitsCount) {
      return p;
    }
  }
  return null;
}

function formatPremioStatus(premio) {
  if (!premio) return '';
  const gStr = String(premio.ganadores ?? '').trim();
  const isVacante = premio.ganadores === 0 || gStr === '0' || /^vac/i.test(gStr) || /^sin\s*gan/i.test(gStr);
  if (isVacante) {
    const vacNeto = calcularNetoLey20630(premio.pozo);
    const vacNetoHtml = vacNeto
      ? `<div style="margin-top:3px;font-size:0.8rem;color:var(--muted);font-weight:500;">Neto estimado en mano (si ganaras solo): <strong style="color:var(--text);font-family:var(--font-mono);">${vacNeto.netoFmt}</strong> (desc. 27,9% Ley 20.630 si supera el mínimo no imponible)</div>`
      : '';
    return `<span style="color:var(--amber);font-size:0.84rem;font-weight:600;">Premio correspondiente (${premio.aciertos}): pozo ${premio.pozo || 'Vacante'} (tu boleta sería ganadora)</span>${vacNetoHtml}`;
  }
  const monto = premio.premioIndividual && !/^(—|-|ver extracto)$/i.test(String(premio.premioIndividual))
    ? premio.premioIndividual
    : (premio.pozo || 'A confirmar');
  const ganTxt = !gStr || /ver extracto|a confirmar/i.test(gStr) ? 'A confirmar' : `${gStr} ganador(es)`;
  const netoInfo = calcularNetoLey20630(monto);
  const netoHtml = netoInfo
    ? `<div style="margin-top:3px;font-size:0.8rem;color:var(--muted);font-weight:500;">Neto estimado en mano: <strong style="color:var(--text);font-family:var(--font-mono);">${netoInfo.netoFmt}</strong> (desc. 27,9% Ley 20.630 si supera el mínimo no imponible)</div>`
    : '';
  return `<span style="color:var(--emerald);font-size:0.84rem;font-weight:600;">¡Con premio! (${premio.aciertos}) — ${monto} • ${ganTxt}</span>${netoHtml}`;
}

async function boot() {
  const out = document.getElementById('ctrl-result');
  try {
    data = await fetchResultados();
  } catch (err) {
    if (out) {
      out.innerHTML = `<div class="result-box">No se pudieron cargar los resultados oficiales. Recargá la página en unos segundos.</div>`;
    }
    return;
  }

  const gameSel = document.getElementById('ctrl-juego');
  const provSel = document.getElementById('ctrl-prov');

  const params = new URLSearchParams(window.location.search);
  const paramGame = params.get('juego');
  const paramNums = params.get('nums');
  const paramAuto = params.get('auto');

  if (paramGame && GAME_CONFIG[paramGame]) {
    gameSel.value = paramGame;
  }

  const updateInputs = (prefill = []) => {
    const g = gameSel.value;
    const cfg = GAME_CONFIG[g];
    const logoImg = document.getElementById('ctrl-game-logo');
    if (logoImg) {
      const logoSrc = JUEGO_LOGOS[g];
      if (logoSrc) {
        logoImg.onerror = () => {
          logoImg.style.display = 'none';
          logoImg.hidden = true;
        };
        logoImg.hidden = false;
        logoImg.style.display = '';
        logoImg.alt = JUEGO_LABELS[g] || g;
        logoImg.src = logoSrc;
      } else {
        logoImg.removeAttribute('src');
        logoImg.style.display = 'none';
        logoImg.hidden = true;
      }
    }
    populateDrawSelectors();
    document.getElementById('ctrl-hint').textContent = cfg.hint;
    const wrap = document.getElementById('ctrl-inputs');

    if (g === 'quinielas') {
      wrap.innerHTML = `<input type="text" maxlength="4" class="num-box" style="width:140px;" id="ctrl-q-num" placeholder="Ej: 4825" value="${prefill[0] ?? ''}">`;
    } else {
      wrap.innerHTML = Array.from({ length: cfg.count }, (_, i) => `
        <input type="number" min="${cfg.min}" max="${cfg.max}" class="num-box" data-idx="${i}" placeholder="${pad2(i + 1)}" value="${prefill[i] ?? ''}">
      `).join('');
    }
  };

  gameSel.addEventListener('change', () => {
    updateInputs();
    out.innerHTML = '';
  });

  provSel?.addEventListener('change', () => {
    populateDrawSelectors();
    out.innerHTML = '';
  });

  document.getElementById('btn-limpiar').addEventListener('click', () => {
    updateInputs();
    out.innerHTML = '';
  });

  document.getElementById('btn-controlar').addEventListener('click', runCheck);
  document.getElementById('btn-guardar-ctrl').addEventListener('click', () => {
    const g = gameSel.value;
    if (g === 'quinielas') {
      const v = document.getElementById('ctrl-q-num')?.value.trim();
      if (!v) return showToast('Ingresá un número antes de guardar.');
      saveJugada({ nombre: `Quiniela ${v}`, juego: g, numeros: [v] });
      return showToast('Jugada guardada en Mis Jugadas.');
    }
    const nums = readPoceadoNumbers();
    if (!nums) return;
    saveJugada({ nombre: `Boleta ${gameSel.options[gameSel.selectedIndex].text}`, juego: g, numeros: nums });
    showToast('Boleta guardada en Mis Jugadas.');
  });

  const initialNums = paramNums ? paramNums.split(',').map(s => s.trim()) : [];
  updateInputs(initialNums);
  if (paramAuto === '1' && initialNums.length > 0) {
    runCheck();
  }

  startAutoRefresh((freshData) => {
    const prevSorteo = document.getElementById('ctrl-sorteo')?.value;
    const prevFecha = document.getElementById('ctrl-fecha')?.value;
    const sorteoWasLatest = document.getElementById('ctrl-sorteo')?.selectedIndex === 0;
    const fechaWasLatest = document.getElementById('ctrl-fecha')?.selectedIndex === 0;

    data = freshData;
    populateDrawSelectors();

    const sorteoSel = document.getElementById('ctrl-sorteo');
    if (sorteoSel && prevSorteo && !sorteoWasLatest) {
      const hasPrev = [...sorteoSel.options].some(o => o.value === prevSorteo);
      if (hasPrev) sorteoSel.value = prevSorteo;
    }
    const fechaSel = document.getElementById('ctrl-fecha');
    if (fechaSel && prevFecha && !fechaWasLatest) {
      const hasPrev = [...fechaSel.options].some(o => o.value === prevFecha);
      if (hasPrev) fechaSel.value = prevFecha;
    }
  });
}

function readPoceadoNumbers() {
  const g = document.getElementById('ctrl-juego').value;
  const cfg = GAME_CONFIG[g];
  const inputs = [...document.querySelectorAll('#ctrl-inputs input')];
  const vals = inputs.map(i => i.value.trim()).filter(v => v !== '').map(Number);
  if (vals.length !== cfg.count) {
    showToast(`Completá los ${cfg.count} números para controlar.`);
    return null;
  }
  const unique = new Set(vals);
  if (unique.size !== vals.length) {
    showToast('No repitas números en la misma boleta.');
    return null;
  }
  if (vals.some(n => Number.isNaN(n) || n < cfg.min || n > cfg.max)) {
    showToast(`Los números deben estar entre ${cfg.min} y ${cfg.max}.`);
    return null;
  }
  return vals.sort((a, b) => a - b);
}

function renderQuinielaEfficiencyCard(raw) {
  const infoCabeza = infoQuinielaCifras(raw, 1);
  const info20 = infoQuinielaCifras(raw, 20);
  if (!infoCabeza || !info20) return '';

  const suenoKey = raw.length === 1 ? raw.padStart(2, '0') : raw.slice(-2);
  const suenoNombre = SUENOS_MAP[suenoKey] || 'Sin referencia';
  const suenoLabel = raw.length === 1
    ? `Terminación ${suenoKey} — ${suenoNombre}`
    : `${suenoKey} — ${suenoNombre}`;
  const suenoNote = raw.length === 1
    ? ' (la tabla tradicional se lee de a 2 cifras; referencia 0' + raw + ')'
    : '';

  const pagoCabezaTxt = formatPesosCompact(infoCabeza.pagoCabeza);
  const pago20Txt = formatPesosCompact(info20.pagoEfectivo);

  return `
    <div class="card" style="margin-top:14px;margin-bottom:0;border-left:4px solid var(--emerald);background:var(--surface);">
      <div class="card-header" style="margin-bottom:10px;">
        <strong>Ficha de eficiencia y Tabla de los Sueños</strong>
        <span class="badge badge-info">${infoCabeza.cifras} cifra${infoCabeza.cifras === 1 ? '' : 's'}</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:12px;">
        <div style="padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <div style="font-size:0.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Pago por $1</div>
          <div style="margin-top:4px;font-family:var(--font-mono);font-size:0.95rem;font-weight:700;color:var(--text);">${pagoCabezaTxt} cabeza / ${pago20Txt} a los 20</div>
        </div>
        <div style="padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <div style="font-size:0.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Retorno al Jugador (RTP)</div>
          <div style="margin-top:4px;font-family:var(--font-mono);font-size:0.95rem;font-weight:700;color:var(--emerald);">${infoCabeza.rtpPct}% <span style="font-family:inherit;font-size:0.78rem;font-weight:500;color:var(--muted);">(banca ${infoCabeza.ventajaBancaPct}%)</span></div>
        </div>
        <div style="padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <div style="font-size:0.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Probabilidad a la cabeza</div>
          <div style="margin-top:4px;font-family:var(--font-mono);font-size:0.92rem;font-weight:700;color:var(--text);">${infoCabeza.probAlMenosUno.oneIn} <span style="font-size:0.78rem;font-weight:500;color:var(--muted);">(${infoCabeza.probAlMenosUno.pct})</span></div>
        </div>
        <div style="padding:10px 12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <div style="font-size:0.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Probabilidad en los 20</div>
          <div style="margin-top:4px;font-family:var(--font-mono);font-size:0.92rem;font-weight:700;color:var(--text);">${info20.probAlMenosUno.oneIn} <span style="font-size:0.78rem;font-weight:500;color:var(--muted);">(${info20.probAlMenosUno.pct})</span></div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-top:10px;border-top:1px solid var(--border);">
        <div style="font-size:0.86rem;color:var(--text);">
          <span style="color:var(--muted);font-weight:600;">Tabla de los Sueños:</span>
          <strong style="font-family:var(--font-mono);color:var(--emerald);margin-left:4px;">${suenoLabel}</strong><span style="font-size:0.8rem;color:var(--muted);">${suenoNote}</span>
        </div>
        <a class="btn btn-outline btn-sm" href="/simulador.html?juego=quinielas&nums=${encodeURIComponent(raw)}">Probar este número en el Simulador</a>
      </div>
    </div>
  `;
}

function renderPoceadoRadiografiaCard(g, nums, bestHits, bestModNombre) {
  const math = GAME_MATH[g];
  if (!math) return '';

  const excl = analizarExclusividad(nums, g);
  const safeHits = Math.max(0, bestHits);
  const pBest = hypergeom(math.N, math.k, math.m, safeHits);
  const rareza = formatProb(pBest);

  const badgeClass = excl.nivel === 'Alta'
    ? 'badge-ultimo'
    : excl.nivel === 'Media'
      ? 'badge-info'
      : 'badge-warn';
  const barColor = excl.nivel === 'Alta'
    ? 'var(--emerald)'
    : excl.nivel === 'Media'
      ? 'var(--amber)'
      : '#DC2626';

  const alertasHtml = excl.alertas.length > 0
    ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:0.81rem;color:var(--muted);line-height:1.45;">${excl.alertas.map(a => `<li>${a}</li>`).join('')}</ul>`
    : '';

  const modLabel = bestModNombre ? ` en <strong>${bestModNombre}</strong>` : '';
  const simActionHtml = SIMULADOR_POCEADOS.has(g)
    ? `<a class="btn btn-outline btn-sm" href="/simulador.html?juego=${encodeURIComponent(g)}&nums=${encodeURIComponent(nums.join(','))}">Llevar esta boleta al Simulador</a>`
    : `<span style="font-size:0.8rem;color:var(--muted);">El Simulador interactivo está disponible para Quini 6, Loto Plus, Brinco, Loto 5, La Poceada, Quiniela Plus y Quinielas.</span>`;

  return `
    <div class="card" style="margin-top:14px;margin-bottom:0;border-left:4px solid var(--emerald);background:var(--surface);">
      <div class="card-header" style="margin-bottom:12px;">
        <strong>Radiografía matemática de tu boleta</strong>
        <span class="badge ${badgeClass}">Exclusividad ${excl.nivel} (${excl.score}/100)</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px;">
        <div style="padding:12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">
            <span style="font-size:0.78rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Índice de Exclusividad</span>
            <strong style="font-family:var(--font-mono);font-size:1rem;color:var(--text);">${excl.score} / 100</strong>
          </div>
          <div style="height:8px;border-radius:999px;background:var(--surface);border:1px solid var(--border);overflow:hidden;margin:8px 0;">
            <div style="width:${excl.score}%;height:100%;background:${barColor};border-radius:999px;"></div>
          </div>
          <p style="margin:0;font-size:0.82rem;color:var(--muted);line-height:1.45;">${excl.resumen}</p>
          ${alertasHtml}
        </div>
        <div style="padding:12px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
          <div>
            <div style="font-size:0.78rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Rareza matemática del mejor acierto</div>
            <div style="margin-top:6px;font-size:0.88rem;color:var(--text);">
              Mejor marca: <strong>${safeHits} acierto${safeHits === 1 ? '' : 's'}</strong>${modLabel}
            </div>
            <div style="margin-top:6px;font-family:var(--font-mono);font-size:1.05rem;font-weight:800;color:var(--emerald);">
              ${rareza.oneIn} <span style="font-size:0.82rem;font-weight:600;color:var(--muted);">(${rareza.pct})</span>
            </div>
            <p style="margin:6px 0 0;font-size:0.81rem;color:var(--muted);line-height:1.45;">
              Probabilidad exacta (distribución hipergeométrica) de obtener ${safeHits} acierto${safeHits === 1 ? '' : 's'} en una extracción estándar de ${math.label}.
            </p>
          </div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
        <span style="font-size:0.78rem;color:var(--muted);">Análisis matemático informativo (+18). Cada sorteo es independiente y al azar.</span>
        ${simActionHtml}
      </div>
    </div>
  `;
}

function runCheck() {
  if (!data) return showToast('Esperá a que carguen los resultados.');
  const g = document.getElementById('ctrl-juego').value;
  const out = document.getElementById('ctrl-result');

  if (g === 'quinielas') {
    const raw = (document.getElementById('ctrl-q-num')?.value || '').trim();
    if (!/^\d{1,4}$/.test(raw)) {
      showToast('Ingresá entre 1 y 4 dígitos numéricos.');
      return;
    }
    const provKey = document.getElementById('ctrl-prov').value;
    const prov = data.quinielas[provKey];
    const selectedFecha = document.getElementById('ctrl-fecha')?.value
      || Object.keys(prov?.fechas || {}).sort().reverse()[0];
    const turnos = prov?.fechas?.[selectedFecha];
    if (!turnos) {
      out.innerHTML = `<div class="result-box">No hay extractos cargados para ${prov?.nombre || provKey}.</div>`;
      return;
    }
    const rows = Object.values(turnos).map(t => {
      if (!t.extracto || t.extracto.length === 0) {
        return `<tr><td>${t.nombre}</td><td>Pendiente</td><td>-</td></tr>`;
      }
      const hits = t.extracto
        .map((num, idx) => ({ num, pos: idx + 1 }))
        .filter(item => item.num.endsWith(raw));
      const summary = hits.length
        ? hits.map(h => `<strong>${h.pos}º (${h.num})</strong>`).join(', ')
        : 'Sin aciertos';
      return `<tr><td>${t.nombre} (${t.hora})</td><td>${hits.length ? '¡Acierto!' : 'No salió'}</td><td>${summary}</td></tr>`;
    }).join('');

    const efficiencyHtml = renderQuinielaEfficiencyCard(raw);

    out.innerHTML = `
      <div class="result-box">
        <h3 style="margin-top:0;">Resultado para el número <strong>${raw}</strong> en ${prov.nombre} (${formatFechaAR(selectedFecha)})</h3>
        <table class="data-table">
          <thead><tr><th>Turno</th><th>Estado</th><th>Posiciones encontradas</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${efficiencyHtml}
      </div>
    `;
    return;
  }

  const nums = readPoceadoNumbers();
  if (!nums) return;
  const game = data.poceados[g];
  const draws = getPoceadoDraws(g);
  const selectedSorteo = Number(document.getElementById('ctrl-sorteo')?.value || 0);
  const draw = draws.find(d => Number(d.sorteo) === selectedSorteo) || draws[0] || game.ultimo;

  let bestHits = -1;
  let bestModNombre = '';

  const modHtml = (draw.modalidades || []).map(mod => {
    const set = new Set(mod.bolillas);
    const hits = nums.filter(n => set.has(n));
    if (Array.isArray(mod.bolillas) && mod.bolillas.length > 0 && hits.length > bestHits) {
      bestHits = hits.length;
      bestModNombre = mod.nombre;
    }
    const matchedPremio = findMatchedPremio(mod, hits.length);
    const premioInfo = formatPremioStatus(matchedPremio);
    return `
      <div class="card" style="margin-bottom:12px;">
        <div class="card-header">
          <div>
            <strong>${mod.nombre}</strong>
            ${premioInfo ? `<div style="margin-top:4px;">${premioInfo}</div>` : ''}
          </div>
          <span class="badge ${matchedPremio ? 'badge-ultimo' : 'badge-info'}">${hits.length} acierto${hits.length === 1 ? '' : 's'}</span>
        </div>
        <div class="bolillas-row">
          ${mod.bolillas.map(b => `<span class="bolilla ${nums.includes(b) ? 'match' : ''}">${pad2(b)}</span>`).join('')}
        </div>
      </div>
    `;
  }).join('');

  let extraHtml = '';
  if (g === 'quini6') {
    const extra = computeQuini6PremioExtra(draw);
    if (extra) {
      const extraSet = new Set(extra.bolillas);
      const extraHits = nums.filter(n => extraSet.has(n));
      const wonExtra = extraHits.length === 6;
      const repText = extra.repetidos.length > 0
        ? ` (${extra.bolillas.length} números únicos; repetidos: ${extra.repetidos.map(pad2).join(', ')})`
        : ' (18 números únicos sin repetidos)';
      extraHtml = `
        <div class="card" style="margin-bottom:12px;border-left:4px solid var(--amber);">
          <div class="card-header">
            <div>
              <strong>Premio Extra (Tradicional + La Segunda + Revancha)</strong>
              <div style="margin-top:4px;font-size:0.84rem;color:${wonExtra ? 'var(--forest)' : 'var(--muted)'};font-weight:${wonExtra ? '700' : '500'};">
                ${wonExtra ? '¡6 aciertos en Premio Extra! Tu boleta entra en el reparto del pozo fijo.' : `Necesitás 6 aciertos dentro del grupo combinado${repText}.`}
              </div>
            </div>
            <span class="badge ${wonExtra ? 'badge-ultimo' : 'badge-warn'}">${extraHits.length} acierto${extraHits.length === 1 ? '' : 's'}</span>
          </div>
          <div class="bolillas-row">
            ${extra.bolillas.map(b => `<span class="bolilla sm ${nums.includes(b) ? 'match' : 'outline'}">${pad2(b)}</span>`).join('')}
          </div>
        </div>
      `;
    }
  }

  const radiografiaHtml = renderPoceadoRadiografiaCard(g, nums, bestHits, bestModNombre);

  out.innerHTML = `
    <div class="result-box">
      <h3 style="margin-top:0;">Control contra ${game.nombre} — Sorteo Nº ${draw.sorteo} (${formatFechaAR(draw.fecha)})</h3>
      <p style="color:var(--muted);margin-top:0;">Tus números: <strong>${nums.map(pad2).join(' - ')}</strong></p>
      ${modHtml}
      ${extraHtml}
      ${radiografiaHtml}
    </div>
  `;
}

boot();
