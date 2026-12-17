import {
  fetchBlog,
  fetchNoticias,
  fetchAgencias,
  formatDateTimeAR,
  showToast,
  BLOG_PREVIEW_KEY,
  NOTICIAS_PREVIEW_KEY,
  AGENCIAS_PREVIEW_KEY
} from '/common.js';
import { geocodeAddressAR } from '/agencias-finder.js';

const REPO_OWNER = 'Yashi-IA';
const REPO_NAME = 'El-viejo-timbero';
const DATA_BRANCH = 'datos';
const BLOG_PATH = 'blog.json';
const WIRE_PATH = 'noticias.json';
const AGENCIAS_PATH = 'agencias.json';
const IMG_DIR = 'img-noticias';
const JSDELIVR_BASE = `https://cdn.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${DATA_BRANCH}`;

const PIN_SALT = 'evt-superadmin::';
// SHA-256 de (PIN_SALT + PIN). Nunca se almacena el PIN en texto plano.
const EXPECTED_PIN_HASH = '4b403e6db0e8f68183ff2f11671f132dc0a9fe1f8d7f3b927b269ec5bb0c1477';
const SESSION_KEY = 'evt_superadmin_unlocked';
const TOKEN_KEY = 'evt_admin_gh_token';
const THEME_KEY = 'evt_theme';

let state = {
  mode: 'blog', // 'blog' | 'wire' | 'agencias'
  actualizadoEl: new Date().toISOString(),
  articulos: [],
  editingId: null,
  formDirty: false,
  dirty: false,
  pendingImageDataUrl: null,
  pendingImageBytes: 0,
  wireActualizadoEl: new Date().toISOString(),
  wireRawMeta: {},
  wireArticulos: [],
  wireEditingId: null,
  wireFormDirty: false,
  wireDirty: false,
  agActualizadoEl: new Date().toISOString(),
  agencias: [],
  agEditingId: null,
  agFormDirty: false,
  agDirty: false,
  publishing: false
};

// ============================================================================
// UTILIDADES CRYPTO & BASE64 UTF-8
// ============================================================================
function sha256Fallback(ascii) {
  const rightRotate = (v, a) => (v >>> a) | (v << (32 - a));
  const maxWord = Math.pow(2, 32);
  let result = '';
  const words = [];
  const asciiBitLength = ascii.length * 8;
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 = hash[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & hash[5]) ^ ((~e) & hash[6]))
        + k[i]
        + (w[i] = (i < 16) ? w[i] : (
          w[i - 16]
          + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash[7] = hash[6]; hash[6] = hash[5]; hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2]; hash[2] = hash[1]; hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += ((b < 16) ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function hashPin(pin) {
  const payload = PIN_SALT + String(pin || '').trim();
  if (window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256Fallback(payload);
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(str) {
  return String(str || 'nota')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56) || 'nota';
}

function todayISOAR() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '12';
  const d = parts.find((p) => p.type === 'day')?.value || '14';
  return `${y}-${m}-${d}`;
}

function nowISOAR() {
  const dt = new Date();
  const offset = -3;
  const local = new Date(dt.getTime() + offset * 3600000);
  return local.toISOString().replace('Z', '-03:00');
}

// ============================================================================
// TEMA & AUTENTICACIÓN PIN
// ============================================================================
function initAdminTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'light';
  const apply = (theme) => {
    const normalized = theme === 'dark' ? 'dark' : 'light';
    const root = document.documentElement;
    root.setAttribute('data-theme', normalized);
    root.style.colorScheme = normalized;
    root.style.backgroundColor = normalized === 'dark' ? '#0B1120' : '#F8F9FA';
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', normalized === 'dark' ? '#0B1120' : '#0F172A');
  };
  apply(saved);
  const btn = document.getElementById('admin-theme-btn');
  if (btn) {
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next);
      localStorage.setItem(THEME_KEY, next);
    });
  }
}

const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 60 * 1000;
const PIN_LOCK_STATE_KEY = 'evt_admin_pin_lock';
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

let _inactivityTimer = null;
let _inactivityBound = false;

function resetInactivityTimer() {
  if (sessionStorage.getItem(SESSION_KEY) !== '1') return;
  if (_inactivityTimer) clearTimeout(_inactivityTimer);
  _inactivityTimer = setTimeout(() => {
    lockWorkspace('Sesión cerrada automáticamente tras 30 minutos de inactividad.');
  }, INACTIVITY_TIMEOUT_MS);
}

function startInactivityWatcher() {
  if (!_inactivityBound) {
    _inactivityBound = true;
    let lastPing = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastPing < 5000) return;
      lastPing = now;
      resetInactivityTimer();
    };
    for (const evt of ['mousemove', 'keydown', 'click', 'scroll', 'touchstart']) {
      window.addEventListener(evt, onActivity, { passive: true });
    }
  }
  resetInactivityTimer();
}

function stopInactivityWatcher() {
  if (_inactivityTimer) {
    clearTimeout(_inactivityTimer);
    _inactivityTimer = null;
  }
}

function showWorkspace() {
  document.getElementById('admin-lock-screen').hidden = true;
  document.getElementById('admin-workspace').hidden = false;
  startInactivityWatcher();
  initWorkspace();
}

function lockWorkspace(reason = '') {
  stopInactivityWatcher();
  sessionStorage.removeItem(SESSION_KEY);
  document.getElementById('admin-workspace').hidden = true;
  document.getElementById('admin-lock-screen').hidden = false;
  const errEl = document.getElementById('admin-pin-error');
  if (errEl) {
    if (reason) {
      errEl.textContent = reason;
      errEl.hidden = false;
    } else {
      errEl.hidden = true;
    }
  }
  const pinInput = document.getElementById('admin-pin-input');
  if (pinInput) {
    pinInput.value = '';
    pinInput.focus();
  }
}

function getPinLockState() {
  try {
    const raw = sessionStorage.getItem(PIN_LOCK_STATE_KEY);
    return raw ? JSON.parse(raw) : { attempts: 0, lockedUntil: 0 };
  } catch {
    return { attempts: 0, lockedUntil: 0 };
  }
}

function setPinLockState(st) {
  try {
    sessionStorage.setItem(PIN_LOCK_STATE_KEY, JSON.stringify(st));
  } catch (_) {}
}

function initPinGate() {
  if (sessionStorage.getItem(SESSION_KEY) === '1') {
    showWorkspace();
    return;
  }

  const form = document.getElementById('admin-pin-form');
  const input = document.getElementById('admin-pin-input');
  const submitBtn = document.getElementById('admin-pin-submit');
  const errEl = document.getElementById('admin-pin-error');
  let lockInterval = null;

  const updateLockCountdown = () => {
    const st = getPinLockState();
    const remainingMs = (st.lockedUntil || 0) - Date.now();
    if (remainingMs > 0) {
      const secs = Math.ceil(remainingMs / 1000);
      errEl.textContent = `Demasiados intentos fallidos. Esperá ${secs}s para volver a intentar.`;
      errEl.hidden = false;
      input.disabled = true;
      if (submitBtn) submitBtn.disabled = true;
      return true;
    }
    if (lockInterval) {
      clearInterval(lockInterval);
      lockInterval = null;
    }
    input.disabled = false;
    if (submitBtn) submitBtn.disabled = false;
    if (st.lockedUntil) {
      setPinLockState({ attempts: 0, lockedUntil: 0 });
      errEl.hidden = true;
    }
    return false;
  };

  if (updateLockCountdown()) {
    lockInterval = setInterval(updateLockCountdown, 1000);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (updateLockCountdown()) return;

    errEl.hidden = true;
    const pin = (input.value || '').trim();
    if (!pin) return;

    const digest = await hashPin(pin);
    if (digest === EXPECTED_PIN_HASH) {
      setPinLockState({ attempts: 0, lockedUntil: 0 });
      sessionStorage.setItem(SESSION_KEY, '1');
      showWorkspace();
    } else {
      const st = getPinLockState();
      const nextAttempts = (st.attempts || 0) + 1;
      if (nextAttempts >= PIN_MAX_ATTEMPTS) {
        setPinLockState({ attempts: nextAttempts, lockedUntil: Date.now() + PIN_LOCKOUT_MS });
        updateLockCountdown();
        lockInterval = setInterval(updateLockCountdown, 1000);
      } else {
        setPinLockState({ attempts: nextAttempts, lockedUntil: 0 });
        const left = PIN_MAX_ATTEMPTS - nextAttempts;
        errEl.textContent = `PIN incorrecto. Te quedan ${left} ${left === 1 ? 'intento' : 'intentos'} antes del bloqueo temporal.`;
        errEl.hidden = false;
      }
      input.value = '';
      if (!input.disabled) input.focus();
    }
  });
}

