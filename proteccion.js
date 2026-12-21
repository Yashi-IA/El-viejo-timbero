const EVT_DAT_KEY = 'ElViejoTimbero#2026!DatosSeguros';
const CLOSED_SHADOW_MAP = new WeakMap();

const PROTECTED_SHADOW_CSS = `
  :host {
    display: block;
    user-select: none;
    -webkit-user-select: none;
    -moz-user-select: none;
    -ms-user-select: none;
    -webkit-touch-callout: none;
  }
  *, *::before, *::after {
    box-sizing: border-box;
    user-select: none;
    -webkit-user-select: none;
  }
  .pozo-box {
    background: linear-gradient(135deg, rgba(15, 118, 110, 0.1), rgba(217, 119, 6, 0.1));
    border: 1px solid rgba(15, 118, 110, 0.25);
    border-radius: var(--radius-sm, 10px);
    padding: 10px 16px;
    text-align: right;
    min-width: 195px;
  }
  .pozo-label {
    display: block;
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted, #64748B);
  }
  .pozo-value {
    display: block;
    font-family: var(--font-mono, monospace);
    font-size: 1.28rem;
    font-weight: 800;
    color: var(--accent, #0F766E);
    margin-top: 2px;
  }
  .pozo-breakdown {
    display: block;
    margin-top: 4px;
    font-size: 0.74rem;
    font-weight: 600;
    color: var(--text-secondary, #475569);
  }
  .bolillas-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 10px 0 14px;
    align-items: center;
  }
  .bolilla {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-mono, monospace);
    font-weight: 800;
    font-size: 1rem;
    color: #fff;
    box-shadow: 0 3px 8px rgba(15, 23, 42, 0.18), inset 0 -2px 4px rgba(0, 0, 0, 0.2);
  }
  .bolilla.sm {
    width: 34px;
    height: 34px;
    font-size: 0.86rem;
  }
  .bolilla.plus {
    background: linear-gradient(145deg, #F59E0B, #B45309);
    border: 2px solid #FDE68A;
  }
  .c-green { background: linear-gradient(145deg, #10B981, #047857); }
  .c-red { background: linear-gradient(145deg, #EF4444, #B91C1C); }
  .c-blue { background: linear-gradient(145deg, #3B82F6, #1D4ED8); }
  .c-teal { background: linear-gradient(145deg, #14B8A6, #0F766E); }
  .c-amber { background: linear-gradient(145deg, #F59E0B, #B45309); }
  .c-purple { background: linear-gradient(145deg, #8B5CF6, #6D28D9); }
  .table-responsive {
    width: 100%;
    overflow-x: auto;
  }
  .data-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.86rem;
  }
  .data-table th, .data-table td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border, #E2E8F0);
    text-align: left;
  }
  .data-table th {
    font-size: 0.74rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted, #64748B);
    font-weight: 700;
  }
  .data-table th.num, .data-table td.num {
    text-align: right;
    font-family: var(--font-mono, monospace);
  }
  .vacante-pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 0.74rem;
    font-weight: 700;
    background: rgba(239, 68, 68, 0.12);
    color: #DC2626;
  }
  .cupones-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
    margin-top: 10px;
  }
  .cupon-card {
    background: var(--surface-2, #F1F5F9);
    border: 1px solid var(--border, #E2E8F0);
    border-radius: var(--radius-sm, 10px);
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .cupon-num {
    font-family: var(--font-mono, monospace);
    font-size: 1.05rem;
    font-weight: 800;
    color: var(--accent, #0F766E);
  }
  .cupon-premio {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--text, #0F172A);
  }
  .cabeza-card {
    background: linear-gradient(135deg, rgba(15, 118, 110, 0.12), rgba(217, 119, 6, 0.08));
    border: 1px solid var(--border, #E2E8F0);
    border-radius: var(--radius-md, 14px);
    padding: 18px 20px;
    text-align: center;
    margin-bottom: 16px;
  }
  .cabeza-label {
    font-size: 0.8rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted, #64748B);
  }
  .cabeza-num {
    font-family: var(--font-mono, monospace);
    font-size: 2.6rem;
    font-weight: 800;
    color: var(--accent, #0F766E);
    line-height: 1.1;
    margin: 6px 0;
  }
  .cabeza-sueno {
    font-size: 0.92rem;
    color: var(--text-secondary, #475569);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 0.74rem;
    font-weight: 700;
  }
  .badge-info {
    background: rgba(15, 118, 110, 0.12);
    color: var(--accent, #0F766E);
  }
  .extracto-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 10px;
  }
  .extracto-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    background: var(--surface, #FFFFFF);
    border: 1px solid var(--border, #E2E8F0);
    border-radius: var(--radius-sm, 10px);
  }
  .extracto-item.pos-1 {
    border-color: var(--accent, #0F766E);
    background: rgba(15, 118, 110, 0.08);
  }
  .extracto-pos {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--muted, #64748B);
  }
  .extracto-val {
    font-family: var(--font-mono, monospace);
    font-size: 1.05rem;
    font-weight: 800;
    color: var(--text, #0F172A);
  }
  .ticker-inline {
    display: inline-flex;
    align-items: center;
    white-space: nowrap;
    font-size: inherit;
    color: inherit;
  }
  .ticker-marquee-track {
    display: inline-flex;
    align-items: center;
    white-space: nowrap;
    will-change: transform;
    animation: tickerMoveRight 50s linear infinite;
  }
  .ticker-marquee-track:hover {
    animation-play-state: paused;
  }
  .ticker-group {
    display: inline-flex;
    align-items: center;
    white-space: nowrap;
    padding-right: 36px;
  }
  .ticker-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .ticker-date {
    opacity: 0.78;
    font-weight: 600;
  }
  .ticker-sep {
    margin: 0 10px;
    opacity: 0.48;
  }
  @keyframes tickerMoveRight {
    from { transform: translateX(-50%); }
    to { transform: translateX(0%); }
  }
`;

