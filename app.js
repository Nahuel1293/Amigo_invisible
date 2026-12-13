'use strict';

const DEFAULT_NAMES = ['Ana', 'Carlitos', 'Papá', 'Agus', 'Nahuel', 'Vale', 'Naza', 'T. Mary'];
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 símbolos, sin 0/1/I/O
const KDF_ITERATIONS = 180000;
const MAX_PARTICIPANTS = 60;

const $ = (id) => document.getElementById(id);
const organizerView = $('organizerView');
const participantView = $('participantView');
const invalidView = $('invalidView');
let currentCodes = [];
let toastTimer = null;

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2300);
}

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomSecret(length) {
  // El alfabeto tiene 32 símbolos, así que los 5 bits bajos son uniformes.
  const bytes = randomBytes(length);
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte & 31]).join('');
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function parseNames() {
  const rawNames = $('participantsInput').value
    .split(/\r?\n/)
    .map((name) => name.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  const seen = new Set();
  const duplicates = [];
  for (const name of rawNames) {
    const key = name.toLocaleLowerCase('es');
    if (seen.has(key)) duplicates.push(name);
    seen.add(key);
  }
  if (rawNames.length < 2) throw new Error('Agregá al menos 2 participantes.');
  if (rawNames.length > MAX_PARTICIPANTS) throw new Error(`El máximo es ${MAX_PARTICIPANTS} participantes.`);
  const longNames = [...new Set(rawNames.filter((name) => name.length > 50))];
  if (longNames.length) throw new Error(`Cada nombre debe tener 50 caracteres o menos: ${longNames.join(', ')}.`);
  if (duplicates.length) throw new Error(`Hay nombres repetidos: ${[...new Set(duplicates)].join(', ')}.`);
  return rawNames;
}

function updateParticipantCount() {
  const count = $('participantsInput').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).length;
  $('participantsCount').textContent = `${count} ${count === 1 ? 'participante' : 'participantes'}`;
}

function showError(elementId, message) {
  const el = $(elementId);
  el.textContent = message;
  el.hidden = !message;
}

function renderExclusionCards(names) {
  const root = $('exclusionCards');
  root.replaceChildren();
  names.forEach((giver, giverIndex) => {
    const details = document.createElement('details');
    details.className = 'exclusion-card';
    if (giverIndex === 0) details.open = true;

    const summary = document.createElement('summary');
    const nameWrap = document.createElement('span');
    nameWrap.textContent = giver;
    const note = document.createElement('span');
    note.className = 'exclusion-summary-note';
    note.textContent = 'No puede regalarle a…';
    summary.append(nameWrap, note);
    details.append(summary);

    const options = document.createElement('div');
    options.className = 'exclusion-options';
    names.forEach((receiver, receiverIndex) => {
      const label = document.createElement('label');
      label.className = 'check-option';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.giver = String(giverIndex);
      checkbox.dataset.receiver = String(receiverIndex);
      const text = document.createElement('span');
      text.textContent = receiver;
      if (giverIndex === receiverIndex) {
        checkbox.checked = true;
        checkbox.disabled = true;
        label.classList.add('self-exclusion');
        text.textContent = `${receiver} (vos mismo/a)`;
      }
      label.append(checkbox, text);
      options.append(label);
    });
    details.append(options);
    root.append(details);
  });
}

function getExclusions(names) {
  const exclusions = names.map((_, giverIndex) => {
    const blocked = new Set([giverIndex]);
    document.querySelectorAll(`input[data-giver="${giverIndex}"]:checked`).forEach((input) => {
      blocked.add(Number(input.dataset.receiver));
    });
    return blocked;
  });
  return exclusions;
}

