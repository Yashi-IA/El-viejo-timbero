import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';

const ROOT = process.cwd();
const NOTICIAS_PATH = path.join(ROOT, 'noticias.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const FEEDS = [
  {
    name: 'Google News AR — Quini 6 y Sorteos Especiales',
    url: 'https://news.google.com/rss/search?q=%22Quini+6%22+(sorteo+OR+pozo+OR+especial+OR+navidad+OR+fin+de+a%C3%B1o+OR+ganador)+when:14d&hl=es-419&gl=AR&ceid=AR:es-419',
    defaultCategory: 'quini6'
  },
  {
    name: 'Google News AR — Loto Plus, Telekino y Brinco',
    url: 'https://news.google.com/rss/search?q=(%22Loto+Plus%22+OR+%22Telekino%22+OR+%22Brinco%22)+sorteo+Argentina+when:14d&hl=es-419&gl=AR&ceid=AR:es-419',
    defaultCategory: 'lotoPlus'
  },
  {
    name: 'Google News AR — Quinielas y Loterías Oficiales',
    url: 'https://news.google.com/rss/search?q=(%22Loter%C3%ADa+de+Santa+Fe%22+OR+%22Loter%C3%ADa+de+la+Ciudad%22+OR+%22Loter%C3%ADa+de+la+Provincia%22+OR+%22Quiniela+Nacional%22)+sorteo+when:14d&hl=es-419&gl=AR&ceid=AR:es-419',
    defaultCategory: 'quinielas'
  },
  {
    name: 'Google News AR — Sorteos Extraordinarios Argentina',
    url: 'https://news.google.com/rss/search?q=(%22sorteo+especial%22+OR+%22sorteo+extraordinario%22+OR+%22gordo+de+navidad%22)+loter%C3%ADa+Argentina+when:30d&hl=es-419&gl=AR&ceid=AR:es-419',
    defaultCategory: 'especiales'
  }
];

function getIsoAR() {
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(new Date()).replace(' ', 'T');
  return `${fmt}-03:00`;
}

