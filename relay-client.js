const CHUNK_CHARACTERS = 64 * 1024;
const DRIVE_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
const DRIVE_UPLOAD_CHUNK_ALIGNMENT = 256 * 1024;
const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;
const MAX_ORIGINAL_CAPTURE_BYTES = 34 * 1024 * 1024;
const CONSENT_VERSION = 'id-copy-consent-de-v1';
export const PLAIN_CAPTURE_TRANSPORT = 'plain-v1';
export const PLAIN_CAPTURE_IV_BASE64URL = 'U04tUExBSU4tVjEh';
const COMPACT_STATION_DOMAIN = 'SN-ID-COMPACT-STATION/v1|';
const COMPACT_PAIRING_DOMAIN = 'SN-ID-COMPACT-PAIRING/v1|';
const STATIC_BOOTSTRAP_AAD_DOMAIN = 'SN-ID-STATIC-BOOTSTRAP/v1|';
const STATIC_DISCOVERY_INTERVAL_MS = 1_500;
const SESSION_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const STATION_PATTERN = /^[a-f0-9]{64}$/;
const CAPABILITY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export class RelayError extends Error {
  constructor(message, retryable = false, code = 'service-unavailable') {
    super(message);
    this.name = 'RelayError';
    this.retryable = Boolean(retryable);
    this.code = code;
  }
}

export function bytesToBase64url(bytes) {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function base64urlToBytes(value) {
  if (typeof value !== 'string' || !BASE64URL_PATTERN.test(value)) {
    throw new Error('invalid-base64url');
  }
  const base64 =
    value.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (bytesToBase64url(bytes) !== value) {
    bytes.fill(0);
    throw new Error('invalid-base64url');
  }
  return bytes;
}

export function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

export function createPhoneSession(cryptoApi = globalThis.crypto) {
  const bytes = cryptoApi.getRandomValues(new Uint8Array(32));
  try {
    return bytesToBase64url(bytes);
  } finally {
    bytes.fill(0);
  }
}

export async function importCaptureKey(
  keyBytes,
  cryptoApi = globalThis.crypto,
) {
  try {
    return await cryptoApi.subtle.importKey('raw', keyBytes, 'AES-GCM', false, [
      'encrypt',
    ]);
  } finally {
    keyBytes.fill(0);
  }
}

export async function importStaticPairingKey(
  keyBytes,
  cryptoApi = globalThis.crypto,
) {
  try {
    if (!(keyBytes instanceof Uint8Array) || keyBytes.length !== 32) {
      throw new TypeError('Der statische QR-Schlüssel ist ungültig.');
    }
    return await cryptoApi.subtle.importKey('raw', keyBytes, 'AES-GCM', false, [
      'decrypt',
    ]);
  } finally {
    keyBytes?.fill?.(0);
  }
}

function compactDerivationInput(domain, compactCodeBytes) {
  const domainBytes = new TextEncoder().encode(domain);
  const input = new Uint8Array(domainBytes.length + compactCodeBytes.length);
  input.set(domainBytes);
  input.set(compactCodeBytes, domainBytes.length);
  domainBytes.fill(0);
  return input;
}

export async function deriveCompactStaticPairing(
  compactCodeBytes,
  cryptoApi = globalThis.crypto,
) {
  let stationInput;
  let pairingInput;
  let stationDigest;
  let pairingDigest;
  try {
    if (
      !(compactCodeBytes instanceof Uint8Array) ||
      compactCodeBytes.length !== 16
    ) {
      throw new TypeError('Der kompakte QR-Code ist ungültig.');
    }
    stationInput = compactDerivationInput(
      COMPACT_STATION_DOMAIN,
      compactCodeBytes,
    );
    pairingInput = compactDerivationInput(
      COMPACT_PAIRING_DOMAIN,
      compactCodeBytes,
    );
    stationDigest = new Uint8Array(
      await cryptoApi.subtle.digest('SHA-256', stationInput),
    );
    pairingDigest = new Uint8Array(
      await cryptoApi.subtle.digest('SHA-256', pairingInput),
    );
    const stationId = hex(stationDigest);
    const pairingKey = await importStaticPairingKey(pairingDigest, cryptoApi);
    pairingDigest = null;
    return { stationId, pairingKey };
  } finally {
    compactCodeBytes?.fill?.(0);
    stationInput?.fill?.(0);
    pairingInput?.fill?.(0);
    stationDigest?.fill?.(0);
    pairingDigest?.fill?.(0);
  }
}

export async function callRelay(
  endpoint,
  action,
  request,
  { fetchImpl = globalThis.fetch, timeoutMs = 30_000 } = {},
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        mode: 'cors',
        redirect: 'follow',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ schemaVersion: 1, action, request }),
        signal: controller.signal,
      });
    } catch (error) {
      throw new RelayError(
        error?.name === 'AbortError'
          ? 'Der Dienst antwortet nicht. Bitte erneut versuchen.'
          : 'Der Dienst ist vorübergehend nicht erreichbar.',
        true,
        error?.name === 'AbortError' ? 'timeout' : 'network',
      );
    }
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new RelayError(
        'Der Dienst hat keine gültige Antwort geliefert.',
        true,
        'invalid-response',
      );
    }
    if (!response.ok) {
      throw new RelayError(
        payload?.message || 'Der Dienst ist nicht erreichbar.',
        response.status >= 500,
        payload?.code || `http-${response.status}`,
      );
    }
    if (
      payload?.schemaVersion !== 1 ||
      payload?.action !== action ||
      typeof payload?.status !== 'string'
    ) {
      throw new RelayError(
        'Der Dienst hat einen unerwarteten Status geliefert.',
        false,
        'invalid-response',
      );
    }
    if (payload.status === 'failed') {
      throw new RelayError(
        payload.message ||
          (payload.retryable
            ? 'Die Übertragung wurde unterbrochen. Bitte erneut versuchen.'
            : 'Die Scan-Verbindung ist nicht mehr gültig. Bitte scannen Sie den QR-Code am Laptop erneut.'),
        payload.retryable,
        payload.code,
      );
    }
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