export function decodeResultadosDat(rawText) {
  const text = String(rawText || '').trim();
  if (!text) throw new Error('Payload vacío');
  if (text.startsWith('{')) {
    return JSON.parse(text);
  }
  if (!text.startsWith('EVT1.')) {
    throw new Error('Formato de resultados.dat inválido');
  }
  const b64 = text.slice(5).replace(/\s+/g, '');
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  const keyBytes = new TextEncoder().encode(EVT_DAT_KEY);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i) ^ keyBytes[i % keyBytes.length] ^ ((i * 31 + 7) & 0xff);
  }
  const jsonStr = new TextDecoder('utf-8').decode(out);
  return JSON.parse(jsonStr);
}

export function renderProtectedShadow(hostEl, htmlContent, { inline = false } = {}) {
  if (!hostEl) return null;
  hostEl.classList.add('evt-protected-zone');
  hostEl.setAttribute('data-protected', '1');

  let shadow = CLOSED_SHADOW_MAP.get(hostEl);
  if (!shadow) {
    shadow = hostEl.attachShadow({ mode: 'closed' });
    CLOSED_SHADOW_MAP.set(hostEl, shadow);
  }

  const hostDisplay = inline ? ':host { display: inline-block; }' : '';
  shadow.innerHTML = `<style>${PROTECTED_SHADOW_CSS}${hostDisplay}</style>${htmlContent}`;
  return shadow;
}

export function initAntiCopyProtection() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (/panel-timbero|superadmin/i.test(window.location.pathname || '')) return;
  if (window.__evtProtectionInit) return;
  window.__evtProtectionInit = true;

  // Inyectar regla CSS anti-selección para zonas protegidas
  const style = document.createElement('style');
  style.id = 'evt-anticopy-style';
  style.textContent = `
    .evt-protected-zone, [data-protected="1"], #sorteos-root, #quiniela-root, #ticker-text {
      user-select: none !important;
      -webkit-user-select: none !important;
      -moz-user-select: none !important;
      -ms-user-select: none !important;
      -webkit-touch-callout: none !important;
    }
    .evt-protected-zone input, .evt-protected-zone select, .evt-protected-zone textarea,
    #sorteos-root select, #quiniela-root select {
      user-select: auto !important;
      -webkit-user-select: auto !important;
    }
  `;
  document.head.appendChild(style);

  const isEditable = (target) => Boolean(
    target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]')
  );

  const isProtectedZone = (target) => Boolean(
    target && target.closest && target.closest('.evt-protected-zone, [data-protected="1"], #sorteos-root, #quiniela-root, #ticker-text, .pozo-box, .bolillas-row, .extracto-grid, .cabeza-card, .data-table')
  );

  for (const evtName of ['contextmenu', 'copy', 'cut', 'dragstart', 'selectstart']) {
    document.addEventListener(evtName, (e) => {
      if (isEditable(e.target)) return;
      if (isProtectedZone(e.target)) {
        e.preventDefault();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (isEditable(e.target)) return;
    const key = (e.key || '').toLowerCase();
    const ctrlOrCmd = e.ctrlKey || e.metaKey;

    if (
      e.key === 'F12' ||
      (ctrlOrCmd && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
      (ctrlOrCmd && (key === 'u' || key === 's'))
    ) {
      e.preventDefault();
    }
  });
}