function cleanText(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTitle(str) {
  return cleanText(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyArticle(title, summary, fallbackCat) {
  const text = normalizeTitle(`${title} ${summary}`);
  const isEspecial = /\b(navidad|fin de ano|ano nuevo|reyes|extraordinario|sorteo especial|gordo de navidad|pozo record|pozo historico|super pozo)\b/.test(text);

  let categoria = fallbackCat || 'quini6';
  if (isEspecial) {
    categoria = 'especiales';
  } else if (/\bquini\s*6\b/.test(text)) {
    categoria = 'quini6';
  } else if (/\bloto\s*(plus|5)\b/.test(text)) {
    categoria = 'lotoPlus';
  } else if (/\b(telekino|rekino)\b/.test(text)) {
    categoria = 'telekino';
  } else if (/\bbrinco\b/.test(text)) {
    categoria = 'brinco';
  } else if (/\b(quiniela|poceada|lotba|iplyc|loteria)\b/.test(text)) {
    categoria = 'quinielas';
  }

  let etiqueta = 'Actualidad';
  if (/\b(navidad|fin de ano|reyes|gordo)\b/.test(text)) etiqueta = 'Sorteo Especial';
  else if (/\b(pozo record|historico|millonario|multimillonario|mil millones)\b/.test(text)) etiqueta = 'Pozo Récord';
  else if (/\b(gano|ganador|ganadores|se llevo|nuevo millonario|acerto)\b/.test(text)) etiqueta = 'Ganadores';
  else if (/\b(feriado|horario|cambio|cuando se sortea|como jugar)\b/.test(text)) etiqueta = 'Agenda y Reglas';

  return { categoria, etiqueta, destacada: isEspecial || etiqueta === 'Pozo Récord' };
}

function isRelevantLotteryNews(title, summary) {
  const text = normalizeTitle(`${title} ${summary}`);
  const hasLotteryTerm = /\b(quini 6|loto plus|loto 5|telekino|rekino|brinco|quiniela|poceada|gordo de navidad|loteria de santa fe|loteria de la ciudad|loteria de la provincia)\b/.test(text);
  const hasSpamTerm = /\b(casino online|bet365|1xbet|tragamonedas|codere|betsson|bplay|cuotas deportivas|pronostico futbol)\b/.test(text);
  return hasLotteryTerm && !hasSpamTerm;
}

async function fetchFeed(feed, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(feed.url, {
      headers: {
        'User-Agent': UA,
        'Accept': 'application/rss+xml, application/xml, text/xml, */*'
      },
      redirect: 'follow',
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const items = [];

    $('item').each((_, el) => {
      const rawTitle = cleanText($(el).find('title').first().text());
      const link = cleanText($(el).find('link').first().text());
      const pubDateRaw = cleanText($(el).find('pubDate').first().text());
      const sourceEl = cleanText($(el).find('source').first().text());
      const rawDesc = cleanText($(el).find('description').first().text());

      if (!rawTitle || !link) return;

      // Separate trailing " - Source Name" from Google News titles
      let titulo = rawTitle;
      let fuente = sourceEl || 'Prensa Argentina';
      const dashIdx = rawTitle.lastIndexOf(' - ');
      if (dashIdx > 20) {
        const possibleSource = rawTitle.slice(dashIdx + 3).trim();
        if (possibleSource.length <= 42) {
          titulo = rawTitle.slice(0, dashIdx).trim();
          if (!sourceEl) fuente = possibleSource;
        }
      }

      // Clean summary (avoid repeating the exact title as description)
      let resumen = rawDesc.replace(rawTitle, '').replace(titulo, '').replace(fuente, '').trim();
      resumen = resumen.replace(/^[-–—·:\s]+/, '').trim();
      if (resumen.length < 35) {
        resumen = `Novedad oficial publicada por ${fuente} sobre sorteos, pozos acumulados y resultados de loterías en Argentina.`;
      } else if (resumen.length > 220) {
        resumen = `${resumen.slice(0, 217).trim()}...`;
      }

      if (!isRelevantLotteryNews(titulo, resumen)) return;

      const parsedDate = pubDateRaw ? new Date(pubDateRaw) : new Date();
      const fechaIso = Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString();

      const { categoria, etiqueta, destacada } = classifyArticle(titulo, resumen, feed.defaultCategory);

      items.push({
        id: `n-${Buffer.from(normalizeTitle(titulo).slice(0, 48)).toString('base64url').slice(0, 14)}`,
        titulo,
        resumen,
        categoria,
        etiqueta,
        destacada,
        fuente,
        url: link,
        fecha: fechaIso
      });
    });

    return items;
  } finally {
    clearTimeout(timer);
  }
}

async function readExisting() {
  try {
    const raw = await fs.readFile(NOTICIAS_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function buildEspecialDestacado(articulos, existing) {
  const nowMonth = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Argentina/Buenos_Aires',
    month: 'numeric'
  }).format(new Date()));

  const specialArticle = articulos.find(a => a.categoria === 'especiales');
  if (specialArticle) {
    return {
      etiqueta: 'Sorteo Especial Destacado',
      titulo: specialArticle.titulo,
      descripcion: specialArticle.resumen,
      url: specialArticle.url,
      fuente: specialArticle.fuente,
      juegoRelacionado: 'quini6'
    };
  }

  if (nowMonth === 12 || nowMonth === 1) {
    return {
      etiqueta: 'Temporada de Fiestas · Sorteo Especial',
      titulo: 'Quini 6 Especial de Navidad y Fin de Año: cómo funciona el pozo asegurado',
      descripcion: 'Cada diciembre Lotería de Santa Fe realiza ediciones extraordinarias del Quini 6 y el Gordo de Navidad con pozos millonarios que salen sí o sí en la modalidad Siempre Sale. Consultá fechas, reglas y horarios oficiales.',
      url: '/reglas.html#quini6',
      fuente: 'Guía Editorial El Viejo Timbero',
      juegoRelacionado: 'quini6'
    };
  }

  return existing?.destacadoEspecial || {
    etiqueta: 'Calendario de Sorteos Especiales',
    titulo: 'Quini 6, Loto Plus y Telekino: guía de sorteos extraordinarios en Argentina',
    descripcion: 'Seguí las novedades de los pozos acumulados récord, ediciones aniversario, sorteos especiales de Navidad, Fin de Año y Reyes, y los cambios de horario por feriados nacionales.',
    url: '/reglas.html',
    fuente: 'Guía Editorial El Viejo Timbero',
    juegoRelacionado: 'quini6'
  };
}

async function main() {
  const existing = await readExisting();
  const collected = [];

  for (const feed of FEEDS) {
    try {
      const items = await fetchFeed(feed);
      console.log(`[OK] ${feed.name}: ${items.length} noticias relevantes`);
      collected.push(...items);
    } catch (err) {
      console.warn(`[WARN] ${feed.name} falló: ${err.message}`);
    }
  }

  // Merge with previous articles if fresh fetch returned fewer than 6 items
  const prevArticles = Array.isArray(existing?.articulos) ? existing.articulos : [];
  const mergedPool = collected.length >= 6 ? collected : [...collected, ...prevArticles];

  const seenTitles = new Set();
  const seenUrls = new Set();
  const deduped = [];

  for (const item of mergedPool) {
    const tKey = normalizeTitle(item.titulo).slice(0, 64);
    if (!tKey || seenTitles.has(tKey) || seenUrls.has(item.url)) continue;
    seenTitles.add(tKey);
    seenUrls.add(item.url);
    deduped.push(item);
  }

  // Sort newest first, keeping up to 24 clean articles
  deduped.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  const finalArticles = deduped.slice(0, 24);

  if (finalArticles.length === 0) {
    console.warn('No se obtuvieron noticias nuevas; se mantiene el archivo existente.');
    return;
  }

  const payload = {
    actualizadoEl: getIsoAR(),
    fuentesConsultadas: FEEDS.length,
    destacadoEspecial: buildEspecialDestacado(finalArticles, existing),
    articulos: finalArticles
  };

  await fs.writeFile(NOTICIAS_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`noticias.json actualizado con ${finalArticles.length} artículos.`);
}

main().catch((err) => {
  console.error('Error fatal actualizando noticias:', err);
  process.exit(1);
});
