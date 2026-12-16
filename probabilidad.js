/**
 * El Viejo Timbero — Motor Matemático, Simulación Monte Carlo y Lector de Premoniciones
 * Módulo ES puro (sin dependencias externas, 100% cliente).
 */

// ============================================================================
// 1. PARÁMETROS MATEMÁTICOS DE JUEGOS POCEADOS
// ============================================================================

export const GAME_MATH = Object.freeze({
  quini6: Object.freeze({
    N: 46,
    k: 6,
    m: 6,
    min: 0,
    max: 45,
    sumMin: 15,
    sumCenter: 135,
    sumMax: 255,
    label: 'Quini 6',
  }),
  lotoPlus: Object.freeze({
    N: 46,
    k: 6,
    m: 6,
    min: 0,
    max: 45,
    sumMin: 15,
    sumCenter: 135,
    sumMax: 255,
    label: 'Loto Plus',
  }),
  brinco: Object.freeze({
    N: 40,
    k: 6,
    m: 6,
    min: 0,
    max: 39,
    sumMin: 15,
    sumCenter: 117,
    sumMax: 219,
    label: 'Brinco',
  }),
  loto5: Object.freeze({
    N: 37,
    k: 5,
    m: 5,
    min: 0,
    max: 36,
    sumMin: 10,
    sumCenter: 90,
    sumMax: 170,
    label: 'Loto 5',
  }),
  telekino: Object.freeze({
    N: 25,
    k: 15,
    m: 15,
    min: 1,
    max: 25,
    sumMin: 120,
    sumCenter: 195,
    sumMax: 270,
    label: 'Telekino',
  }),
  laPoceada: Object.freeze({
    N: 100,
    k: 8,
    m: 20,
    min: 0,
    max: 99,
    sumMin: 28,
    sumCenter: 396,
    sumMax: 764,
    label: 'La Poceada',
  }),
  quinielaPlus: Object.freeze({
    N: 100,
    k: 8,
    m: 20,
    min: 0,
    max: 99,
    sumMin: 28,
    sumCenter: 396,
    sumMax: 764,
    label: 'Quiniela Plus',
  }),
});

// ============================================================================
// 2. ALEATORIEDAD UNIFORME (CRYPTO + REJECTION SAMPLING)
// ============================================================================

const RAND_POOL_SIZE = 2048;
let randPool = null;
let randPoolIdx = RAND_POOL_SIZE;

function hasWebCrypto() {
  return (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === 'function'
  );
}

function nextUint32() {
  if (!hasWebCrypto()) {
    return (Math.random() * 0x100000000) >>> 0;
  }
  if (!randPool) {
    randPool = new Uint32Array(RAND_POOL_SIZE);
  }
  if (randPoolIdx >= RAND_POOL_SIZE) {
    globalThis.crypto.getRandomValues(randPool);
    randPoolIdx = 0;
  }
  return randPool[randPoolIdx++];
}

/**
 * Entero uniforme en [0, maxExclusive) usando rejection sampling para evitar sesgo de módulo.
 */
function randomIntUniform(maxExclusive) {
  if (maxExclusive <= 1) return 0;
  if (!hasWebCrypto()) {
    return Math.floor(Math.random() * maxExclusive);
  }
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  let r;
  do {
    r = nextUint32();
  } while (r >= limit);
  return r % maxExclusive;
}

/**
 * Devuelve una copia nueva mezclada con algoritmo Fisher-Yates uniforme.
 * @template T
 * @param {readonly T[]} arr
 * @returns {T[]}
 */
