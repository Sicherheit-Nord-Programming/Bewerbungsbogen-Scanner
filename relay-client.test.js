import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';

import {
  bytesToBase64url,
  callRelay,
  callRelayWithRecovery,
  decryptStaticBootstrap,
  deriveCompactStaticPairing,
  disposePreparedCapture,
  ensureCaptureChunks,
  importCaptureKey,
  importStaticPairingKey,
  isPdfCapableCaptureSlot,
  PLAIN_CAPTURE_IV_BASE64URL,
  prepareEncryptedCapture,
  preparePlainCapture,
  releaseCaptureChunks,
  RelayError,
  uploadChunksConcurrently,
  uploadChunksWithBatchFallback,
  uploadResumablePayload,
  waitForStaticSession,
} from './relay-client.js';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const DRIVE_UPLOAD_URL =
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=test-session';

test('direct Drive upload sends raw bytes without Google credentials', async () => {
  const bytes = Uint8Array.from([1, 2, 3, 4]);
  let observed;
  await uploadResumablePayload(DRIVE_UPLOAD_URL, bytes, {
    fetchImpl: async (url, options) => {
      observed = { url, options };
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(observed.url, DRIVE_UPLOAD_URL);
  assert.equal(observed.options.method, 'PUT');
  assert.equal(observed.options.credentials, 'omit');
  assert.equal(observed.options.referrerPolicy, 'no-referrer');
  assert.deepEqual([...observed.options.body], [...bytes]);
  assert.deepEqual(observed.options.headers, {
    'Content-Type': 'application/octet-stream',
  });
});

test('direct Drive upload resumes after a lost response at the confirmed offset', async () => {
  const bytes = Uint8Array.from([1, 2, 3, 4, 5, 6]);
  const calls = [];
  await uploadResumablePayload(DRIVE_UPLOAD_URL, bytes, {
    fetchImpl: async (_url, options) => {
      calls.push(options);
      if (calls.length === 1) throw new TypeError('network interrupted');
      if (calls.length === 2) {
        return new Response(null, {
          status: 308,
          headers: { Range: 'bytes=0-2' },
        });
      }
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[1].headers['Content-Range'], 'bytes */6');
  assert.equal(calls[2].headers['Content-Range'], 'bytes 3-5/6');
  assert.deepEqual([...calls[2].body], [4, 5, 6]);
});

test('large Drive upload sends aligned chunks until the final partial chunk', async () => {
  const chunkBytes = 256 * 1024;
  const fullChunks = 5;
  const bytes = new Uint8Array(chunkBytes * fullChunks + 17);
  const calls = [];
  const progress = [];
  await uploadResumablePayload(DRIVE_UPLOAD_URL, bytes, {
    chunkBytes,
    onProgress: (confirmed, total) => progress.push([confirmed, total]),
    fetchImpl: async (_url, options) => {
      calls.push(options);
      if (calls.length <= fullChunks) {
        return new Response(null, {
          status: 308,
          headers: { Range: `bytes=0-${calls.length * chunkBytes - 1}` },
        });
      }
      return new Response('{}', { status: 201 });
    },
  });
  assert.deepEqual(
    calls.map(({ headers, body }) => [headers['Content-Range'], body.length]),
    [
      ...Array.from({ length: fullChunks }, (_value, index) => [
        `bytes ${index * chunkBytes}-${(index + 1) * chunkBytes - 1}/${bytes.length}`,
        chunkBytes,
      ]),
      [`bytes ${fullChunks * chunkBytes}-${bytes.length - 1}/${bytes.length}`, 17],
    ],
  );
  assert.deepEqual(
    progress,
    [
      ...Array.from({ length: fullChunks + 1 }, (_value, index) => [
        index * chunkBytes,
        bytes.length,
      ]),
      [bytes.length, bytes.length],
    ],
  );
});

test('real Fetch returns Drive 308 acknowledgements to the resumable client', async (t) => {
  const chunkBytes = 256 * 1024;
  const bytes = new Uint8Array(chunkBytes + 7);
  const received = [];
  const server = createServer(async (request, response) => {
    const body = [];
    for await (const chunk of request) body.push(chunk);
    received.push({
      range: request.headers['content-range'],
      length: Buffer.concat(body).length,
    });
    if (received.length === 1) {
      response.writeHead(308, { Range: `bytes=0-${chunkBytes - 1}` });
    } else {
      response.writeHead(200);
    }
    response.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const localUrl = `http://127.0.0.1:${server.address().port}/upload`;
  await uploadResumablePayload(DRIVE_UPLOAD_URL, bytes, {
    chunkBytes,
    fetchImpl: (_url, init) => fetch(localUrl, init),
  });
  assert.deepEqual(received, [
    { range: `bytes 0-${chunkBytes - 1}/${bytes.length}`, length: chunkBytes },
    { range: `bytes ${chunkBytes}-${bytes.length - 1}/${bytes.length}`, length: 7 },
  ]);
});

test('chunked Drive upload resumes at the confirmed byte after an interrupted PUT', async () => {
  const chunkBytes = 256 * 1024;
  const bytes = new Uint8Array(chunkBytes * 2 + 5);
  const calls = [];
  await uploadResumablePayload(DRIVE_UPLOAD_URL, bytes, {
    chunkBytes,
    fetchImpl: async (_url, options) => {
      calls.push(options);
      if (calls.length === 1) throw new TypeError('network interrupted');
      if (calls.length === 2) {
        return new Response(null, {
          status: 308,
          headers: { Range: `bytes=0-${chunkBytes / 2 - 1}` },
        });
      }
      if (calls.length === 3) {
        return new Response(null, {
          status: 308,
          headers: { Range: `bytes=0-${chunkBytes + chunkBytes / 2 - 1}` },
        });
      }
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(calls[1].headers['Content-Range'], `bytes */${bytes.length}`);
  assert.equal(
    calls[2].headers['Content-Range'],
    `bytes ${chunkBytes / 2}-${chunkBytes + chunkBytes / 2 - 1}/${bytes.length}`,
  );
  assert.equal(calls[2].body.length, chunkBytes);
  assert.equal(calls[3].body.length, chunkBytes / 2 + 5);
});

test('direct Drive upload rejects a different host before sending bytes', async () => {
  let called = false;
  await assert.rejects(
    uploadResumablePayload(
      'https://example.com/upload/drive/v3/files?uploadType=resumable&upload_id=x',
      Uint8Array.of(1),
      {
        fetchImpl: async () => {
          called = true;
        },
      },
    ),
    (error) => error instanceof RelayError && error.code === 'invalid-response',
  );
  assert.equal(called, false);
});

test('a queued capture retains raw bytes and materializes legacy chunks only on demand', async () => {
  const prepared = await preparePlainCapture({
    sessionId: SESSION_ID,
    phoneSession: 'phone',
    side: 'resume',
    protocolVersion: '2',
    jpegBytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]),
    width: 1400,
    height: 1980,
    includeChunks: false,
  });
  assert.equal(prepared.chunks, null);
  const expectedChunks = prepared.manifest.totalChunks;
  assert.equal(ensureCaptureChunks(prepared).length, expectedChunks);
  releaseCaptureChunks(prepared);
  assert.equal(prepared.chunks, null);
  assert.equal(ensureCaptureChunks(prepared).length, expectedChunks);
  disposePreparedCapture(prepared);
  assert.ok(prepared.payload.every((byte) => byte === 0));
});

test('schema 4 sends portrait ID image bytes unchanged after its separate JPEG preview', async () => {
  const preview = Uint8Array.from([0xff, 0xd8, 0x31, 0x32, 0xff, 0xd9]);
  const original = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x77, 0x88, 0x99,
  ]);
  const expectedOriginal = original.slice();
  const prepared = await preparePlainCapture({
    sessionId: SESSION_ID,
    phoneSession: 'phone',
    side: 'identity-document-000001',
    protocolVersion: '2',
    jpegBytes: preview,
    originalBytes: original,
    originalMime: 'image/png',
    fileName: 'hochformat-ausweis.png',
    width: 900,
    height: 1200,
    includeChunks: false,
  });
  const headerLength = new DataView(prepared.payload.buffer).getUint32(0, false);
  const header = JSON.parse(
    new TextDecoder().decode(prepared.payload.subarray(4, 4 + headerLength)),
  );
  assert.equal(header.schemaVersion, 4);
  assert.equal(header.mime, 'image/png');
  assert.equal(header.fileName, 'hochformat-ausweis.png');
  assert.equal(header.previewBytes, 6);
  assert.equal(header.originalBytes, expectedOriginal.length);
  assert.deepEqual([header.width, header.height], [900, 1200]);
  assert.deepEqual(
    prepared.payload.subarray(
      4 + headerLength + header.previewBytes,
      4 + headerLength + header.previewBytes + header.originalBytes,
    ),
    expectedOriginal,
  );
  assert.ok(original.every((byte) => byte === 0));
  assert.ok(preview.every((byte) => byte === 0));
  disposePreparedCapture(prepared);
});

test('compact QR derives the static station and pairing key without retaining the code', async () => {
  const compactCode = Uint8Array.from(
    { length: 16 },
    (_value, index) => index + 1,
  );
  const expectedCode = Buffer.from(compactCode);
  const expectedStationId = createHash('sha256')
    .update('SN-ID-COMPACT-STATION/v1|', 'utf8')
    .update(expectedCode)
    .digest('hex');
  const expectedPairingBytes = createHash('sha256')
    .update('SN-ID-COMPACT-PAIRING/v1|', 'utf8')
    .update(expectedCode)
    .digest();
  const expectedPairingKey = await crypto.subtle.importKey(
    'raw',
    expectedPairingBytes,
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const { stationId, pairingKey } =
    await deriveCompactStaticPairing(compactCode);
  assert.equal(stationId, expectedStationId);
  assert.ok(compactCode.every((byte) => byte === 0));

  const iv = Uint8Array.from({ length: 12 }, (_value, index) => index + 7);
  const plaintext = new TextEncoder().encode('compact pairing proof');
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    expectedPairingKey,
    plaintext,
  );
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    pairingKey,
    ciphertext,
  );
  assert.equal(new TextDecoder().decode(decrypted), 'compact pairing proof');
  expectedCode.fill(0);
  expectedPairingBytes.fill(0);
  plaintext.fill(0);
});

test('HTTP relay uses the preflight-free envelope contract exactly', async () => {
  let observed;
  const payload = await callRelay(
    'https://script.google.com/macros/s/example/exec',
    'claim',
    { sessionId: SESSION_ID, uploadCapability: 'u', phoneSession: 'p' },
    {
      fetchImpl: async (url, options) => {
        observed = { url, options };
        return new Response(
          JSON.stringify({
            schemaVersion: 1,
            action: 'claim',
            status: 'claimed',
            expiresAt: 1_900_000_000_000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    },
  );
  assert.equal(payload.status, 'claimed');
  assert.equal(observed.url, 'https://script.google.com/macros/s/example/exec');
  assert.equal(observed.options.method, 'POST');
  assert.equal(observed.options.redirect, 'follow');
  assert.equal(observed.options.credentials, 'omit');
  assert.deepEqual(observed.options.headers, {
    'Content-Type': 'text/plain;charset=UTF-8',
  });
  assert.deepEqual(JSON.parse(observed.options.body), {
    schemaVersion: 1,
    action: 'claim',
    request: {
      sessionId: SESSION_ID,
      uploadCapability: 'u',
      phoneSession: 'p',
    },
  });
});

test('terminal relay failures without a public server message request a fresh QR scan', async () => {
  await assert.rejects(
    callRelay(
      'https://script.google.com/macros/s/example/exec',
      'upload',
      { sessionId: SESSION_ID },
      {
        fetchImpl: async () =>
          Response.json({
            schemaVersion: 1,
            action: 'upload',
            status: 'failed',
            code: 'not-found',
            retryable: false,
          }),
      },
    ),
    (error) =>
      error?.code === 'not-found' &&
      error?.retryable === false &&
      error?.message ===
        'Die Scan-Verbindung ist nicht mehr gültig. Bitte scannen Sie den QR-Code am Laptop erneut.',
  );
});

test('retryable relay interruptions recover with the exact same request', async () => {
  const request = {
    sessionId: SESSION_ID,
    uploadCapability: 'U'.repeat(43),
    phoneSession: 'P'.repeat(43),
  };
  const requestBodies = [];
  const waits = [];
  let attempts = 0;
  const result = await callRelayWithRecovery(
    'https://script.google.com/macros/s/example/exec',
    'claim',
    request,
    {
      fetchImpl: async (_url, options) => {
        attempts += 1;
        requestBodies.push(options.body);
        if (attempts <= 4) throw new Error('temporary mobile network loss');
        return Response.json({
          schemaVersion: 1,
          action: 'claim',
          status: 'claimed',
          expiresAt: 1_900_000_000_000,
        });
      },
      waitImpl: async (milliseconds) => waits.push(milliseconds),
    },
  );
  assert.equal(result.status, 'claimed');
  assert.equal(attempts, 5);
  assert.deepEqual(waits, [900, 900]);
  assert.equal(new Set(requestBodies).size, 1);
  assert.deepEqual(JSON.parse(requestBodies[0]).request, request);
});

test('terminal relay failures are never hidden behind recovery retries', async () => {
  let attempts = 0;
  const waits = [];
  await assert.rejects(
    callRelayWithRecovery(
      'https://script.google.com/macros/s/example/exec',
      'claim',
      {
        sessionId: SESSION_ID,
        uploadCapability: 'U'.repeat(43),
        phoneSession: 'P'.repeat(43),
      },
      {
        fetchImpl: async () => {
          attempts += 1;
          return Response.json({
            schemaVersion: 1,
            action: 'claim',
            status: 'failed',
            code: 'expired',
            retryable: false,
          });
        },
        waitImpl: async (milliseconds) => waits.push(milliseconds),
      },
    ),
    (error) => error?.code === 'expired' && error?.retryable === false,
  );
  assert.equal(attempts, 1);
  assert.deepEqual(waits, []);
});

test('static station discovery polls only while waiting and returns the available bootstrap', async () => {
  const stationId = 'a'.repeat(64);
  const responses = [
    {
      schemaVersion: 1,
      action: 'discover',
      status: 'waiting',
    },
    {
      schemaVersion: 1,
      action: 'discover',
      status: 'available',
      sessionId: SESSION_ID,
      expiresAt: 1_900_000_000_000,
      bootstrapIvBase64url: 'A'.repeat(16),
      bootstrapCiphertextBase64url: 'B'.repeat(64),
    },
  ];
  const requests = [];
  const waits = [];
  const result = await waitForStaticSession(
    'https://script.google.com/macros/s/example/exec',
    stationId,
    {
      fetchImpl: async (_url, options) => {
        requests.push(JSON.parse(options.body));
        return new Response(JSON.stringify(responses.shift()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
      waitImpl: async (milliseconds) => waits.push(milliseconds),
    },
  );
  assert.equal(result.status, 'available');
  assert.equal(result.sessionId, SESSION_ID);
  assert.deepEqual(waits, [1_500]);
  assert.deepEqual(requests, [
    {
      schemaVersion: 1,
      action: 'discover',
      request: { stationId },
    },
    {
      schemaVersion: 1,
      action: 'discover',
      request: { stationId },
    },
  ]);
});

test('static discovery sends the exact authenticated resume proof only when both fields are valid', async () => {
  const stationId = 'b'.repeat(64);
  const phoneSession = 'P'.repeat(43);
  let observedRequest;
  const result = await waitForStaticSession(
    'https://script.google.com/macros/s/example/exec',
    stationId,
    {
      resumeSessionId: SESSION_ID,
      phoneSession,
      fetchImpl: async (_url, options) => {
        observedRequest = JSON.parse(options.body).request;
        return Response.json({
          schemaVersion: 1,
          action: 'discover',
          status: 'available',
          sessionId: SESSION_ID,
          expiresAt: 1_900_000_000_000,
          bootstrapIvBase64url: 'A'.repeat(16),
          bootstrapCiphertextBase64url: 'B'.repeat(64),
        });
      },
    },
  );
  assert.equal(result.sessionId, SESSION_ID);
  assert.deepEqual(observedRequest, {
    stationId,
    resumeSessionId: SESSION_ID,
    phoneSession,
  });

  await assert.rejects(
    waitForStaticSession(
      'https://script.google.com/macros/s/example/exec',
      stationId,
      { resumeSessionId: SESSION_ID },
    ),
    /Wiederaufnahme-Nachweis/,
  );
});

test('static bootstrap decrypts only with station, session and documents-v2 AAD', async () => {
  const stationId = 'a'.repeat(64);
  const pairingBytes = Uint8Array.from(
    { length: 32 },
    (_value, index) => index + 1,
  );
  const encryptionKeyBytes = Uint8Array.from(pairingBytes);
  const pairingKey = await importStaticPairingKey(pairingBytes);
  assert.ok(pairingBytes.every((byte) => byte === 0));
  const encryptionKey = await crypto.subtle.importKey(
    'raw',
    encryptionKeyBytes,
    'AES-GCM',
    false,
    ['encrypt'],
  );
  encryptionKeyBytes.fill(0);
  const payload = {
    v: '2',
    s: SESSION_ID,
    u: 'U'.repeat(43),
    k: 'K'.repeat(43),
    e: 'https://script.google.com/macros/s/example/exec',
  };
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const iv = Uint8Array.from({ length: 12 }, (_value, index) => index + 3);
  const aad = new TextEncoder().encode(
    `SN-ID-STATIC-BOOTSTRAP/v1|${stationId}|${SESSION_ID}|documents-v2`,
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      encryptionKey,
      plaintext,
    ),
  );
  const decrypted = await decryptStaticBootstrap({
    key: pairingKey,
    stationId,
    sessionId: SESSION_ID,
    bootstrapIvBase64url: bytesToBase64url(iv),
    bootstrapCiphertextBase64url: bytesToBase64url(ciphertext),
  });
  assert.deepEqual(decrypted, payload);

  const legacyAad = new TextEncoder().encode(
    `SN-ID-STATIC-BOOTSTRAP/v1|${stationId}|${SESSION_ID}`,
  );
  const legacyCiphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: legacyAad,
        tagLength: 128,
      },
      encryptionKey,
      plaintext,
    ),
  );
  await assert.rejects(
    decryptStaticBootstrap({
      key: pairingKey,
      stationId,
      sessionId: SESSION_ID,
      bootstrapIvBase64url: bytesToBase64url(iv),
      bootstrapCiphertextBase64url: bytesToBase64url(legacyCiphertext),
    }),
    (error) => error?.code === 'invalid-bootstrap',
  );
  plaintext.fill(0);
  iv.fill(0);
  aad.fill(0);
  legacyAad.fill(0);
  ciphertext.fill(0);
  legacyCiphertext.fill(0);
});

test('AES-GCM payload decrypts to the versioned header and exact JPEG bytes', async () => {
  const keyBytes = Uint8Array.from({ length: 32 }, (_value, index) => index);
  const decryptKeyBytes = Uint8Array.from(keyBytes);
  const key = await importCaptureKey(keyBytes);
  assert.ok(keyBytes.every((byte) => byte === 0));
  const decryptKey = await crypto.subtle.importKey(
    'raw',
    decryptKeyBytes,
    'AES-GCM',
    false,
    ['decrypt'],
  );
  decryptKeyBytes.fill(0);
  const jpegBytes = Uint8Array.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const expectedJpeg = Uint8Array.from(jpegBytes);
  const iv = Uint8Array.from({ length: 12 }, (_value, index) => index + 1);
  const prepared = await prepareEncryptedCapture({
    key,
    sessionId: SESSION_ID,
    phoneSession: 'P'.repeat(43),
    side: 'front',
    jpegBytes,
    width: 1_600,
    height: 1_009,
    capturedAt: '2026-09-29T10:00:00.000Z',
    fixedIv: iv,
  });
  assert.ok(jpegBytes.every((byte) => byte === 0));
  const aad = new TextEncoder().encode(`SN-ID-CAPTURE/v1|${SESSION_ID}|front`);
  const plaintext = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad,
        tagLength: 128,
      },
      decryptKey,
      prepared.ciphertext,
    ),
  );
  const headerLength = new DataView(
    plaintext.buffer,
    plaintext.byteOffset,
    plaintext.byteLength,
  ).getUint32(0, false);
  const header = JSON.parse(
    new TextDecoder().decode(plaintext.subarray(4, 4 + headerLength)),
  );
  assert.equal(header.schemaVersion, 1);
  assert.equal(header.sessionId, SESSION_ID);
  assert.equal(header.side, 'front');
  assert.equal(header.mime, 'image/jpeg');
  assert.deepEqual(plaintext.subarray(4 + headerLength), expectedJpeg);
  plaintext.fill(0);
  aad.fill(0);
  const uploadedChunks = prepared.chunks;
  disposePreparedCapture(prepared);
  assert.ok(prepared.ciphertext.every((byte) => byte === 0));
  assert.ok(uploadedChunks.every((chunk) => chunk === ''));
  assert.equal(prepared.chunks, null);
});

test('current captures send the versioned container without AES encryption', async () => {
  const jpegBytes = Uint8Array.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const expectedJpeg = Uint8Array.from(jpegBytes);
  const prepared = await preparePlainCapture({
    sessionId: SESSION_ID,
    phoneSession: 'P'.repeat(43),
    side: 'front',
    jpegBytes,
    width: 1_600,
    height: 1_009,
    capturedAt: '2026-11-26T10:00:00.000Z',
  });

  assert.ok(jpegBytes.every((byte) => byte === 0));
  assert.equal(prepared.manifest.ivBase64url, PLAIN_CAPTURE_IV_BASE64URL);
  assert.equal(
    prepared.manifest.ciphertextSha256,
    createHash('sha256').update(prepared.payload).digest('hex'),
  );
  assert.deepEqual(
    Buffer.from(prepared.chunks.join(''), 'base64'),
    Buffer.from(prepared.payload),
  );
  const headerLength = new DataView(
    prepared.payload.buffer,
    prepared.payload.byteOffset,
    prepared.payload.byteLength,
  ).getUint32(0, false);
  const header = JSON.parse(
    new TextDecoder().decode(prepared.payload.subarray(4, 4 + headerLength)),
  );
  assert.equal(header.schemaVersion, 1);
  assert.equal(header.sessionId, SESSION_ID);
  assert.equal(header.side, 'front');
  assert.deepEqual(prepared.payload.subarray(4 + headerLength), expectedJpeg);

  const uploadedChunks = prepared.chunks;
  disposePreparedCapture(prepared);
  assert.ok(prepared.payload.every((byte) => byte === 0));
  assert.ok(uploadedChunks.every((chunk) => chunk === ''));
  assert.equal(prepared.chunks, null);
});

test('version-2 capture binds the document slot into the v2 header and AAD', async () => {
  const keyBytes = Uint8Array.from(
    { length: 32 },
    (_value, index) => 31 - index,
  );
  const decryptKeyBytes = Uint8Array.from(keyBytes);
  const key = await importCaptureKey(keyBytes);
  const decryptKey = await crypto.subtle.importKey(
    'raw',
    decryptKeyBytes,
    'AES-GCM',
    false,
    ['decrypt'],
  );
  decryptKeyBytes.fill(0);
  const iv = Uint8Array.from({ length: 12 }, (_value, index) => index + 9);
  const prepared = await prepareEncryptedCapture({
    key,
    sessionId: SESSION_ID,
    phoneSession: 'P'.repeat(43),
    side: 'passport-data',
    protocolVersion: '2',
    jpegBytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]),
    width: 1_600,
    height: 1_126,
    capturedAt: '2026-10-05T10:00:00.000Z',
    fixedIv: iv,
  });
  const aad = new TextEncoder().encode(
    `SN-ID-CAPTURE/v2|${SESSION_ID}|passport-data`,
  );
  const plaintext = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad,
        tagLength: 128,
      },
      decryptKey,
      prepared.ciphertext,
    ),
  );
  const headerLength = new DataView(plaintext.buffer).getUint32(0, false);
  const header = JSON.parse(
    new TextDecoder().decode(plaintext.subarray(4, 4 + headerLength)),
  );
  assert.equal(header.schemaVersion, 2);
  assert.equal(header.side, 'passport-data');
  plaintext.fill(0);
  aad.fill(0);
  disposePreparedCapture(prepared);
});