// ============================================================================
// GITHUB CONTENTS API (RAMA DATOS · 0 DEPLOYS NETLIFY · 0 CACHÉ)
// ============================================================================
function getToken() {
  return (localStorage.getItem(TOKEN_KEY) || '').trim();
}

async function ghRequest(path, { method = 'GET', body = null, token = getToken() } = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';

  const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/${path}`, {
    method,
    cache: 'no-store',
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Error GitHub HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function ghReadJsonOnDatos(filePath, token) {
  const info = await ghRequest(`contents/${filePath}?ref=${DATA_BRANCH}&t=${Date.now()}`, { token });
  if (!info?.content) throw new Error('Archivo vacío en GitHub');
  return JSON.parse(base64ToUtf8(info.content));
}

async function getFileShaOnDatos(filePath, token) {
  try {
    const info = await ghRequest(`contents/${filePath}?ref=${DATA_BRANCH}&t=${Date.now()}`, { token });
    return info.sha || null;
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

async function uploadFileToDatos(filePath, base64Content, message, token) {
  const sha = await getFileShaOnDatos(filePath, token);
  const payload = {
    message,
    content: base64Content,
    branch: DATA_BRANCH
  };
  if (sha) payload.sha = sha;
  return ghRequest(`contents/${filePath}`, { method: 'PUT', body: payload, token });
}

async function purgeJsDelivr(filePath) {
  try {
    await fetch(`https://purge.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${DATA_BRANCH}/${filePath}`, {
      mode: 'no-cors'
    });
  } catch (_) {
    // Opcional, no bloqueante
  }
}

function updateConnectionUI(connected, label) {
  const pill = document.getElementById('admin-conn-status');
  const badge = document.getElementById('admin-gh-badge');
  const details = document.getElementById('admin-gh-details');

  if (pill) {
    pill.textContent = label;
    pill.className = `admin-conn-pill ${connected ? 'ok' : 'local'}`;
  }
  if (badge) {
    badge.textContent = connected ? 'Conectado a rama datos' : 'Modo borrador local';
    badge.className = `badge ${connected ? 'badge-ultimo' : 'badge-warn'}`;
  }
  if (details && connected) {
    details.open = false;
  }
}

async function verifyToken(token, { silent = false } = {}) {
  const fb = document.getElementById('admin-gh-feedback');
  if (!token) {
    updateConnectionUI(false, 'Modo borrador local (sin token GitHub)');
    if (fb && !silent) fb.textContent = '';
    return false;
  }
  try {
    const repo = await ghRequest(`branches/${DATA_BRANCH}`, { token });
    if (repo?.name === DATA_BRANCH) {
      updateConnectionUI(true, `Conectado a GitHub (${DATA_BRANCH}) · 0 deploys`);
      if (fb && !silent) {
        fb.textContent = '✓ Conexión verificada con la rama datos. Ya podés publicar notas e imágenes en vivo.';
        fb.className = 'admin-feedback-text ok';
      }
      return true;
    }
  } catch (err) {
    updateConnectionUI(false, 'Token inválido o sin permiso Contents');
    if (fb && !silent) {
      fb.textContent = `No se pudo conectar: ${err.message}. Revisá que el token tenga Contents: Read and write.`;
      fb.className = 'admin-feedback-text err';
    }
  }
  return false;
}

// ============================================================================
// COMPRESIÓN DE IMÁGENES EN NAVEGADOR (CANVAS)
// ============================================================================
function compressImageFile(file, maxWidth = 1200, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo seleccionado no es una imagen válida'));
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1] || '';
        const approxBytes = Math.round((base64.length * 3) / 4);
        resolve({ dataUrl, base64, width: w, height: h, bytes: approxBytes });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function setImagePreview(src, metaText = '') {
  const wrap = document.getElementById('image-preview-wrap');
  const img = document.getElementById('image-preview-img');
  const meta = document.getElementById('image-preview-meta');
  const removeBtn = document.getElementById('btn-remove-image');

  if (!src) {
    wrap.hidden = true;
    img.src = '';
    meta.textContent = '';
    removeBtn.hidden = true;
    return;
  }
  img.src = src;
  meta.textContent = metaText;
  wrap.hidden = false;
  removeBtn.hidden = false;
}

// ============================================================================
// BARRA DE CAMBIOS PENDIENTES & CAMBIO DE MODO
// ============================================================================
function syncDirtyBar() {
  const bar = document.getElementById('admin-dirty-bar');
  if (!bar) return;
  const hasDirty =
    state.mode === 'wire'
      ? state.wireDirty
      : state.mode === 'agencias'
        ? state.agDirty
        : state.dirty;
  bar.hidden = !hasDirty;
}

function setDirty(flag) {
  state.dirty = flag;
  syncDirtyBar();
}

function setWireDirty(flag) {
  state.wireDirty = flag;
  syncDirtyBar();
}

function setAgDirty(flag) {
  state.agDirty = flag;
  syncDirtyBar();
}

function switchAdminMode(mode) {
  state.mode = mode === 'wire' ? 'wire' : mode === 'agencias' ? 'agencias' : 'blog';
  document.getElementById('tab-mode-blog')?.classList.toggle('active', state.mode === 'blog');
  document.getElementById('tab-mode-wire')?.classList.toggle('active', state.mode === 'wire');
  document.getElementById('tab-mode-agencias')?.classList.toggle('active', state.mode === 'agencias');
  document.getElementById('admin-panel-blog').hidden = state.mode !== 'blog';
  document.getElementById('admin-panel-wire').hidden = state.mode !== 'wire';
  document.getElementById('admin-panel-agencias').hidden = state.mode !== 'agencias';
  syncDirtyBar();
}

// ============================================================================
// SECCIÓN 1: EDITOR Y LISTA DEL BLOG (blog.json)
// ============================================================================
function syncLeadFlags() {
  state.articulos.forEach((a, i) => {
    a.destacada = i === 0;
  });
}

function updatePreviewResetButton() {
  const btn = document.getElementById('btn-clear-preview');
  if (btn) btn.hidden = !localStorage.getItem(BLOG_PREVIEW_KEY);
}

function clearForm() {
  state.editingId = null;
  state.formDirty = false;
  state.pendingImageDataUrl = null;
  state.pendingImageBytes = 0;

  document.getElementById('editor-heading').textContent = 'Nueva nota editorial';
  document.getElementById('post-id').value = '';
  document.getElementById('post-titulo').value = '';
  document.getElementById('post-etiqueta').value = 'Actualidad · Loterías';
  document.getElementById('post-etiqueta-tipo').value = 'info';
  document.getElementById('post-fecha').value = todayISOAR();
  document.getElementById('post-autor').value = 'Redacción El Viejo Timbero';
  document.getElementById('post-lectura').value = '3 min de lectura';
  document.getElementById('post-destacada').checked = false;
  document.getElementById('post-imagen-url').value = '';
  document.getElementById('post-imagen-alt').value = '';
  document.getElementById('post-bajada').value = '';
  document.getElementById('post-cuerpo').value = '';
  document.getElementById('post-image-file').value = '';

  document.querySelectorAll('#post-cats-group input[type="checkbox"]').forEach((cb) => {
    cb.checked = cb.value === 'especiales';
  });

  setImagePreview('');
  renderPostsList();
}