// Emparejamiento bipartito con caminos aumentantes: encuentra una solución
// siempre que exista una asignación que respete todas las exclusiones.
function createAssignment(names, exclusions) {
  const count = names.length;
  const possibleReceivers = names.map((_, giver) =>
    shuffle(names.map((__, receiver) => receiver).filter((receiver) => !exclusions[giver].has(receiver)))
  );
  const receiverToGiver = Array(count).fill(-1);

  function augment(giver, visitedReceivers) {
    for (const receiver of possibleReceivers[giver]) {
      if (visitedReceivers[receiver]) continue;
      visitedReceivers[receiver] = true;
      if (receiverToGiver[receiver] === -1 || augment(receiverToGiver[receiver], visitedReceivers)) {
        receiverToGiver[receiver] = giver;
        return true;
      }
    }
    return false;
  }

  for (const giver of shuffle(names.map((_, index) => index))) {
    if (!augment(giver, Array(count).fill(false))) {
      return null;
    }
  }

  const assignment = Array(count).fill(-1);
  receiverToGiver.forEach((giver, receiver) => {
    if (giver >= 0) assignment[giver] = receiver;
  });
  if (assignment.some((receiver, giver) => receiver < 0 || exclusions[giver].has(receiver))) return null;
  return assignment;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function deriveEncryptionKey(code, salt, iterations) {
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(code),
    { name: 'PBKDF2' }, false, ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function formatCode(id, secret) {
  const chunks = secret.match(/.{1,4}/g) || [];
  return `${id}-${chunks.join('-')}`;
}

async function encryptAssignments(names, assignment, onProgress) {
  const entries = [];
  const codes = [];
  for (let index = 0; index < names.length; index++) {
    const id = String(index + 1).padStart(2, '0');
    const secret = randomSecret(16); // 80 bits aleatorios por participante
    const code = formatCode(id, secret);
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = await deriveEncryptionKey(code, salt, KDF_ITERATIONS);
    const message = JSON.stringify({ giver: names[index], recipient: names[assignment[index]] });
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv }, key, new TextEncoder().encode(message)
    );
    entries.push({ id, salt: bytesToBase64Url(salt), iv: bytesToBase64Url(iv), data: bytesToBase64Url(new Uint8Array(encrypted)) });
    codes.push({ name: names[index], code });
    onProgress?.(index + 1, names.length);
  }
  return { payload: { version: 1, iterations: KDF_ITERATIONS, entries }, codes };
}

function encodePayload(payload) {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

function getPayloadFromUrl() {
  const match = location.hash.match(/(?:^#|&)d=([A-Za-z0-9_-]+)/);
  if (!match) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(match[1])));
    if (payload?.version !== 1 || !Array.isArray(payload.entries) || !Number.isInteger(payload.iterations)) return null;
    if (payload.iterations !== KDF_ITERATIONS || payload.entries.length < 2 || payload.entries.length > MAX_PARTICIPANTS) return null;
    const ids = new Set();
    for (const entry of payload.entries) {
      if (!/^\d{2}$/.test(entry?.id || '') || ids.has(entry.id)) return null;
      if (![entry.salt, entry.iv, entry.data].every((value) => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value))) return null;
      if (entry.salt.length > 64 || entry.iv.length > 64 || entry.data.length > 12000) return null;
      ids.add(entry.id);
    }
    return payload;
  } catch {
    return null;
  }
}

function showOrganizer() {
  organizerView.hidden = false;
  participantView.hidden = true;
  invalidView.hidden = true;
}

function showParticipant(payload) {
  organizerView.hidden = true;
  participantView.hidden = false;
  invalidView.hidden = false;
  if (payload) invalidView.hidden = true;
  else participantView.hidden = true;
}

function showCodes(codes, shareUrl) {
  currentCodes = codes;
  $('shareUrl').value = shareUrl;
  $('codeCount').textContent = `${codes.length} ${codes.length === 1 ? 'código' : 'códigos'}`;
  const root = $('codesList');
  root.replaceChildren();
  codes.forEach(({ name, code }) => {
    const row = document.createElement('div');
    row.className = 'code-row';
    const person = document.createElement('span');
    person.className = 'code-person';
    person.textContent = name;
    const value = document.createElement('code');
    value.className = 'code-value';
    value.textContent = code;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-code';
    button.textContent = 'Copiar';
    button.addEventListener('click', () => copyText(code, 'Código copiado'));
    row.append(person, value, button);
    root.append(row);
  });
}

async function copyText(text, successMessage) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMessage);
  } catch {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.append(helper);
    helper.select();
    const ok = document.execCommand('copy');
    helper.remove();
    showToast(ok ? successMessage : 'No se pudo copiar. Seleccioná el texto manualmente.');
  }
}