test('encrypted captures retain the 64 KiB client chunk ceiling required by Apps Script CacheService', async () => {
  const key = await importCaptureKey(new Uint8Array(32));
  const jpegBytes = new Uint8Array(180_000);
  jpegBytes.fill(0x5a);
  const prepared = await prepareEncryptedCapture({
    key,
    sessionId: SESSION_ID,
    phoneSession: 'P'.repeat(43),
    side: 'front',
    jpegBytes,
    width: 2_000,
    height: 1_261,
    capturedAt: '2026-10-16T10:00:00.000Z',
    fixedIv: new Uint8Array(12),
  });
  assert.ok(prepared.chunks.length > 1);
  assert.ok(prepared.chunks.every((chunk) => chunk.length <= 64 * 1024));
  assert.equal(prepared.manifest.totalChunks, prepared.chunks.length);
  disposePreparedCapture(prepared);
});

test('chunk upload uses at most four workers and reports only completed chunks', async () => {
  const gates = Array.from({ length: 5 }, () => Promise.withResolvers());
  const started = [];
  const progress = [];
  let active = 0;
  let maximumActive = 0;

  const transfer = uploadChunksConcurrently(
    ['zero', 'one', 'two', 'three', 'four'],
    async (index, chunk) => {
      started.push([index, chunk]);
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await gates[index].promise;
      active -= 1;
    },
    {
      maxConcurrency: 4,
      onProgress: (completed, total) => progress.push([completed, total]),
    },
  );

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started, [
    [0, 'zero'],
    [1, 'one'],
    [2, 'two'],
    [3, 'three'],
  ]);
  assert.deepEqual(progress, []);

  gates[2].resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started.at(-1), [4, 'four']);
  assert.deepEqual(progress, [[1, 5]]);

  gates[0].resolve();
  gates[1].resolve();
  gates[3].resolve();
  gates[4].resolve();
  await transfer;

  assert.equal(maximumActive, 4);
  assert.deepEqual(
    started.map(([index]) => index).sort((left, right) => left - right),
    [0, 1, 2, 3, 4],
  );
  assert.deepEqual(progress, [
    [1, 5],
    [2, 5],
    [3, 5],
    [4, 5],
    [5, 5],
  ]);
});