function loadPostIntoForm(post) {
  state.editingId = post.id;
  state.formDirty = false;
  state.pendingImageDataUrl = null;
  state.pendingImageBytes = 0;

  document.getElementById('editor-heading').textContent = 'Editando nota';
  document.getElementById('post-id').value = post.id;
  document.getElementById('post-titulo').value = post.titulo || '';
  document.getElementById('post-etiqueta').value = post.etiqueta || '';
  document.getElementById('post-etiqueta-tipo').value = post.etiquetaTipo || 'info';
  document.getElementById('post-fecha').value = post.fecha || todayISOAR();
  document.getElementById('post-autor').value = post.autor || 'Redacción El Viejo Timbero';
  document.getElementById('post-lectura').value = post.tiempoLectura || '3 min de lectura';
  document.getElementById('post-destacada').checked = Boolean(post.destacada);
  document.getElementById('post-imagen-url').value = post.imagenUrl && !post.imagenUrl.startsWith('data:') ? post.imagenUrl : '';
  document.getElementById('post-imagen-alt').value = post.imagenAlt || '';
  document.getElementById('post-bajada').value = post.bajada || '';
  document.getElementById('post-cuerpo').value = post.cuerpo || '';
  document.getElementById('post-image-file').value = '';

  const cats = Array.isArray(post.categorias) ? post.categorias : [];
  document.querySelectorAll('#post-cats-group input[type="checkbox"]').forEach((cb) => {
    cb.checked = cats.includes(cb.value);
  });

  if (post.imagenUrl) {
    if (post.imagenUrl.startsWith('data:')) {
      state.pendingImageDataUrl = post.imagenUrl;
      setImagePreview(post.imagenUrl, 'Imagen local adjunta (se subirá al publicar en vivo)');
    } else {
      setImagePreview(post.imagenUrl, 'Imagen actual publicada');
    }
  } else {
    setImagePreview('');
  }

  renderPostsList();
  document.querySelector('#admin-panel-blog .admin-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function readPostFromForm() {
  const titulo = document.getElementById('post-titulo').value.trim();
  const bajada = document.getElementById('post-bajada').value.trim();
  if (!titulo || !bajada) {
    showToast('Completá el título y la bajada de la nota.');
    return null;
  }

  const categorias = [...document.querySelectorAll('#post-cats-group input[type="checkbox"]:checked')].map((c) => c.value);
  if (categorias.length === 0) categorias.push('especiales');

  const existingId = document.getElementById('post-id').value.trim();
  const id = existingId || `${slugify(titulo)}-${Date.now().toString(36).slice(-4)}`;
  const urlInput = document.getElementById('post-imagen-url').value.trim();
  const imagenUrl = state.pendingImageDataUrl || urlInput;

  return {
    id,
    titulo,
    bajada,
    cuerpo: document.getElementById('post-cuerpo').value.trim(),
    categorias,
    etiqueta: document.getElementById('post-etiqueta').value.trim() || 'Actualidad · Loterías',
    etiquetaTipo: document.getElementById('post-etiqueta-tipo').value || 'info',
    autor: document.getElementById('post-autor').value.trim() || 'Redacción El Viejo Timbero',
    fecha: document.getElementById('post-fecha').value || todayISOAR(),
    tiempoLectura: document.getElementById('post-lectura').value.trim() || '3 min de lectura',
    imagenUrl,
    imagenAlt: document.getElementById('post-imagen-alt').value.trim() || titulo,
    destacada: document.getElementById('post-destacada').checked
  };
}

function upsertPostFromForm() {
  const post = readPostFromForm();
  if (!post) return false;

  const idx = state.articulos.findIndex((a) => a.id === post.id);
  if (idx >= 0) {
    state.articulos[idx] = post;
  } else if (post.destacada) {
    state.articulos.unshift(post);
  } else {
    const insertAt = state.articulos.length > 0 && state.articulos[0]?.destacada ? 1 : 0;
    state.articulos.splice(insertAt, 0, post);
  }

  if (post.destacada) {
    state.articulos = [post, ...state.articulos.filter((a) => a.id !== post.id)];
  }
  syncLeadFlags();

  state.editingId = post.id;
  state.formDirty = false;
  document.getElementById('post-id').value = post.id;
  document.getElementById('editor-heading').textContent = 'Editando nota';
  setDirty(true);
  renderPostsList();
  return true;
}

function renderPostsList() {
  const container = document.getElementById('admin-posts-list');
  const countEl = document.getElementById('posts-count');
  const updEl = document.getElementById('posts-last-updated');
  if (!container) return;

  countEl.textContent = String(state.articulos.length);
  updEl.textContent = `Última actualización: ${formatDateTimeAR(state.actualizadoEl)}`;

  if (state.articulos.length === 0) {
    container.innerHTML = `<p class="admin-empty-msg">Todavía no hay notas cargadas. Creá la primera desde el editor.</p>`;
    return;
  }

  container.innerHTML = state.articulos.map((a, idx) => {
    const isEditing = state.editingId === a.id;
    const isFirst = idx === 0;
    const hasImg = Boolean(a.imagenUrl);
    return `
      <div class="admin-post-item ${isEditing ? 'editing' : ''} ${isFirst ? 'featured' : ''}" data-id="${escapeHtml(a.id)}">
        <div class="admin-post-item-top">
          ${hasImg ? `<img class="admin-post-thumb" src="${escapeHtml(a.imagenUrl)}" alt="" loading="lazy">` : ''}
          <div class="admin-post-item-info">
            <div class="admin-post-item-meta">
              <span class="badge ${isFirst ? 'badge-warn' : 'badge-info'}">${isFirst ? '★ 1ª Tapa' : `#${idx + 1}`}</span>
              <span>${escapeHtml(a.fecha || '')}</span>
              ${hasImg ? '<span>Con foto</span>' : ''}
            </div>
            <strong>${escapeHtml(a.titulo)}</strong>
          </div>
        </div>
        <div class="admin-post-item-actions">
          <button type="button" class="mini-tab" data-action="edit" data-id="${escapeHtml(a.id)}">Editar</button>
          <button type="button" class="mini-tab" data-action="star" data-id="${escapeHtml(a.id)}" ${isFirst ? 'disabled' : ''} title="Poner primera (Nota de Tapa)">${isFirst ? '★ Primera' : '☆ Poner 1ª'}</button>
          <button type="button" class="mini-tab" data-action="up" data-id="${escapeHtml(a.id)}" ${isFirst ? 'disabled' : ''} title="Subir una posición">↑</button>
          <button type="button" class="mini-tab" data-action="down" data-id="${escapeHtml(a.id)}" ${idx === state.articulos.length - 1 ? 'disabled' : ''} title="Bajar una posición">↓</button>
          <button type="button" class="mini-tab admin-btn-del" data-action="delete" data-id="${escapeHtml(a.id)}">Borrar</button>
        </div>
      </div>
    `;
  }).join('');
}

function saveLocalPreview() {
  if (state.formDirty) {
    const titleVal = document.getElementById('post-titulo').value.trim();
    const bajadaVal = document.getElementById('post-bajada').value.trim();
    if (titleVal && bajadaVal && !upsertPostFromForm()) return;
  }
  syncLeadFlags();
  const payload = {
    actualizadoEl: nowISOAR(),
    articulos: state.articulos
  };
  try {
    localStorage.setItem(BLOG_PREVIEW_KEY, JSON.stringify(payload));
    updatePreviewResetButton();
    showToast('Vista previa guardada. Abrí "Ver Blog ↗" para ver cómo queda.');
  } catch (err) {
    showToast('La vista previa excede el espacio local; publicá en vivo con GitHub o usá una imagen más liviana.');
  }
}

async function publishLive() {
  if (state.publishing) return;

  if (state.formDirty) {
    const titleVal = document.getElementById('post-titulo').value.trim();
    const bajadaVal = document.getElementById('post-bajada').value.trim();
    if (titleVal && bajadaVal) {
      if (!upsertPostFromForm()) return;
    }
  }

  const token = getToken();
  if (!token) {
    const details = document.getElementById('admin-gh-details');
    if (details) details.open = true;
    document.getElementById('admin-gh-token')?.focus();
    showToast('Pegá primero tu token de GitHub arriba para publicar en vivo (o usá Vista previa local).');
    return;
  }

  const pubBtns = [
    document.getElementById('btn-publish-live'),
    document.getElementById('admin-dirty-publish-btn')
  ].filter(Boolean);

  state.publishing = true;
  pubBtns.forEach((b) => { b.disabled = true; b.textContent = 'Publicando...'; });

  try {
    syncLeadFlags();
    // 1. Subir a GitHub (rama datos) cualquier imagen adjunta en base64
    for (const art of state.articulos) {
      if (art.imagenUrl && art.imagenUrl.startsWith('data:image/')) {
        const base64 = art.imagenUrl.split(',')[1];
        const fileName = `${slugify(art.id || art.titulo)}-${Date.now().toString(36)}.jpg`;
        const repoPath = `${IMG_DIR}/${fileName}`;
        await uploadFileToDatos(
          repoPath,
          base64,
          `blog(img): subir imagen de portada ${fileName}`,
          token
        );
        art.imagenUrl = `${JSDELIVR_BASE}/${repoPath}`;
        if (state.editingId === art.id) {
          state.pendingImageDataUrl = null;
          document.getElementById('post-imagen-url').value = art.imagenUrl;
          setImagePreview(art.imagenUrl, 'Imagen publicada en vivo en rama datos');
        }
      }
    }

    // 2. Publicar blog.json actualizado en rama datos
    state.actualizadoEl = nowISOAR();
    const blogPayload = {
      actualizadoEl: state.actualizadoEl,
      articulos: state.articulos
    };
    const jsonStr = `${JSON.stringify(blogPayload, null, 2)}\n`;
    await uploadFileToDatos(
      BLOG_PATH,
      utf8ToBase64(jsonStr),
      `blog: actualizar notas desde SuperAdmin (${state.articulos.length} notas)`,
      token
    );

    // 3. Purgar caché CDN jsDelivr + limpiar vista previa local
    await purgeJsDelivr(BLOG_PATH);
    localStorage.removeItem(BLOG_PREVIEW_KEY);
    updatePreviewResetButton();
    setDirty(false);
    renderPostsList();
    showToast('✓ Blog publicado en vivo (sin deploy de Netlify).');
  } catch (err) {
    showToast(`Error al publicar: ${err.message}`);
  } finally {
    state.publishing = false;
    pubBtns.forEach((b) => { b.disabled = false; b.textContent = 'Publicar en vivo'; });
  }
}

async function loadLiveArticles({ force = false } = {}) {
  try {
    const rawPreview = localStorage.getItem(BLOG_PREVIEW_KEY);
    let data = null;
    if (rawPreview) {
      data = await fetchBlog({ force, ignorePreview: false });
    } else if (getToken()) {
      try {
        data = await ghReadJsonOnDatos(BLOG_PATH, getToken());
      } catch (_) {
        data = await fetchBlog({ force: true, ignorePreview: true });
      }
    } else {
      data = await fetchBlog({ force, ignorePreview: true });
    }

    state.actualizadoEl = data?.actualizadoEl || nowISOAR();
    state.articulos = Array.isArray(data?.articulos) ? structuredClone(data.articulos) : [];
    renderPostsList();
    updatePreviewResetButton();
  } catch (err) {
    document.getElementById('admin-posts-list').innerHTML =
      `<p class="admin-error-msg">No se pudieron cargar las notas (${escapeHtml(err.message)}).</p>`;
  }
}

// ============================================================================
// SECCIÓN 2: BREVES DE PRENSA EN BARRA LATERAL (noticias.json)
// ============================================================================
function updateWirePreviewResetButton() {
  const btn = document.getElementById('btn-clear-wire-preview');
  if (btn) btn.hidden = !localStorage.getItem(NOTICIAS_PREVIEW_KEY);
}

function clearWireForm() {
  state.wireEditingId = null;
  state.wireFormDirty = false;
  document.getElementById('wire-editor-heading').textContent = 'Nuevo breve de prensa';
  document.getElementById('wire-id').value = '';
  document.getElementById('wire-titulo').value = '';
  document.getElementById('wire-fuente').value = 'Redacción El Viejo Timbero';
  document.getElementById('wire-fecha').value = todayISOAR();
  document.getElementById('wire-url').value = '/reglas.html';
  renderWireList();
}

function loadWireIntoForm(item) {
  state.wireEditingId = item.id;
  state.wireFormDirty = false;
  document.getElementById('wire-editor-heading').textContent = 'Editando breve';
  document.getElementById('wire-id').value = item.id || '';
  document.getElementById('wire-titulo').value = item.titulo || '';
  document.getElementById('wire-fuente').value = item.fuente || '';
  const m = String(item.fecha || '').match(/^(\d{4}-\d{2}-\d{2})/);
  document.getElementById('wire-fecha').value = m ? m[1] : todayISOAR();
  document.getElementById('wire-url').value = item.url || '/reglas.html';
  renderWireList();
  document.querySelector('#admin-panel-wire .admin-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function upsertWireFromForm() {
  const titulo = document.getElementById('wire-titulo').value.trim();
  if (!titulo) {
    showToast('Completá el titular breve.');
    return false;
  }
  const existingId = document.getElementById('wire-id').value.trim();
  const id = existingId || `w-${slugify(titulo).slice(0, 28)}-${Date.now().toString(36).slice(-4)}`;
  const fechaVal = document.getElementById('wire-fecha').value || todayISOAR();
  const item = {
    id,
    titulo,
    resumen: titulo,
    categoria: 'especiales',
    etiqueta: 'Actualidad',
    destacada: true,
    fuente: document.getElementById('wire-fuente').value.trim() || 'Prensa Argentina',
    url: document.getElementById('wire-url').value.trim() || '/reglas.html',
    fecha: `${fechaVal}T12:00:00-03:00`
  };

  const idx = state.wireArticulos.findIndex((a) => a.id === id);
  if (idx >= 0) {
    state.wireArticulos[idx] = { ...state.wireArticulos[idx], ...item };
  } else {
    state.wireArticulos.unshift(item);
  }

  state.wireEditingId = id;
  state.wireFormDirty = false;
  document.getElementById('wire-id').value = id;
  document.getElementById('wire-editor-heading').textContent = 'Editando breve';
  setWireDirty(true);
  renderWireList();
  return true;
}

function renderWireList() {
  const container = document.getElementById('admin-wire-list');
  const countEl = document.getElementById('wire-count');
  const updEl = document.getElementById('wire-last-updated');
  if (!container) return;

  countEl.textContent = String(state.wireArticulos.length);
  updEl.textContent = `Última actualización: ${formatDateTimeAR(state.wireActualizadoEl)}`;

  if (state.wireArticulos.length === 0) {
    container.innerHTML = `<p class="admin-empty-msg">No hay breves cargados en la barra lateral.</p>`;
    return;
  }

  container.innerHTML = state.wireArticulos.map((w, idx) => {
    const isEditing = state.wireEditingId === w.id;
    const dateStr = String(w.fecha || '').slice(0, 10);
    return `
      <div class="admin-post-item ${isEditing ? 'editing' : ''}" data-id="${escapeHtml(w.id)}">
        <div class="admin-post-item-top">
          <div class="admin-post-item-info">
            <div class="admin-post-item-meta">
              <span class="badge badge-info">#${idx + 1}</span>
              <span>${escapeHtml(w.fuente || 'Prensa')}</span>
              <span>·</span>
              <span>${escapeHtml(dateStr)}</span>
            </div>
            <strong>${escapeHtml(w.titulo)}</strong>
          </div>
        </div>
        <div class="admin-post-item-actions">
          <button type="button" class="mini-tab" data-wire-action="edit" data-id="${escapeHtml(w.id)}">Editar</button>
          <button type="button" class="mini-tab" data-wire-action="up" data-id="${escapeHtml(w.id)}" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="mini-tab" data-wire-action="down" data-id="${escapeHtml(w.id)}" ${idx === state.wireArticulos.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="mini-tab admin-btn-del" data-wire-action="delete" data-id="${escapeHtml(w.id)}">Borrar</button>
        </div>
      </div>
    `;
  }).join('');
}

function saveWireLocalPreview() {
  if (state.wireFormDirty && document.getElementById('wire-titulo').value.trim()) {
    upsertWireFromForm();
  }
  const payload = {
    ...state.wireRawMeta,
    actualizadoEl: nowISOAR(),
    articulos: state.wireArticulos
  };
  localStorage.setItem(NOTICIAS_PREVIEW_KEY, JSON.stringify(payload));
  updateWirePreviewResetButton();
  showToast('Vista previa de breves guardada. Abrí "Ver Blog ↗".');
}

async function publishWireLive() {
  if (state.publishing) return;

  if (state.wireFormDirty && document.getElementById('wire-titulo').value.trim()) {
    if (!upsertWireFromForm()) return;
  }

  const token = getToken();
  if (!token) {
    const details = document.getElementById('admin-gh-details');
    if (details) details.open = true;
    document.getElementById('admin-gh-token')?.focus();
    showToast('Pegá primero tu token de GitHub arriba para publicar los breves en vivo.');
    return;
  }

  const btn = document.getElementById('btn-publish-wire');
  const dirtyBtn = document.getElementById('admin-dirty-publish-btn');
  state.publishing = true;
  if (btn) { btn.disabled = true; btn.textContent = 'Publicando...'; }
  if (dirtyBtn) { dirtyBtn.disabled = true; dirtyBtn.textContent = 'Publicando...'; }

  try {
    state.wireActualizadoEl = nowISOAR();
    const payload = {
      ...state.wireRawMeta,
      actualizadoEl: state.wireActualizadoEl,
      articulos: state.wireArticulos
    };
    const jsonStr = `${JSON.stringify(payload, null, 2)}\n`;
    await uploadFileToDatos(
      WIRE_PATH,
      utf8ToBase64(jsonStr),
      `noticias: actualizar breves desde SuperAdmin (${state.wireArticulos.length} breves)`,
      token
    );
    await purgeJsDelivr(WIRE_PATH);
    localStorage.removeItem(NOTICIAS_PREVIEW_KEY);
    updateWirePreviewResetButton();
    setWireDirty(false);
    renderWireList();
    showToast('✓ Breves de barra lateral publicados en vivo.');
  } catch (err) {
    showToast(`Error al publicar breves: ${err.message}`);
  } finally {
    state.publishing = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Publicar breves en vivo'; }
    if (dirtyBtn) { dirtyBtn.disabled = false; dirtyBtn.textContent = 'Publicar en vivo'; }
  }
}

async function loadLiveWire({ force = false } = {}) {
  try {
    const rawPreview = localStorage.getItem(NOTICIAS_PREVIEW_KEY);
    let data = null;
    if (rawPreview) {
      data = await fetchNoticias({ force, ignorePreview: false });
    } else if (getToken()) {
      try {
        data = await ghReadJsonOnDatos(WIRE_PATH, getToken());
      } catch (_) {
        data = await fetchNoticias({ force: true, ignorePreview: true });
      }
    } else {
      data = await fetchNoticias({ force, ignorePreview: true });
    }

    state.wireActualizadoEl = data?.actualizadoEl || nowISOAR();
    const { articulos, ...rest } = data || {};
    state.wireRawMeta = rest;
    state.wireArticulos = Array.isArray(articulos) ? structuredClone(articulos) : [];
    renderWireList();
    updateWirePreviewResetButton();
  } catch (err) {
    document.getElementById('admin-wire-list').innerHTML =
      `<p class="admin-error-msg">No se pudieron cargar los breves (${escapeHtml(err.message)}).</p>`;
  }
}

// ============================================================================
// SECCIÓN 3: AGENCIAS OFICIALES (agencias.json)
// ============================================================================
function updateAgPreviewResetButton() {
  const btn = document.getElementById('btn-clear-ag-preview');
  if (btn) btn.hidden = !localStorage.getItem(AGENCIAS_PREVIEW_KEY);
}

function clearAgForm() {
  state.agEditingId = null;
  state.agFormDirty = false;
  document.getElementById('ag-id').value = '';
  document.getElementById('ag-nombre').value = '';
  document.getElementById('ag-numero').value = '';
  document.getElementById('ag-direccion').value = '';
  document.getElementById('ag-localidad').value = '';
  document.getElementById('ag-provincia').value = 'CABA';
  document.getElementById('ag-horario').value = '';
  document.getElementById('ag-telefono').value = '';
  document.getElementById('ag-lat').value = '';
  document.getElementById('ag-lng').value = '';
  document.getElementById('ag-activa').checked = true;
  document.getElementById('ag-editor-heading').textContent = 'Agregar agencia oficial';
  document.getElementById('btn-save-ag').textContent = 'Guardar agencia en lista';
  renderAgList();
}

function loadAgIntoForm(item) {
  state.agEditingId = item.id;
  state.agFormDirty = false;
  document.getElementById('ag-id').value = item.id || '';
  document.getElementById('ag-nombre').value = item.nombre || '';
  document.getElementById('ag-numero').value = item.numeroAgencia || '';
  document.getElementById('ag-direccion').value = item.direccion || '';
  document.getElementById('ag-localidad').value = item.localidad || '';
  document.getElementById('ag-provincia').value = item.provincia || 'CABA';
  document.getElementById('ag-horario').value = item.horario || '';
  document.getElementById('ag-telefono').value = item.telefono || '';
  document.getElementById('ag-lat').value = item.lat ?? '';
  document.getElementById('ag-lng').value = item.lng ?? '';
  document.getElementById('ag-activa').checked = item.activa !== false;
  document.getElementById('ag-editor-heading').textContent = 'Editando agencia';
  document.getElementById('btn-save-ag').textContent = 'Actualizar agencia en lista';
  renderAgList();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function upsertAgFromForm() {
  const nombre = document.getElementById('ag-nombre').value.trim();
  const direccion = document.getElementById('ag-direccion').value.trim();
  const localidad = document.getElementById('ag-localidad').value.trim();
  const lat = Number(document.getElementById('ag-lat').value);
  const lng = Number(document.getElementById('ag-lng').value);

  if (!nombre || !direccion || !localidad || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    showToast('Completá nombre, dirección, localidad y coordenadas válidas.');
    return false;
  }

  const id = state.agEditingId || `ag-${slugify(nombre)}-${Date.now().toString(36).slice(-4)}`;
  const item = {
    id,
    nombre,
    numeroAgencia: document.getElementById('ag-numero').value.trim(),
    direccion,
    localidad,
    provincia: document.getElementById('ag-provincia').value,
    horario: document.getElementById('ag-horario').value.trim(),
    telefono: document.getElementById('ag-telefono').value.trim(),
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    activa: document.getElementById('ag-activa').checked
  };

  const idx = state.agencias.findIndex((a) => a.id === id);
  if (idx >= 0) {
    state.agencias[idx] = item;
  } else {
    state.agencias.unshift(item);
  }

  state.agEditingId = id;
  state.agFormDirty = false;
  setAgDirty(true);
  renderAgList();
  return true;
}

function renderAgList() {
  const listEl = document.getElementById('admin-ag-list');
  const countEl = document.getElementById('ag-count');
  const metaEl = document.getElementById('ag-last-updated');
  if (!listEl) return;

  if (countEl) countEl.textContent = String(state.agencias.length);
  if (metaEl) {
    const isPreview = Boolean(localStorage.getItem(AGENCIAS_PREVIEW_KEY));
    metaEl.textContent = isPreview
      ? 'Mostrando vista previa local'
      : `Actualizado: ${formatDateTimeAR(state.agActualizadoEl)}`;
  }

  if (state.agencias.length === 0) {
    listEl.innerHTML = '<p class="admin-empty-msg">Todavía no hay agencias cargadas en el directorio oficial.</p>';
    return;
  }

  listEl.innerHTML = state.agencias.map((ag) => {
    const isEditing = state.agEditingId === ag.id;
    const active = ag.activa !== false;
    return `
      <div class="admin-post-item ${isEditing ? 'editing' : ''}" data-id="${escapeHtml(ag.id)}">
        <div class="admin-post-item-info">
          <div class="admin-post-item-meta">
            <span class="badge ${active ? 'badge-ultimo' : 'badge-warn'}">${active ? 'Activa' : 'Pausada'}</span>
            ${ag.numeroAgencia ? `<span>Nº ${escapeHtml(ag.numeroAgencia)}</span>` : ''}
            <span>${escapeHtml(ag.localidad || '')}</span>
          </div>
          <strong>${escapeHtml(ag.nombre)}</strong>
          <span style="font-size:0.78rem;color:var(--muted);display:block;margin-top:2px;">${escapeHtml(ag.direccion)}</span>
        </div>
        <div class="admin-post-item-actions">
          <button type="button" class="mini-tab" data-ag-action="edit" data-id="${escapeHtml(ag.id)}">Editar</button>
          <button type="button" class="mini-tab" data-ag-action="toggle" data-id="${escapeHtml(ag.id)}">${active ? 'Pausar' : 'Activar'}</button>
          <button type="button" class="mini-tab admin-btn-del" data-ag-action="delete" data-id="${escapeHtml(ag.id)}">Borrar</button>
        </div>
      </div>
    `;
  }).join('');
}

function saveAgLocalPreview() {
  if (state.agFormDirty && document.getElementById('ag-nombre').value.trim()) {
    if (!upsertAgFromForm()) return;
  }
  const payload = {
    actualizadoEl: nowISOAR(),
    agencias: state.agencias
  };
  localStorage.setItem(AGENCIAS_PREVIEW_KEY, JSON.stringify(payload));
  updateAgPreviewResetButton();
  showToast('Vista previa de agencias guardada. Abrí el Simulador para probarlas.');
}

async function publishAgLive() {
  if (state.publishing) return;

  if (state.agFormDirty && document.getElementById('ag-nombre').value.trim()) {
    if (!upsertAgFromForm()) return;
  }

  const token = getToken();
  if (!token) {
    const details = document.getElementById('admin-gh-details');
    if (details) details.open = true;
    document.getElementById('admin-gh-token')?.focus();
    showToast('Pegá primero tu token de GitHub arriba para publicar agencias en vivo.');
    return;
  }

  const btn = document.getElementById('btn-publish-ag');
  const dirtyBtn = document.getElementById('admin-dirty-publish-btn');
  state.publishing = true;
  if (btn) { btn.disabled = true; btn.textContent = 'Publicando...'; }
  if (dirtyBtn) { dirtyBtn.disabled = true; dirtyBtn.textContent = 'Publicando...'; }

  try {
    state.agActualizadoEl = nowISOAR();
    const payload = {
      actualizadoEl: state.agActualizadoEl,
      agencias: state.agencias
    };
    const jsonStr = `${JSON.stringify(payload, null, 2)}\n`;
    await uploadFileToDatos(
      AGENCIAS_PATH,
      utf8ToBase64(jsonStr),
      `agencias: actualizar directorio oficial (${state.agencias.length} agencias)`,
      token
    );
    await purgeJsDelivr(AGENCIAS_PATH);
    localStorage.removeItem(AGENCIAS_PREVIEW_KEY);
    updateAgPreviewResetButton();
    setAgDirty(false);
    renderAgList();
    showToast('✓ Directorio de agencias publicado en vivo.');
  } catch (err) {
    showToast(`Error al publicar agencias: ${err.message}`);
  } finally {
    state.publishing = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Publicar agencias en vivo'; }
    if (dirtyBtn) { dirtyBtn.disabled = false; dirtyBtn.textContent = 'Publicar en vivo'; }
  }
}

async function loadLiveAgencias({ force = false } = {}) {
  try {
    const rawPreview = localStorage.getItem(AGENCIAS_PREVIEW_KEY);
    let data = null;
    if (rawPreview) {
      data = await fetchAgencias({ force, ignorePreview: false });
    } else if (getToken()) {
      try {
        data = await ghReadJsonOnDatos(AGENCIAS_PATH, getToken());
      } catch (_) {
        data = await fetchAgencias({ force: true, ignorePreview: true });
      }
    } else {
      data = await fetchAgencias({ force, ignorePreview: true });
    }

    state.agActualizadoEl = data?.actualizadoEl || nowISOAR();
    state.agencias = Array.isArray(data?.agencias) ? structuredClone(data.agencias) : [];
    renderAgList();
    updateAgPreviewResetButton();
  } catch (err) {
    const listEl = document.getElementById('admin-ag-list');
    if (listEl) {
      listEl.innerHTML = `<p class="admin-error-msg">No se pudieron cargar las agencias (${escapeHtml(err.message)}).</p>`;
    }
  }
}

// ============================================================================
// INICIALIZACIÓN DEL WORKSPACE
// ============================================================================
let _workspaceBound = false;
function initWorkspace() {
  if (_workspaceBound) {
    loadLiveArticles({ force: true });
    loadLiveWire({ force: true });
    loadLiveAgencias({ force: true });
    return;
  }
  _workspaceBound = true;

  document.getElementById('post-fecha').value = todayISOAR();
  document.getElementById('wire-fecha').value = todayISOAR();
  clearForm();
  clearWireForm();
  clearAgForm();

  // Selector de tabs Blog / Breves
  document.querySelectorAll('[data-admin-mode]').forEach((tab) => {
    tab.addEventListener('click', () => switchAdminMode(tab.dataset.adminMode));
  });

  // Token GitHub
  const tokenInput = document.getElementById('admin-gh-token');
  const savedToken = getToken();
  if (savedToken) {
    tokenInput.value = savedToken;
    verifyToken(savedToken, { silent: true });
  } else {
    updateConnectionUI(false, 'Modo borrador local (sin token GitHub)');
  }

  document.getElementById('admin-gh-save-btn').addEventListener('click', async () => {
    const val = tokenInput.value.trim();
    if (!val) {
      showToast('Pegá primero un token de GitHub.');
      return;
    }
    localStorage.setItem(TOKEN_KEY, val);
    const ok = await verifyToken(val, { silent: false });
    if (ok) {
      showToast('Token guardado y conexión verificada.');
      loadLiveArticles({ force: true });
      loadLiveWire({ force: true });
    }
  });

  document.getElementById('admin-gh-clear-btn').addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY);
    tokenInput.value = '';
    verifyToken('', { silent: false });
    showToast('Token eliminado de este navegador.');
  });

  document.getElementById('admin-logout-btn').addEventListener('click', lockWorkspace);

  // Detectar edición en formularios
  document.getElementById('post-form').addEventListener('input', () => { state.formDirty = true; });
  document.getElementById('post-form').addEventListener('change', () => { state.formDirty = true; });
  document.getElementById('wire-form').addEventListener('input', () => { state.wireFormDirty = true; });

  // Selector / Drag&Drop de imagen
  const fileInput = document.getElementById('post-image-file');
  const dropzone = document.getElementById('image-dropzone');

  const handleImageFile = async (file) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1200, 0.82);
      state.pendingImageDataUrl = compressed.dataUrl;
      state.pendingImageBytes = compressed.bytes;
      state.formDirty = true;
      document.getElementById('post-imagen-url').value = '';
      const kb = Math.max(1, Math.round(compressed.bytes / 1024));
      setImagePreview(compressed.dataUrl, `Lista para subir · ${compressed.width}×${compressed.height}px (${kb} KB)`);
      showToast(`Imagen optimizada (${kb} KB).`);
    } catch (err) {
      showToast(err.message);
    }
  };

  document.getElementById('btn-pick-image').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => handleImageFile(e.target.files?.[0]));

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    handleImageFile(e.dataTransfer?.files?.[0]);
  });

  document.getElementById('post-imagen-url').addEventListener('input', (e) => {
    const url = e.target.value.trim();
    state.pendingImageDataUrl = null;
    state.formDirty = true;
    if (/^https?:\/\//i.test(url)) {
      setImagePreview(url, 'Imagen externa por URL');
    } else if (!url) {
      setImagePreview('');
    }
  });

  document.getElementById('btn-remove-image').addEventListener('click', () => {
    state.pendingImageDataUrl = null;
    state.pendingImageBytes = 0;
    state.formDirty = true;
    fileInput.value = '';
    document.getElementById('post-imagen-url').value = '';
    setImagePreview('');
  });

  // Plantillas rápidas de redacción
  const BLOG_TEMPLATES = {
    estadisticas: {
      titulo: 'Cómo buscar estadísticas y números más salidores en El Viejo Timbero',
      etiqueta: 'Estadísticas · Guía Práctica',
      etiquetaTipo: 'info',
      lectura: '3 min de lectura',
      cats: ['estadisticas', 'guias'],
      bajada: 'Aprendé a consultar qué números salieron más veces, cómo leer las frecuencias históricas y cómo usar esos datos en tus próximas boletas.',
      cuerpo: [
        '## Dónde ver las estadísticas actualizadas',
        'En la portada de [Estadísticas Históricas](/index.html#estadisticas) podés alternar entre Quini 6, Loto Plus, Telekino, Brinco y Loto 5 Plus para ver el ranking de bolillas con más apariciones.',
        '## Paso a paso para analizar tus números',
        '- Elegí el juego que querés consultar desde las pestañas de estadísticas.\n- Revisá la barra de frecuencia de cada bolilla y comparala con los últimos sorteos.\n- Llevá tus favoritos al [Simulador de Boletas](/simulador.html) para probar combinaciones equilibradas.',
        '> **Consejo:** Recordá que cada sorteo oficial es independiente y aleatorio; las estadísticas sirven como referencia histórica para armar jugadas variadas.'
      ].join('\n\n')
    },
    guia: {
      titulo: 'Guía paso a paso: cómo controlar tu boleta y verificar premios al instante',
      etiqueta: 'Guía Paso a Paso',
      etiquetaTipo: 'info',
      lectura: '4 min de lectura',
      cats: ['guias'],
      bajada: 'Seguí esta guía simple para chequear tus números contra el extracto oficial sin pasar por alto modalidades extra ni premios secundarios.',
      cuerpo: [
        '## Qué necesitás antes de empezar',
        'Tené a mano tu ticket impreso y verificá el número de sorteo y la fecha exacta antes de comparar.',
        '## Paso a paso',
        '- Ingresá a [Controlar Boleta Online](/controlar-boleta.html) y seleccioná el juego.\n- Cargá los números de tu jugada o elegí una de tus boletas guardadas.\n- Revisá tanto las modalidades principales como el Premio Extra o Siempre Sale.',
        'Si querés repasar los topes de aciertos e impuestos vigentes, consultá las [Reglas y Guías Oficiales](/reglas.html).'
      ].join('\n\n')
    },
    analisis: {
      titulo: 'Análisis del último sorteo: pozos vacantes, ganadores y lo que viene',
      etiqueta: 'Análisis de Sorteo',
      etiquetaTipo: 'warn',
      lectura: '3 min de lectura',
      cats: ['quini6', 'especiales'],
      bajada: 'Repasamos los números que salieron, cómo quedaron los pozos acumulados y qué modalidades entregaron premios en la última jornada.',
      cuerpo: [
        '## Resumen de la jornada',
        'En el último extracto oficial se destacaron las bolillas altas y un nuevo incremento en el pozo próximo estimado.',
        '## Claves para el próximo sorteo',
        '- Verificá el pozo actualizado en la [portada de resultados](/index.html).\n- Controlá si tu jugada entró en el reparto de Siempre Sale o Premio Extra.\n- Guardá tus combinaciones en [Simulador de Boletas](/simulador.html) antes del cierre de agencias.',
        '> **Consejo:** Verificá siempre tu ticket en una agencia oficial habilitada antes de descartarlo.'
      ].join('\n\n')
    }
  };

  document.querySelectorAll('[data-blog-tpl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = BLOG_TEMPLATES[btn.dataset.blogTpl];
      if (!tpl) return;
      document.getElementById('post-titulo').value = tpl.titulo;
      document.getElementById('post-etiqueta').value = tpl.etiqueta;
      document.getElementById('post-etiqueta-tipo').value = tpl.etiquetaTipo;
      document.getElementById('post-lectura').value = tpl.lectura;
      document.getElementById('post-bajada').value = tpl.bajada;
      document.getElementById('post-cuerpo').value = tpl.cuerpo;
      document.querySelectorAll('#post-cats-group input[type="checkbox"]').forEach((cb) => {
        cb.checked = tpl.cats.includes(cb.value);
      });
      state.formDirty = true;
      showToast('Plantilla cargada. Personalizá el texto y guardá la nota.');
    });
  });

  // Mini toolbar de formato para el cuerpo
  document.querySelectorAll('[data-insert-fmt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ta = document.getElementById('post-cuerpo');
      const start = ta.selectionStart || 0;
      const end = ta.selectionEnd || 0;
      const selected = ta.value.slice(start, end);
      const fmt = btn.dataset.insertFmt;
      let insert = '';
      if (fmt === 'h3') {
        insert = `\n\n## ${selected || 'Subtítulo de sección'}\n\n`;
      } else if (fmt === 'bold') {
        insert = `**${selected || 'texto destacado'}**`;
      } else if (fmt === 'list') {
        insert = `\n\n- ${selected || 'Primer punto clave'}\n- Segundo punto clave\n- Tercer punto clave\n\n`;
      } else if (fmt === 'tip') {
        insert = `\n\n> **Consejo:** ${selected || 'Escribí acá una recomendación práctica.'}\n\n`;
      } else if (fmt === 'stats') {
        insert = `[${selected || 'Estadísticas Históricas'}](/index.html#estadisticas)`;
      } else if (fmt === 'guias') {
        insert = `[${selected || 'Reglas y Guías Oficiales'}](/reglas.html)`;
      } else if (fmt === 'sim') {
        insert = `[${selected || 'Simulador de Boletas'}](/simulador.html)`;
      } else if (fmt === 'controlar') {
        insert = `[${selected || 'Controlar Boleta Online'}](/controlar-boleta.html)`;
      }
      ta.value = ta.value.slice(0, start) + insert + ta.value.slice(end);
      state.formDirty = true;
      ta.focus();
      ta.setSelectionRange(start + insert.length, start + insert.length);
    });
  });

  // Botones Blog
  document.getElementById('btn-new-post').addEventListener('click', clearForm);
  document.getElementById('post-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (upsertPostFromForm()) {
      showToast('Nota guardada en la lista. Tocá "Publicar en vivo" para subirla.');
    }
  });

  document.getElementById('btn-preview-local').addEventListener('click', saveLocalPreview);
  document.getElementById('btn-publish-live').addEventListener('click', publishLive);

  document.getElementById('admin-dirty-preview-btn').addEventListener('click', () => {
    if (state.mode === 'wire') saveWireLocalPreview();
    else if (state.mode === 'agencias') saveAgLocalPreview();
    else saveLocalPreview();
  });
  document.getElementById('admin-dirty-publish-btn').addEventListener('click', () => {
    if (state.mode === 'wire') publishWireLive();
    else if (state.mode === 'agencias') publishAgLive();
    else publishLive();
  });

  document.getElementById('btn-reload-live').addEventListener('click', async () => {
    localStorage.removeItem(BLOG_PREVIEW_KEY);
    setDirty(false);
    await loadLiveArticles({ force: true });
    showToast('Notas recargadas desde la rama datos.');
  });

  document.getElementById('btn-clear-preview').addEventListener('click', async () => {
    localStorage.removeItem(BLOG_PREVIEW_KEY);
    updatePreviewResetButton();
    setDirty(false);
    await loadLiveArticles({ force: true });
    showToast('Vista previa local descartada.');
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    syncLeadFlags();
    const payload = { actualizadoEl: nowISOAR(), articulos: state.articulos };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'blog.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // Acciones lista Blog (con borrado en 2 clics, sin window.confirm)
  document.getElementById('admin-posts-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const idx = state.articulos.findIndex((a) => a.id === id);
    if (idx < 0) return;

    if (action === 'edit') {
      loadPostIntoForm(state.articulos[idx]);
    } else if (action === 'star') {
      const [item] = state.articulos.splice(idx, 1);
      state.articulos.unshift(item);
      syncLeadFlags();
      setDirty(true);
      renderPostsList();
      showToast('Nota puesta en 1ª posición. Tocá "Publicar en vivo" o "Vista previa local".');
    } else if (action === 'up' && idx > 0) {
      [state.articulos[idx - 1], state.articulos[idx]] = [state.articulos[idx], state.articulos[idx - 1]];
      syncLeadFlags();
      setDirty(true);
      renderPostsList();
      showToast('Orden actualizado. Tocá "Publicar en vivo" o "Vista previa local".');
    } else if (action === 'down' && idx < state.articulos.length - 1) {
      [state.articulos[idx + 1], state.articulos[idx]] = [state.articulos[idx], state.articulos[idx + 1]];
      syncLeadFlags();
      setDirty(true);
      renderPostsList();
      showToast('Orden actualizado. Tocá "Publicar en vivo" o "Vista previa local".');
    } else if (action === 'delete') {
      if (btn.dataset.confirmDelete !== '1') {
        btn.dataset.confirmDelete = '1';
        btn.textContent = '¿Confirmar?';
        btn.classList.add('confirming');
        setTimeout(() => {
          if (btn.isConnected && btn.dataset.confirmDelete === '1') {
            btn.dataset.confirmDelete = '';
            btn.textContent = 'Borrar';
            btn.classList.remove('confirming');
          }
        }, 10000);
        return;
      }
      state.articulos.splice(idx, 1);
      syncLeadFlags();
      if (state.editingId === id) clearForm();
      setDirty(true);
      renderPostsList();
      showToast('Nota eliminada de la lista. Tocá "Publicar en vivo" para aplicar en el sitio.');
    }
  });

  // Botones Breves de Prensa (barra lateral)
  document.getElementById('btn-new-wire').addEventListener('click', clearWireForm);
  document.getElementById('wire-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (upsertWireFromForm()) {
      showToast('Breve guardado en la lista. Tocá "Publicar breves en vivo".');
    }
  });
  document.getElementById('btn-preview-wire').addEventListener('click', saveWireLocalPreview);
  document.getElementById('btn-publish-wire').addEventListener('click', publishWireLive);
  document.getElementById('btn-reload-wire').addEventListener('click', async () => {
    localStorage.removeItem(NOTICIAS_PREVIEW_KEY);
    setWireDirty(false);
    await loadLiveWire({ force: true });
    showToast('Breves recargados.');
  });
  document.getElementById('btn-clear-wire-preview').addEventListener('click', async () => {
    localStorage.removeItem(NOTICIAS_PREVIEW_KEY);
    updateWirePreviewResetButton();
    setWireDirty(false);
    await loadLiveWire({ force: true });
    showToast('Vista previa de breves descartada.');
  });

  document.getElementById('admin-wire-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wire-action]');
    if (!btn) return;
    const action = btn.dataset.wireAction;
    const id = btn.dataset.id;
    const idx = state.wireArticulos.findIndex((a) => a.id === id);
    if (idx < 0) return;

    if (action === 'edit') {
      loadWireIntoForm(state.wireArticulos[idx]);
    } else if (action === 'up' && idx > 0) {
      [state.wireArticulos[idx - 1], state.wireArticulos[idx]] = [state.wireArticulos[idx], state.wireArticulos[idx - 1]];
      setWireDirty(true);
      renderWireList();
    } else if (action === 'down' && idx < state.wireArticulos.length - 1) {
      [state.wireArticulos[idx + 1], state.wireArticulos[idx]] = [state.wireArticulos[idx], state.wireArticulos[idx + 1]];
      setWireDirty(true);
      renderWireList();
    } else if (action === 'delete') {
      if (btn.dataset.confirmDelete !== '1') {
        btn.dataset.confirmDelete = '1';
        btn.textContent = '¿Confirmar?';
        btn.classList.add('confirming');
        setTimeout(() => {
          if (btn.isConnected && btn.dataset.confirmDelete === '1') {
            btn.dataset.confirmDelete = '';
            btn.textContent = 'Borrar';
            btn.classList.remove('confirming');
          }
        }, 10000);
        return;
      }
      state.wireArticulos.splice(idx, 1);
      if (state.wireEditingId === id) clearWireForm();
      setWireDirty(true);
      renderWireList();
      showToast('Breve eliminado. Tocá "Publicar breves en vivo" para aplicar.');
    }
  });

  // Botones y formulario Agencias Oficiales
  document.getElementById('ag-form')?.addEventListener('input', () => {
    state.agFormDirty = true;
  });
  document.getElementById('btn-new-ag')?.addEventListener('click', clearAgForm);
  document.getElementById('ag-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (upsertAgFromForm()) {
      showToast('Agencia guardada en la lista. Tocá "Publicar agencias en vivo".');
    }
  });
  document.getElementById('btn-preview-ag')?.addEventListener('click', saveAgLocalPreview);
  document.getElementById('btn-publish-ag')?.addEventListener('click', publishAgLive);
  document.getElementById('btn-reload-ag')?.addEventListener('click', async () => {
    localStorage.removeItem(AGENCIAS_PREVIEW_KEY);
    setAgDirty(false);
    await loadLiveAgencias({ force: true });
    showToast('Agencias recargadas.');
  });
  document.getElementById('btn-clear-ag-preview')?.addEventListener('click', async () => {
    localStorage.removeItem(AGENCIAS_PREVIEW_KEY);
    updateAgPreviewResetButton();
    setAgDirty(false);
    await loadLiveAgencias({ force: true });
    showToast('Vista previa de agencias descartada.');
  });
  document.getElementById('btn-ag-geocode')?.addEventListener('click', async () => {
    const dir = document.getElementById('ag-direccion').value.trim();
    const loc = document.getElementById('ag-localidad').value.trim();
    const prov = document.getElementById('ag-provincia').value;
    const query = [dir, loc, prov === 'Otra' ? '' : prov].filter(Boolean).join(', ');
    if (!query) {
      showToast('Escribí dirección y localidad primero.');
      return;
    }
    showToast('Buscando coordenadas...');
    const geo = await geocodeAddressAR(query);
    if (!geo) {
      showToast('No encontramos coordenadas exactas. Probá simplificando la dirección.');
      return;
    }
    document.getElementById('ag-lat').value = geo.lat.toFixed(6);
    document.getElementById('ag-lng').value = geo.lng.toFixed(6);
    state.agFormDirty = true;
    showToast(`Coordenadas cargadas (${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)}).`);
  });

  document.getElementById('admin-ag-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ag-action]');
    if (!btn) return;
    const action = btn.dataset.agAction;
    const id = btn.dataset.id;
    const idx = state.agencias.findIndex((a) => a.id === id);
    if (idx < 0) return;

    if (action === 'edit') {
      loadAgIntoForm(state.agencias[idx]);
    } else if (action === 'toggle') {
      state.agencias[idx].activa = state.agencias[idx].activa === false;
      setAgDirty(true);
      renderAgList();
    } else if (action === 'delete') {
      if (btn.dataset.confirmDelete !== '1') {
        btn.dataset.confirmDelete = '1';
        btn.textContent = '¿Confirmar?';
        btn.classList.add('confirming');
        setTimeout(() => {
          if (btn.isConnected && btn.dataset.confirmDelete === '1') {
            btn.dataset.confirmDelete = '';
            btn.textContent = 'Borrar';
            btn.classList.remove('confirming');
          }
        }, 10000);
        return;
      }
      state.agencias.splice(idx, 1);
      if (state.agEditingId === id) clearAgForm();
      setAgDirty(true);
      renderAgList();
      showToast('Agencia eliminada. Tocá "Publicar agencias en vivo" para aplicar.');
    }
  });

  loadLiveArticles({ force: true });
  loadLiveWire({ force: true });
  loadLiveAgencias({ force: true });
}

initAdminTheme();
initPinGate();