function downloadCodesFile() {
  const link = $('shareUrl').value;
  const lines = [
    'AMIGO INVISIBLE · NAVIDAD',
    '',
    'ENLACE DEL SORTEO (el mismo para todos):',
    link,
    '',
    'CÓDIGOS PERSONALES — enviar cada uno por privado:',
    ...currentCodes.map(({ name, code }) => `${name}: ${code}`),
    '',
    'No publiques los códigos en el grupo. Cada participante debe usar solamente el suyo.'
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'codigos-amigo-invisible.txt';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Lista descargada');
}

async function handleCreateDraw() {
  showError('drawError', '');
  const button = $('createDraw');
  const status = $('drawStatus');
  let names;
  try {
    names = parseNames();
  } catch (error) {
    showError('drawError', error.message);
    return;
  }
  const exclusions = getExclusions(names);
  const assignment = createAssignment(names, exclusions);
  if (!assignment) {
    showError('drawError', 'No existe una combinación posible con estas exclusiones. Quitá alguna restricción y volvé a intentar.');
    return;
  }

  if (!crypto?.subtle || !crypto?.getRandomValues) {
    showError('drawError', 'Tu navegador no permite cifrar el sorteo. Abrí la página desde su dirección HTTPS de Netlify y probá de nuevo.');
    return;
  }

  button.disabled = true;
  button.classList.add('is-loading');
  status.textContent = 'Cifrando los resultados y generando códigos…';
  try {
    const { payload, codes } = await encryptAssignments(names, assignment, (done, total) => {
      status.textContent = `Protegiendo códigos… ${done}/${total}`;
    });
    const encoded = encodePayload(payload);
    const shareUrl = `${location.origin}${location.pathname}#d=${encoded}`;
    history.replaceState(null, '', shareUrl);
    $('resultsPanel').hidden = false;
    $('exclusionsPanel').hidden = true;
    $('participantsTitle').textContent = 'Participantes';
    $('prepareExclusions').disabled = true;
    $('participantsInput').readOnly = true;
    $('participantsInput').value = names.join('\n');
    $('participantsCount').textContent = `${names.length} participantes`;
    showCodes(codes, shareUrl);
    $('resultsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    status.textContent = '';
  } catch (error) {
    console.error(error);
    showError('drawError', 'No se pudo cifrar el sorteo en este navegador. Actualizá la página y volvé a intentarlo.');
    status.textContent = '';
  } finally {
    button.disabled = false;
    button.classList.remove('is-loading');
  }
}

function normalizeEnteredCode(raw) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 18) return null;
  const id = clean.slice(0, 2);
  const secret = clean.slice(2);
  if (!/^\d{2}$/.test(id)) return null;
  if ([...secret].some((char) => !CODE_ALPHABET.includes(char))) return null;
  return { id, code: clean.slice(0, 2) + '-' + secret.match(/.{4}/g).join('-') };
}

async function revealResult(event, payload) {
  event.preventDefault();
  showError('codeError', '');
  $('revealPanel').hidden = true;
  const parsed = normalizeEnteredCode($('accessCode').value);
  if (!parsed) {
    showError('codeError', 'Revisá el código. Debe tener el número de participante y los 16 caracteres que aparecen en tu invitación.');
    return;
  }
  const entry = payload.entries.find((item) => item.id === parsed.id);
  if (!entry) {
    showError('codeError', 'Código incorrecto. Verificá que estés usando el código que te enviaron.');
    return;
  }
  const button = $('revealButton');
  button.disabled = true;
  button.textContent = 'Comprobando código…';
  try {
    const key = await deriveEncryptionKey(parsed.code, base64UrlToBytes(entry.salt), payload.iterations);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64UrlToBytes(entry.iv) },
      key,
      base64UrlToBytes(entry.data)
    );
    const result = JSON.parse(new TextDecoder().decode(decrypted));
    if (typeof result.giver !== 'string' || typeof result.recipient !== 'string') throw new Error('Invalid result');
    $('recipientName').textContent = result.recipient;
    $('revealPanel').hidden = false;
    $('revealPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    showError('codeError', 'Ese código no corresponde a este sorteo. Revisá que hayas copiado el código completo.');
  } finally {
    button.disabled = false;
    button.textContent = 'Descubrir mi amigo invisible';
  }
}

function boot() {
  const payload = getPayloadFromUrl();
  if (location.hash.startsWith('#d=')) {
    if (!payload) {
      showParticipant(null);
    } else {
      showParticipant(payload);
      $('codeForm').addEventListener('submit', (event) => revealResult(event, payload));
      $('hideResult').addEventListener('click', () => {
        $('revealPanel').hidden = true;
        $('accessCode').value = '';
        $('accessCode').focus();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      $('accessCode').addEventListener('input', () => showError('codeError', ''));
    }
    return;
  }

  showOrganizer();
  $('participantsInput').value = DEFAULT_NAMES.join('\n');
  updateParticipantCount();
  $('participantsInput').addEventListener('input', () => {
    updateParticipantCount();
    $('exclusionsPanel').hidden = true; // obliga a rehacer las exclusiones si cambia la lista
  });
  $('prepareExclusions').addEventListener('click', () => {
    showError('participantsError', '');
    try {
      const names = parseNames();
      renderExclusionCards(names);
      $('exclusionsPanel').hidden = false;
      $('exclusionsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      showError('participantsError', error.message);
    }
  });
  $('createDraw').addEventListener('click', handleCreateDraw);
  $('copyLink').addEventListener('click', () => copyText($('shareUrl').value, 'Enlace copiado'));
  $('downloadCodes').addEventListener('click', downloadCodesFile);
  $('copyAllCodes').addEventListener('click', () => {
    const text = [`ENLACE: ${$('shareUrl').value}`, '', ...currentCodes.map(({ name, code }) => `${name}: ${code}`)].join('\n');
    copyText(text, 'Enlace y códigos copiados');
  });
  $('newDraw').addEventListener('click', () => {
    if (!confirm('¿Crear otro sorteo? El enlace y los códigos actuales dejarán de ser válidos.')) return;
    history.replaceState(null, '', `${location.origin}${location.pathname}`);
    window.location.reload();
  });
}

boot();