test('chunk upload stops scheduling after a failure and waits for its running sibling', async () => {
  const sibling = Promise.withResolvers();
  const failure = Promise.withResolvers();
  const expectedError = new Error('upload failed');
  const started = [];
  let settled = false;

  const observed = uploadChunksConcurrently(
    ['zero', 'one', 'must-not-start'],
    async (index) => {
      started.push(index);
      if (index === 0) await sibling.promise;
      else if (index === 1) {
        await failure.promise;
        throw expectedError;
      }
    },
    { maxConcurrency: 2 },
  ).then(
    () => {
      settled = true;
      return null;
    },
    (error) => {
      settled = true;
      return error;
    },
  );

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started, [0, 1]);
  failure.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(settled, false);
  assert.deepEqual(started, [0, 1]);

  sibling.resolve();
  assert.equal(await observed, expectedError);
  assert.equal(settled, true);
  assert.deepEqual(started, [0, 1]);
});

test('batch upload groups unchanged chunks into fewer requests and counts completed chunks', async () => {
  const chunks = Array.from(
    { length: 17 },
    (_value, index) => `chunk-${index}`,
  );
  const batches = [];
  const singles = [];
  const progress = [];
  const supported = await uploadChunksWithBatchFallback(
    chunks,
    async (batch) => batches.push(batch),
    async (index) => singles.push(index),
    { onProgress: (completed, total) => progress.push([completed, total]) },
  );

  assert.equal(supported, true);
  assert.equal(batches.length, 3);
  assert.deepEqual(
    batches.map((batch) => batch.length),
    [8, 8, 1],
  );
  assert.deepEqual(
    batches.flat(),
    chunks.map((chunkBase64, index) => ({
      index,
      chunkBase64,
    })),
  );
  assert.deepEqual(singles, []);
  assert.deepEqual(progress, [
    [8, 17],
    [16, 17],
    [17, 17],
  ]);
});