export function shuffleUniform(arr) {
  const copy = Array.from(arr);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomIntUniform(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Muestreo parcial Fisher-Yates de `count` elementos sobre un pool mutable.
 * Modifica `pool` in-place para máxima velocidad en simulaciones Monte Carlo.
 */
function samplePartialInPlace(pool, count) {
  const n = pool.length;
  for (let i = 0; i < count; i++) {
    const j = i + randomIntUniform(n - i);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
}

// ============================================================================
// 3. COMBINATORIA, HIPERGEOMÉTRICA Y FORMATEO ARGENTINO
// ============================================================================

const LOG_FACT_CACHE = [0, 0];

function logFact(n) {
  if (n < 0) return -Infinity;
  for (let i = LOG_FACT_CACHE.length; i <= n; i++) {
    LOG_FACT_CACHE[i] = LOG_FACT_CACHE[i - 1] + Math.log(i);
  }
  return LOG_FACT_CACHE[n];
}

function logComb(n, k) {
  if (k < 0 || k > n || !Number.isInteger(n) || !Number.isInteger(k)) {
    return -Infinity;
  }
  return logFact(n) - logFact(k) - logFact(n - k);
}

/**
 * Coeficiente binomial C(n, k) sin desbordamiento intermedio (usa BigInt).
 * @param {number} n
 * @param {number} k
 * @returns {number}
 */
export function comb(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const r = Math.min(k, n - k);
  let num = 1n;
  for (let i = 1; i <= r; i++) {
    num = (num * BigInt(n - r + i)) / BigInt(i);
  }
  return Number(num);
}

/**
 * Probabilidad hipergeométrica exacta P(X = x) en log-space para evitar overflow/NaN.
 * @param {number} N Tamaño del universo (bolillero)
 * @param {number} k Cantidad de números elegidos por el jugador
 * @param {number} m Cantidad de bolillas extraídas en el sorteo
 * @param {number} x Cantidad exacta de aciertos
 * @returns {number}
 */
export function hypergeom(N, k, m, x) {
  if (
    !Number.isInteger(N) ||
    !Number.isInteger(k) ||
    !Number.isInteger(m) ||
    !Number.isInteger(x)
  ) {
    return 0;
  }
  const minX = Math.max(0, k + m - N);
  const maxX = Math.min(k, m);
  if (x < minX || x > maxX || N <= 0) return 0;
  const logP = logComb(m, x) + logComb(N - m, k - x) - logComb(N, k);
  const p = Math.exp(logP);
  if (p < 0) return 0;
  if (p > 1) return 1;
  return p;
}

function formatNumberAR(value, decimals = 0) {
  if (!Number.isFinite(value)) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const fixed = abs.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const intWithDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart !== undefined ? `${sign}${intWithDots},${decPart}` : `${sign}${intWithDots}`;
}

/**
 * Formatea una probabilidad p en [0, 1] a formato argentino legible.
 * @param {number} p
 * @returns {{ oneIn: string, pct: string, p: number }}
 */
export function formatProb(p) {
  if (!Number.isFinite(p) || p <= 0) {
    return { oneIn: 'Imposible', pct: '0%', p: 0 };
  }
  if (p >= 1) {
    return { oneIn: '1 en 1', pct: '100%', p: 1 };
  }

  const inv = 1 / p;
  let oneIn;
  if (inv >= 100) {
    oneIn = `1 en ${formatNumberAR(Math.round(inv), 0)}`;
  } else if (inv >= 10) {
    const rounded = Math.round(inv * 10) / 10;
    oneIn = `1 en ${formatNumberAR(rounded, Number.isInteger(rounded) ? 0 : 1)}`;
  } else {
    const rounded = Math.round(inv * 100) / 100;
    oneIn = `1 en ${formatNumberAR(rounded, Number.isInteger(rounded) ? 0 : 2)}`;
  }

  const pctVal = p * 100;
  let decimals;
  if (pctVal >= 10) {
    decimals = 1;
  } else if (pctVal >= 1) {
    decimals = 2;
  } else if (pctVal >= 0.01) {
    decimals = 3;
  } else if (pctVal >= 0.0001) {
    decimals = 4;
  } else {
    const exp = Math.floor(Math.log10(pctVal));
    decimals = Math.min(12, Math.max(4, -exp + 1));
  }

  const pct = `${formatNumberAR(pctVal, decimals)}%`;
  return { oneIn, pct, p };
}

// ============================================================================
// 4. ANÁLISIS DE EXCLUSIVIDAD (SESGOS HUMANOS / COMPARTIR POZO)
// ============================================================================

/**
 * Analiza cuán "popular" o sesgada es una combinación frente a patrones humanos típicos.
 * No altera la probabilidad de salir; estima el riesgo de compartir el pozo si acertás.
 * @param {number[]} nums
 * @param {string} gameKey
 * @returns {{ score: number, nivel: 'Alta'|'Media'|'Baja', alertas: string[], resumen: string }}
 */
export function analizarExclusividad(nums, gameKey) {
  const cfg = GAME_MATH[gameKey];
  if (!cfg) {
    throw new Error(`Juego no reconocido: ${gameKey}`);
  }

  const clean = Array.from(
    new Set(
      (nums || [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= cfg.min && n <= cfg.max)
    )
  ).sort((a, b) => a - b);

  const count = clean.length;
  if (count === 0) {
    return {
      score: 0,
      nivel: 'Baja',
      alertas: ['No se ingresaron números válidos para analizar.'],
      resumen:
        'Elegí una combinación válida. Recordá que todas las jugadas tienen exactamente la misma probabilidad de salir.',
    };
  }

  let score = 100;
  const alertas = [];
  const density = count / cfg.N;

  // 1. Concentración en fechas de cumpleaños (01 a 31)
  if (cfg.max > 31) {
    const enFechas = clean.filter((n) => n >= 1 && n <= 31).length;
    const ratioFechas = enFechas / count;
    if (enFechas === count) {
      score -= 28;
      alertas.push(
        `Todos tus números (${enFechas}/${count}) están entre el 01 y el 31 (rango de fechas de cumpleaños), la zona más jugada del país.`
      );
    } else if (ratioFechas >= 0.75) {
      score -= 14;
      alertas.push(
        `Alta concentración en fechas de cumpleaños (${enFechas}/${count} entre 01 y 31).`
      );
    }
  }

  // 2. Números consecutivos
  let paresConsecutivos = 0;
  let rachaActual = 1;
  let rachaMax = 1;
  for (let i = 1; i < count; i++) {
    if (clean[i] - clean[i - 1] === 1) {
      paresConsecutivos++;
      rachaActual++;
      if (rachaActual > rachaMax) rachaMax = rachaActual;
    } else {
      rachaActual = 1;
    }
  }

  if (density < 0.35) {
    if (rachaMax >= 3) {
      score -= 20;
      alertas.push(
        `Incluye ${rachaMax} números consecutivos seguidos, un patrón visual muy frecuente en boletas humanas.`
      );
    } else if (paresConsecutivos >= 2) {
      score -= 12;
      alertas.push(`Incluye ${paresConsecutivos} pares de números consecutivos.`);
    }
  } else if (rachaMax >= 7) {
    score -= 18;
    alertas.push(
      `Incluye una escalera muy larga de ${rachaMax} números consecutivos.`
    );
  }

  // 3. Progresiones aritméticas (ej. 5-10-15-20 o diferencias repetidas)
  if (count >= 4 && density < 0.35) {
    const diffs = [];
    for (let i = 1; i < count; i++) {
      diffs.push(clean[i] - clean[i - 1]);
    }
    const diffCounts = new Map();
    for (const d of diffs) {
      if (d > 1) diffCounts.set(d, (diffCounts.get(d) || 0) + 1);
    }
    let maxSameDiff = 0;
    let repDiff = 0;
    for (const [d, c] of diffCounts.entries()) {
      if (c > maxSameDiff) {
        maxSameDiff = c;
        repDiff = d;
      }
    }
    if (diffs.every((d) => d === diffs[0])) {
      score -= 24;
      alertas.push(
        `Es una progresión aritmética exacta (saltos constantes de +${diffs[0]}), uno de los patrones más repetidos entre apostadores.`
      );
    } else if (maxSameDiff >= 3) {
      score -= 14;
      alertas.push(
        `Tiene ${maxSameDiff} saltos repetidos de +${repDiff}, formando una progresión regular muy común.`
      );
    }
  }

  // 4. Concentración en una misma decena
  const decenas = new Map();
  for (const n of clean) {
    const dec = Math.floor(n / 10);
    decenas.set(dec, (decenas.get(dec) || 0) + 1);
  }
  let maxDecCount = 0;
  let maxDec = 0;
  for (const [dec, c] of decenas.entries()) {
    if (c > maxDecCount) {
      maxDecCount = c;
      maxDec = dec;
    }
  }
  if (count <= 8) {
    if (maxDecCount >= 4) {
      score -= 22;
      alertas.push(
        `${maxDecCount} números caen en la misma decena (${maxDec * 10}–${maxDec * 10 + 9}).`
      );
    } else if (maxDecCount >= 3) {
      score -= 10;
      alertas.push(
        `${maxDecCount} números se concentran en la decena del ${maxDec * 10}.`
      );
    }
  } else if (maxDecCount >= 9) {
    score -= 12;
    alertas.push(
      `Alta concentración en la decena del ${maxDec * 10} (${maxDecCount} bolillas).`
    );
  }

  // 5. Concentración en una misma terminación (último dígito)
  const terminaciones = new Map();
  for (const n of clean) {
    const term = n % 10;
    terminaciones.set(term, (terminaciones.get(term) || 0) + 1);
  }
  let maxTermCount = 0;
  let maxTerm = 0;
  for (const [term, c] of terminaciones.entries()) {
    if (c > maxTermCount) {
      maxTermCount = c;
      maxTerm = term;
    }
  }
  if (count <= 8) {
    if (maxTermCount >= 4) {
      score -= 20;
      alertas.push(
        `${maxTermCount} números terminan en ${maxTerm} (patrón de terminación repetida).`
      );
    } else if (maxTermCount >= 3) {
      score -= 10;
      alertas.push(`${maxTermCount} números comparten la terminación en ${maxTerm}.`);
    }
  } else if (maxTermCount >= 4) {
    score -= 12;
    alertas.push(`${maxTermCount} números comparten la terminación en ${maxTerm}.`);
  }

  // 6. Suma muy extrema respecto al centro teórico
  if (count === cfg.k) {
    const suma = clean.reduce((acc, n) => acc + n, 0);
    const varPop = (cfg.N * cfg.N - 1) / 12;
    const varSum = cfg.k * varPop * ((cfg.N - cfg.k) / (cfg.N - 1));
    const sdSum = Math.sqrt(varSum);
    const z = sdSum > 0 ? Math.abs(suma - cfg.sumCenter) / sdSum : 0;
    if (z >= 2.2) {
      score -= 14;
      alertas.push(
        `La suma (${suma}) es muy extrema respecto al centro teórico (${cfg.sumCenter}).`
      );
    } else if (z >= 1.7) {
      score -= 6;
      alertas.push(
        `La suma (${suma}) se aleja bastante del promedio teórico (${cfg.sumCenter}).`
      );
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const nivel = score >= 75 ? 'Alta' : score >= 45 ? 'Media' : 'Baja';

  let resumen;
  if (nivel === 'Alta') {
    resumen =
      'Combinación bien distribuida y poco predecible. Esto NO aumenta tu probabilidad de salir (todas las combinaciones valen igual), pero reduce el riesgo de compartir el pozo si acertás.';
  } else if (nivel === 'Media') {
    resumen =
      'Presenta algunos patrones frecuentes entre jugadores. La probabilidad de salir es exactamente la misma, aunque en caso de ganar existe un riesgo moderado de repartir el premio.';
  } else {
    resumen =
      'Sigue varios sesgos humanos muy populares. Aunque tiene la misma chance matemática de salir sorteada, si acierta es mucho más probable que debas compartir el pozo con otros ganadores.';
  }

  return { score, nivel, alertas, resumen };
}

// ============================================================================
// 5. ANÁLISIS ESTADÍSTICO DE HISTORIAL (POCEADOS Y QUINIELA)
// ============================================================================

/**
 * Función de distribución acumulada de la normal estándar N(0, 1) (Abramowitz & Stegun).
 */
function normalCDF(z) {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Aproximación de p-valor cola superior para Chi-Cuadrado (Wilson-Hilferty).
 */
function chiSquarePValue(stat, df) {
  if (df <= 0 || stat <= 0) return 1;
  const h = 2 / (9 * df);
  const z = (Math.pow(stat / df, 1 / 3) - (1 - h)) / Math.sqrt(h);
  const p = 1 - normalCDF(z);
  return Math.max(0, Math.min(1, p));
}

/**
 * Analiza el historial de un juego poceado (`data.poceados[gameKey]`).
 * @param {object} gameData
 * @param {string} gameKey
 */
export function analizarHistorialJuego(gameData, gameKey) {
  const cfg = GAME_MATH[gameKey];
  if (!cfg) {
    throw new Error(`Juego no reconocido: ${gameKey}`);
  }

  const sorteosMap = new Map();
  const listaRaw = [];
  if (gameData && gameData.ultimo) listaRaw.push(gameData.ultimo);
  if (gameData && Array.isArray(gameData.historico)) {
    listaRaw.push(...gameData.historico);
  }

  for (const s of listaRaw) {
    if (!s) continue;
    const key = s.sorteo !== undefined && s.sorteo !== null ? String(s.sorteo) : String(s.fecha || sorteosMap.size);
    if (!sorteosMap.has(key)) {
      sorteosMap.set(key, s);
    }
  }

  const freq = new Map();
  for (let n = cfg.min; n <= cfg.max; n++) {
    freq.set(n, 0);
  }

  let totalExtracciones = 0;
  let totalBolillas = 0;
  let pares = 0;
  let impares = 0;
  let sumaAcumuladaEscalada = 0;
  let sumaAcumuladaCruda = 0;

  for (const sorteo of sorteosMap.values()) {
    const mods = Array.isArray(sorteo.modalidades) ? sorteo.modalidades : [];
    for (const mod of mods) {
      if (!Array.isArray(mod.bolillas) || mod.bolillas.length === 0) continue;
      const validas = mod.bolillas
        .map((b) => Number(b))
        .filter((b) => Number.isInteger(b) && b >= cfg.min && b <= cfg.max);
      if (validas.length === 0) continue;

      totalExtracciones++;
      let sumaMod = 0;
      for (const b of validas) {
        freq.set(b, (freq.get(b) || 0) + 1);
        totalBolillas++;
        if (b % 2 === 0) pares++;
        else impares++;
        sumaMod += b;
      }
      sumaAcumuladaCruda += sumaMod;
      // Escala a k bolillas cuando m != k (ej. La Poceada / Quiniela Plus: m=20, k=8)
      sumaAcumuladaEscalada += sumaMod * (cfg.k / validas.length);
    }
  }

  const entries = Array.from(freq.entries()).map(([num, count]) => ({ num, count }));
  const calientes = [...entries]
    .sort((a, b) => b.count - a.count || a.num - b.num)
    .slice(0, 8);
  const frios = [...entries]
    .sort((a, b) => a.count - b.count || a.num - b.num)
    .slice(0, 8);

  const paresPct = totalBolillas > 0 ? Math.round((pares / totalBolillas) * 1000) / 10 : 0;
  const imparesPct = totalBolillas > 0 ? Math.round((impares / totalBolillas) * 1000) / 10 : 0;
  const sumaPromedio =
    totalExtracciones > 0 ? Math.round((sumaAcumuladaEscalada / totalExtracciones) * 10) / 10 : 0;
  const sumaPromedioExtraccion =
    totalExtracciones > 0 ? Math.round((sumaAcumuladaCruda / totalExtracciones) * 10) / 10 : 0;

  // Test Chi-Cuadrado de uniformidad
  const expected = totalBolillas / cfg.N;
  const df = cfg.N - 1;
  let stat = 0;
  if (expected > 0) {
    for (const { count } of entries) {
      const diff = count - expected;
      stat += (diff * diff) / expected;
    }
  }
  const pApprox = totalBolillas > 0 ? chiSquarePValue(stat, df) : 1;
  const esNormal = pApprox >= 0.05;

  let lectura;
  if (totalBolillas === 0) {
    lectura = 'Sin datos suficientes para evaluar dispersión.';
  } else if (esNormal) {
    lectura =
      'La dispersión observada está dentro del ruido normal del azar: no hay evidencia estadística de bolillas cargadas.';
  } else {
    lectura =
      'Se observa una variación algo mayor a lo habitual en esta muestra corta, algo que puede pasar por azar puro y no predice sorteos futuros.';
  }

  return {
    totalSorteos: sorteosMap.size,
    totalExtracciones,
    calientes,
    frios,
    paresPct,
    imparesPct,
    sumaPromedio,
    sumaTeorica: cfg.sumCenter,
    sumaPromedioExtraccion,
    escalaSumaNota:
      cfg.m !== cfg.k
        ? `Escalado a ${cfg.k} bolillas para comparar con el centro teórico (${cfg.sumCenter}); promedio del extracto de ${cfg.m} bolillas: ${sumaPromedioExtraccion}.`
        : null,
    chiCuadrado: {
      stat: Math.round(stat * 100) / 100,
      df,
      pApprox: Math.round(pApprox * 10000) / 10000,
      lectura,
      esNormal,
    },
  };
}

/**
 * Analiza los extractos recientes de Quiniela (`data.quinielas`).
 * @param {object} quinielasData
 * @param {string} [provKey='todas']
 */
export function analizarHistorialQuiniela(quinielasData, provKey = 'todas') {
  const freqCabeza = new Map();
  const freq20 = new Map();
  for (let i = 0; i < 100; i++) {
    const key = String(i).padStart(2, '0');
    freqCabeza.set(key, 0);
    freq20.set(key, 0);
  }

  const fechasUnicas = new Set();
  let totalTurnos = 0;
  let paresCabeza = 0;
  let imparesCabeza = 0;

  if (quinielasData && typeof quinielasData === 'object') {
    const keys =
      provKey === 'todas'
        ? Object.keys(quinielasData)
        : quinielasData[provKey]
          ? [provKey]
          : [];

    for (const k of keys) {
      const prov = quinielasData[k];
      if (!prov || !prov.fechas || typeof prov.fechas !== 'object') continue;
      for (const [fecha, turnosObj] of Object.entries(prov.fechas)) {
        if (!turnosObj || typeof turnosObj !== 'object') continue;
        let fechaValida = false;
        for (const turno of Object.values(turnosObj)) {
          if (!turno || !Array.isArray(turno.extracto) || turno.extracto.length === 0) {
            continue;
          }
          fechaValida = true;
          totalTurnos++;

          for (let idx = 0; idx < Math.min(20, turno.extracto.length); idx++) {
            const raw = String(turno.extracto[idx] ?? '').replace(/\D/g, '');
            if (raw.length === 0) continue;
            const last2Num = Number(raw.slice(-2)) % 100;
            const last2Str = String(last2Num).padStart(2, '0');
            freq20.set(last2Str, (freq20.get(last2Str) || 0) + 1);
            if (idx === 0) {
              freqCabeza.set(last2Str, (freqCabeza.get(last2Str) || 0) + 1);
              if (last2Num % 2 === 0) paresCabeza++;
              else imparesCabeza++;
            }
          }
        }
        if (fechaValida) fechasUnicas.add(fecha);
      }
    }
  }

  const entriesCabeza = Array.from(freqCabeza.entries()).map(([num, count]) => ({ num, count }));
  const entries20 = Array.from(freq20.entries()).map(([num, count]) => ({ num, count }));

  const sortDesc = (a, b) => b.count - a.count || a.num.localeCompare(b.num);
  const sortAsc = (a, b) => a.count - b.count || a.num.localeCompare(b.num);

  const calientesCabeza = [...entriesCabeza].sort(sortDesc).slice(0, 8);
  const friosCabeza = [...entriesCabeza].sort(sortAsc).slice(0, 8);
  const calientes20 = [...entries20].sort(sortDesc).slice(0, 8);
  const frios20 = [...entries20].sort(sortAsc).slice(0, 8);

  const totalCabezas = paresCabeza + imparesCabeza;
  const paresCabezaPct =
    totalCabezas > 0 ? Math.round((paresCabeza / totalCabezas) * 1000) / 10 : 0;
  const imparesCabezaPct =
    totalCabezas > 0 ? Math.round((imparesCabeza / totalCabezas) * 1000) / 10 : 0;

  return {
    totalTurnos,
    totalFechas: fechasUnicas.size,
    calientesCabeza,
    friosCabeza,
    calientes20,
    frios20,
    paresCabezaPct,
    imparesCabezaPct,
  };
}

// ============================================================================
// 6. SIMULACIÓN MONTE CARLO (POCEADOS, PACKS Y QUINIELA)
// ============================================================================

/**
 * Simula `iteraciones` sorteos independientes para una jugada de un juego poceado.
 * @param {string} gameKey
 * @param {number[]} nums
 * @param {number} [iteraciones=1000]
 */
export function simularMonteCarlo(gameKey, nums, iteraciones = 1000) {
  const cfg = GAME_MATH[gameKey];
  if (!cfg) {
    throw new Error(`Juego no reconocido: ${gameKey}`);
  }
  const iters = Math.max(1, Math.floor(Number(iteraciones) || 1000));
  const jugada = Array.from(
    new Set(
      (nums || [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= cfg.min && n <= cfg.max)
    )
  );
  const k = jugada.length || cfg.k;
  const inPlay = new Uint8Array(cfg.max + 1);
  for (const n of jugada) inPlay[n] = 1;

  const pool = new Int16Array(cfg.N);
  for (let i = 0; i < cfg.N; i++) pool[i] = cfg.min + i;

  const maxPossible = Math.min(k, cfg.m);
  const counts = new Uint32Array(maxPossible + 1);
  let maxAciertos = 0;

  for (let it = 0; it < iters; it++) {
    samplePartialInPlace(pool, cfg.m);
    let hits = 0;
    for (let i = 0; i < cfg.m; i++) {
      if (inPlay[pool[i]]) hits++;
    }
    counts[hits]++;
    if (hits > maxAciertos) maxAciertos = hits;
  }

  const distribucion = [];
  for (let x = 0; x <= maxPossible; x++) {
    const veces = counts[x];
    const pTeo = hypergeom(cfg.N, k, cfg.m, x);
    distribucion.push({
      aciertos: x,
      veces,
      simuladoPct: Math.round((veces / iters) * 10000) / 100,
      teoricoPct: Math.round(pTeo * 10000) / 100,
      esperadoEnN: Math.round(pTeo * iters * 100) / 100,
    });
  }

  return {
    iteraciones: iters,
    distribucion,
    maxAciertos,
    totalConAlMenos(minHits) {
      let sum = 0;
      for (const row of distribucion) {
        if (row.aciertos >= minHits) sum += row.veces;
      }
      return sum;
    },
  };
}

/**
 * Simula `iteraciones` sorteos para un pack de múltiples boletas.
 * @param {string} gameKey
 * @param {number[][]} boletas
 * @param {number} [iteraciones=1000]
 */
export function simularPackMonteCarlo(gameKey, boletas, iteraciones = 1000) {
  const cfg = GAME_MATH[gameKey];
  if (!cfg) {
    throw new Error(`Juego no reconocido: ${gameKey}`);
  }
  const iters = Math.max(1, Math.floor(Number(iteraciones) || 1000));
  const cleanBoletas = (boletas || [])
    .map((b) =>
      Array.from(
        new Set(
          (b || [])
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= cfg.min && n <= cfg.max)
        )
      )
    )
    .filter((b) => b.length > 0);

  if (cleanBoletas.length === 0) {
    return {
      iteraciones: iters,
      cantidadBoletas: 0,
      distribucionMejor: [],
      maxAciertos: 0,
      promedioMejor: 0,
    };
  }

  const masks = cleanBoletas.map((b) => {
    const arr = new Uint8Array(cfg.max + 1);
    for (const n of b) arr[n] = 1;
    return arr;
  });

  const pool = new Int16Array(cfg.N);
  for (let i = 0; i < cfg.N; i++) pool[i] = cfg.min + i;

  const maxPossible = Math.min(cfg.k, cfg.m);
  const mejorCounts = new Uint32Array(maxPossible + 1);
  let maxAciertos = 0;
  let sumaMejor = 0;

  for (let it = 0; it < iters; it++) {
    samplePartialInPlace(pool, cfg.m);
    let mejorEnSorteo = 0;
    for (let bIdx = 0; bIdx < masks.length; bIdx++) {
      const mask = masks[bIdx];
      let hits = 0;
      for (let i = 0; i < cfg.m; i++) {
        if (mask[pool[i]]) hits++;
      }
      if (hits > mejorEnSorteo) mejorEnSorteo = hits;
    }
    mejorCounts[mejorEnSorteo]++;
    sumaMejor += mejorEnSorteo;
    if (mejorEnSorteo > maxAciertos) maxAciertos = mejorEnSorteo;
  }

  const distribucionMejor = [];
  for (let x = 0; x <= maxPossible; x++) {
    const veces = mejorCounts[x];
    distribucionMejor.push({
      aciertos: x,
      veces,
      simuladoPct: Math.round((veces / iters) * 10000) / 100,
    });
  }

  return {
    iteraciones: iters,
    cantidadBoletas: cleanBoletas.length,
    distribucionMejor,
    maxAciertos,
    promedioMejor: Math.round((sumaMejor / iters) * 100) / 100,
  };
}

const QUINIELA_PAGOS_CABEZA = Object.freeze({ 1: 7, 2: 70, 3: 600, 4: 3500 });
const QUINIELA_RTP_PCT = Object.freeze({ 1: 70, 2: 70, 3: 60, 4: 35 });
const QUINIELA_UBICACIONES_VALIDAS = new Set([1, 5, 10, 20]);

/**
 * Simula `iteraciones` sorteos de Quiniela (20 números de 4 cifras 0000-9999).
 * @param {string|number} numStr
 * @param {number} [ubicaciones=1]
 * @param {number} [iteraciones=1000]
 */
export function simularMonteCarloQuiniela(numStr, ubicaciones = 1, iteraciones = 1000) {
  const clean = String(numStr ?? '').replace(/\D/g, '');
  if (clean.length < 1 || clean.length > 4) {
    throw new Error('Ingresá un número de 1 a 4 cifras para simular Quiniela.');
  }
  const u = QUINIELA_UBICACIONES_VALIDAS.has(Number(ubicaciones)) ? Number(ubicaciones) : 1;
  const iters = Math.max(1, Math.floor(Number(iteraciones) || 1000));

  const cifras = clean.length;
  const mod = Math.pow(10, cifras);
  const target = Number(clean);
  const pagoPorAcierto = QUINIELA_PAGOS_CABEZA[cifras] / u;
  const rtpTeoricoPct = QUINIELA_RTP_PCT[cifras];

  let aciertosTotales = 0;
  let sorteosConAcierto = 0;
  let rachaActual = 0;
  let rachaNegativaMax = 0;

  for (let it = 0; it < iters; it++) {
    let hitsEnSorteo = 0;
    for (let pos = 0; pos < 20; pos++) {
      const n = randomIntUniform(10000);
      if (pos < u && n % mod === target) {
        hitsEnSorteo++;
      }
    }
    if (hitsEnSorteo > 0) {
      aciertosTotales += hitsEnSorteo;
      sorteosConAcierto++;
      rachaActual = 0;
    } else {
      rachaActual++;
      if (rachaActual > rachaNegativaMax) rachaNegativaMax = rachaActual;
    }
  }

  const totalApostado = iters;
  const totalCobrado = aciertosTotales * pagoPorAcierto;
  const retornoSimuladoPct = Math.round((totalCobrado / totalApostado) * 10000) / 100;
  const gananciaNetaPorPeso = Math.round(((totalCobrado - totalApostado) / totalApostado) * 10000) / 10000;

  return {
    numero: clean,
    cifras,
    ubicaciones: u,
    iteraciones: iters,
    aciertosTotales,
    sorteosConAcierto,
    pagoPorAcierto: Math.round(pagoPorAcierto * 100) / 100,
    retornoSimuladoPct,
    rtpTeoricoPct,
    gananciaNetaPorPeso,
    gananciaNetaTotal: Math.round((totalCobrado - totalApostado) * 100) / 100,
    rachaNegativaMax,
  };
}

// ============================================================================
// 7. GENERADOR DE PACKS WHEELING (COBERTURA BALANCEADA)
// ============================================================================

/**
 * Genera `cantidadBoletas` boletas válidas optimizando cobertura y minimizando superposición de pares.
 * @param {string} gameKey
 * @param {number[]} universoNums
 * @param {number} cantidadBoletas
 */
export function generarPackWheeling(gameKey, universoNums, cantidadBoletas) {
  const cfg = GAME_MATH[gameKey];
  if (!cfg) {
    throw new Error(`Juego no reconocido: ${gameKey}`);
  }
  const universo = Array.from(
    new Set(
      (universoNums || [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= cfg.min && n <= cfg.max)
    )
  ).sort((a, b) => a - b);

  if (universo.length < cfg.k) {
    throw new Error(
      `Se necesitan al menos ${cfg.k} números válidos para ${cfg.label} (recibidos: ${universo.length}).`
    );
  }

  const cant = Math.max(1, Math.min(20, Math.floor(Number(cantidadBoletas) || 3)));
  const freqNum = new Map(universo.map((n) => [n, 0]));
  const freqPair = new Map();
  const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

  const boletas = [];
  const firmas = new Set();

  const buildGreedyTicket = () => {
    const chosen = [];
    const remaining = shuffleUniform(universo);
    while (chosen.length < cfg.k) {
      let bestIdx = 0;
      let bestCost = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        let cost = (freqNum.get(cand) || 0) * 100;
        for (const u of chosen) {
          cost += (freqPair.get(pairKey(cand, u)) || 0) * 18;
        }
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }
      chosen.push(remaining[bestIdx]);
      remaining.splice(bestIdx, 1);
    }
    return chosen.sort((a, b) => a - b);
  };

  const scoreTicketAgainstPack = (ticket) => {
    let score = 0;
    for (const n of ticket) {
      const f = freqNum.get(n) || 0;
      score += f * f * 50 + f * 20;
    }
    for (let i = 0; i < ticket.length; i++) {
      for (let j = i + 1; j < ticket.length; j++) {
        const pf = freqPair.get(pairKey(ticket[i], ticket[j])) || 0;
        score += pf * pf * 30 + pf * 15;
      }
    }
    const setT = new Set(ticket);
    for (const prev of boletas) {
      let overlap = 0;
      for (const n of prev) if (setT.has(n)) overlap++;
      score += overlap * overlap * 12;
    }
    return score;
  };

  for (let b = 0; b < cant; b++) {
    let bestTicket = null;
    let bestScore = Infinity;
    const trials = universo.length === cfg.k ? 1 : 30;

    for (let t = 0; t < trials; t++) {
      const cand = buildGreedyTicket();
      const sig = cand.join(',');
      const dupPenalty = firmas.has(sig) ? 1e9 : 0;
      const sc = scoreTicketAgainstPack(cand) + dupPenalty;
      if (sc < bestScore) {
        bestScore = sc;
        bestTicket = cand;
      }
    }

    boletas.push(bestTicket);
    firmas.add(bestTicket.join(','));
    for (const n of bestTicket) {
      freqNum.set(n, (freqNum.get(n) || 0) + 1);
    }
    for (let i = 0; i < bestTicket.length; i++) {
      for (let j = i + 1; j < bestTicket.length; j++) {
        const pk = pairKey(bestTicket[i], bestTicket[j]);
        freqPair.set(pk, (freqPair.get(pk) || 0) + 1);
      }
    }
  }

  const usados = new Set();
  for (const b of boletas) for (const n of b) usados.add(n);
  const coberturaPct = Math.round((usados.size / universo.length) * 1000) / 10;

  let overlapSum = 0;
  let overlapPairs = 0;
  for (let i = 0; i < boletas.length; i++) {
    const setI = new Set(boletas[i]);
    for (let j = i + 1; j < boletas.length; j++) {
      let inter = 0;
      for (const n of boletas[j]) if (setI.has(n)) inter++;
      overlapSum += (inter / cfg.k) * 100;
      overlapPairs++;
    }
  }
  const superposicionPromedioPct =
    overlapPairs > 0 ? Math.round((overlapSum / overlapPairs) * 10) / 10 : 0;

  const paresTotales = (universo.length * (universo.length - 1)) / 2;
  const paresCubiertos = freqPair.size;

  return {
    boletas,
    coberturaPct,
    superposicionPromedioPct,
    paresCubiertos,
    paresTotales,
  };
}

// ============================================================================
// 8. CALCULADORA NETA LEY 20.630 (RETENCIÓN EFECTIVA 27,9%)
// ============================================================================

function formatPesosAR(amount) {
  return `$ ${formatNumberAR(amount, 2)}`;
}

/**
 * Parsea un monto en formato argentino y descuenta la retención Ley 20.630 (31% sobre 90% = 27,9%).
 * @param {string|number} montoStr
 * @returns {{ bruto: number, retencion: number, neto: number, brutoFmt: string, retencionFmt: string, netoFmt: string } | null}
 */
export function calcularNetoLey20630(montoStr) {
  let bruto;
  if (typeof montoStr === 'number') {
    bruto = montoStr;
  } else if (typeof montoStr === 'string') {
    const trimmed = montoStr.trim();
    if (!trimmed) return null;
    // Quitar prefijo monetario y espacios; rechazar si quedan letras (ej. "Vacante")
    const stripped = trimmed.replace(/^ars\s*/i, '').replace(/\$/g, '').replace(/\s+/g, '');
    if (!stripped || /[^0-9.,-]/.test(stripped)) return null;

    let normalized = stripped;
    const hasDot = normalized.includes('.');
    const hasComma = normalized.includes(',');

    if (hasDot && hasComma) {
      if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
        // Formato AR: 1.234.567,89
        normalized = normalized.replace(/\./g, '').replace(',', '.');
      } else {
        // Formato US: 1,234,567.89
        normalized = normalized.replace(/,/g, '');
      }
    } else if (hasComma) {
      const parts = normalized.split(',');
      if (parts.length === 2 && parts[1].length <= 2) {
        normalized = `${parts[0]}.${parts[1]}`;
      } else {
        normalized = normalized.replace(/,/g, '');
      }
    } else if (hasDot) {
      const parts = normalized.split('.');
      if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
        // Separador de miles: 450.000.000 o 15.000
        normalized = normalized.replace(/\./g, '');
      }
      // Si hay un solo punto y 1-2 decimales (ej. 15000.50), se deja como decimal
    }

    bruto = Number(normalized);
  } else {
    return null;
  }

  if (!Number.isFinite(bruto) || bruto <= 0) return null;

  const retencion = Math.round(bruto * 0.279 * 100) / 100;
  const neto = Math.round((bruto - retencion) * 100) / 100;

  return {
    bruto,
    retencion,
    neto,
    brutoFmt: formatPesosAR(bruto),
    retencionFmt: formatPesosAR(retencion),
    netoFmt: formatPesosAR(neto),
  };
}

// ============================================================================
// 9. INFORMACIÓN MATEMÁTICA DE QUINIELA POR CIFRAS Y UBICACIONES
// ============================================================================

/**
 * Devuelve pagos oficiales, RTP, probabilidades exactas y rachas sin acertar para Quiniela.
 * @param {string|number} numStr
 * @param {number} [ubicaciones=1]
 */
export function infoQuinielaCifras(numStr, ubicaciones = 1) {
  const clean = String(numStr ?? '').replace(/\D/g, '');
  if (clean.length < 1 || clean.length > 4) return null;

  const u = QUINIELA_UBICACIONES_VALIDAS.has(Number(ubicaciones)) ? Number(ubicaciones) : 1;
  const cifras = clean.length;
  const espacio = Math.pow(10, cifras);
  const pagoCabeza = QUINIELA_PAGOS_CABEZA[cifras];
  const pagoEfectivo = Math.round((pagoCabeza / u) * 100) / 100;
  const rtpPct = QUINIELA_RTP_PCT[cifras];
  const ventajaBancaPct = 100 - rtpPct;

  const pPorPosicion = 1 / espacio;
  const pEsperadaAciertos = u / espacio;
  const pAlMenosUno = 1 - Math.pow(1 - pPorPosicion, u);

  const probAlMenosUno = formatProb(pAlMenosUno);
  const probPorPosicion = formatProb(pPorPosicion);

  const rachasSinAcertar = [10, 20, 50, 100].map((sorteos) => {
    const pSin = Math.pow(1 - pAlMenosUno, sorteos);
    return {
      sorteos,
      p: pSin,
      pct: formatProb(pSin).pct,
    };
  });

  return {
    numero: clean,
    cifras,
    ubicaciones: u,
    espacio,
    pagoCabeza,
    pagoEfectivo,
    pagoFmt: `${formatNumberAR(pagoEfectivo, Number.isInteger(pagoEfectivo) ? 0 : 2)}x`,
    rtpPct,
    ventajaBancaPct,
    pPorPosicion,
    pEsperadaAciertos,
    pAlMenosUno,
    probAlMenosUno,
    probPorPosicion,
    rachasSinAcertar,
    ultimasDosCifras: cifras >= 2 ? clean.slice(-2) : null,
  };
}

// ============================================================================
// 10. LECTOR DE PREMONICIONES (4 CAPAS, 100% CLIENTE)
// ============================================================================

const STOPWORDS_ES = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'nuestro', 'nuestra',
  'con', 'sin', 'de', 'del', 'al', 'a', 'en', 'por', 'para',
  'que', 'quien', 'donde', 'cuando', 'como', 'muy', 'mas', 'menos',
  'me', 'te', 'se', 'nos', 'lo', 'le', 'les', 'yo', 'vos', 'ella',
  'y', 'o', 'u', 'e', 'ni', 'pero', 'porque', 'si', 'no',
  'sone', 'sueno', 'suenos', 'sonar', 'sonaba', 'sonando', 'sonado',
  'vi', 'ver', 'veo', 'veia', 'visto', 'mire', 'mirar',
  'tuve', 'tener', 'tengo', 'tenia', 'estaba', 'estoy', 'estar',
  'era', 'fue', 'fui', 'ser', 'habia', 'hay', 'hubo',
  'ayer', 'hoy', 'anoche', 'noche', 'dia', 'manana', 'tarde', 'recien',
  'mucho', 'mucha', 'muchos', 'muchas', 'poco', 'poca', 'grande', 'chico', 'chica',
  'todo', 'toda', 'todos', 'todas', 'algo', 'alguien', 'nada', 'cosa', 'cosas',
  'sobre', 'entre', 'hacia', 'desde', 'hasta', 'este', 'esta', 'ese', 'esa',
]);

/**
 * Diccionario ampliado de sinónimos argentinos y conceptos populares para los 100 números (00-99).
 */
const SINONIMOS_SUENOS = Object.freeze({
  '00': ['huevo', 'huevos', 'tortilla', 'omelete', 'yema', 'clara', 'nido', 'maple'],
  '01': ['agua', 'rio', 'mar', 'oceano', 'pileta', 'piscina', 'sed', 'canilla', 'grifo', 'laguna', 'lago', 'cascada', 'fuente', 'ducha', 'nadar', 'ola', 'olas', 'botella'],
  '02': ['nino', 'nene', 'nena', 'bebe', 'chiquito', 'pibe', 'piba', 'hijo', 'hija', 'criatura', 'infancia', 'guarderia', 'cuna', 'juguete'],
  '03': ['san cono', 'santo', 'milagro', 'fe', 'estampita', 'promesa', 'devocion', 'suerte', 'cabala', 'amuleto'],
  '04': ['cama', 'colchon', 'almohada', 'sabana', 'frazada', 'dormir', 'siesta', 'dormitorio', 'habitacion', 'pieza', 'descanso', 'hotel'],
  '05': ['gato', 'michi', 'felino', 'gatito', 'minino', 'tigre', 'leon', 'pantera', 'puma', 'maullido'],
  '06': ['perro', 'cachorro', 'can', 'pichicho', 'perrito', 'mascota', 'ladrido', 'lobo', 'zorro', 'caniche', 'bulldog', 'galgo'],
  '07': ['revolver', 'arma', 'pistola', 'bala', 'balas', 'disparo', 'tiro', 'gatillo', 'tiroteo'],
  '08': ['incendio', 'fuego', 'quemar', 'quemado', 'brasa', 'fogata', 'hoguera', 'bombero', 'ceniza', 'chispa'],
  '09': ['arroyo', 'riachuelo', 'corriente', 'canal', 'zanja', 'vertiente', 'puente', 'orilla', 'barro'],
  '10': ['leche', 'lacteo', 'queso', 'yogur', 'crema', 'mamadera', 'tambo', 'desayuno', 'cafe', 'dulce'],
  '11': ['palito', 'palo', 'rama', 'madera', 'baston', 'escoba', 'lapiz', 'lapicera', 'varita', 'fosforo', 'escarbadientes'],
  '12': ['soldado', 'militar', 'ejercito', 'policia', 'gendarme', 'uniforme', 'cuartel', 'guerra', 'batalla', 'jefe', 'trabajo', 'oficina', 'guardia', 'vigilante', 'empleo', 'laburo'],
  '13': ['yeta', 'mufa', 'maldicion', 'envidia', 'sal', 'espejo roto', 'mala suerte'],
  '14': ['borracho', 'ebrio', 'alcohol', 'cerveza', 'birra', 'fernet', 'whisky', 'trago', 'bar', 'resaca', 'brindis', 'copa'],
  '15': ['nina bonita', 'chica', 'joven', 'adolescente', 'quinceanera', 'princesa', 'belleza', 'linda', 'hermosa', 'modelo', 'muneca'],
  '16': ['anillo', 'alianza', 'compromiso', 'joya', 'collar', 'pulsera', 'aros', 'diamante', 'reloj', 'cadena', 'oro'],
  '17': ['desgracia', 'accidente', 'choque', 'tragedia', 'perdida', 'rotura', 'fracaso', 'problema', 'crisis'],
  '18': ['sangre', 'herida', 'corte', 'lastimadura', 'vena', 'operacion', 'raspon', 'moreton', 'cicatriz'],
  '19': ['pescado', 'pez', 'pescar', 'marisco', 'atun', 'merluza', 'salmon', 'tiburon', 'ballena', 'delfin', 'pulpo', 'pecera', 'acuario'],
  '20': ['fiesta', 'cumpleanos', 'festejo', 'baile', 'boliche', 'carnaval', 'reunion', 'invitados', 'torta', 'globo', 'celebracion'],
  '21': ['mujer', 'senora', 'dama', 'vecina', 'reina', 'tia', 'secretaria'],
  '22': ['loco', 'locura', 'chiflado', 'delirio', 'payaso', 'risa', 'caos', 'manicomio', 'absurdo'],
  '23': ['cocinero', 'chef', 'cocina', 'comida', 'olla', 'sarten', 'receta', 'restaurante', 'mozo', 'empanada', 'pizza', 'fideos', 'guiso', 'horno'],
  '24': ['caballo', 'yegua', 'potro', 'pony', 'jinete', 'hipodromo', 'carrera', 'estancia', 'galope', 'burro', 'mula', 'cebra'],
  '25': ['gallina', 'pollo', 'gallo', 'pollito', 'pato', 'ganso', 'pavo', 'granja', 'corral', 'pluma', 'milanesa'],
  '26': ['misa', 'rezar', 'oracion', 'biblia', 'altar', 'comunion', 'bautismo', 'bendicion', 'vela', 'rosario'],
  '27': ['peine', 'pelo', 'cabello', 'peluqueria', 'cepillo', 'barba', 'rulos', 'trenza', 'calvo', 'pelado'],
  '28': ['cerro', 'montana', 'sierra', 'cumbre', 'volcan', 'colina', 'escalar', 'cordillera', 'valle', 'paisaje'],
  '29': ['san pedro', 'llave', 'llaves', 'puerta', 'porton', 'cerradura', 'candado', 'entrada', 'cielo', 'paraiso', 'portero'],
  '30': ['santa rosa', 'temporal', 'relampago', 'trueno', 'rayo', 'agosto'],
  '31': ['luz', 'sol', 'lampara', 'foco', 'electricidad', 'brillo', 'amanecer', 'estrella', 'luna', 'claridad', 'energia'],
  '32': ['dinero', 'plata', 'guita', 'billete', 'billetes', 'sueldo', 'dolar', 'dolares', 'peso', 'pesos', 'moneda', 'monedas', 'banco', 'billetera', 'fortuna', 'riqueza', 'premio', 'cobrar', 'pagar', 'deuda', 'tarjeta', 'ahorro', 'tesoro'],
  '33': ['cristo', 'jesus', 'cruz', 'crucifijo', 'dios', 'pascua', 'angel', 'salvador'],
  '34': ['cabeza', 'cerebro', 'mente', 'pensamiento', 'sombrero', 'gorra', 'casco', 'cara', 'rostro', 'frente', 'idea'],
  '35': ['pajarito', 'pajaro', 'ave', 'paloma', 'loro', 'canario', 'aguila', 'buho', 'colibri', 'golondrina', 'hornero', 'alas', 'volar', 'vuelo', 'jaula'],
  '36': ['manteca', 'aceite', 'grasa', 'margarina', 'tostada', 'medialuna'],
  '37': ['dentista', 'diente', 'dientes', 'muela', 'muelas', 'boca', 'sonrisa', 'caries', 'aparato'],
  '38': ['piedras', 'piedra', 'roca', 'ladrillo', 'pared', 'muro', 'cemento', 'construccion', 'obra', 'arena', 'escombro'],
  '39': ['lluvia', 'llover', 'aguacero', 'llovizna', 'paraguas', 'gotas', 'mojado', 'charco', 'nube', 'nubes', 'granizo', 'tormenta'],
  '40': ['cura', 'sacerdote', 'padre', 'pastor', 'monja', 'obispo', 'confesion', 'parroquia', 'sotana'],
  '41': ['cucho', 'cuchillo', 'navaja', 'faca', 'tijera', 'espada', 'filo', 'cortar', 'machete', 'punal'],
  '42': ['zapatillas', 'zapatilla', 'zapato', 'zapatos', 'bota', 'botas', 'ojota', 'sandalia', 'calzado', 'medias', 'pie', 'pies', 'caminar', 'correr'],
  '43': ['balcon', 'ventana', 'terraza', 'patio', 'techo', 'edificio', 'departamento', 'casa', 'hogar', 'escalera', 'ascensor', 'vereda'],
  '44': ['carcel', 'preso', 'prision', 'comisaria', 'reja', 'rejas', 'esposas', 'celda', 'encierro', 'juicio', 'abogado', 'multa'],
  '45': ['vino', 'malbec', 'bodega', 'uva', 'vinedo', 'corcho', 'champan', 'sidra'],
  '46': ['tomates', 'tomate', 'verdura', 'ensalada', 'lechuga', 'papa', 'cebolla', 'fruta', 'manzana', 'banana', 'naranja', 'huerta', 'salsa'],
  '47': ['muerto', 'muerte', 'fallecido', 'difunto', 'velorio', 'cajon', 'ataud', 'entierro', 'funeral', 'fantasma', 'espiritu'],
  '48': ['muerto habla', 'aparicion', 'medium', 'susurro', 'voz'],
  '49': ['carne', 'asado', 'churrasco', 'bife', 'vacio', 'chorizo', 'carniceria', 'hamburguesa', 'parrilla', 'costilla', 'matambre'],
  '50': ['pan', 'panaderia', 'factura', 'facturas', 'bizcocho', 'harina', 'masa', 'galletita', 'sandwich', 'miga'],
  '51': ['serrucho', 'herramienta', 'martillo', 'clavo', 'tornillo', 'taladro', 'destornillador', 'carpintero', 'taller', 'hacha'],
  '52': ['madre', 'mama', 'vieja', 'abuela', 'abuelo', 'viejo', 'familia', 'padres', 'maternidad', 'embarazo', 'embarazada', 'panza'],
  '53': ['barco', 'viaje', 'viajar', 'lancha', 'bote', 'crucero', 'puerto', 'avion', 'auto', 'coche', 'camioneta', 'moto', 'colectivo', 'bondi', 'tren', 'subte', 'bicicleta', 'bici', 'ruta', 'carretera', 'manejar', 'volante', 'taxi', 'uber', 'camion'],
  '54': ['vaca', 'toro', 'ternero', 'ganado', 'campo', 'oveja', 'chancho', 'cerdo', 'cabra', 'cuernos'],
  '55': ['musica', 'cancion', 'cantar', 'guitarra', 'piano', 'bateria', 'banda', 'recital', 'concierto', 'radio', 'auriculares', 'ritmo', 'tango', 'rock', 'cumbia'],
  '56': ['caida', 'caer', 'caerse', 'tropezar', 'resbalar', 'precipicio', 'abismo', 'pozo', 'barranco', 'vertigo', 'golpe'],
  '57': ['jorobado', 'espalda', 'columna', 'carga', 'mochila', 'valija', 'peso', 'cintura', 'hombro'],
  '58': ['ahogado', 'ahogarse', 'respirar', 'asfixia', 'sumergido', 'hundirse', 'naufragio', 'bucear'],
  '59': ['plantas', 'planta', 'arbol', 'arboles', 'bosque', 'selva', 'pasto', 'cesped', 'hoja', 'hojas', 'jardin', 'maceta', 'raiz', 'semilla', 'parque', 'plaza', 'naturaleza'],
  '60': ['virgen', 'maria', 'santuario', 'lujan', 'capilla', 'proteccion', 'manto'],
  '61': ['escopeta', 'rifle', 'fusil', 'caza', 'cartucho', 'municion', 'polvora'],
  '62': ['inundacion', 'inundado', 'desborde', 'tsunami', 'diluvio', 'sudestada'],
  '63': ['casamiento', 'boda', 'casarse', 'vestido', 'civil', 'padrino', 'madrina', 'luna de miel'],
  '64': ['llanto', 'llorar', 'lagrima', 'lagrimas', 'tristeza', 'pena', 'angustia', 'consuelo', 'sollozo', 'melancolia'],
  '65': ['cazador', 'perseguir', 'persecucion', 'trampa', 'presa', 'ciervo', 'liebre', 'conejo', 'rastrear'],
  '66': ['lombrices', 'lombriz', 'gusano', 'insecto', 'hormiga', 'mosca', 'mosquito', 'arana', 'cucaracha', 'serpiente', 'vibora', 'culebra', 'bicho', 'bichos', 'mariposa', 'abeja'],
  '67': ['mordida', 'morder', 'mordisco', 'picadura', 'colmillo', 'garrapata'],
  '68': ['sobrinos', 'sobrino', 'sobrina', 'nieto', 'nieta', 'primo', 'prima', 'ahijado'],
  '69': ['vicios', 'vicio', 'cigarrillo', 'fumar', 'tabaco', 'casino', 'apuesta', 'juego', 'timba', 'cartas', 'truco', 'dados', 'ruleta', 'tentacion'],
  '70': ['muerto sueno', 'pesadilla', 'desvelo', 'insomnio', 'sonambulo', 'despertar'],
  '71': ['excremento', 'caca', 'mierda', 'bosta', 'suciedad', 'basura'],
  '72': ['sorpresa', 'regalo', 'paquete', 'caja', 'carta', 'noticia', 'llamada', 'telefono', 'celular', 'mensaje', 'inesperado', 'misterio'],
  '73': ['hospital', 'clinica', 'sanatorio', 'ambulancia', 'enfermera', 'enfermero', 'camilla', 'remedio', 'pastilla', 'farmacia', 'inyeccion', 'enfermedad'],
  '74': ['gente negra', 'sombra', 'oscuridad', 'silueta', 'desconocido', 'extrano', 'multitud', 'gente', 'personas'],
  '75': ['besos', 'beso', 'besar', 'abrazo', 'abrazar', 'caricia', 'labios', 'carino', 'afecto'],
  '76': ['llamas', 'llama', 'antorcha', 'chimenea', 'estufa', 'calor', 'verano'],
  '77': ['piernas', 'pierna', 'rodilla', 'muslo', 'falda', 'pollera', 'muleta'],
  '78': ['ramera', 'seduccion', 'amante', 'celos', 'infidelidad', 'maquillaje', 'perfume'],
  '79': ['ladron', 'robo', 'robar', 'chorro', 'asalto', 'delincuente', 'estafa'],
  '80': ['bocha', 'pelota', 'futbol', 'cancha', 'gol', 'estadio', 'partido', 'tenis', 'basquet', 'deporte', 'camiseta', 'arbitro', 'mundial'],
  '81': ['flores', 'flor', 'rosa', 'jazmin', 'girasol', 'margarita', 'ramo', 'vivero', 'primavera', 'petalo'],
  '82': ['pelea', 'pelear', 'discusion', 'discutir', 'grito', 'gritos', 'enojo', 'bronca', 'pina', 'trompada', 'conflicto', 'rival'],
  '83': ['mal tiempo', 'frio', 'viento', 'helada', 'nieve', 'neblina', 'niebla', 'invierno', 'pronostico'],
  '84': ['iglesia', 'templo', 'catedral', 'campanario'],
  '85': ['linterna', 'farol', 'reflector', 'pilas', 'faro', 'senal'],
  '86': ['humo', 'vapor', 'cigarro', 'smog'],
  '87': ['piojos', 'piojo', 'picazon', 'rascarse', 'pulga', 'pulgas', 'liendre', 'caspa'],
  '88': ['papa', 'vaticano', 'francisco', 'roma', 'lider', 'autoridad', 'presidente', 'rey'],
  '89': ['rata', 'raton', 'laucha', 'roedor', 'alcantarilla', 'sotano', 'traicion', 'plaga', 'hamster'],
  '90': ['miedo', 'susto', 'terror', 'panico', 'temor', 'escapar', 'huir', 'peligro', 'ansiedad', 'nervios', 'monstruo'],
  '91': ['excusado', 'inodoro', 'bano', 'retrete', 'caneria', 'cloaca', 'bidet'],
  '92': ['medico', 'doctor', 'doctora', 'cirujano', 'pediatra', 'consulta', 'curar', 'salud', 'psicologo'],
  '93': ['enamorado', 'amor', 'novio', 'novia', 'pareja', 'corazon', 'enamorarse', 'cita', 'romance', 'pasion', 'sentimiento'],
  '94': ['cementerio', 'tumba', 'nicho', 'lapida', 'panteon', 'mausoleo', 'recuerdo'],
  '95': ['anteojos', 'lentes', 'gafas', 'lupa', 'vista', 'ojos', 'ojo', 'mirar', 'optica', 'espejo', 'camara', 'foto'],
  '96': ['marido', 'esposo', 'hombre', 'senor', 'caballero', 'casado'],
  '97': ['mesa', 'silla', 'comedor', 'mantel', 'plato', 'vaso', 'cubiertos', 'tenedor', 'cuchara', 'cena', 'almuerzo', 'escritorio', 'escuela', 'estudio', 'examen', 'libro', 'cuaderno'],
  '98': ['lavandera', 'lavar', 'ropa', 'lavarropas', 'jabon', 'limpieza', 'limpiar', 'planchar', 'tender', 'toalla', 'trapo', 'orden'],
  '99': ['hermanos', 'hermano', 'hermana', 'mellizo', 'gemelo', 'amigo', 'amiga', 'companero', 'socio', 'grupo', 'equipo'],
});

function normalizeText(str) {
  return String(str ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingArticle(norm) {
  return norm.replace(/^(el|la|los|las|un|una)\s+/, '').trim();
}

/**
 * Genera variantes simples de raíz (plurales, diminutivos) para un token normalizado.
 */
function tokenVariants(token) {
  const variants = new Set([token]);
  if (token.length <= 3) return Array.from(variants);

  // Plurales
  if (token.endsWith('ces') && token.length > 4) {
    variants.add(token.slice(0, -3) + 'z');
  }
  if (token.endsWith('es') && token.length > 4) {
    variants.add(token.slice(0, -2));
  }
  if (token.endsWith('s') && token.length > 3) {
    variants.add(token.slice(0, -1));
  }

  // Diminutivos y aumentativos comunes
  const suffixes = [
    ['ecitos', ''], ['ecitas', ''], ['ecito', ''], ['ecita', ''],
    ['citos', ''], ['citas', ''], ['cito', ''], ['cita', ''],
    ['itos', 'o'], ['itas', 'a'], ['ito', 'o'], ['ita', 'a'],
    ['ito', ''], ['ita', ''],
    ['illos', 'o'], ['illas', 'a'], ['illo', 'o'], ['illa', 'a'],
    ['azos', 'o'], ['azas', 'a'], ['azo', 'o'], ['aza', 'a'],
  ];
  for (const [suf, repl] of suffixes) {
    if (token.endsWith(suf) && token.length - suf.length >= 3) {
      const stem = token.slice(0, -suf.length) + repl;
      variants.add(stem);
      if (repl === 'o') variants.add(stem.slice(0, -1) + 'a');
      if (repl === 'a') variants.add(stem.slice(0, -1) + 'o');
    }
  }

  return Array.from(variants);
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Uint16Array(n + 1);
  let curr = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function diceBigrams(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigramsA = new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let inter = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const c = bigramsA.get(bg) || 0;
    if (c > 0) {
      inter++;
      bigramsA.set(bg, c - 1);
    }
  }
  return (2 * inter) / (a.length - 1 + (b.length - 1));
}

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Interpreta una palabra o frase de sueño en 4 capas (exacto -> sinónimo -> difuso -> cábala).
 * Siempre devuelve `sugerencias` (2 a 3 alternativas clicables distintas al principal).
 * @param {string} texto
 * @param {Array<{ num: string, nombre: string }>} suenosData
 */
export function interpretarPremonicion(texto, suenosData) {
  const query = String(texto ?? '').trim();
  const tabla = Array.isArray(suenosData) && suenosData.length > 0 ? suenosData : [];
  const byNum = new Map(tabla.map((s) => [String(s.num).padStart(2, '0'), s]));

  if (!query || tabla.length === 0) {
    return {
      query,
      principal: {
        num: '00',
        nombre: byNum.get('00')?.nombre || 'Huevos',
        matchType: 'cabala',
        detalle: 'Ingresá una palabra o frase para interpretar tu sueño.',
      },
      sugerencias: tabla.slice(1, 4).map((s) => ({
        num: s.num,
        nombre: s.nombre,
        motivo: 'Sugerencia tradicional',
      })),
      esLiteral: false,
    };
  }

  const normFull = normalizeText(query);
  const rawTokens = normFull.split(' ').filter(Boolean);
  const contentTokens = rawTokens.filter((t) => !STOPWORDS_ES.has(t));
  const tokens = contentTokens.length > 0 ? contentTokens : rawTokens;
  const expandedTokens = [];
  for (const t of tokens) {
    for (const v of tokenVariants(t)) {
      if (!expandedTokens.includes(v)) expandedTokens.push(v);
    }
  }
  const cleanPhrase = tokens.join(' ');

  // Si el usuario ingresó directamente un número de 1 o 2 dígitos (ej. "06", "32", "7")
  if (/^\d{1,2}$/.test(normFull)) {
    const numPad = normFull.padStart(2, '0');
    const item = byNum.get(numPad);
    if (item) {
      const prevNum = String((Number(numPad) + 99) % 100).padStart(2, '0');
      const nextNum = String((Number(numPad) + 1) % 100).padStart(2, '0');
      const invNum = numPad.split('').reverse().join('');
      const sugNums = Array.from(new Set([prevNum, nextNum, invNum])).filter(
        (n) => n !== numPad && byNum.has(n)
      );
      return {
        query,
        principal: {
          num: item.num,
          nombre: item.nombre,
          matchType: 'exacto',
          detalle: `Número directo en la tabla tradicional: ${item.num} — ${item.nombre}.`,
        },
        sugerencias: sugNums.slice(0, 3).map((n) => ({
          num: n,
          nombre: byNum.get(n).nombre,
          motivo: n === invNum ? 'Número invertido' : 'Número vecino en la tabla',
        })),
        esLiteral: true,
      };
    }
  }

  // Preparar entradas normalizadas de la tabla tradicional
  const tablaEntries = tabla.map((s) => {
    const norm = normalizeText(s.nombre);
    const core = stripLeadingArticle(norm);
    const coreTokens = core.split(' ').filter((w) => w.length > 1 && !STOPWORDS_ES.has(w));
    return { num: s.num, nombre: s.nombre, norm, core, coreTokens };
  });

  // Colección de candidatos por capa
  const matchesExactos = [];
  const matchesSinonimos = [];
  const matchesDifusos = [];

  // ---- CAPA 1: Coincidencia exacta o directa contra suenosData ----
  for (const entry of tablaEntries) {
    let score = 0;
    let matchedWord = '';

    if (normFull === entry.norm || normFull === entry.core || cleanPhrase === entry.core) {
      score = 100;
      matchedWord = entry.nombre;
    } else if (
      entry.core.includes(' ') &&
      (normFull.includes(entry.core) || cleanPhrase.includes(entry.core))
    ) {
      score = 95;
      matchedWord = entry.nombre;
    } else {
      for (const tok of expandedTokens) {
        if (tok === entry.core || tok === entry.norm) {
          score = Math.max(score, 90);
          matchedWord = tok;
        } else if (
          entry.coreTokens.length === 1 &&
          tokenVariants(entry.coreTokens[0]).includes(tok)
        ) {
          score = Math.max(score, 88);
          matchedWord = tok;
        } else if (entry.coreTokens.length > 1 && entry.coreTokens.includes(tok) && tok.length >= 4) {
          score = Math.max(score, 78);
          matchedWord = tok;
        }
      }
    }

    if (score > 0) {
      matchesExactos.push({
        num: entry.num,
        nombre: entry.nombre,
        score,
        motivo: `Coincidencia directa con «${entry.nombre}»`,
        matchedWord,
      });
    }
  }
  matchesExactos.sort((a, b) => b.score - a.score);

  // ---- CAPA 2: Diccionario ampliado de sinónimos argentinos ----
  for (const [num, syns] of Object.entries(SINONIMOS_SUENOS)) {
    const item = byNum.get(num);
    if (!item) continue;
    let bestScore = 0;
    let bestSyn = '';

    for (const syn of syns) {
      if (syn.includes(' ')) {
        if (normFull.includes(syn) || cleanPhrase.includes(syn)) {
          if (92 > bestScore) {
            bestScore = 92;
            bestSyn = syn;
          }
        }
      } else {
        for (const tok of expandedTokens) {
          if (tok === syn) {
            const sc = tok === tokens[0] ? 86 : 84;
            if (sc > bestScore) {
              bestScore = sc;
              bestSyn = syn;
            }
          }
        }
      }
    }

    if (bestScore > 0) {
      matchesSinonimos.push({
        num: item.num,
        nombre: item.nombre,
        score: bestScore,
        syn: bestSyn,
        motivo: `Asociado a «${bestSyn}»`,
      });
    }
  }
  matchesSinonimos.sort((a, b) => b.score - a.score);

  // ---- CAPA 3: Búsqueda difusa (Levenshtein + Dice bigrams) ----
  const searchTerms = tokens.filter((t) => t.length >= 4);
  if (searchTerms.length === 0 && cleanPhrase.length >= 4) {
    searchTerms.push(cleanPhrase);
  }

  const bestFuzzyByNum = new Map();
  const considerFuzzy = (num, nombre, candWord, term, isTableWord) => {
    if (candWord.length < 4 || candWord.includes(' ')) return;
    const maxLen = Math.max(term.length, candWord.length);
    if (Math.abs(term.length - candWord.length) > 2) return;
    const dist = levenshtein(term, candWord);
    const maxAllowedDist = maxLen <= 5 ? 1 : 2;
    if (dist === 0 || dist > maxAllowedDist) return;
    const dice = diceBigrams(term, candWord);
    const ratio = dist / maxLen;
    if (dice < 0.5 && ratio > 0.25) return;

    const score = (1 - ratio) * 60 + dice * 40 + (isTableWord ? 5 : 0);
    const prev = bestFuzzyByNum.get(num);
    if (!prev || score > prev.score) {
      bestFuzzyByNum.set(num, {
        num,
        nombre,
        score,
        dist,
        dice,
        candWord,
        term,
        motivo: `Similar a «${candWord}»`,
      });
    }
  };

  for (const term of searchTerms) {
    for (const entry of tablaEntries) {
      considerFuzzy(entry.num, entry.nombre, entry.core, term, true);
      for (const ct of entry.coreTokens) {
        considerFuzzy(entry.num, entry.nombre, ct, term, true);
      }
    }
    for (const [num, syns] of Object.entries(SINONIMOS_SUENOS)) {
      const item = byNum.get(num);
      if (!item) continue;
      for (const syn of syns) {
        considerFuzzy(item.num, item.nombre, syn, term, false);
      }
    }
  }

  for (const f of bestFuzzyByNum.values()) {
    matchesDifusos.push(f);
  }
  matchesDifusos.sort((a, b) => b.score - a.score);

  // ---- SELECCIÓN DEL RESULTADO PRINCIPAL ----
  let principal;
  let esLiteral = false;

  if (matchesExactos.length > 0 && matchesExactos[0].score >= 85) {
    const top = matchesExactos[0];
    esLiteral = true;
    principal = {
      num: top.num,
      nombre: top.nombre,
      matchType: 'exacto',
      detalle: `Figura en la tabla tradicional de los sueños como ${top.num} — ${top.nombre}.`,
    };
  } else if (matchesSinonimos.length > 0) {
    const top = matchesSinonimos[0];
    esLiteral = false;
    principal = {
      num: top.num,
      nombre: top.nombre,
      matchType: 'sinonimo',
      detalle: `Asociado por significado popular («${top.syn}») al ${top.num} — ${top.nombre}.`,
    };
  } else if (matchesExactos.length > 0) {
    const top = matchesExactos[0];
    esLiteral = true;
    principal = {
      num: top.num,
      nombre: top.nombre,
      matchType: 'exacto',
      detalle: `Coincidencia parcial en la tabla tradicional: ${top.num} — ${top.nombre}.`,
    };
  } else if (matchesDifusos.length > 0 && matchesDifusos[0].score >= 66) {
    const top = matchesDifusos[0];
    esLiteral = false;
    principal = {
      num: top.num,
      nombre: top.nombre,
      matchType: 'difuso',
      detalle: `Coincidencia aproximada por escritura («${top.term}» ≈ «${top.candWord}») con el ${top.num} — ${top.nombre}.`,
    };
  } else {
    // ---- CAPA 4: Fallback determinístico FNV-1a ----
    const hash = fnv1a32(normFull);
    const numStr = String(hash % 100).padStart(2, '0');
    const item = byNum.get(numStr) || tabla[0];
    esLiteral = false;
    principal = {
      num: item.num,
      nombre: item.nombre,
      matchType: 'cabala',
      detalle: `«${query}» no figura literal en la tabla tradicional; se asignó el ${item.num} (${item.nombre}) por cábala determinística.`,
    };
  }

  // ---- CONSTRUCCIÓN DE SUGERENCIAS (SIEMPRE 2 A 3 DISTINTAS AL PRINCIPAL) ----
  const sugerencias = [];
  const usedNums = new Set([principal.num]);

  const addSuggestion = (num, nombre, motivo) => {
    if (sugerencias.length >= 3 || usedNums.has(num)) return;
    usedNums.add(num);
    sugerencias.push({ num, nombre, motivo });
  };

  for (const m of matchesExactos) {
    addSuggestion(m.num, m.nombre, m.motivo);
  }
  for (const m of matchesSinonimos) {
    addSuggestion(m.num, m.nombre, m.motivo);
  }
  for (const m of matchesDifusos) {
    addSuggestion(m.num, m.nombre, m.motivo);
  }

  // Si todavía faltan sugerencias, rankear la tabla tradicional por similitud de bigramas/letras
  if (sugerencias.length < 3) {
    const baseStr = cleanPhrase || normFull;
    const ranked = tablaEntries
      .filter((e) => !usedNums.has(e.num))
      .map((e) => {
        let sim = diceBigrams(baseStr, e.core);
        if (baseStr[0] && e.core[0] === baseStr[0]) sim += 0.15;
        return { num: e.num, nombre: e.nombre, sim };
      })
      .sort((a, b) => b.sim - a.sim || a.num.localeCompare(b.num));

    for (const r of ranked) {
      addSuggestion(
        r.num,
        r.nombre,
        r.sim >= 0.2 ? 'Palabra parecida en la tabla' : 'Alternativa de la tabla tradicional'
      );
      if (sugerencias.length >= 3) break;
    }
  }

  return {
    query,
    principal,
    sugerencias,
    esLiteral,
  };
}