export async function callRelayWithOneRetry(
  endpoint,
  action,
  request,
  options,
) {
  try {
    return await callRelay(endpoint, action, request, options);
  } catch (error) {
    if (!(error instanceof RelayError) || !error.retryable) throw error;
    return callRelay(endpoint, action, request, options);
  }
}

function checkedDriveUploadUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new RelayError(
      'Die Upload-Adresse ist ungültig.',
      false,
      'invalid-response',
    );
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'www.googleapis.com' ||
    url.pathname !== '/upload/drive/v3/files' ||
    url.searchParams.get('uploadType') !== 'resumable' ||
    !url.searchParams.get('upload_id') ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new RelayError(
      'Die Upload-Adresse ist ungültig.',
      false,
      'invalid-response',
    );
  }
  return url.href;
}

function uploadedOffset(response, totalBytes) {
  const range = response.headers.get('Range');
  if (!range) return 0;
  const match = /^bytes=0-(\d+)$/.exec(range);
  const lastByte = match ? Number(match[1]) : NaN;
  if (!Number.isSafeInteger(lastByte) || lastByte >= totalBytes) {
    throw new RelayError(
      'Der Upload-Status ist ungültig.',
      false,
      'invalid-response',
    );
  }
  return lastByte + 1;
}

async function driveUploadRequest(
  uploadUrl,
  headers,
  body,
  { fetchImpl, timeoutMs },
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(uploadUrl, {
      method: 'PUT',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      // Drive uses HTTP 308 as a successful chunk acknowledgement. Fetch
      // rejects that response with redirect: 'error', even without Location.
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      headers,
      ...(body === null ? {} : { body }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

/** Upload raw capture bytes directly to a private Drive resumable session. */
export async function uploadResumablePayload(
  uploadUrl,
  bytes,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = 180_000,
    maxAttempts = 4,
    shouldContinue = () => true,
    chunkBytes = DRIVE_UPLOAD_CHUNK_BYTES,
    onProgress = () => {},
  } = {},
) {
  const safeUrl = checkedDriveUploadUrl(uploadUrl);
  if (!(bytes instanceof Uint8Array) || bytes.length < 1) {
    throw new TypeError('Die Aufnahme ist unvollständig.');
  }
  if (
    !Number.isSafeInteger(maxAttempts) ||
    maxAttempts < 1 ||
    maxAttempts > 8
  ) {
    throw new TypeError('Die Zahl der Upload-Versuche ist ungültig.');
  }
  if (
    !Number.isSafeInteger(chunkBytes) ||
    chunkBytes < DRIVE_UPLOAD_CHUNK_ALIGNMENT ||
    chunkBytes % DRIVE_UPLOAD_CHUNK_ALIGNMENT !== 0 ||
    typeof onProgress !== 'function'
  ) {
    throw new TypeError('Die Upload-Stückgröße ist ungültig.');
  }
  let offset = 0;
  let failures = 0;
  onProgress(0, bytes.length);
  while (offset < bytes.length && failures < maxAttempts && shouldContinue()) {
    const end = Math.min(offset + chunkBytes, bytes.length);
    try {
      const response = await driveUploadRequest(
        safeUrl,
        {
          'Content-Type': 'application/octet-stream',
          ...(bytes.length > chunkBytes || offset > 0
            ? {
                'Content-Range': `bytes ${offset}-${end - 1}/${bytes.length}`,
              }
            : {}),
        },
        bytes.subarray(offset, end),
        { fetchImpl, timeoutMs },
      );
      if (response.status === 200 || response.status === 201) {
        onProgress(bytes.length, bytes.length);
        return;
      }
      if (response.status === 308) {
        const confirmed = uploadedOffset(response, bytes.length);
        if (confirmed > offset) {
          offset = confirmed;
          failures = 0;
          onProgress(offset, bytes.length);
          continue;
        }
      }
      if (response.status === 404 || response.status === 410) {
        throw new RelayError(
          'Die Upload-Sitzung ist abgelaufen. Bitte erneut versuchen.',
          true,
          'upload-session-expired',
        );
      }
      if (
        response.status !== 308 &&
        response.status < 500 &&
        response.status !== 429
      ) {
        throw new RelayError(
          'Die Aufnahme konnte nicht hochgeladen werden.',
          false,
          `upload-http-${response.status}`,
        );
      }
    } catch (error) {
      if (error instanceof RelayError) throw error;
    }
    if (!shouldContinue()) break;
    try {
      const status = await driveUploadRequest(
        safeUrl,
        { 'Content-Range': `bytes */${bytes.length}` },
        null,
        { fetchImpl, timeoutMs },
      );
      if (status.status === 200 || status.status === 201) {
        onProgress(bytes.length, bytes.length);
        return;
      }
      if (status.status === 308) {
        const confirmed = uploadedOffset(status, bytes.length);
        if (confirmed > offset) {
          offset = confirmed;
          failures = 0;
          onProgress(offset, bytes.length);
        } else {
          offset = confirmed;
          failures += 1;
        }
        continue;
      }
      if (status.status === 404 || status.status === 410) {
        throw new RelayError(
          'Die Upload-Sitzung ist abgelaufen. Bitte erneut versuchen.',
          true,
          'upload-session-expired',
        );
      }
      if (status.status < 500 && status.status !== 429) {
        throw new RelayError(
          'Der Upload-Status ist ungültig.',
          false,
          `upload-http-${status.status}`,
        );
      }
    } catch (error) {
      if (error instanceof RelayError) throw error;
    }
    failures += 1;
  }
  throw new RelayError(
    'Die Verbindung wurde unterbrochen. Bitte bei „Fertig“ erneut versuchen.',
    true,
    'upload-interrupted',
  );
}

export async function uploadChunksConcurrently(
  chunks,
  uploadChunk,
  { maxConcurrency = 4, onProgress = () => {} } = {},
) {
  if (!Array.isArray(chunks) || chunks.length < 1) {
    throw new TypeError('Die Aufnahme ist unvollständig.');
  }
  if (typeof uploadChunk !== 'function') {
    throw new TypeError('Die Upload-Funktion ist ungültig.');
  }
  if (!Number.isSafeInteger(maxConcurrency) || maxConcurrency < 1) {
    throw new TypeError('Die Upload-Parallelität ist ungültig.');
  }
  if (typeof onProgress !== 'function') {
    throw new TypeError('Die Fortschrittsfunktion ist ungültig.');
  }

  let nextIndex = 0;
  let completed = 0;
  let firstError = null;
  const workerCount = Math.min(maxConcurrency, chunks.length);

  async function worker() {
    while (!firstError) {
      const index = nextIndex;
      if (index >= chunks.length) return;
      nextIndex += 1;
      try {
        await uploadChunk(index, chunks[index]);
        completed += 1;
        onProgress(completed, chunks.length);
      } catch (error) {
        firstError ??= error;
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  if (firstError) throw firstError;
}

/**
 * A newer relay accepts several unchanged 64-KiB Base64 chunks in one
 * request. If support has not been confirmed, probe only the first group so
 * an older relay rejects at most one request. A relay that advertised batch
 * support can receive all groups concurrently without the probe delay.
 */
export async function uploadChunksWithBatchFallback(
  chunks,
  uploadBatch,
  uploadChunk,
  {
    allowBatch = true,
    confirmedBatchSupport = false,
    batchSize = 8,
    batchConcurrency = 4,
    chunkConcurrency = 8,
    onProgress = () => {},
    onBatchUnsupported = () => {},
  } = {},
) {
  if (!Array.isArray(chunks) || chunks.length < 1) {
    throw new TypeError('Die Aufnahme ist unvollständig.');
  }
  if (typeof uploadBatch !== 'function' || typeof uploadChunk !== 'function') {
    throw new TypeError('Die Upload-Funktion ist ungültig.');
  }
  if (!Number.isSafeInteger(batchSize) || batchSize < 2 || batchSize > 8) {
    throw new TypeError('Die Batch-Größe ist ungültig.');
  }
  const uploadOneByOne = async (progressFloor = 0) => {
    await uploadChunksConcurrently(chunks, uploadChunk, {
      maxConcurrency: chunkConcurrency,
      onProgress: (completed, total) =>
        onProgress(Math.max(progressFloor, completed), total),
    });
  };
  if (!allowBatch || chunks.length === 1) {
    await uploadOneByOne();
    return allowBatch;
  }

  const batches = [];
  for (let offset = 0; offset < chunks.length; offset += batchSize) {
    batches.push(
      chunks.slice(offset, offset + batchSize).map((chunkBase64, index) => ({
        index: offset + index,
        chunkBase64,
      })),
    );
  }

  let completed = 0;
  const uploadGroup = async (batch) => {
    await uploadBatch(batch);
    completed += batch.length;
    onProgress(completed, chunks.length);
  };
  try {
    if (!confirmedBatchSupport) await uploadGroup(batches[0]);
    const remaining = confirmedBatchSupport ? batches : batches.slice(1);
    if (remaining.length) {
      await uploadChunksConcurrently(
        remaining,
        async (_batchIndex, batch) => uploadGroup(batch),
        { maxConcurrency: batchConcurrency },
      );
    }
  } catch (error) {
    if (
      !(error instanceof RelayError) ||
      error.retryable ||
      !['invalid-response', 'too-large'].includes(error.code)
    ) {
      throw error;
    }
    onBatchUnsupported();
    await uploadOneByOne(completed);
    return false;
  }
  return true;
}

function discoveryWait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function callRelayWithRecovery(
  endpoint,
  action,
  request,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = 30_000,
    waitImpl = discoveryWait,
    shouldContinue = () => true,
    retryDelayMs = 900,
  } = {},
) {
  while (shouldContinue()) {
    try {
      const response = await callRelayWithOneRetry(endpoint, action, request, {
        fetchImpl,
        timeoutMs,
      });
      if (shouldContinue()) return response;
      break;
    } catch (error) {
      if (!(error instanceof RelayError) || !error.retryable) throw error;
      if (!shouldContinue()) break;
      await waitImpl(retryDelayMs);
    }
  }
  throw new RelayError('Die Verbindung wurde beendet.', false, 'cancelled');
}

export async function waitForStaticSession(
  endpoint,
  stationId,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = 30_000,
    intervalMs = STATIC_DISCOVERY_INTERVAL_MS,
    waitImpl = discoveryWait,
    shouldContinue = () => true,
    resumeSessionId = '',
    phoneSession = '',
  } = {},
) {
  if (!STATION_PATTERN.test(stationId)) {
    throw new TypeError('Die Scanner-Station ist ungültig.');
  }
  if (!Number.isFinite(intervalMs) || intervalMs < 0) {
    throw new TypeError('Das Abfrageintervall ist ungültig.');
  }
  const hasResumeProof = Boolean(resumeSessionId || phoneSession);
  if (
    hasResumeProof &&
    (!SESSION_PATTERN.test(resumeSessionId) ||
      !CAPABILITY_PATTERN.test(phoneSession))
  ) {
    throw new TypeError('Der Wiederaufnahme-Nachweis ist ungültig.');
  }
  const discoveryRequest = hasResumeProof
    ? { stationId, resumeSessionId, phoneSession }
    : { stationId };
  while (shouldContinue()) {
    const response = await callRelayWithRecovery(
      endpoint,
      'discover',
      discoveryRequest,
      {
        fetchImpl,
        timeoutMs,
        waitImpl,
        shouldContinue,
        retryDelayMs: intervalMs,
      },
    );
    if (response.status === 'waiting') {
      await waitImpl(intervalMs);
      continue;
    }
    if (
      response.status !== 'available' ||
      !SESSION_PATTERN.test(response.sessionId) ||
      !Number.isSafeInteger(response.expiresAt) ||
      typeof response.bootstrapIvBase64url !== 'string' ||
      typeof response.bootstrapCiphertextBase64url !== 'string'
    ) {
      throw new RelayError(
        'Der Dienst hat einen unerwarteten Status geliefert.',
        false,
        'invalid-response',
      );
    }
    return response;
  }
  throw new RelayError('Die Verbindung wurde beendet.', false, 'cancelled');
}

export async function decryptStaticBootstrap({
  key,
  stationId,
  sessionId,
  bootstrapIvBase64url,
  bootstrapCiphertextBase64url,
  cryptoApi = globalThis.crypto,
}) {
  if (
    !STATION_PATTERN.test(stationId) ||
    !SESSION_PATTERN.test(sessionId) ||
    typeof bootstrapIvBase64url !== 'string' ||
    bootstrapIvBase64url.length !== 16 ||
    typeof bootstrapCiphertextBase64url !== 'string' ||
    bootstrapCiphertextBase64url.length < 64 ||
    bootstrapCiphertextBase64url.length > 4_096
  ) {
    throw new RelayError(
      'Die sichere Sitzung ist unvollständig oder ungültig.',
      false,
      'invalid-bootstrap',
    );
  }

  let iv;
  let ciphertext;
  const aad = new TextEncoder().encode(
    `${STATIC_BOOTSTRAP_AAD_DOMAIN}${stationId}|${sessionId}|documents-v2`,
  );
  let plaintext;
  try {
    iv = base64urlToBytes(bootstrapIvBase64url);
    ciphertext = base64urlToBytes(bootstrapCiphertextBase64url);
    if (iv.length !== 12 || ciphertext.length < 32) {
      throw new Error('invalid-bootstrap-size');
    }
    plaintext = new Uint8Array(
      await cryptoApi.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: aad,
          tagLength: 128,
        },
        key,
        ciphertext,
      ),
    );
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(plaintext),
    );
  } catch {
    throw new RelayError(
      'Die sichere Sitzung konnte nicht entschlüsselt werden.',
      false,
      'invalid-bootstrap',
    );
  } finally {
    iv?.fill(0);
    ciphertext?.fill(0);
    plaintext?.fill(0);
    aad.fill(0);
  }
}

const PDF_CAPABLE_REPEATABLE_SLOT_PATTERN =
  /^(?:identity-document|registration-certificate|qualification-certificate)-(?!000000)[0-9]{6}$/u;
const PDF_CAPABLE_SLOTS = new Set([
  'resume',
  'police-certificate',
  'registration-certificate',
  'social-security-number',
  'tax-number',
  'health-insurance-document',
  'bank-proof',
]);

/**
 * Slots whose complete PDF may travel next to the JPEG preview in a schema-3
 * container. Mirrors file-capture.js transfersCompletePdf; the desktop accepts
 * PDFs for exactly these slots in every set that offers them. Card slots
 * (health, bank card, driving licence) stay image-only.
 */
export function isPdfCapableCaptureSlot(side) {
  return (
    typeof side === 'string' &&
    (PDF_CAPABLE_SLOTS.has(side) ||
      PDF_CAPABLE_REPEATABLE_SLOT_PATTERN.test(side))
  );
}

function createCaptureContainer({
  sessionId,
  side,
  protocolVersion,
  jpegBytes,
  pdfBytes,
  originalBytes,
  originalMime,
  fileName,
  width,
  height,
  capturedAt,
}) {
  if (protocolVersion !== '1' && protocolVersion !== '2') {
    pdfBytes?.fill(0);
    jpegBytes.fill(0);
    throw new TypeError('Die Scan-Protokollversion ist ungültig.');
  }
  if (pdfBytes && (!isPdfCapableCaptureSlot(side) || protocolVersion !== '2')) {
    pdfBytes.fill(0);
    jpegBytes.fill(0);
    throw new TypeError('PDF ist für dieses Dokument nicht erlaubt.');
  }
  if (originalBytes != null && !(originalBytes instanceof Uint8Array)) {
    jpegBytes.fill(0);
    throw new TypeError('Die Originaldatei ist unvollständig.');
  }
  if (originalBytes && (protocolVersion !== '2' || pdfBytes)) {
    originalBytes.fill(0);
    jpegBytes.fill(0);
    throw new TypeError('Das Originalformat ist für diesen Scan ungültig.');
  }
  if (
    originalBytes &&
    (originalBytes.length < 1 ||
      typeof originalMime !== 'string' ||
      typeof fileName !== 'string' ||
      fileName.length < 1 ||
      fileName.length > 255)
  ) {
    originalBytes?.fill(0);
    jpegBytes.fill(0);
    throw new TypeError('Die Originaldatei ist unvollständig.');
  }
  const schemaVersion = originalBytes ? 4 : pdfBytes ? 3 : Number(protocolVersion);
  const header = new TextEncoder().encode(
    JSON.stringify({
      schemaVersion,
      sessionId,
      side,
      mime: originalBytes
        ? originalMime
        : pdfBytes
          ? 'application/pdf'
          : 'image/jpeg',
      ...(originalBytes
        ? {
            fileName,
            originalBytes: originalBytes.length,
            previewBytes: jpegBytes.length,
          }
        : pdfBytes
          ? { previewBytes: jpegBytes.length }
          : {}),
      width,
      height,
      capturedAt,
      consent: { accepted: true, textVersion: CONSENT_VERSION },
    }),
  );
  const container = new Uint8Array(
    4 +
      header.length +
      jpegBytes.length +
      (originalBytes?.length || pdfBytes?.length || 0),
  );
  new DataView(container.buffer).setUint32(0, header.length, false);
  container.set(header, 4);
  container.set(jpegBytes, 4 + header.length);
  if (originalBytes) {
    container.set(originalBytes, 4 + header.length + jpegBytes.length);
  } else if (pdfBytes) {
    container.set(pdfBytes, 4 + header.length + jpegBytes.length);
  }
  return { container, header };
}

function chunkCapturePayload(payload) {
  const base64 = bytesToBase64(payload);
  const chunks = [];
  for (let offset = 0; offset < base64.length; offset += CHUNK_CHARACTERS) {
    chunks.push(base64.slice(offset, offset + CHUNK_CHARACTERS));
  }
  return chunks;
}

export function ensureCaptureChunks(prepared) {
  if (!prepared?.chunks) {
    const bytes = prepared?.payload ?? prepared?.ciphertext;
    if (!(bytes instanceof Uint8Array) || bytes.length < 1) {
      throw new TypeError('Die Aufnahme ist unvollständig.');
    }
    prepared.chunks = chunkCapturePayload(bytes);
  }
  return prepared.chunks;
}

export function releaseCaptureChunks(prepared) {
  prepared?.chunks?.fill('');
  if (prepared) prepared.chunks = null;
}

/**
 * Prepares the current clear-text relay format. The historical manifest field
 * names and the 12-byte marker are retained so this remains compatible with
 * already deployed schema-6 relay servers.
 */
export async function preparePlainCapture({
  sessionId,
  phoneSession,
  side,
  protocolVersion = '1',
  jpegBytes,
  pdfBytes = null,
  originalBytes = null,
  originalMime = null,
  fileName = null,
  width,
  height,
  capturedAt = new Date().toISOString(),
  cryptoApi = globalThis.crypto,
  includeChunks = true,
}) {
  const { container, header } = createCaptureContainer({
    sessionId,
    side,
    protocolVersion,
    jpegBytes,
    pdfBytes,
    originalBytes,
    originalMime,
    fileName,
    width,
    height,
    capturedAt,
  });
  let digest;
  try {
    if (
      container.length >
      (originalBytes ? MAX_ORIGINAL_CAPTURE_BYTES : MAX_CAPTURE_BYTES)
    ) {
      throw new Error(
        'Die Aufnahme ist zu groß. Bitte das Dokument etwas näher aufnehmen.',
      );
    }
    digest = new Uint8Array(
      await cryptoApi.subtle.digest('SHA-256', container),
    );
    const chunks = includeChunks ? chunkCapturePayload(container) : null;
    return {
      side,
      payload: container,
      chunks,
      manifest: {
        sessionId,
        phoneSession,
        side,
        totalChunks: Math.ceil(
          (Math.ceil(container.length / 3) * 4) / CHUNK_CHARACTERS,
        ),
        sizeBytes: container.length,
        // Kept for compatibility with the deployed relay contract. This is a
        // hash of the clear-text container, not encrypted bytes.
        ciphertextSha256: hex(digest),
        ivBase64url: PLAIN_CAPTURE_IV_BASE64URL,
      },
    };
  } catch (error) {
    container.fill(0);
    throw error;
  } finally {
    header.fill(0);
    jpegBytes.fill(0);
    pdfBytes?.fill(0);
    originalBytes?.fill(0);
    digest?.fill(0);
  }
}

export async function prepareEncryptedCapture({
  key,
  sessionId,
  phoneSession,
  side,
  protocolVersion = '1',
  jpegBytes,
  pdfBytes = null,
  originalBytes = null,
  originalMime = null,
  fileName = null,
  width,
  height,
  capturedAt = new Date().toISOString(),
  cryptoApi = globalThis.crypto,
  fixedIv,
  includeChunks = true,
}) {
  const { container: plain, header } = createCaptureContainer({
    sessionId,
    side,
    protocolVersion,
    jpegBytes,
    pdfBytes,
    originalBytes,
    originalMime,
    fileName,
    width,
    height,
    capturedAt,
  });
  const iv = fixedIv
    ? Uint8Array.from(fixedIv)
    : cryptoApi.getRandomValues(new Uint8Array(12));
  if (iv.length !== 12) {
    plain.fill(0);
    header.fill(0);
    jpegBytes.fill(0);
    pdfBytes?.fill(0);
    iv.fill(0);
    throw new TypeError('Der AES-GCM-Initialisierungsvektor ist ungültig.');
  }
  const aad = new TextEncoder().encode(
    `SN-ID-CAPTURE/v${protocolVersion}|${sessionId}|${side}`,
  );
  let ciphertext;
  let digest;
  try {
    ciphertext = new Uint8Array(
      await cryptoApi.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
        key,
        plain,
      ),
    );
    if (
      ciphertext.length >
      (originalBytes ? MAX_ORIGINAL_CAPTURE_BYTES : MAX_CAPTURE_BYTES)
    ) {
      ciphertext.fill(0);
      throw new Error(
        'Die Aufnahme ist zu groß. Bitte den Ausweis etwas näher aufnehmen.',
      );
    }
    digest = new Uint8Array(
      await cryptoApi.subtle.digest('SHA-256', ciphertext),
    );
    const chunks = includeChunks ? chunkCapturePayload(ciphertext) : null;
    return {
      side,
      ciphertext,
      chunks,
      manifest: {
        sessionId,
        phoneSession,
        side,
        totalChunks: Math.ceil(
          (Math.ceil(ciphertext.length / 3) * 4) / CHUNK_CHARACTERS,
        ),
        sizeBytes: ciphertext.length,
        ciphertextSha256: hex(digest),
        ivBase64url: bytesToBase64url(iv),
      },
    };
  } finally {
    plain.fill(0);
    header.fill(0);
    jpegBytes.fill(0);
    pdfBytes?.fill(0);
    originalBytes?.fill(0);
    aad.fill(0);
    iv.fill(0);
    if (digest) digest.fill(0);
  }
}

export function disposePreparedCapture(prepared) {
  if (!prepared) return;
  prepared.payload?.fill(0);
  prepared.ciphertext?.fill(0);
  releaseCaptureChunks(prepared);
  if (prepared.manifest) {
    prepared.manifest.phoneSession = '';
    prepared.manifest.ciphertextSha256 = '';
    prepared.manifest.ivBase64url = '';
  }
}