test('one accepted batch completes a small file without scheduling an empty remainder', async () => {
  for (const chunkCount of [2, 8]) {
    const chunks = Array.from(
      { length: chunkCount },
      (_value, index) => `chunk-${index}`,
    );
    const batches = [];
    const progress = [];
    const supported = await uploadChunksWithBatchFallback(
      chunks,
      async (batch) => batches.push(batch),
      async () => {
        throw new Error('single-chunk fallback must not run');
      },
      { onProgress: (completed, total) => progress.push([completed, total]) },
    );
    assert.equal(supported, true);
    assert.deepEqual(batches, [
      chunks.map((chunkBase64, index) => ({
        index,
        chunkBase64,
      })),
    ]);
    assert.deepEqual(progress, [[chunkCount, chunkCount]]);
  }
});

test('advertised batch support starts all photo batches in one network round', async () => {
  const chunks = Array.from(
    { length: 17 },
    (_value, index) => `chunk-${index}`,
  );
  const gates = Array.from({ length: 3 }, () => Promise.withResolvers());
  const started = [];
  const transfer = uploadChunksWithBatchFallback(
    chunks,
    async (batch) => {
      const group = started.length;
      started.push(batch.map(({ index }) => index));
      await gates[group].promise;
    },
    async () => {
      throw new Error('single-chunk fallback must not run');
    },
    { confirmedBatchSupport: true },
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started, [
    [0, 1, 2, 3, 4, 5, 6, 7],
    [8, 9, 10, 11, 12, 13, 14, 15],
    [16],
  ]);
  gates.forEach((gate) => gate.resolve());
  assert.equal(await transfer, true);
});

test('advertised batch support resends all chunks after a mixed-relay rejection', async () => {
  const chunks = Array.from(
    { length: 10 },
    (_value, index) => `chunk-${index}`,
  );
  const staged = new Map();
  let unsupported = false;
  const supported = await uploadChunksWithBatchFallback(
    chunks,
    async (batch) => {
      batch.forEach(({ index, chunkBase64 }) => staged.set(index, chunkBase64));
      if (batch[0].index === 0) {
        throw new RelayError('Unbekannte Aktion', false, 'invalid-response');
      }
    },
    async (index, chunkBase64) => staged.set(index, chunkBase64),
    {
      confirmedBatchSupport: true,
      onBatchUnsupported: () => {
        unsupported = true;
      },
    },
  );
  assert.equal(supported, false);
  assert.equal(unsupported, true);
  assert.deepEqual(
    [...staged.entries()].sort(([left], [right]) => left - right),
    chunks.map((chunk, index) => [index, chunk]),
  );
});

test('batch upload falls back after one old-relay rejection and keeps that decision on retry', async () => {
  const chunks = Array.from(
    { length: 10 },
    (_value, index) => `chunk-${index}`,
  );
  const singles = [];
  let batchRequests = 0;
  let batchSupported = true;
  const oldRelay = async (_url, options) => {
    const { action } = JSON.parse(options.body);
    if (action === 'upload-batch') batchRequests += 1;
    return new Response(
      JSON.stringify({
        schemaVersion: 1,
        action: action === 'upload-batch' ? '' : action,
        status: action === 'upload-batch' ? 'failed' : 'received',
        code: action === 'upload-batch' ? 'invalid-response' : undefined,
        retryable: false,
      }),
      { status: 200 },
    );
  };
  const uploadBatch = async (batch) =>
    callRelay(
      'https://script.google.com/macros/s/example/exec',
      'upload-batch',
      { chunks: batch },
      { fetchImpl: oldRelay },
    );
  const uploadChunk = async (index, chunk) => {
    singles.push([index, chunk]);
    await callRelay(
      'https://script.google.com/macros/s/example/exec',
      'upload',
      { index, chunk },
      { fetchImpl: oldRelay },
    );
  };
  const options = {
    onBatchUnsupported: () => {
      batchSupported = false;
    },
    onProgress: () => {},
  };

  batchSupported = await uploadChunksWithBatchFallback(
    chunks,
    uploadBatch,
    uploadChunk,
    { ...options, allowBatch: batchSupported },
  );
  assert.equal(batchSupported, false);
  assert.equal(batchRequests, 1);
  assert.deepEqual(
    singles,
    chunks.map((chunk, index) => [index, chunk]),
  );

  await uploadChunksWithBatchFallback(chunks, uploadBatch, uploadChunk, {
    ...options,
    allowBatch: batchSupported,
  });
  assert.equal(batchRequests, 1);
  assert.equal(singles.length, 20);
});

test('batch upload does not hide a genuine relay failure behind the fallback', async () => {
  let singleCalls = 0;
  await assert.rejects(
    uploadChunksWithBatchFallback(
      ['a', 'b'],
      async () => {
        throw new RelayError('Sitzung abgelaufen', false, 'unauthorized');
      },
      async () => {
        singleCalls += 1;
      },
    ),
    (error) => error instanceof RelayError && error.code === 'unauthorized',
  );
  assert.equal(singleCalls, 0);
});

test('fallback resends every chunk even if a rejected batch staged some first', async () => {
  const chunks = Array.from(
    { length: 10 },
    (_value, index) => `chunk-${index}`,
  );
  const staged = new Map();
  const supported = await uploadChunksWithBatchFallback(
    chunks,
    async (batch) => {
      batch.slice(0, 3).forEach(({ index, chunkBase64 }) => {
        staged.set(index, chunkBase64);
      });
      throw new RelayError('Batch-Antwort ungültig', false, 'invalid-response');
    },
    async (index, chunkBase64) => {
      staged.set(index, chunkBase64);
    },
  );
  assert.equal(supported, false);
  assert.deepEqual(
    [...staged.entries()].sort(([left], [right]) => left - right),
    chunks.map((chunk, index) => [index, chunk]),
  );
});

test('CV PDF and JPEG preview share one authenticated container and input bytes are erased', async () => {
  const rawKey = new Uint8Array(32).fill(17);
  const decryptKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    'AES-GCM',
    false,
    ['decrypt'],
  );
  const key = await importCaptureKey(rawKey);
  const jpeg = new Uint8Array([255, 216, 10, 255, 217]);
  const pdf = new TextEncoder().encode('%PDF-1.7\npage one\npage two\n%%EOF');
  const expected = pdf.slice();
  const prepared = await prepareEncryptedCapture({
    key,
    sessionId: SESSION_ID,
    phoneSession: 'phone',
    side: 'resume',
    protocolVersion: '2',
    jpegBytes: jpeg,
    pdfBytes: pdf,
    width: 1400,
    height: 1980,
    fixedIv: new Uint8Array(12).fill(9),
  });
  assert.ok(pdf.every((byte) => byte === 0));
  assert.ok(jpeg.every((byte) => byte === 0));
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: new Uint8Array(12).fill(9),
        additionalData: new TextEncoder().encode(
          `SN-ID-CAPTURE/v2|${SESSION_ID}|resume`,
        ),
        tagLength: 128,
      },
      decryptKey,
      prepared.ciphertext,
    ),
  );
  const length = new DataView(plain.buffer).getUint32(0, false);
  const header = JSON.parse(
    new TextDecoder().decode(plain.subarray(4, 4 + length)),
  );
  assert.equal(header.schemaVersion, 3);
  assert.equal(header.mime, 'application/pdf');
  assert.equal(header.previewBytes, 5);
  assert.deepEqual(plain.subarray(4 + length + header.previewBytes), expected);
  plain.fill(0);
  disposePreparedCapture(prepared);
});

test('Führungszeugnis PDF uses the CV container bound to its own slot and erases the inputs', async () => {
  const rawKey = new Uint8Array(32).fill(23);
  const decryptKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    'AES-GCM',
    false,
    ['decrypt'],
  );
  const key = await importCaptureKey(rawKey);
  const jpeg = new Uint8Array([255, 216, 11, 12, 255, 217]);
  const pdf = new TextEncoder().encode(
    '%PDF-1.7\nzeugnis seite eins\nzeugnis seite zwei\n%%EOF',
  );
  const expected = pdf.slice();
  const iv = new Uint8Array(12).fill(5);
  const prepared = await prepareEncryptedCapture({
    key,
    sessionId: SESSION_ID,
    phoneSession: 'phone',
    side: 'police-certificate',
    protocolVersion: '2',
    jpegBytes: jpeg,
    pdfBytes: pdf,
    width: 1400,
    height: 1980,
    fixedIv: iv,
  });
  assert.equal(prepared.side, 'police-certificate');
  assert.ok(pdf.every((byte) => byte === 0));
  assert.ok(jpeg.every((byte) => byte === 0));
  // The AAD binds the ciphertext to the slot: a CV slot cannot open it.
  await assert.rejects(() =>
    crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(
          `SN-ID-CAPTURE/v2|${SESSION_ID}|resume`,
        ),
        tagLength: 128,
      },
      decryptKey,
      prepared.ciphertext,
    ),
  );
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(
          `SN-ID-CAPTURE/v2|${SESSION_ID}|police-certificate`,
        ),
        tagLength: 128,
      },
      decryptKey,
      prepared.ciphertext,
    ),
  );
  const length = new DataView(plain.buffer).getUint32(0, false);
  const header = JSON.parse(
    new TextDecoder().decode(plain.subarray(4, 4 + length)),
  );
  assert.equal(header.schemaVersion, 3);
  assert.equal(header.side, 'police-certificate');
  assert.equal(header.mime, 'application/pdf');
  assert.equal(header.previewBytes, 6);
  assert.equal(header.width, 1400);
  assert.equal(header.height, 1980);
  assert.deepEqual(
    plain.subarray(4 + length, 4 + length + header.previewBytes),
    new Uint8Array([255, 216, 11, 12, 255, 217]),
  );
  assert.deepEqual(plain.subarray(4 + length + header.previewBytes), expected);
  plain.fill(0);
  disposePreparedCapture(prepared);
});

test('a PDF stays refused for every other slot and outside protocol v2', async () => {
  const key = await importCaptureKey(new Uint8Array(32).fill(29));
  for (const [side, protocolVersion] of [
    ['tax-id', '2'],
    ['id-front', '2'],
    ['passport-data', '2'],
    ['passport-photo', '2'],
    ['health-front', '2'],
    ['health-back', '2'],
    ['bank-card', '2'],
    ['driving-license-front', '2'],
    ['qualification-certificate-000000', '2'],
    ['police-certificate', '1'],
    ['resume', '1'],
    ['health-insurance-document', '1'],
  ]) {
    const jpeg = new Uint8Array([255, 216, 255, 217]);
    const pdf = new TextEncoder().encode('%PDF-1.7\n%%EOF');
    await assert.rejects(
      () =>
        prepareEncryptedCapture({
          key,
          sessionId: SESSION_ID,
          phoneSession: 'phone',
          side,
          protocolVersion,
          jpegBytes: jpeg,
          pdfBytes: pdf,
          width: 1400,
          height: 1980,
          fixedIv: new Uint8Array(12).fill(3),
        }),
      /PDF ist für dieses Dokument nicht erlaubt/,
      `${side} v${protocolVersion}`,
    );
    assert.ok(pdf.every((byte) => byte === 0));
    assert.ok(jpeg.every((byte) => byte === 0));
  }
});

test('complete PDFs travel for every full-page slot that the desktop accepts as PDF', async () => {
  const { transfersCompletePdf } = await import('./file-capture.js');
  const key = await importCaptureKey(new Uint8Array(32).fill(31));
  const slots = [
    'identity-document-000001',
    'registration-certificate',
    'registration-certificate-000001',
    'social-security-number',
    'tax-number',
    'health-insurance-document',
    'bank-proof',
    'qualification-certificate-000001',
    'qualification-certificate-000002',
  ];
  for (const side of slots) {
    assert.equal(isPdfCapableCaptureSlot(side), true, side);
    const jpeg = new Uint8Array([255, 216, 1, 255, 217]);
    const pdf = new TextEncoder().encode('%PDF-1.7\n%%EOF');
    const prepared = await prepareEncryptedCapture({
      key,
      sessionId: SESSION_ID,
      phoneSession: 'phone',
      side,
      protocolVersion: '2',
      jpegBytes: jpeg,
      pdfBytes: pdf,
      width: 1400,
      height: 1980,
      fixedIv: new Uint8Array(12).fill(4),
    });
    assert.equal(prepared.side, side);
    disposePreparedCapture(prepared);
  }
  // The phone renderer and the encryption step agree on every slot.
  for (const side of [
    ...slots,
    'resume',
    'police-certificate',
    'tax-id',
    'id-front',
    'id-back',
    'passport-data',
    'passport-photo',
    'health-front',
    'health-back',
    'bank-card',
    'driving-license-front',
    'driving-license-back',
  ]) {
    assert.equal(
      isPdfCapableCaptureSlot(side),
      transfersCompletePdf(side),
      side,
    );
  }
});
