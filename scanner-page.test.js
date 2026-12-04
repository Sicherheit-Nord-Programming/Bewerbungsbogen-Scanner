import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { createHash, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { preparePlainCapture } from './relay-client.js';
import { scannerSupportsOriginalFileTransfer } from './scanner-core.js';

const directory = new URL('./', import.meta.url);

test('local OCR runtime and German language model are pinned and self-hosted', async () => {
  const expectedHashes = new Map([
    [
      'ocr-v1/runtime/tesseract.esm.min.js',
      '64871d76c75609fd5413b88a8171e2ef40deedd77d5875ba23df104b2d05eb29',
    ],
    [
      'ocr-v1/runtime/worker.min.js',
      '576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d',
    ],
    [
      'ocr-v1/core/tesseract-core-lstm.wasm.js',
      'eef5f8b2f8e20e150680b20adaec4a60babafee3adbe8a94583c81fee46e8680',
    ],
    [
      'ocr-v1/core/tesseract-core-simd-lstm.wasm.js',
      'c58b46a4c796c0b8afccf77591d5b875b6896b45d402bbce8caa6f5362447b38',
    ],
    [
      'ocr-v1/core/tesseract-core-relaxedsimd-lstm.wasm.js',
      '861a536cf9ef8e63cb644d57bab39c388f37f7d6b6f60024b741c5f6b39a59b3',
    ],
    [
      'ocr-v1/lang/deu.traineddata.gz',
      '306c4280d0cbed46fbff727486bd43b92730181bae80f56941a091f363bdf28b',
    ],
  ]);

  for (const [relativePath, expectedHash] of expectedHashes) {
    const contents = await readFile(new URL(relativePath, directory));
    assert.equal(
      createHash('sha256').update(contents).digest('hex'),
      expectedHash,
      `${relativePath} must remain the reviewed dependency artifact`,
    );
  }

  const adapter = await readFile(
    new URL('document-recognizer.js', directory),
    'utf8',
  );
  assert.match(adapter, /\.\/ocr-v1\/runtime\/tesseract\.esm\.min\.js/);
  assert.match(adapter, /workerPath: WORKER_PATH/);
  assert.match(adapter, /corePath: CORE_PATH/);
  assert.match(adapter, /langPath: LANGUAGE_PATH/);
  assert.match(adapter, /parseOcrTsvLines/);
  assert.match(adapter, /\{ text: true, tsv: true \}/);
  assert.match(adapter, /let recognitionGeneration = 0/);
  assert.match(adapter, /assertCurrentRecognition\(generation\)/);
  assert.match(adapter, /export async function cancelDocumentRecognition\(\)/);
  assert.match(adapter, /const queuedBeforeCancellation = serialJob/);
  assert.doesNotMatch(adapter, /https?:\/\//);
});

test('document wizard keeps capture and file inputs distinct and uses local PDF rendering', async () => {
  const [html, script, fileCapture] = await Promise.all([
    readFile(new URL('index.html', directory), 'utf8'),
    readFile(new URL('scanner.js', directory), 'utf8'),
    readFile(new URL('file-capture.js', directory), 'utf8'),
  ]);
  assert.match(html, /id="wizard-camera"[^>]*>\s*Foto aufnehmen\s*</);
  assert.match(html, /id="wizard-file"/);
  assert.match(html, /id="wizard-file"[^>]*>\s*Datei hochladen\s*</);
  assert.match(html, /id="wizard-file-documents"[^>]*>\s*Dateien\s*</);
  assert.match(html, /id="wizard-file-media"[^>]*>\s*Fotos und Videos\s*</);
  assert.doesNotMatch(html, /Datei auswählen/);
  assert.doesNotMatch(html, /bis 6 MB/);
  assert.doesNotMatch(html, /wizard-file-hint/);
  assert.match(html, /id="capture-document"/);
  assert.match(html, /id="back-to-dashboard"[\s\S]*?>\s*Übersicht\s*</);
  assert.match(html, /id="torch-toggle"[\s\S]*?>\s*Licht an\s*</);
  const fileInput = html.match(/<input[^>]+id="wizard-file-input"[^>]*>/)?.[0];
  assert.ok(fileInput);
  assert.doesNotMatch(fileInput, /capture=/);
  assert.match(fileInput, /application\/pdf/);
  const mediaInput = html.match(
    /<input[^>]+id="wizard-media-input"[^>]*>/,
  )?.[0];
  assert.ok(mediaInput);
  assert.match(mediaInput, /accept="image\/\*"/);
  assert.doesNotMatch(mediaInput, /application\/pdf|capture=/);
  assert.match(
    html,
    /id="wizard-camera-input"[^>]+accept="image\/\*"[^>]+capture="environment"/,
  );
  assert.match(
    html,
    /id="wizard-selfie-input"[^>]+accept="image\/\*"[^>]+capture="user"/,
  );
  assert.match(html, /id="review-preview-open"/);
  assert.match(html, /<input id="consent" type="checkbox"\s*\/>/);
  assert.match(html, /id="use-capture"[^>]*disabled/);
  assert.match(html, /id="wizard-tax-type"/);
  assert.match(html, /id="upload-progress"[^>]+aria-hidden="true"[^>]+hidden/);
  // The upload bar belongs to relay transfers, never to the local demo.
  assert.ok(
    script.includes(
      'pendingConfirm || standalonePreviewActive || localOriginalQueue',
    ),
    'the original-file queue must not show a transfer bar before Fertig',
  );
  assert.match(
    html,
    /id="wizard-already-available"[^>]*>\s*Schon vorhanden\s*</,
  );
  assert.match(html, /id="tax-id-input-label"/);
  for (const documentId of [
    'identity-document',
    'passport-photo',
    'health-card',
    'bank-card',
    'registration-certificate',
    'social-security-number',
    'tax-number',
    'driving-license',
    'police-certificate',
    'qualification',
    'resume',
  ]) {
    assert.match(html, new RegExp(`data-document="${documentId}"`));
  }
  // The document card only names the document: no status pill below the
  // title, and tapping it never starts a capture. Only "Foto aufnehmen"
  // opens the native camera; a locally saved document can still be viewed.
  assert.doesNotMatch(html, /data-status|document-status/);
  assert.doesNotMatch(script, /\[data-status\]|definition\.description/);
  const cardClick = script.match(
    /elements\.documentList\.addEventListener\('click'[\s\S]*?\n\}\);/,
  )?.[0];
  assert.ok(cardClick);
  assert.match(cardClick, /showCompletedDocumentPreview\(current\)/);
  assert.match(cardClick, /hasCompletedDocumentPreview\(current\)/);
  assert.doesNotMatch(
    cardClick,
    /chooseWizardCamera|startDocument|openDocument|\.click\(\)/,
  );
  assert.match(
    script,
    /card\.classList\.toggle\('has-uploaded-photo', captured\);[\s\S]*?card\.disabled =\s+locked \|\|\s+alreadyAvailableDocumentIds\.has\(definition\.id\) \|\|\s+!previewable;/,
  );
  assert.doesNotMatch(html, /<figcaption/);
  assert.doesNotMatch(script, /function documentSlotLabel\(/);
  // The adaptive scanner accepts the rectangular item directly. There are
  // no card/document or back/additional-document choice buttons anymore.
  assert.doesNotMatch(html, /wizard-choice|Nachweis auswählen/);
  assert.doesNotMatch(
    script,
    /chooseWizardAlternative|identityNextStartsNewDocument|alternativeDocumentIds/,
  );
  assert.match(
    html,
    /class="wizard-next-actions"[\s\S]*?id="wizard-already-available"[\s\S]*?id="wizard-next"[\s\S]*?id="wizard-back"/,
  );
  assert.ok(
    html.indexOf('data-document="police-certificate"') <
      html.indexOf('data-document="qualification"') &&
      html.indexOf('data-document="qualification"') <
        html.indexOf('data-document="resume"'),
  );
  const legacyIdentityCard = html.match(
    /<button[^>]*data-document="identity-card"[^>]*>/,
  )?.[0];
  const legacyPassport = html.match(
    /<button[^>]*data-document="passport"[^>]*>/,
  )?.[0];
  assert.match(legacyIdentityCard || '', /hidden/);
  assert.match(legacyPassport || '', /hidden/);
  assert.match(html, /data-document="resume"/);
  assert.match(html, /data-document="police-certificate"/);
  // Same order as the wizard: Steuer-ID, Führungszeugnis, Lebenslauf.
  assert.ok(
    html.indexOf('data-document="tax-id"') <
      html.indexOf('data-document="police-certificate"'),
  );
  assert.ok(
    html.indexOf('data-document="police-certificate"') <
      html.indexOf('data-document="resume"'),
  );
  assert.doesNotMatch(
    html.match(/id="document-finish"[\s\S]*?<\/div>/)?.[0] || '',
    /id="dashboard-status"/,
  );
  assert.ok(
    html.indexOf('id="document-finish"') <
      html.indexOf('<nav class="wizard-navigation"'),
    'Fertig steht vor der Navigation, damit Zurück darunter erscheint',
  );
  assert.doesNotMatch(html, /Bereit zum Abschluss|Schritte bearbeitet/);
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src="https:/);
  assert.match(script, /const UPLOAD_CONCURRENCY = 8;/);
  assert.match(
    script,
    /batchUploadSupported = claimed\.supportsBatchUpload === true;/,
  );
  assert.match(
    script,
    /batchUploadSupported = await uploadChunksWithBatchFallback\(/,
  );
  assert.match(script, /confirmedBatchSupport: batchUploadSupported,/);
  assert.match(script, /void preloadPhoneFileRenderer\(\)\.catch/);
  assert.match(script, /ui\.status\(statusText\)/);
  assert.match(script, /Foto wird übertragen …/);
  assert.doesNotMatch(script, /ui\.status\(''\)/);
  assert.doesNotMatch(
    script,
    /Datei wird auf diesem Handy vorbereitet|Bei Bedarf können Sie|Wird vorbereitet|Wird hochgeladen|Wird bestätigt|Bereits übertragen/,
  );
  assert.doesNotMatch(html, /Sichere Verbindung wird hergestellt/);
  assert.doesNotMatch(html, /Übertragung abgeschlossen/);
  assert.doesNotMatch(
    script,
    /ui\.status\('Übertragung wird abgeschlossen …'\)/,
  );
  assert.match(fileCapture, /export function preloadPhoneFileRenderer\(\)/);
  assert.match(fileCapture, /const A4_OUTPUT_WIDTH = 1_200;/);
  assert.match(fileCapture, /const CARD_OUTPUT_WIDTH = 1_400;/);
  assert.match(fileCapture, /const FILE_JPEG_QUALITY = 0\.88;/);
  assert.match(fileCapture, /globalThis\.createImageBitmap/);
  assert.match(
    fileCapture,
    /resizeWidth: Math\.min\(dimensions\.width, canvas\.width\)/,
  );
  assert.match(
    fileCapture,
    /Promise\.all\(\[\s*preloadPhoneFileRenderer\(\),\s*file\.arrayBuffer\(\)/,
  );
});

test('portrait document scanner keeps the native camera view and adaptive edges', async () => {
  const [html, script, styles] = await Promise.all([
    readFile(new URL('index.html', directory), 'utf8'),
    readFile(new URL('scanner.js', directory), 'utf8'),
    readFile(new URL('styles.css', directory), 'utf8'),
  ]);
  assert.match(
    html,
    /id="viewport-meta"[\s\S]*?shrink-to-fit=no[\s\S]*?viewport-fit=cover/,
  );
  assert.match(script, /maximum-scale=1, user-scalable=no/);
  assert.match(script, /document\.addEventListener\('gesturestart'/);
  assert.match(script, /torchToggle\.addEventListener\('pointerdown'/);
  assert.match(script, /torchToggle\.addEventListener\('touchstart'/);
  assert.ok(
    script.indexOf('await waitForTorchUiPaint();') <
      script.indexOf('await track.applyConstraints'),
    'the yellow torch state must paint before the camera driver can block',
  );
  assert.doesNotMatch(
    styles,
    /torch-state-pulse/,
    'the pending camera driver must not make the control pulse or flicker',
  );

  const cameraStage = styles.match(/\.camera-stage \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(cameraStage, /--camera-viewport-width/);
  assert.match(cameraStage, /--camera-viewport-height/);
  assert.match(cameraStage, /touch-action: none/);
  const cameraVideo =
    styles.match(/\.camera-stage video \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(cameraVideo, /object-fit: contain/);
  assert.doesNotMatch(cameraVideo, /object-fit: cover/);
  assert.match(script, /width: \{ ideal: 1_920, max: 1_920 \}/);
  assert.match(script, /videoConstraints\.zoom = \{ ideal: 1 \}/);
  assert.match(script, /advanced: \[\{ zoom: 1 \}\]/);
  assert.doesNotMatch(
    script,
    /height: \{ ideal: innerHeight >= innerWidth/,
    'camera constraints must not request a viewport-shaped cropped stream',
  );
  assert.match(script, /const cameraView = containViewRect\(/);
  assert.match(html, /id="id-guide"\s+class="document-outline"/);
  assert.match(html, /id="document-outline-shade"/);
  assert.match(html, /id="document-outline-polygon"/);
  for (let index = 0; index < 4; index += 1) {
    assert.match(html, new RegExp(`id="document-corner-bracket-${index}"`));
    assert.match(
      html,
      new RegExp(
        `id="document-corner-${index}"[\\s\\S]*?data-document-corner="${index}"`,
      ),
    );
  }
  assert.match(html, /id="document-corner-loupe"/);
  assert.match(html, /class="camera-copy visually-hidden"/);
  assert.doesNotMatch(html, /guide-corner/);
  assert.match(styles, /\.document-outline polygon \{/);
  assert.match(styles, /\.document-outline-shade \{/);
  assert.match(styles, /\.document-corner-bracket \{/);
  assert.match(styles, /\.document-corner-loupe \{/);
  assert.match(styles, /\.document-outline\.is-ready polygon/);
  assert.match(styles, /\.document-outline\.is-guide polygon/);
  assert.match(styles, /\.document-corner-hit \{/);
  assert.match(styles, /\.document-shutter \{/);
  assert.match(styles, /touch-action: none/);
  assert.match(script, /beginDocumentCornerDrag/);
  assert.match(script, /moveDocumentCornerDrag/);
  assert.match(script, /applyDocumentCornerOffsets\(/);
  assert.match(script, /renderDefaultDocumentGuide\(\)/);
  assert.match(script, /documentQuadMatchesGuide\(/);
  assert.match(script, /documentQuadsAreConsistent\(/);
  assert.match(
    styles.match(/\.shade \{[\s\S]*?\n\}/)?.[0] || '',
    /display: none/,
  );
  assert.doesNotMatch(styles, /Handy bitte wieder hochkant halten/);

  assert.match(html, /id="capture-document"/);
  assert.match(
    html,
    /<button[\s\S]*?id="review-preview-open"[\s\S]*?aria-label="Aufnahme groß anzeigen"/,
  );
  assert.match(
    script,
    /reviewPreviewOpen\.addEventListener\('click', openReviewPreview\)/,
  );
  assert.match(
    styles.match(/\.preview-frame \{[\s\S]*?\n\}/)?.[0] || '',
    /cursor: zoom-in/,
  );
  assert.match(
    styles.match(/\.preview-frame \{[\s\S]*?\n\}/)?.[0] || '',
    /height: clamp\(220px, 42dvh, 360px\)/,
  );
  assert.match(
    styles.match(/#preview \{[\s\S]*?\n\}/)?.[0] || '',
    /object-fit: contain/,
  );
  assert.doesNotMatch(styles, /\.preview-frame\.is-original-photo/);
  assert.match(styles, /\.document-shutter\s*\{/);
  assert.doesNotMatch(
    styles,
    /\.camera-stage\.is-compact-landscape \.id-guide/,
  );
});

test('secure bootstrap fragment and TTL-bound resume capsule survive only the active static session', async () => {
  const bootstrapScript = await readFile(
    new URL('bootstrap-hash.js', directory),
    'utf8',
  );
  const stored = new Map();
  const localStorage = {
    getItem(key) {
      return stored.get(key) ?? null;
    },
    removeItem(key) {
      stored.delete(key);
    },
    setItem(key, value) {
      stored.set(key, String(value));
    },
  };
  const createWindow = ({
    redirecting = false,
    hash = '#vG0123456789ABCDEFGHIJ',
    hostname = 'sicherheit-nord-ausweisscan.web.app',
    search = '?source=qr',
  } = {}) => {
    const replacements = [];
    const location = {
      hash,
      hostname,
      pathname: '/scan',
      search,
    };
    const window = {
      location,
      localStorage,
      history: {
        replaceState(_state, _title, url) {
          replacements.push(url);
          location.hash = '';
        },
      },
    };
    if (redirecting) window.__SN_SCANNER_REDIRECTING__ = true;
    return { location, replacements, window };
  };

  const canonical = createWindow();
  runInNewContext(bootstrapScript, {
    window: canonical.window,
    URLSearchParams,
  });
  assert.equal(
    canonical.window.__SN_SCANNER_BOOTSTRAP_HASH__,
    '#vG0123456789ABCDEFGHIJ',
  );
  assert.equal(canonical.location.hash, '');
  assert.deepEqual(canonical.replacements, ['/scan?source=qr']);
  const resume = {
    stationId: 'a'.repeat(64),
    sessionId: '11111111-1111-4111-8111-111111111111',
    phoneSession: 'P'.repeat(43),
    bootstrapHash: '#vG0123456789ABCDEFGHIJ',
    expiresAt: Date.now() + 10 * 60_000,
  };
  assert.equal(canonical.window.__SN_SCANNER_RESUME__.save(resume), true);
  const serialized = JSON.parse(stored.get('sn-id-scanner.resume.v1'));
  assert.deepEqual(Object.keys(serialized).sort(), [
    'bootstrapHash',
    'expiresAt',
    'phoneSession',
    'schemaVersion',
    'sessionId',
    'stationId',
  ]);
  assert.equal('image' in serialized, false);
  assert.equal('bytes' in serialized, false);

  const reloaded = createWindow({ hash: '' });
  runInNewContext(bootstrapScript, {
    window: reloaded.window,
    URLSearchParams,
  });
  assert.equal(
    reloaded.window.__SN_SCANNER_BOOTSTRAP_HASH__,
    resume.bootstrapHash,
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(reloaded.window.__SN_SCANNER_RESUME__.load())),
    { schemaVersion: 1, ...resume },
  );
  assert.deepEqual(reloaded.replacements, []);

  const demo = createWindow({
    hash: '',
    hostname: 'sicherheit-nord-ausweisscan--scanner-test-a6dnfer6.web.app',
    search: '?demo=1',
  });
  runInNewContext(bootstrapScript, { window: demo.window, URLSearchParams });
  assert.equal(demo.window.__SN_SCANNER_BOOTSTRAP_HASH__, undefined);
  assert.deepEqual(demo.replacements, []);
  assert.deepEqual(
    JSON.parse(JSON.stringify(demo.window.__SN_SCANNER_RESUME__.load())),
    { schemaVersion: 1, ...resume },
    'Testmodus darf die bestehende echte Sitzung nicht löschen',
  );

  const liveDemoQuery = createWindow({ hash: '', search: '?demo=1' });
  runInNewContext(bootstrapScript, {
    window: liveDemoQuery.window,
    URLSearchParams,
  });
  assert.equal(
    liveDemoQuery.window.__SN_SCANNER_BOOTSTRAP_HASH__,
    resume.bootstrapHash,
  );

  serialized.expiresAt = Date.now() - 1;
  stored.set('sn-id-scanner.resume.v1', JSON.stringify(serialized));
  const expired = createWindow({ hash: '' });
  runInNewContext(bootstrapScript, { window: expired.window, URLSearchParams });
  assert.equal(expired.window.__SN_SCANNER_BOOTSTRAP_HASH__, undefined);
  assert.equal(stored.has('sn-id-scanner.resume.v1'), false);

  const legacy = createWindow({ redirecting: true });
  runInNewContext(bootstrapScript, { window: legacy.window, URLSearchParams });
  assert.equal(legacy.window.__SN_SCANNER_BOOTSTRAP_HASH__, undefined);
  assert.equal(legacy.location.hash, '#vG0123456789ABCDEFGHIJ');
  assert.deepEqual(legacy.replacements, []);
});

test('a dashboard return detaches an in-flight camera request from the next document', async () => {
  const scannerUrl = new URL('scanner.js', directory);
  const scannerCoreUrl = new URL('scanner-core.js', directory).href;
  const documentRecognizerCoreUrl = new URL(
    'document-recognizer-core.js',
    directory,
  ).href;
  const documentRecognizerStubUrl = `data:text/javascript;base64,${Buffer.from(`
export function warmDocumentRecognizer() { return Promise.resolve(true); }
export function recognizeDocumentCanvas() {
  return Promise.resolve({ accepted: false, reason: 'test stub' });
}
export function cancelDocumentRecognition() { return Promise.resolve(); }
export function disposeDocumentRecognizer() { return Promise.resolve(); }
`).toString('base64')}`;
  const fileCaptureStubUrl = `data:text/javascript;base64,${Buffer.from(`
export async function pickPhoneFiles() { return null; }
export async function preloadPhoneFileRenderer() {}
export async function readOriginalPhoneFile(file) {
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    mime: file.type,
    fileName: file.name,
  };
}
export async function renderPhoneFile(file, options) {
  const bytes = Uint8Array.from([255, 216, 255, 217]);
  return {
    blob: new Blob([bytes], { type: 'image/jpeg' }),
    bytes,
    width: options.outputWidth,
    height: Math.round(options.outputWidth / options.aspectRatio),
  };
}
`).toString('base64')}`;
  const relayClientUrl = new URL('relay-client.js', directory).href;
  const documentDetectorUrl = new URL('document-detector.js', directory).href;
  const documentScannerControllerUrl = new URL(
    'document-scanner-controller.js',
    directory,
  ).href;
  const source = await readFile(scannerUrl, 'utf8');
  const pageVersion = source.match(/const PAGE_VERSION = '([^']+)';/)?.[1];
  assert.ok(pageVersion);
  const instrumentedSource = source
    .replace(
      `from './scanner-core.js?v=${pageVersion}';`,
      `from ${JSON.stringify(scannerCoreUrl)};`,
    )
    .replace(
      `from './document-recognizer-core.js?v=${pageVersion}';`,
      `from ${JSON.stringify(documentRecognizerCoreUrl)};`,
    )
    .replace(
      `from './document-recognizer.js?v=${pageVersion}';`,
      `from ${JSON.stringify(documentRecognizerStubUrl)};`,
    )
    .replace(
      `from './relay-client.js?v=${pageVersion}';`,
      `from ${JSON.stringify(relayClientUrl)};`,
    )
    .replace(
      `from './file-capture.js?v=${pageVersion}';`,
      `from ${JSON.stringify(fileCaptureStubUrl)};`,
    )
    .replace(
      `from './document-detector.js?v=${pageVersion}';`,
      `from ${JSON.stringify(documentDetectorUrl)};`,
    )
    .replace(
      `from './document-scanner-controller.js?v=${pageVersion}';`,
      `from ${JSON.stringify(documentScannerControllerUrl)};`,
    )
    .replace(
      '? prepareWizardCameraPhoto(file, current, targetSlot)',
      '? globalThis.__scannerTestPrepareWizardCameraPhoto(file, current, targetSlot)',
    )
    .replace(
      'prepared: await prepareWizardCameraPhoto(',
      'prepared: await globalThis.__scannerTestPrepareWizardCameraPhoto(',
    )
    .replace(
      '    return preparePlainCapture(captureOptions);',
      '    return globalThis.__scannerTestPrepareCapturePayload(captureOptions);',
    )
    .replace(
      '  return prepareEncryptedCapture({ key: encryptionKey, ...captureOptions });',
      '  return globalThis.__scannerTestPrepareCapturePayload({ key: encryptionKey, ...captureOptions });',
    )
    .replace(
      '    await transferPreparedPayload(retryPayload, undefined, transferStatus);',
      '    await globalThis.__scannerTestTransferPreparedPayload(retryPayload, undefined, transferStatus);',
    )
    .replace(
      /await transferPreparedPayload(?=\(\s*prepared,\s*\{)/g,
      'await globalThis.__scannerTestTransferPreparedPayload',
    )
    .replace(
      '        : await detectDocumentInStill(',
      '        : await globalThis.__scannerTestDetectDocumentInStill(',
    )
    .replace(
      '    frozenCapture = freezeGuidedVideoFrame(guideWasGreen);',
      '    frozenCapture = globalThis.__scannerTestFreezeCapture(guideWasGreen);',
    )
    .replace(
      '      await waitForTorchUiPaint();',
      '      await globalThis.__scannerTestWaitForTorchUiPaint();',
    )
    .replace(
      /    const result = await produceCapture\(\r?\n      frozenCapture,\r?\n      capturedCameraGeneration,\r?\n    \);/,
      `    const result = await globalThis.__scannerTestProduceCapture(
      frozenCapture,
      capturedCameraGeneration,
    );`,
    )
    .replace(
      /\nvoid start\(\);\s*$/,
      `
export {
  advanceAfterFinalizedDocumentSlot,
  advanceWizard,
  backToDashboard,
  chooseWizardCamera,
  chooseWizardDocumentFile,
  chooseWizardFileUpload,
  chooseWizardMediaFile,
  applyWizardFile,
  applyWizardCameraPhoto,
  prepareWizardCameraPhoto,
  callScannerRelay,
  isStandalonePreviewMode,
  standalonePreviewActive,
  startStandalonePreview,
  updateReviewControls,
  useCapture,
  transferPreparedPayload,
  finishDocumentSession,
  capturePhoto,
  handlePageHide,
  handlePageShow,
  markResumeAlreadyAvailable,
  phoneViewportIsLandscape,
  requestCamera,
  requestNaturalPresentation,
  requestPortraitPostCapturePresentation,
  repeatCapture,
  requiresPostCaptureDocumentChecks,
  requiresStrictQualityCheck,
  resetTorchState,
  wizardFileConsentCopy,
  retryRejectedCapture,
  setTorch,
  setCameraViewportMode,
  startDocument,
  startNumberEntry,
  stopCamera,
  updatePhoneOrientation,
};
export function prepareOrientationLifecycleTest() {
  sessionClaimed = true;
  sessionClosed = false;
  state = 'scanning';
  elements.cameraStage.hidden = false;
  elements.countdown.textContent = '3';
  clearLandscapeRequirement();
}
export function orientationLifecycleState() {
  return {
    landscape: phoneViewportIsLandscape(),
    needsLandscape: elements.cameraStage.classList.contains('needs-landscape'),
    promptHidden: elements.rotatePhone.hidden,
    countdown: elements.countdown.textContent,
  };
}
export function cameraViewportLifecycleState() {
  return {
    locked: cameraViewportLocked,
    viewportContent: elements.viewportMeta.attributes.get('content'),
    width: elements.cameraStage.style['--camera-viewport-width'],
    height: elements.cameraStage.style['--camera-viewport-height'],
    landscape: elements.cameraStage.classList.contains('is-landscape'),
    compact: elements.cameraStage.classList.contains('is-compact-landscape'),
  };
}
export function numberEntryStageState() {
  return {
    headingHidden: elements.taxIdTitle.parentElement.hidden,
    title: elements.taxIdTitle.textContent,
    label: elements.taxIdInputLabel.textContent,
    formHidden: elements.taxIdForm.hidden,
  };
}
export function prepareDashboardLifecycleTest() {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  documentSetVersion = 4;
  sessionClaimed = true;
  sessionClosed = false;
  pendingConfirm = false;
  busy = false;
  selectionLocked = false;
  selectedDocumentIds.clear();
  clearQueuedDocumentCaptures();
  clearCompletedCapturePreviews();
  completedSlots.clear();
  deferredDocumentIds.clear();
  alreadyAvailableDocumentIds.clear();
  elements.dashboard.hidden = false;
  elements.complete.hidden = true;
  state = 'dashboard';
  renderDashboard();
}
export function wizardChromeState() {
  return {
    titleHidden: elements.dashboardTitle.classList.contains('visually-hidden'),
    title: elements.dashboardTitle.textContent,
    instructionHidden: elements.wizardInstruction.hidden,
    instruction: elements.wizardInstruction.textContent,
  };
}
export function wizardFileSourceState() {
  return {
    hidden: elements.wizardFileSources.hidden,
    expanded: elements.wizardFile.attributes.get('aria-expanded'),
  };
}
export function prepareGreenShutterTest(stream) {
  prepareAutomaticCaptureLifecycleTest(stream);
  documentAutoCaptureState = {
    ...documentAutoCaptureState,
    visible: true,
    ready: true,
    progress: 1,
  };
}
export function prepareIdentityOnlyDashboardTest(slots = []) {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  documentSetVersion = 5;
  sessionClaimed = true;
  sessionClosed = false;
  pendingConfirm = false;
  busy = false;
  selectionLocked = false;
  wizardIndex = 0;
  selectedDocumentIds.clear();
  clearQueuedDocumentCaptures();
  completedSlots.clear();
  deferredDocumentIds.clear();
  alreadyAvailableDocumentIds.clear();
  for (const slot of slots) completedSlots.add(slot);
  elements.dashboard.hidden = false;
  elements.complete.hidden = true;
  state = 'dashboard';
  renderDashboard();
}
export function prepareHiringWizardTest(version, index, slots = []) {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  documentSetVersion = version;
  sessionClaimed = true;
  sessionClosed = false;
  pendingConfirm = false;
  resumableUploadSupported = false;
  busy = false;
  selectionLocked = false;
  wizardIndex = index;
  selectedDocumentIds.clear();
  clearQueuedDocumentCaptures();
  clearCompletedCapturePreviews();
  completedSlots.clear();
  deferredDocumentIds.clear();
  alreadyAvailableDocumentIds.clear();
  for (const slot of slots) completedSlots.add(slot);
  elements.dashboard.hidden = false;
  elements.complete.hidden = true;
  state = 'dashboard';
  renderDashboard();
}
export function hiringWizardState() {
  return {
    availableDocumentIds: availableDocuments().map(({ id }) => id),
    currentDocumentId: currentWizardDocument()?.id ?? null,
    progress: elements.wizardProgress.textContent,
    methodsHidden: elements.wizardMethods.hidden,
    taxTypeHidden: elements.wizardTaxType.hidden,
    nextHidden: elements.wizardNext.hidden,
    nextDisabled: elements.wizardNext.disabled,
    nextText: elements.wizardNext.textContent,
    instructionHidden: elements.wizardInstruction.hidden,
    slotTitle: SLOT_PROFILES['police-certificate'].title,
    slotAspectRatio: SLOT_PROFILES['police-certificate'].aspectRatio,
  };
}
export function finishChromeState() {
  return {
    title: elements.dashboardTitle.textContent,
    titleHidden: elements.dashboardTitle.classList.contains('visually-hidden'),
    progress: elements.wizardProgress.textContent,
    progressHidden: elements.wizardProgress.hidden,
    meterHidden: elements.wizardMeter.hidden,
    backHidden: elements.wizardBack.hidden,
    finishHidden: elements.documentFinish.hidden,
  };
}
export function completedPreviewCountForTest() {
  return completedCapturePreviews.size;
}
export function completedPreviewForTest(slot) {
  return completedCapturePreviews.get(slot);
}
export function queuedDocumentCaptureStateForTest() {
  return [...queuedDocumentCaptures].map(([slot, capture]) => ({
    slot,
    chunks: (capture.prepared ?? capture).chunks?.slice() ?? null,
    bytes: Array.from(
      capture.prepared?.payload ??
        capture.prepared?.ciphertext ??
        capture.payload ??
        capture.ciphertext ??
        capture.previewBytes ??
        [],
    ),
  }));
}
export function setResumableUploadSupportedForTest(value) {
  resumableUploadSupported = Boolean(value);
}
export function prepareResumableTransferTest() {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  endpoint = 'https://script.google.com/macros/s/test/exec';
  sessionId = 'test-session';
  phoneSession = 'test-phone-session';
  sessionClaimed = true;
  sessionClosed = false;
  resumableUploadSupported = true;
}
export function hiringWizardControlsState() {
  return {
    currentDocumentId: currentWizardDocument()?.id ?? null,
    cameraText: elements.wizardCamera.textContent,
    fileText: elements.wizardFile.textContent,
    numberHidden: elements.wizardTaxType.hidden,
    numberText: elements.wizardTaxType.textContent,
    instructionHidden: elements.wizardInstruction.hidden,
    instruction: elements.wizardInstruction.textContent,
    alreadyAvailableHidden: elements.wizardAlreadyAvailable.hidden,
  };
}
export function currentWizardDocumentForTest() {
  return currentWizardDocument();
}
export function confirmableCompletedSlotsState() {
  return confirmableCompletedSlots();
}
export function wizardChoiceState() {
  const current = currentWizardDocument();
  const target = current ? wizardTargetSlot(current) : null;
  const profile = target ? profileForSlot(target) : null;
  return {
    hidden: true,
    label: null,
    primary: null,
    alternative: null,
    primaryChecked: null,
    alternativeChecked: null,
    instruction: elements.wizardInstruction.hidden
      ? ''
      : elements.wizardInstruction.textContent,
    targetSlot: target,
    targetTitle: profile?.title ?? null,
    targetAspectRatio: profile?.aspectRatio ?? null,
    targetSourceAspectRange: profile?.sourceAspectRange
      ? [...profile.sourceAspectRange]
      : null,
    targetWholeCard: profile?.wholeCard ?? null,
  };
}
export function cameraTargetSlotForTest(documentId) {
  const definition = availableDocuments().find(({ id }) => id === documentId);
  return definition ? cameraTargetSlot(definition) : null;
}
export function claimedSlotsAcceptedForTest(slots) {
  return claimedSlotsBelongToSession(slots);
}
export function reviewControlsState() {
  return {
    reviewHidden: elements.review.hidden,
    title: elements.reviewTitle.textContent,
    consent: elements.consentLabel.textContent,
    consentChecked: elements.consent.checked,
    confirmDisabled: elements.useCapture.disabled,
    previewVisible: Boolean(elements.preview.src),
    confirmText: elements.useCapture.textContent,
    repeatText: elements.repeatCapture.textContent,
    originalPhoto: acceptedCapture?.originalPhotoFile ?? null,
    previewBlob: acceptedCapture?.blob ?? null,
    processingHidden: elements.captureProcessing.hidden,
    originalPhotoStyle: elements.preview.parentElement.classList.contains('is-original-photo'),
  };
}
export function advanceIdentityOnlyDashboardTest() {
  wizardIndex = Math.min(wizardIndex + 1, availableDocuments().length);
  renderDashboard();
}
export function backWizardForTest() {
  wizardIndex = Math.max(0, wizardIndex - 1);
  renderDashboard();
}
export function identityOnlyDashboardState() {
  return {
    availableDocumentIds: availableDocuments().map(({ id }) => id),
    currentDocumentId: currentWizardDocument()?.id ?? null,
    backHidden: elements.wizardBack.hidden,
    nextHidden: elements.wizardNext.hidden,
    nextText: elements.wizardNext.textContent,
    finishHidden: elements.documentFinish.hidden,
    finishDisabled: elements.finishSession.disabled,
  };
}
export function preparePreclaimLifecycleTest() {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  sessionClaimed = false;
  selectionLocked = false;
  selectedDocumentIds.clear();
  state = 'dashboard';
}
export function finishPreclaimLifecycleTest() {
  sessionClaimed = true;
  resumeSelectedDocumentAfterClaim();
}
export function prepareCompletedIdentityDocumentTest() {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  sessionClaimed = true;
  sessionClosed = false;
  pendingConfirm = false;
  selectionLocked = true;
  selectedDocumentIds.clear();
  selectedDocumentIds.add('identity-card');
  completedSlots.clear();
  deferredDocumentIds.clear();
  completedSlots.add('id-front');
  elements.dashboard.hidden = true;
  elements.complete.hidden = true;
  state = 'review';
}
export function preparePendingConfirmDashboardTest() {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  sessionClaimed = true;
  sessionClosed = false;
  pendingConfirm = true;
  selectionLocked = false;
  selectedDocumentIds.clear();
  clearQueuedDocumentCaptures();
  completedSlots.clear();
  deferredDocumentIds.clear();
  completedSlots.add('id-front');
  completedSlots.add('id-back');
  state = 'dashboard';
  renderDashboard();
}
export function prepareFinalConfirmationRetryTest() {
  preparePendingConfirmDashboardTest();
  wizardIndex = availableDocuments().length;
  endpoint = 'https://script.google.com/macros/s/test/exec';
  renderDashboard();
}
export function documentLifecycleState() {
  return {
    state,
    sessionClosed,
    pendingConfirm,
    selectionLocked,
    selectedDocumentIds: [...selectedDocumentIds],
    completedSlots: [...completedSlots],
    dashboardHidden: elements.dashboard.hidden,
    completeHidden: elements.complete.hidden,
    finishHidden: elements.documentFinish.hidden,
    finishDisabled: elements.finishSession.disabled,
  };
}
export function cameraLifecycleState() {
  return {
    cameraPromise: cameraRequest?.promise ?? null,
    mediaStream,
    hasCameraRequest: Boolean(cameraRequest),
    pageCacheSuspended,
    sessionClosed,
  };
}
export function prepareAutomaticCaptureLifecycleTest(stream) {
  clearAcceptedCapture();
  clearCaptureProcessing();
  sessionClaimed = true;
  sessionClosed = false;
  busy = false;
  state = 'scanning';
  side = 'front';
  mediaStream = stream;
  mediaStreamRequest = null;
  activeVideoTrack = stream.getVideoTracks()[0] ?? null;
  elements.camera.srcObject = stream;
  elements.cameraStage.hidden = false;
  elements.captureProcessing.hidden = true;
  elements.review.hidden = true;
  latestDocumentDetection = {
    corners: [
      { x: 20, y: 20 },
      { x: 260, y: 20 },
      { x: 260, y: 160 },
      { x: 20, y: 160 },
    ],
    frameWidth: 280,
    frameHeight: 180,
    confidence: 1,
    aspect: 85.6 / 53.98,
    capturedAt: performance.now(),
  };
  documentAutoCaptureState = {
    ...createDocumentAutoCaptureState(),
    corners: latestDocumentDetection.corners,
    visible: true,
    ready: false,
    progress: 0,
  };
}
export function captureProcessingStatusText() {
  return elements.captureProcessingStatus.textContent;
}
export function wholeCardProfileForTest(slot) {
  return profileForSlot(slot);
}
export function automaticCaptureLifecycleState() {
  return {
    state,
    cameraHidden: elements.cameraStage.hidden,
    processingHidden: elements.captureProcessing.hidden,
    processingRetryHidden: elements.captureProcessingRetry.hidden,
    processingTitle: elements.captureProcessingTitle.textContent,
    reviewHidden: elements.review.hidden,
    cameraSource: elements.camera.srcObject,
  };
}
export function preparePresentationRaceTest() {
  sessionClosed = false;
  selectionLocked = true;
  elements.app.classList.remove('needs-portrait');
}
export function presentationLifecycleState() {
  return {
    requested: requestedCameraPresentation,
    needsPortrait: elements.app.classList.contains('needs-portrait'),
  };
}
export function waitForPresentationQueue() {
  return cameraPresentationQueue;
}
export function prepareTorchLifecycleTest(track, enabled = false) {
  torchOperationId += 1;
  activeVideoTrack = track;
  torchSupported = true;
  torchEnabled = enabled;
  torchDesired = enabled;
  torchPending = false;
  torchTransitionPromise = null;
  updateTorchUi();
}
export function torchLifecycleState() {
  return {
    enabled: torchEnabled,
    pending: torchPending,
    hidden: elements.torchToggle.hidden,
    disabled: elements.torchToggle.disabled,
    text: elements.torchToggle.textContent,
    isOn: elements.torchToggle.classList.contains('is-on'),
    isPending: elements.torchToggle.classList.contains('is-pending'),
    ariaPressed: elements.torchToggle.attributes.get('aria-pressed'),
    ariaBusy: elements.torchToggle.attributes.get('aria-busy'),
  };
}
export {
  handleTorchClick,
  handleTorchPointerDown,
  handleTorchTouchEnd,
  handleTorchTouchStart,
};
`,
    );
  assert.doesNotMatch(instrumentedSource, /\nvoid start\(\);\s*$/);
  assert.match(
    instrumentedSource,
    /globalThis\.__scannerTestProduceCapture/,
    'capture processor instrumentation must support Windows line endings',
  );
  assert.match(
    instrumentedSource,
    /\? globalThis\.__scannerTestPrepareWizardCameraPhoto\(file, current, targetSlot\)/,
    'native photo preparation must be warmed during review',
  );
  assert.match(
    instrumentedSource,
    /: await globalThis\.__scannerTestDetectDocumentInStill\(/,
    'still detection must be controllable while testing photo preparation',
  );

  const originalGlobals = new Map(
    [
      'fetch',
      'createImageBitmap',
      'cancelAnimationFrame',
      'document',
      'HTMLButtonElement',
      'innerHeight',
      'innerWidth',
      'navigator',
      'requestAnimationFrame',
      'screen',
      'window',
      '__scannerTestFreezeCapture',
      '__scannerTestDetectDocumentInStill',
      '__scannerTestPrepareWizardCameraPhoto',
      '__scannerTestPrepareCapturePayload',
      '__scannerTestTransferPreparedPayload',
      '__scannerTestProduceCapture',
      '__scannerTestWaitForTorchUiPaint',
    ].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  const defineGlobal = (name, value) =>
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
  const classList = () => {
    const names = new Set();
    return {
      add(...items) {
        for (const item of items) names.add(item);
      },
      remove(...items) {
        for (const item of items) names.delete(item);
      },
      toggle(name, force) {
        const enabled = force === undefined ? !names.has(name) : Boolean(force);
        if (enabled) names.add(name);
        else names.delete(name);
        return enabled;
      },
      contains(name) {
        return names.has(name);
      },
    };
  };
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const attributes = new Map();
      const style = {
        setProperty(name, value) {
          this[name] = String(value);
        },
        removeProperty(name) {
          delete this[name];
        },
      };
      const listeners = new Map();
      const value = {
        attributes,
        checked: false,
        classList: classList(),
        disabled: false,
        firstElementChild: { style: {} },
        focus() {},
        getBoundingClientRect: () => ({
          width: 844,
          height: 390,
          left: 0,
          top: 0,
        }),
        hidden: false,
        parentElement: { classList: classList(), style: {} },
        pause() {},
        replaceChildren() {},
        removeAttribute(name) {
          attributes.delete(name);
        },
        removeEventListener() {},
        setAttribute(name, value) {
          attributes.set(name, String(value));
        },
        addEventListener(type, listener) {
          const callbacks = listeners.get(type) || [];
          callbacks.push(listener);
          listeners.set(type, callbacks);
        },
        dispatchEvent(event) {
          for (const listener of listeners.get(event.type) || []) {
            listener.call(this, event);
          }
          return true;
        },
        style,
        textContent: '',
      };
      if (id === 'camera') {
        Object.assign(value, {
          play: async () => {},
          readyState: 2,
          srcObject: null,
          videoHeight: 1_080,
          videoWidth: 1_920,
        });
      }
      if (id === 'document-list') {
        value.querySelector = () => null;
        value.querySelectorAll = () => [];
      }
      elements.set(id, value);
    }
    return elements.get(id);
  };
  const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((next, fail) => {
      resolve = next;
      reject = fail;
    });
    return { promise, reject, resolve };
  };
  const waitUntil = async (predicate, attempts = 100) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (predicate()) return true;
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    return predicate();
  };
  const createStream = (capabilities = {}) => {
    const appliedConstraints = [];
    const track = {
      appliedConstraints,
      applyConstraints: async (constraints) => {
        appliedConstraints.push(constraints);
      },
      getCapabilities: () => capabilities,
      readyState: 'live',
      stopCalls: 0,
      stop() {
        this.stopCalls += 1;
      },
    };
    return {
      getTracks: () => [track],
      getVideoTracks: () => [track],
      track,
    };
  };
  const firstCamera = deferred();
  const secondCamera = deferred();
  const thirdCamera = deferred();
  const hiddenCamera = deferred();
  const resumedCamera = deferred();
  const bfcacheCamera = deferred();
  const pendingCameras = [
    firstCamera,
    secondCamera,
    thirdCamera,
    hiddenCamera,
    resumedCamera,
    bfcacheCamera,
  ];
  let getUserMediaCalls = 0;
  const getUserMediaConstraints = [];
  let animationFrameCalls = 0;
  const orientationLockModes = [];
  let rejectPortraitLock = false;
  let nextOrientationLockGate = null;
  let orientationUnlockCalls = 0;
  let exitFullscreenCalls = 0;
  let scanner;
  const documentListeners = new Map();
  let canvasFactoryHook = null;
  const mockDocument = {
    addEventListener(type, listener) {
      documentListeners.set(type, listener);
    },
    getElementById: element,
    createElement(tagName) {
      assert.equal(tagName, 'canvas');
      if (canvasFactoryHook) return canvasFactoryHook();
      return {
        height: 0,
        width: 0,
        getContext: () => ({
          drawImage() {},
          fillRect() {},
          fillText() {},
        }),
        toBlob(callback) {
          callback(
            new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], {
              type: 'image/jpeg',
            }),
          );
        },
        toDataURL: () => 'data:image/jpeg;base64,ZmFrZQ==',
      };
    },
    visibilityState: 'visible',
    fullscreenElement: {},
    async exitFullscreen() {
      exitFullscreenCalls += 1;
      this.fullscreenElement = null;
    },
  };

  try {
    let frozenFrameCalls = 0;
    let captureProcessingCalls = 0;
    let captureProcessor = deferred();
    const frozenCapture = {
      still: {
        source: {},
        width: 1_920,
        height: 1_080,
        kind: 'video',
        close() {},
      },
      slot: 'front',
      liveQualified: true,
      profile: {
        aspectRatio: 85.6 / 53.98,
        captureOrientation: 'landscape',
      },
      stageSize: { width: 844, height: 390 },
      guideRect: { x: 102, y: 48, width: 640, height: 294 },
    };
    const freezeLiveQualified = [];
    defineGlobal('__scannerTestFreezeCapture', (liveQualified) => {
      frozenFrameCalls += 1;
      freezeLiveQualified.push(liveQualified);
      return frozenCapture;
    });
    let nextStillDetection = null;
    const stillDetectionCalls = [];
    defineGlobal(
      '__scannerTestDetectDocumentInStill',
      async (decoded, minArea) => {
        stillDetectionCalls.push({ decoded, minArea });
        return nextStillDetection;
      },
    );
    const nativePhotoCalls = [];
    const nativePhotoBytes = [];
    let nativePhotoPreparedSlot = null;
    let nativePhotoHold = null;
    defineGlobal(
      '__scannerTestPrepareWizardCameraPhoto',
      async (file, current, targetSlot) => {
        nativePhotoCalls.push({ file, documentId: current.id, targetSlot });
        const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
        nativePhotoBytes.push(bytes);
        if (nativePhotoHold) await nativePhotoHold;
        return {
          quality: { accepted: true, status: 'accepted-for-review' },
          bytes,
          slot: nativePhotoPreparedSlot || targetSlot,
          singleSidedIdentityPage: false,
          width: 1200,
          height: 800,
          sourceWidth: 1600,
          sourceHeight: 1200,
        };
      },
    );
    const preparedCaptureCalls = [];
    let failNextCapturePreparation = false;
    defineGlobal('__scannerTestPrepareCapturePayload', async (options) => {
      preparedCaptureCalls.push({
        ...options,
        jpegBytes: options.jpegBytes?.slice(),
        originalBytes: options.originalBytes?.slice(),
      });
      if (failNextCapturePreparation) {
        failNextCapturePreparation = false;
        options.jpegBytes.fill(0);
        throw new Error('Vorbereitung unterbrochen');
      }
      return {
        side: options.side,
        ciphertext: Uint8Array.from([0xaa, 0xbb, 0xcc]),
        chunks: options.includeChunks === false ? undefined : ['photo-chunk'],
        manifest: {
          sessionId: options.sessionId,
          phoneSession: options.phoneSession,
          side: options.side,
          totalChunks: 1,
          sizeBytes: 3,
          ciphertextSha256: 'a'.repeat(64),
          ivBase64url: '0123456789abcdef',
        },
      };
    });
    const transferredPayloads = [];
    const transferStatuses = [];
    let failNextTransferSide = null;
    let transferHoldSide = null;
    let transferHold = null;
    defineGlobal('__scannerTestTransferPreparedPayload', async (payload) => {
      transferredPayloads.push(payload);
      transferStatuses.push(
        element('dashboard-status').textContent ||
          element('review-status').textContent,
      );
      if (payload.side === transferHoldSide) await transferHold;
      if (payload.side === failNextTransferSide) {
        failNextTransferSide = null;
        throw new Error('Übertragung unterbrochen');
      }
    });
    defineGlobal('__scannerTestProduceCapture', () => {
      captureProcessingCalls += 1;
      return captureProcessor.promise;
    });
    defineGlobal('__scannerTestWaitForTorchUiPaint', () => Promise.resolve());
    defineGlobal('cancelAnimationFrame', () => {});
    defineGlobal('requestAnimationFrame', () => {
      animationFrameCalls += 1;
      return animationFrameCalls;
    });
    defineGlobal('innerHeight', 390);
    defineGlobal('innerWidth', 844);
    defineGlobal('HTMLButtonElement', class {});
    defineGlobal('document', mockDocument);
    defineGlobal('window', {
      addEventListener() {},
      clearTimeout,
      location: {
        hostname: 'sicherheit-nord-ausweisscan.web.app',
        origin: 'https://sicherheit-nord-ausweisscan.web.app',
        search: '?scanner=47',
        hash: '',
        pathname: '/',
      },
      setTimeout,
    });
    const vibrations = [];
    defineGlobal('navigator', {
      vibrate(pattern) {
        vibrations.push([...pattern]);
        return true;
      },
      mediaDevices: {
        getSupportedConstraints: () => ({ resizeMode: true, zoom: true }),
        getUserMedia: (constraints) => {
          getUserMediaConstraints.push(structuredClone(constraints));
          const pending = pendingCameras[getUserMediaCalls];
          getUserMediaCalls += 1;
          assert.ok(pending, 'unexpected additional camera request');
          return pending.promise;
        },
      },
    });
    defineGlobal('screen', {
      orientation: {
        async lock(mode) {
          assert.match(mode, /^(?:landscape|portrait)$/);
          orientationLockModes.push(mode);
          if (nextOrientationLockGate) {
            const gate = nextOrientationLockGate;
            nextOrientationLockGate = null;
            await gate.promise;
          }
          if (mode === 'portrait' && rejectPortraitLock) {
            throw new Error('portrait lock unsupported');
          }
        },
        unlock() {
          orientationUnlockCalls += 1;
        },
      },
    });

    scanner = await import(
      `data:text/javascript;base64,${Buffer.from(instrumentedSource).toString('base64')}`
    );
    scanner.prepareResumableTransferTest();
    const resumableManifest = {
      sessionId: 'test-session',
      phoneSession: 'test-phone-session',
      side: 'bank-card',
      totalChunks: 1,
      sizeBytes: 3,
      ciphertextSha256: 'a'.repeat(64),
      ivBase64url: 'test-iv',
    };
    const resumablePayload = {
      side: 'bank-card',
      ciphertext: Uint8Array.from([0xaa, 0xbb, 0xcc]),
      manifest: resumableManifest,
    };
    const resumableUi = { status() {}, progress() {} };
    const uploadUrl = (id) =>
      `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${id}`;
    const relayResponse = (action, status, extra = {}) =>
      Response.json({ schemaVersion: 1, action, status, ...extra });
    const expiredSessionActions = [];
    let directSessionStarts = 0;
    defineGlobal('fetch', async (url, options) => {
      if (
        String(url).startsWith(
          'https://www.googleapis.com/upload/drive/v3/files?',
        )
      ) {
        expiredSessionActions.push(`put:${directSessionStarts}`);
        assert.deepEqual(Array.from(options.body), [0xaa, 0xbb, 0xcc]);
        return new Response(null, {
          status: directSessionStarts === 1 ? 404 : 200,
        });
      }
      const { action, request } = JSON.parse(options.body);
      expiredSessionActions.push(action);
      assert.equal(request.sessionId, resumableManifest.sessionId);
      assert.equal(request.phoneSession, resumableManifest.phoneSession);
      if (action === 'start-resumable') {
        directSessionStarts += 1;
        assert.equal(request.origin, window.location.origin);
        return relayResponse(action, 'upload-ready', {
          uploadUrl: uploadUrl(`session_${directSessionStarts}`),
        });
      }
      assert.ok(['abort-resumable', 'complete-resumable'].includes(action));
      return relayResponse(
        action,
        action === 'abort-resumable' ? 'aborted' : 'finalized',
      );
    });
    await scanner.transferPreparedPayload(resumablePayload, resumableUi);
    assert.deepEqual(expiredSessionActions, [
      'start-resumable',
      'put:1',
      'abort-resumable',
      'start-resumable',
      'put:2',
      'complete-resumable',
    ]);

    // The complete response can be lost after the server commits the file.
    // The relay retries complete, and a later start reports the same slot finalized.
    const ambiguousCompleteActions = [];
    let completeCalls = 0;
    let alreadyFinalized = false;
    defineGlobal('fetch', async (url, options) => {
      if (
        String(url).startsWith(
          'https://www.googleapis.com/upload/drive/v3/files?',
        )
      ) {
        ambiguousCompleteActions.push('put');
        return new Response(null, { status: 200 });
      }
      const { action } = JSON.parse(options.body);
      ambiguousCompleteActions.push(action);
      if (action === 'start-resumable') {
        return relayResponse(
          action,
          alreadyFinalized ? 'finalized' : 'upload-ready',
          alreadyFinalized ? {} : { uploadUrl: uploadUrl('complete_lost') },
        );
      }
      assert.equal(action, 'complete-resumable');
      completeCalls += 1;
      alreadyFinalized = true;
      if (completeCalls === 1) throw new Error('complete response lost');
      return relayResponse(action, 'finalized');
    });
    await scanner.transferPreparedPayload(resumablePayload, resumableUi);
    await scanner.transferPreparedPayload(resumablePayload, resumableUi);
    assert.deepEqual(ambiguousCompleteActions, [
      'start-resumable',
      'put',
      'complete-resumable',
      'complete-resumable',
      'start-resumable',
      'complete-resumable',
    ]);

    // A browser-level Drive failure must free its staging slot before the
    // existing relay upload can accept this same document.
    scanner.prepareResumableTransferTest();
    const directFallbackActions = [];
    defineGlobal('fetch', async (url, options) => {
      if (String(url).startsWith('https://www.googleapis.com/upload/drive/')) {
        directFallbackActions.push('drive-blocked');
        throw new TypeError('browser blocked cross-origin request');
      }
      const { action, request } = JSON.parse(options.body);
      directFallbackActions.push(action);
      assert.equal(request.side, resumablePayload.side);
      if (action === 'start-resumable') {
        return relayResponse(action, 'upload-ready', {
          uploadUrl: uploadUrl('blocked_browser'),
        });
      }
      if (action === 'abort-resumable') {
        return relayResponse(action, 'aborted');
      }
      if (action === 'upload') {
        assert.equal(request.chunkBase64, 'qrvM');
        return relayResponse(action, 'received');
      }
      assert.equal(action, 'finalize');
      return relayResponse(action, 'finalized');
    });
    await scanner.transferPreparedPayload(resumablePayload, resumableUi);
    assert.deepEqual(
      directFallbackActions.filter((action) => action !== 'drive-blocked'),
      ['start-resumable', 'abort-resumable', 'upload', 'finalize'],
    );

    scanner.prepareResumableTransferTest();
    const secondPayload = {
      ...resumablePayload,
      side: 'health-card',
      ciphertext: Uint8Array.from([0xaa, 0xbb, 0xcc]),
      chunks: null,
      manifest: { ...resumableManifest, side: 'health-card' },
    };
    const releaseFirstLegacyUpload = deferred();
    let activeLegacySide = '';
    let legacyUploadCalls = 0;
    defineGlobal('fetch', async (url, options) => {
      if (String(url).startsWith('https://www.googleapis.com/upload/drive/')) {
        throw new TypeError('browser blocked cross-origin request');
      }
      const { action, request } = JSON.parse(options.body);
      if (action === 'start-resumable') {
        return relayResponse(action, 'upload-ready', {
          uploadUrl: uploadUrl(`blocked_${request.side}`),
        });
      }
      if (action === 'abort-resumable') {
        return relayResponse(action, 'aborted');
      }
      if (action === 'upload') {
        assert.equal(activeLegacySide, '', 'legacy staging is serialized');
        activeLegacySide = request.side;
        legacyUploadCalls += 1;
        if (legacyUploadCalls === 1) await releaseFirstLegacyUpload.promise;
        return relayResponse(action, 'received');
      }
      assert.equal(action, 'finalize');
      assert.equal(activeLegacySide, request.side);
      activeLegacySide = '';
      return relayResponse(action, 'finalized');
    });
    const concurrentFallbacks = Promise.all([
      scanner.transferPreparedPayload(resumablePayload, resumableUi),
      scanner.transferPreparedPayload(secondPayload, resumableUi),
    ]);
    assert.equal(await waitUntil(() => legacyUploadCalls === 1), true);
    assert.equal(legacyUploadCalls, 1);
    releaseFirstLegacyUpload.resolve();
    await concurrentFallbacks;
    assert.equal(legacyUploadCalls, 2);

    // A rejected upload is different from a browser/network interruption.
    // It must not be hidden by the legacy transport.
    scanner.prepareResumableTransferTest();
    const rejectedUploadActions = [];
    defineGlobal('fetch', async (url, options) => {
      if (String(url).startsWith('https://www.googleapis.com/upload/drive/')) {
        rejectedUploadActions.push('drive-rejected');
        return new Response(null, { status: 403 });
      }
      const { action } = JSON.parse(options.body);
      rejectedUploadActions.push(action);
      assert.equal(action, 'start-resumable');
      return relayResponse(action, 'upload-ready', {
        uploadUrl: uploadUrl('rejected_upload'),
      });
    });
    await assert.rejects(
      scanner.transferPreparedPayload(resumablePayload, resumableUi),
      (error) =>
        error?.name === 'RelayError' && error.code === 'upload-http-403',
    );
    assert.deepEqual(rejectedUploadActions, [
      'start-resumable',
      'drive-rejected',
    ]);
    const previewLocation = {
      hostname: 'sicherheit-nord-ausweisscan--scanner-test-a6dnfer6.web.app',
      search: '?demo=1',
      hash: '',
    };
    assert.equal(scanner.standalonePreviewActive, false);
    assert.equal(scanner.isStandalonePreviewMode(previewLocation, ''), true);
    for (const location of [
      { ...previewLocation, hostname: 'sicherheit-nord-ausweisscan.web.app' },
      {
        ...previewLocation,
        hostname:
          'sicherheit-nord-ausweisscan--scanner-test-a6dnfer6.web.app.evil.test',
      },
      {
        ...previewLocation,
        hostname: 'sicherheit-nord-ausweisscan--other.web.app',
      },
      { ...previewLocation, search: '' },
      { ...previewLocation, search: '?demo=0' },
    ]) {
      assert.equal(scanner.isStandalonePreviewMode(location, ''), false);
    }
    assert.equal(
      scanner.isStandalonePreviewMode(
        previewLocation,
        '#vG0123456789ABCDEFGHIJ',
      ),
      false,
    );
    assert.equal(
      scanner.requiresPostCaptureDocumentChecks({
        slot: 'id-front',
        liveQualified: true,
      }),
      false,
      'automated OCR must never reject a user-reviewed scan',
    );
    assert.equal(
      scanner.requiresPostCaptureDocumentChecks({
        slot: 'id-front',
        liveQualified: false,
      }),
      false,
      'a manual capture must also reach the review screen',
    );
    for (const slot of [
      'id-back',
      'passport-data',
      'health-front',
      'police-certificate',
      'resume',
    ]) {
      assert.equal(
        scanner.requiresPostCaptureDocumentChecks({
          slot,
          liveQualified: false,
        }),
        false,
      );
    }
    assert.equal(
      scanner.requiresStrictQualityCheck({
        slot: 'id-front',
        liveQualified: false,
      }),
      false,
      'sharpness is decided by the applicant in the large preview',
    );
    assert.equal(
      scanner.requiresStrictQualityCheck({
        slot: 'id-front',
        liveQualified: true,
      }),
      false,
    );
    assert.equal(
      scanner.requiresPostCaptureDocumentChecks({
        slot: 'tax-id',
        liveQualified: true,
      }),
      false,
      'the tax-ID photo must not be rejected by OCR either',
    );
    // Every document profile uses the adaptive corner scanner. The former
    // fixed-card crop and duplicate whole-card gate are no longer needed.
    for (const slot of [
      'id-front',
      'id-back',
      'health-front',
      'health-back',
      'bank-card',
      'driving-license-front',
      'driving-license-back',
      'identity-document-000001',
      'identity-document-000002',
      'identity-document-000003',
    ]) {
      const profile = scanner.wholeCardProfileForTest(slot);
      assert.equal(profile.autoScan, true, slot);
      assert.equal(profile.wholeCard, false, slot);
    }
    for (const slot of [
      'passport-data',
      'passport-photo',
      'tax-id',
      'resume',
      'police-certificate',
      'registration-certificate',
      'social-security-number',
      'tax-number',
    ]) {
      const profile = scanner.wholeCardProfileForTest(slot);
      assert.equal(profile.wholeCard, false, slot);
      assert.equal(profile.autoScan, slot !== 'passport-photo', slot);
    }
    const firstStream = createStream();
    const secondStream = createStream({
      focusMode: ['continuous'],
      zoom: { min: 1, max: 8, step: 0.1 },
    });

    scanner.prepareOrientationLifecycleTest();
    assert.equal(scanner.phoneViewportIsLandscape(), true);
    scanner.setCameraViewportMode(true);
    assert.deepEqual(scanner.cameraViewportLifecycleState(), {
      locked: true,
      viewportContent:
        'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, shrink-to-fit=no, viewport-fit=cover',
      width: '844px',
      height: '390px',
      landscape: true,
      compact: true,
    });
    defineGlobal('innerHeight', 844);
    defineGlobal('innerWidth', 390);
    assert.equal(scanner.updatePhoneOrientation(), true);
    assert.deepEqual(scanner.orientationLifecycleState(), {
      landscape: false,
      needsLandscape: false,
      promptHidden: true,
      countdown: '3',
    });
    assert.deepEqual(scanner.cameraViewportLifecycleState(), {
      locked: true,
      viewportContent:
        'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, shrink-to-fit=no, viewport-fit=cover',
      width: '390px',
      height: '844px',
      landscape: false,
      compact: false,
    });
    defineGlobal('innerHeight', 390);
    defineGlobal('innerWidth', 844);
    assert.equal(scanner.updatePhoneOrientation(), true);
    assert.deepEqual(scanner.orientationLifecycleState(), {
      landscape: true,
      needsLandscape: false,
      promptHidden: true,
      countdown: '3',
    });
    scanner.setCameraViewportMode(false);
    assert.equal(
      scanner.cameraViewportLifecycleState().viewportContent,
      'width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover',
    );

    // Set 6 (laptop with Führungszeugnis): the certificate is step 5 of 6,
    // directly after the Steuer-ID and before the CV, and can stay open.
    const setSixDocumentIds = [
      'identity-card',
      'passport',
      'health-card',
      'tax-id',
      'police-certificate',
      'resume',
    ];
    scanner.prepareHiringWizardTest(6, 4);
    assert.deepEqual(scanner.hiringWizardState(), {
      availableDocumentIds: setSixDocumentIds,
      currentDocumentId: 'police-certificate',
      progress: 'Dokument 5 von 6',
      methodsHidden: false,
      taxTypeHidden: true,
      nextHidden: false,
      nextDisabled: false,
      nextText: 'Später nachreichen',
      instructionHidden: true,
      slotTitle: 'Führungszeugnis',
      slotAspectRatio: 210 / 297,
    });
    const cameraChooser = topLevelFunction(
      source,
      'function chooseWizardCamera(',
    );
    assert.ok(cameraChooser);
    assert.equal(
      scanner.wizardFileConsentCopy('police-certificate', {
        pdfBytes: new Uint8Array(1),
      }),
      'Die erste PDF-Seite wird als Vorschau angezeigt. Bitte bestätigen Sie die Übertragung des vollständigen Führungszeugnisses.',
    );
    assert.equal(
      scanner.wizardFileConsentCopy('resume', { pdfBytes: new Uint8Array(1) }),
      'Die erste PDF-Seite wird als Vorschau angezeigt. Bitte bestätigen Sie die Übertragung des vollständigen Lebenslaufs.',
    );
    for (const [slot, result] of [
      ['police-certificate', { pdfBytes: null }],
      ['tax-id', { pdfBytes: new Uint8Array(1) }],
    ]) {
      assert.equal(
        scanner.wizardFileConsentCopy(slot, result),
        'Bitte prüfen Sie, ob das Dokument vollständig und gut lesbar ist.',
      );
    }
    scanner.prepareHiringWizardTest(6, 5, ['police-certificate']);
    assert.equal(scanner.hiringWizardState().currentDocumentId, 'resume');
    assert.equal(scanner.hiringWizardState().progress, 'Dokument 6 von 6');
    scanner.prepareHiringWizardTest(6, 6, ['police-certificate']);
    assert.equal(scanner.hiringWizardState().currentDocumentId, null);
    assert.equal(
      scanner.documentLifecycleState().finishDisabled,
      false,
      'a transferred Führungszeugnis alone may finish the session',
    );
    scanner.prepareHiringWizardTest(10, 11);
    assert.equal(scanner.hiringWizardState().currentDocumentId, null);
    assert.equal(scanner.hiringWizardState().instructionHidden, true);
    assert.equal(scanner.documentLifecycleState().finishHidden, false);
    assert.equal(scanner.documentLifecycleState().finishDisabled, false);
    assert.deepEqual(scanner.finishChromeState(), {
      title: 'Fertig',
      titleHidden: true,
      progress: '',
      progressHidden: true,
      meterHidden: true,
      backHidden: false,
      finishHidden: false,
    });
    // Set 4 laptops keep their five steps without the Führungszeugnis.
    scanner.prepareHiringWizardTest(4, 4);
    assert.deepEqual(
      scanner.hiringWizardState().availableDocumentIds,
      setSixDocumentIds.filter((id) => id !== 'police-certificate'),
    );
    assert.equal(scanner.hiringWizardState().currentDocumentId, 'resume');
    assert.equal(scanner.hiringWizardState().progress, 'Dokument 5 von 5');

    const setEightDocumentIds = [
      'identity-document',
      'passport-photo',
      'health-card',
      'bank-card',
      'registration-certificate',
      'social-security-number',
      'tax-number',
      'driving-license',
      'police-certificate',
      'resume',
    ];
    scanner.prepareHiringWizardTest(10, 0);
    const allHiringDocumentIds =
      scanner.hiringWizardState().availableDocumentIds;
    let rearCameraInputClicks = 0;
    let expectedRearClicks = 0;
    element('wizard-camera-input').click = () => {
      rearCameraInputClicks += 1;
    };
    for (const [index, documentId] of allHiringDocumentIds.entries()) {
      scanner.prepareHiringWizardTest(10, index);
      const controls = scanner.hiringWizardControlsState();
      assert.equal(controls.currentDocumentId, documentId);
      assert.equal(controls.cameraText, 'Foto aufnehmen', documentId);
      assert.equal(controls.fileText, 'Datei hochladen', documentId);
      if (documentId === 'passport-photo') continue;
      const mediaRequestsBeforeClick = getUserMediaCalls;
      scanner.chooseWizardCamera();
      expectedRearClicks += 1;
      assert.equal(rearCameraInputClicks, expectedRearClicks, documentId);
      assert.equal(
        getUserMediaCalls,
        mediaRequestsBeforeClick,
        `${documentId} should use the native rear camera input`,
      );
    }
    scanner.prepareHiringWizardTest(9, 0);
    assert.deepEqual(
      scanner.hiringWizardState().availableDocumentIds,
      setEightDocumentIds,
    );
    scanner.prepareHiringWizardTest(9, 0, ['identity-document-000001']);
    assert.deepEqual(scanner.hiringWizardControlsState(), {
      currentDocumentId: 'identity-document',
      cameraText: 'Foto aufnehmen',
      fileText: 'Datei hochladen',
      numberHidden: true,
      numberText: 'Nummer eingeben',
      instructionHidden: true,
      instruction: '',
      alreadyAvailableHidden: true,
    });

    // Identity pages continue without a chooser: first the back, then the
    // front and back of every additional document. "Weiter" leaves the
    // repeatable identity step at any point.
    const identityTarget = (overrides) => ({
      hidden: true,
      label: null,
      primary: null,
      alternative: null,
      primaryChecked: null,
      alternativeChecked: null,
      instruction: '',
      targetSlot: 'identity-document-000002',
      targetTitle: 'Ausweis – Rückseite',
      targetAspectRatio: 85.6 / 53.98,
      targetSourceAspectRange: null,
      targetWholeCard: false,
      ...overrides,
    });
    for (const version of [7, 8, 9, 10]) {
      scanner.prepareHiringWizardTest(version, 0);
      assert.equal(scanner.wizardChoiceState().hidden, true);
      assert.equal(
        scanner.wizardChoiceState().targetSlot,
        'identity-document-000001',
      );
      scanner.prepareHiringWizardTest(version, 0, ['identity-document-000001']);
      assert.deepEqual(scanner.wizardChoiceState(), identityTarget());
      assert.equal(
        scanner.cameraTargetSlotForTest('identity-document'),
        'identity-document-000002',
      );
    }
    // A full first card, then a residence permit card with front and back.
    scanner.prepareHiringWizardTest(10, 0, [
      'identity-document-000001',
      'identity-document-000002',
    ]);
    assert.deepEqual(
      scanner.wizardChoiceState(),
      identityTarget({
        targetSlot: 'identity-document-000003',
        targetTitle: 'Ausweis – Zusatzdokument 1',
      }),
    );
    assert.equal(
      scanner.cameraTargetSlotForTest('identity-document'),
      'identity-document-000003',
      'the adaptive scanner opens the same page as the file upload',
    );
    scanner.advanceAfterFinalizedDocumentSlot('identity-document-000003');
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'identity-document',
    );
    assert.deepEqual(
      scanner.wizardChoiceState(),
      identityTarget({
        targetSlot: 'identity-document-000004',
        targetTitle: 'Ausweis – Zusatzdokument 1 (Rückseite)',
      }),
    );
    assert.equal(
      scanner.cameraTargetSlotForTest('identity-document'),
      'identity-document-000004',
    );
    scanner.advanceAfterFinalizedDocumentSlot('identity-document-000004');
    assert.equal(
      scanner.wizardChoiceState().targetSlot,
      'identity-document-000005',
    );
    assert.equal(scanner.wizardChoiceState().instruction, '');
    // Leaving and returning does not insert a choice or alter the next page.
    scanner.prepareHiringWizardTest(10, 0, ['identity-document-000001']);
    assert.deepEqual(scanner.wizardChoiceState(), identityTarget());
    scanner.advanceWizard();
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'passport-photo',
    );
    scanner.backWizardForTest();
    assert.deepEqual(scanner.wizardChoiceState(), identityTarget());
    // Back sides keep the tolerant reflection check and the back instruction.
    assert.equal(
      scanner.wholeCardProfileForTest('identity-document-000004').instruction,
      scanner.wholeCardProfileForTest('identity-document-000002').instruction,
    );
    assert.notEqual(
      scanner.wholeCardProfileForTest('identity-document-000003').instruction,
      scanner.wholeCardProfileForTest('identity-document-000004').instruction,
    );

    scanner.prepareHiringWizardTest(9, 1);
    assert.deepEqual(scanner.hiringWizardControlsState(), {
      currentDocumentId: 'passport-photo',
      cameraText: 'Foto aufnehmen',
      fileText: 'Datei hochladen',
      numberHidden: true,
      numberText: 'Nummer eingeben',
      instructionHidden: true,
      instruction: '',
      alreadyAvailableHidden: true,
    });
    let selfieInputClicks = 0;
    element('wizard-selfie-input').click = () => {
      selfieInputClicks += 1;
    };
    const cameraRequestsBeforeSelfie = getUserMediaCalls;
    const rearClicksBeforeSelfie = rearCameraInputClicks;
    scanner.chooseWizardCamera();
    assert.equal(selfieInputClicks, 1);
    assert.equal(rearCameraInputClicks, rearClicksBeforeSelfie);
    assert.equal(getUserMediaCalls, cameraRequestsBeforeSelfie);

    scanner.prepareHiringWizardTest(9, 5);
    assert.equal(scanner.hiringWizardControlsState().numberHidden, false);
    assert.equal(
      scanner.hiringWizardControlsState().numberText,
      'Nummer eingeben',
    );
    scanner.startNumberEntry('social-security-number');
    assert.deepEqual(scanner.numberEntryStageState(), {
      headingHidden: true,
      title: 'Sozialversicherungsnummer',
      label: '12-stellige Sozialversicherungsnummer',
      formHidden: false,
    });
    scanner.prepareHiringWizardTest(9, 6);
    assert.equal(scanner.hiringWizardControlsState().numberHidden, false);
    assert.equal(
      scanner.hiringWizardControlsState().numberText,
      'Nummer eingeben',
    );
    scanner.startNumberEntry('tax-number');
    assert.deepEqual(scanner.numberEntryStageState(), {
      headingHidden: true,
      title: 'Steuernummer',
      label: 'Steuernummer laut Schreiben des Finanzamts',
      formHidden: false,
    });

    scanner.prepareHiringWizardTest(9, 9);
    assert.equal(scanner.hiringWizardState().progress, 'Dokument 10 von 10');
    assert.deepEqual(scanner.hiringWizardControlsState(), {
      currentDocumentId: 'resume',
      cameraText: 'Foto aufnehmen',
      fileText: 'Datei hochladen',
      numberHidden: true,
      numberText: 'Nummer eingeben',
      instructionHidden: true,
      instruction: '',
      alreadyAvailableHidden: false,
    });
    assert.doesNotMatch(cameraChooser, /current\.id === 'resume'/);
    scanner.markResumeAlreadyAvailable();
    assert.equal(scanner.hiringWizardState().currentDocumentId, null);
    assert.deepEqual(
      scanner.confirmableCompletedSlotsState(),
      [],
      'Schon vorhanden must not create or confirm a resume upload slot',
    );
    assert.equal(scanner.reviewControlsState().reviewHidden, true);
    scanner.backWizardForTest();
    assert.deepEqual(scanner.hiringWizardControlsState(), {
      currentDocumentId: 'resume',
      cameraText: 'Foto aufnehmen',
      fileText: 'Datei hochladen',
      numberHidden: true,
      numberText: 'Nummer eingeben',
      instructionHidden: true,
      instruction: '',
      alreadyAvailableHidden: true,
    });
    assert.equal(scanner.hiringWizardState().methodsHidden, true);
    assert.equal(scanner.hiringWizardState().nextText, 'Weiter');

    scanner.prepareHiringWizardTest(9, 4);
    assert.equal(scanner.hiringWizardState().nextText, 'Später nachreichen');
    scanner.advanceAfterFinalizedDocumentSlot(
      'registration-certificate-000001',
    );
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'registration-certificate',
    );
    assert.equal(scanner.hiringWizardState().nextText, 'Weiter');
    assert.equal(scanner.hiringWizardControlsState().instruction, '');
    scanner.advanceWizard();
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'social-security-number',
    );

    scanner.prepareHiringWizardTest(9, 2, ['health-front']);
    assert.equal(scanner.hiringWizardState().nextDisabled, false);
    assert.equal(scanner.hiringWizardState().nextText, 'Weiter');
    scanner.advanceWizard();
    assert.equal(scanner.hiringWizardState().currentDocumentId, 'bank-card');
    assert.deepEqual(scanner.documentLifecycleState().completedSlots, [
      'health-front',
    ]);
    assert.deepEqual(scanner.confirmableCompletedSlotsState(), []);
    scanner.backWizardForTest();
    assert.equal(scanner.hiringWizardState().currentDocumentId, 'health-card');
    scanner.advanceAfterFinalizedDocumentSlot('health-back');
    assert.equal(scanner.hiringWizardState().currentDocumentId, 'bank-card');
    assert.deepEqual(scanner.confirmableCompletedSlotsState(), [
      'health-front',
      'health-back',
    ]);

    scanner.prepareHiringWizardTest(10, 2, ['health-front']);
    assert.equal(scanner.hiringWizardState().nextText, 'Weiter');
    assert.equal(scanner.hiringWizardState().nextDisabled, false);
    assert.deepEqual(scanner.confirmableCompletedSlotsState(), [
      'health-front',
    ]);

    scanner.prepareHiringWizardTest(10, 7);
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'driving-license',
    );
    assert.equal(scanner.hiringWizardState().nextText, 'Später nachreichen');
    scanner.prepareHiringWizardTest(10, 7, ['driving-license-front']);
    assert.equal(scanner.hiringWizardState().nextText, 'Weiter');
    assert.equal(scanner.hiringWizardState().nextDisabled, false);
    assert.deepEqual(scanner.confirmableCompletedSlotsState(), [
      'driving-license-front',
    ]);
    scanner.advanceWizard();
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'police-certificate',
    );
    scanner.backWizardForTest();
    assert.equal(
      scanner.wizardChoiceState().targetSlot,
      'driving-license-back',
    );
    const finishIndex = scanner.hiringWizardState().availableDocumentIds.length;
    scanner.prepareHiringWizardTest(10, finishIndex, ['driving-license-front']);
    assert.equal(scanner.documentLifecycleState().finishDisabled, false);

    scanner.prepareHiringWizardTest(8, 0);
    assert.deepEqual(
      scanner.hiringWizardState().availableDocumentIds,
      setEightDocumentIds,
    );

    scanner.prepareHiringWizardTest(7, 0);
    assert.deepEqual(
      scanner.hiringWizardState().availableDocumentIds,
      setEightDocumentIds.filter(
        (id) => id !== 'passport-photo' && id !== 'resume',
      ),
    );

    // Set 9 keeps the card-only health and bank steps without a choice.
    scanner.prepareHiringWizardTest(9, 2);
    assert.equal(scanner.wizardChoiceState().hidden, true);
    assert.equal(scanner.wizardChoiceState().targetSlot, 'health-front');
    assert.equal(
      scanner.claimedSlotsAcceptedForTest(['health-insurance-document']),
      false,
    );
    assert.equal(
      scanner.claimedSlotsAcceptedForTest(['qualification-certificate-000001']),
      false,
    );

    // Set 10 uses the same direct rectangular scanner without asking the
    // applicant to choose "Karte | Dokument" first.
    scanner.prepareHiringWizardTest(10, 0);
    assert.deepEqual(scanner.hiringWizardState().availableDocumentIds, [
      ...setEightDocumentIds.slice(0, 9),
      'qualification',
      'resume',
    ]);
    scanner.prepareHiringWizardTest(10, 2);
    assert.equal(scanner.hiringWizardState().progress, 'Dokument 3 von 11');
    assert.deepEqual(scanner.wizardChoiceState(), {
      hidden: true,
      label: null,
      primary: null,
      alternative: null,
      primaryChecked: null,
      alternativeChecked: null,
      instruction: '',
      targetSlot: 'health-front',
      targetTitle: 'Vorderseite Krankenkassenkarte',
      targetAspectRatio: 85.6 / 53.98,
      targetSourceAspectRange: null,
      targetWholeCard: false,
    });
    scanner.advanceAfterFinalizedDocumentSlot('health-front');
    assert.deepEqual(scanner.wizardChoiceState(), {
      hidden: true,
      label: null,
      primary: null,
      alternative: null,
      primaryChecked: null,
      alternativeChecked: null,
      instruction: '',
      targetSlot: 'health-back',
      targetTitle: 'Rückseite Krankenkassenkarte',
      targetAspectRatio: 85.6 / 53.98,
      targetSourceAspectRange: null,
      targetWholeCard: false,
    });
    scanner.advanceAfterFinalizedDocumentSlot('health-back');
    assert.equal(scanner.hiringWizardState().currentDocumentId, 'bank-card');
    // Old sessions that already uploaded the former alternative remain
    // resumable, although the current page no longer offers that choice.
    assert.equal(
      scanner.claimedSlotsAcceptedForTest(['health-insurance-document']),
      true,
    );

    // Back to the completed health entry: nothing else is captured for it.
    scanner.backWizardForTest();
    assert.equal(scanner.wizardChoiceState().hidden, true);
    assert.equal(scanner.wizardChoiceState().targetSlot, null);

    scanner.prepareHiringWizardTest(10, 2, ['health-insurance-document']);
    assert.equal(scanner.wizardChoiceState().targetSlot, null);
    assert.deepEqual(scanner.confirmableCompletedSlotsState(), [
      'health-insurance-document',
    ]);

    // Bankverbindung also opens the scanner directly, without the old
    // "Bankkarte | Nachweis Online-Banking" buttons.
    scanner.prepareHiringWizardTest(10, 3);
    assert.deepEqual(scanner.wizardChoiceState(), {
      hidden: true,
      label: null,
      primary: null,
      alternative: null,
      primaryChecked: null,
      alternativeChecked: null,
      instruction: '',
      targetSlot: 'bank-card',
      targetTitle: 'Bankkarte',
      targetAspectRatio: 85.6 / 53.98,
      targetSourceAspectRange: null,
      targetWholeCard: false,
    });
    scanner.advanceAfterFinalizedDocumentSlot('bank-card');
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'registration-certificate',
    );
    assert.equal(scanner.documentLifecycleState().finishDisabled, true);

    // Qualifikationsnachweis: repeatable full pages via the document scanner.
    scanner.prepareHiringWizardTest(10, 9);
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'qualification',
    );
    assert.equal(scanner.wizardChoiceState().hidden, true);
    assert.equal(
      scanner.wizardChoiceState().targetSlot,
      'qualification-certificate-000001',
    );
    assert.equal(
      scanner.wizardChoiceState().targetTitle,
      'Qualifikationsnachweis 1',
    );
    assert.equal(scanner.wizardChoiceState().targetAspectRatio, 210 / 297);
    assert.doesNotMatch(cameraChooser, /qualification/);
    scanner.advanceAfterFinalizedDocumentSlot(
      'qualification-certificate-000001',
    );
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'qualification',
    );
    assert.equal(scanner.hiringWizardState().nextText, 'Weiter');
    assert.equal(scanner.hiringWizardControlsState().instruction, '');
    assert.equal(
      scanner.wizardChoiceState().targetSlot,
      'qualification-certificate-000002',
    );
    assert.equal(
      scanner.claimedSlotsAcceptedForTest([
        'qualification-certificate-000001',
        'bank-proof',
      ]),
      true,
    );
    assert.equal(
      scanner.claimedSlotsAcceptedForTest(['qualification-certificate-000000']),
      false,
    );
    scanner.advanceWizard();
    assert.equal(scanner.hiringWizardState().currentDocumentId, 'resume');

    scanner.prepareIdentityOnlyDashboardTest();
    assert.deepEqual(scanner.identityOnlyDashboardState(), {
      availableDocumentIds: ['identity-card', 'passport'],
      currentDocumentId: 'identity-card',
      backHidden: true,
      nextHidden: false,
      nextText: 'Reisepass verwenden',
      finishHidden: true,
      finishDisabled: true,
    });
    scanner.advanceIdentityOnlyDashboardTest();
    assert.deepEqual(scanner.identityOnlyDashboardState(), {
      availableDocumentIds: ['identity-card', 'passport'],
      currentDocumentId: 'passport',
      backHidden: false,
      nextHidden: true,
      nextText: 'Später nachreichen',
      finishHidden: true,
      finishDisabled: true,
    });
    scanner.prepareIdentityOnlyDashboardTest(['id-front', 'id-back']);
    scanner.advanceIdentityOnlyDashboardTest();
    assert.deepEqual(scanner.identityOnlyDashboardState(), {
      availableDocumentIds: ['identity-card'],
      currentDocumentId: null,
      backHidden: false,
      nextHidden: true,
      nextText: 'Weiter',
      finishHidden: false,
      finishDisabled: false,
    });
    // Next to "Fertig" no "Bestätigen Sie die Übertragung …" hint is shown.
    assert.equal(scanner.wizardChromeState().instructionHidden, true);
    assert.equal(scanner.wizardChromeState().instruction, '');
    scanner.prepareIdentityOnlyDashboardTest(['passport-data']);
    scanner.advanceIdentityOnlyDashboardTest();
    assert.deepEqual(scanner.identityOnlyDashboardState(), {
      availableDocumentIds: ['passport'],
      currentDocumentId: null,
      backHidden: false,
      nextHidden: true,
      nextText: 'Weiter',
      finishHidden: false,
      finishDisabled: false,
    });

    scanner.prepareDashboardLifecycleTest();
    // Hiring wizard: no visible "Dokumente erfassen" title and no
    // "…: Scannen oder eine Datei …" text while a document is open.
    assert.deepEqual(scanner.wizardChromeState(), {
      titleHidden: true,
      title: 'Dokumente erfassen',
      instructionHidden: true,
      instruction: '',
    });
    assert.deepEqual(scanner.wizardFileSourceState(), {
      hidden: true,
      expanded: 'false',
    });
    scanner.chooseWizardFileUpload();
    assert.deepEqual(scanner.wizardFileSourceState(), {
      hidden: false,
      expanded: 'true',
    });
    let mediaPickerClicks = 0;
    element('wizard-media-input').click = () => {
      mediaPickerClicks += 1;
    };
    scanner.chooseWizardMediaFile();
    assert.equal(mediaPickerClicks, 1);
    assert.deepEqual(scanner.wizardFileSourceState(), {
      hidden: true,
      expanded: 'false',
    });
    let documentPickerFallbackClicks = 0;
    element('wizard-file-input').click = () => {
      documentPickerFallbackClicks += 1;
    };
    scanner.chooseWizardFileUpload();
    await scanner.chooseWizardDocumentFile();
    assert.equal(documentPickerFallbackClicks, 1);
    assert.deepEqual(scanner.wizardFileSourceState(), {
      hidden: true,
      expanded: 'false',
    });
    assert.deepEqual(scanner.documentLifecycleState(), {
      state: 'dashboard',
      sessionClosed: false,
      pendingConfirm: false,
      selectionLocked: false,
      selectedDocumentIds: [],
      completedSlots: [],
      dashboardHidden: false,
      completeHidden: true,
      finishHidden: true,
      finishDisabled: true,
    });
    const orientationUnlocksBeforeDocumentLifecycle = orientationUnlockCalls;
    scanner.startDocument('identity-card');
    const firstResult = scanner.cameraLifecycleState().cameraPromise;
    assert.ok(firstResult);
    assert.deepEqual(orientationLockModes, []);
    scanner.backToDashboard();
    assert.ok(
      orientationUnlockCalls >= orientationUnlocksBeforeDocumentLifecycle,
      'the portrait scanner must leave device orientation unrestricted',
    );
    scanner.startDocument('passport');
    assert.deepEqual(orientationLockModes, []);
    assert.equal(
      await waitUntil(() =>
        Boolean(scanner.cameraLifecycleState().cameraPromise),
      ),
      true,
    );
    const secondResult = scanner.cameraLifecycleState().cameraPromise;
    assert.ok(firstResult);
    assert.ok(secondResult);
    assert.equal(
      getUserMediaCalls,
      2,
      'the new document must start a fresh getUserMedia request immediately',
    );
    for (const constraints of getUserMediaConstraints) {
      assert.deepEqual(constraints, {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1_920, max: 1_920 },
          frameRate: { ideal: 30 },
          resizeMode: { ideal: 'none' },
          zoom: { ideal: 1 },
        },
      });
    }

    firstCamera.resolve(firstStream);
    assert.equal(await firstResult, false);
    assert.equal(firstStream.track.stopCalls, 1);
    assert.equal(scanner.cameraLifecycleState().cameraPromise, secondResult);

    const repeatedSecondResult = scanner.requestCamera();
    assert.equal(
      getUserMediaCalls,
      2,
      'the stale request must not clear the newer in-flight request',
    );

    secondCamera.resolve(secondStream);
    assert.equal(await secondResult, true);
    assert.equal(await repeatedSecondResult, true);
    assert.equal(secondStream.track.stopCalls, 0);
    assert.deepEqual(secondStream.track.appliedConstraints, [
      { advanced: [{ zoom: 1 }] },
      { advanced: [{ focusMode: 'continuous' }] },
    ]);
    assert.equal(scanner.cameraLifecycleState().mediaStream, secondStream);
    assert.equal(scanner.cameraLifecycleState().hasCameraRequest, false);

    scanner.stopCamera();
    assert.equal(secondStream.track.stopCalls, 1);

    const thirdStream = createStream();
    animationFrameCalls = 0;
    scanner.preparePreclaimLifecycleTest();
    scanner.startDocument('health-card');
    const thirdResult = scanner.cameraLifecycleState().cameraPromise;
    assert.ok(thirdResult);
    thirdCamera.resolve(thirdStream);
    assert.equal(await thirdResult, true);
    assert.equal(
      animationFrameCalls,
      0,
      'automatic analysis must wait for the secure relay claim',
    );

    scanner.finishPreclaimLifecycleTest();
    assert.equal(
      animationFrameCalls,
      1,
      'the relay claim must resume the open camera and start analysis',
    );
    scanner.stopCamera();
    assert.equal(thirdStream.track.stopCalls, 1);

    scanner.prepareCompletedIdentityDocumentTest();
    const unlocksBeforeCompletedDocument = orientationUnlockCalls;
    scanner.advanceAfterFinalizedDocumentSlot('id-back');
    assert.equal(
      orientationUnlockCalls,
      unlocksBeforeCompletedDocument + 1,
      'finishing a document must restore automatic overview rotation',
    );
    assert.deepEqual(scanner.documentLifecycleState(), {
      state: 'dashboard',
      sessionClosed: false,
      pendingConfirm: false,
      selectionLocked: false,
      selectedDocumentIds: [],
      completedSlots: ['id-front', 'id-back'],
      dashboardHidden: false,
      completeHidden: true,
      finishHidden: true,
      finishDisabled: true,
    });

    scanner.preparePendingConfirmDashboardTest();
    scanner.startDocument('passport');
    assert.equal(
      getUserMediaCalls,
      3,
      'an uncertain final confirmation must block every new camera request',
    );
    assert.deepEqual(scanner.documentLifecycleState(), {
      state: 'dashboard',
      sessionClosed: false,
      pendingConfirm: true,
      selectionLocked: false,
      selectedDocumentIds: [],
      completedSlots: ['id-front', 'id-back'],
      dashboardHidden: false,
      completeHidden: true,
      finishHidden: true,
      finishDisabled: true,
    });

    scanner.prepareDashboardLifecycleTest();
    scanner.startDocument('passport');
    const interruptedResult = scanner.cameraLifecycleState().cameraPromise;
    assert.ok(interruptedResult);
    assert.equal(getUserMediaCalls, 4);

    mockDocument.visibilityState = 'hidden';
    documentListeners.get('visibilitychange')();
    assert.equal(scanner.cameraLifecycleState().hasCameraRequest, false);

    const interruptedStream = createStream();
    hiddenCamera.resolve(interruptedStream);
    assert.equal(await interruptedResult, false);
    assert.equal(interruptedStream.track.stopCalls, 1);

    mockDocument.visibilityState = 'visible';
    documentListeners.get('visibilitychange')();
    const resumedResult = scanner.cameraLifecycleState().cameraPromise;
    assert.ok(resumedResult);
    assert.equal(
      getUserMediaCalls,
      5,
      'returning to the active scan must reopen the camera automatically',
    );

    documentListeners.get('visibilitychange')();
    assert.equal(
      getUserMediaCalls,
      5,
      'repeated visible events must reuse the in-flight camera request',
    );

    const resumedStream = createStream();
    resumedCamera.resolve(resumedStream);
    assert.equal(await resumedResult, true);
    assert.equal(scanner.cameraLifecycleState().mediaStream, resumedStream);
    assert.equal(element('start-camera').hidden, true);
    scanner.stopCamera();
    assert.equal(resumedStream.track.stopCalls, 1);

    const legacyTouchActivation = deferred();
    const legacyTouchCalls = [];
    let legacyTouchActual = false;
    const legacyTouchTrack = {
      applyConstraints({ advanced }) {
        const requested = advanced[0].torch;
        legacyTouchCalls.push(requested);
        if (legacyTouchCalls.length === 1) {
          return legacyTouchActivation.promise.then(() => {
            legacyTouchActual = requested;
          });
        }
        legacyTouchActual = requested;
        return Promise.resolve();
      },
      getSettings() {
        return { torch: legacyTouchActual };
      },
    };
    scanner.prepareTorchLifecycleTest(legacyTouchTrack);
    scanner.handleTorchTouchStart({ touches: [{}] });
    assert.deepEqual(
      scanner.torchLifecycleState(),
      {
        enabled: false,
        pending: true,
        hidden: false,
        disabled: false,
        text: 'Licht aus',
        isOn: true,
        isPending: true,
        ariaPressed: 'true',
        ariaBusy: 'true',
      },
      'legacy iOS turns the button yellow synchronously on touchstart',
    );
    assert.deepEqual(
      legacyTouchCalls,
      [],
      'the UI changes before the camera driver is entered',
    );
    scanner.handleTorchTouchEnd();
    scanner.handleTorchClick({ detail: 0 });
    assert.equal(
      scanner.torchLifecycleState().text,
      'Licht aus',
      'even an iOS synthetic detail=0 click cannot toggle the light twice',
    );
    await Promise.resolve();
    assert.deepEqual(legacyTouchCalls, [true]);
    legacyTouchActivation.resolve();
    assert.equal(
      await waitUntil(() => !scanner.torchLifecycleState().pending),
      true,
    );
    scanner.handleTorchClick({ detail: 0 });
    assert.equal(
      scanner.torchLifecycleState().text,
      'Licht an',
      'keyboard and assistive clicks remain immediate',
    );
    assert.equal(
      await waitUntil(() => !scanner.torchLifecycleState().pending),
      true,
    );
    assert.deepEqual(legacyTouchCalls, [true, false]);

    const torchActivation = deferred();
    let torchConstraintCalls = 0;
    let actualTorch = false;
    const torchTrack = {
      applyConstraints({ advanced }) {
        torchConstraintCalls += 1;
        const requested = advanced[0].torch;
        return torchActivation.promise.then(() => {
          actualTorch = requested;
        });
      },
      getSettings() {
        return { torch: actualTorch };
      },
    };
    scanner.prepareTorchLifecycleTest(torchTrack);
    const torchResult = scanner.setTorch(true);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: false,
      pending: true,
      hidden: false,
      disabled: false,
      text: 'Licht aus',
      isOn: true,
      isPending: true,
      ariaPressed: 'true',
      ariaBusy: 'true',
    });
    assert.equal(
      torchConstraintCalls,
      0,
      'the yellow button state is committed before the camera driver runs',
    );
    await Promise.resolve();
    assert.equal(torchConstraintCalls, 1);
    torchActivation.resolve();
    assert.equal(await torchResult, true);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: true,
      pending: false,
      hidden: false,
      disabled: false,
      text: 'Licht aus',
      isOn: true,
      isPending: false,
      ariaPressed: 'true',
      ariaBusy: undefined,
    });

    const queuedActivation = deferred();
    const queuedTorchCalls = [];
    let queuedActualTorch = false;
    const queuedTrack = {
      applyConstraints({ advanced }) {
        const requested = advanced[0].torch;
        queuedTorchCalls.push(requested);
        if (queuedTorchCalls.length === 1) {
          return queuedActivation.promise.then(() => {
            queuedActualTorch = requested;
          });
        }
        queuedActualTorch = requested;
        return Promise.resolve();
      },
      getSettings() {
        return { torch: queuedActualTorch };
      },
    };
    scanner.prepareTorchLifecycleTest(queuedTrack);
    const queuedOnResult = scanner.setTorch(true);
    await Promise.resolve();
    const queuedOffResult = scanner.setTorch(false);
    assert.deepEqual(queuedTorchCalls, [true]);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: false,
      pending: true,
      hidden: false,
      disabled: false,
      text: 'Licht an',
      isOn: false,
      isPending: true,
      ariaPressed: 'false',
      ariaBusy: 'true',
    });
    queuedActivation.resolve();
    assert.equal(await queuedOnResult, false);
    assert.equal(await queuedOffResult, true);
    assert.deepEqual(queuedTorchCalls, [true, false]);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: false,
      pending: false,
      hidden: false,
      disabled: false,
      text: 'Licht an',
      isOn: false,
      isPending: false,
      ariaPressed: 'false',
      ariaBusy: undefined,
    });

    const torchFailure = deferred();
    const failingTrack = {
      applyConstraints() {
        return torchFailure.promise;
      },
      getSettings() {
        return { torch: false };
      },
    };
    scanner.prepareTorchLifecycleTest(failingTrack);
    const failedTorchResult = scanner.setTorch(true);
    assert.equal(scanner.torchLifecycleState().text, 'Licht aus');
    await Promise.resolve();
    torchFailure.reject(new Error('camera driver rejected torch'));
    assert.equal(await failedTorchResult, false);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: false,
      pending: false,
      hidden: false,
      disabled: false,
      text: 'Licht an',
      isOn: false,
      isPending: false,
      ariaPressed: 'false',
      ariaBusy: undefined,
    });

    const torchDeactivation = deferred();
    const deactivationTrack = {
      applyConstraints() {
        return torchDeactivation.promise;
      },
      getSettings() {
        return { torch: true };
      },
    };
    scanner.prepareTorchLifecycleTest(deactivationTrack, true);
    const deactivationResult = scanner.setTorch(false);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: true,
      pending: true,
      hidden: false,
      disabled: false,
      text: 'Licht an',
      isOn: false,
      isPending: true,
      ariaPressed: 'false',
      ariaBusy: 'true',
    });
    await Promise.resolve();
    torchDeactivation.reject(new Error('camera driver rejected torch off'));
    assert.equal(await deactivationResult, false);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: true,
      pending: false,
      hidden: false,
      disabled: false,
      text: 'Licht aus',
      isOn: true,
      isPending: false,
      ariaPressed: 'true',
      ariaBusy: undefined,
    });

    const staleTorch = deferred();
    let staleConstraintCalls = 0;
    const staleTrack = {
      applyConstraints() {
        staleConstraintCalls += 1;
        return staleConstraintCalls === 1
          ? staleTorch.promise
          : Promise.resolve();
      },
    };
    scanner.prepareTorchLifecycleTest(staleTrack);
    const staleTorchResult = scanner.setTorch(true);
    await Promise.resolve();
    scanner.resetTorchState();
    staleTorch.resolve();
    assert.equal(await staleTorchResult, false);
    assert.deepEqual(scanner.torchLifecycleState(), {
      enabled: false,
      pending: false,
      hidden: true,
      disabled: false,
      text: 'Licht an',
      isOn: false,
      isPending: false,
      ariaPressed: 'false',
      ariaBusy: undefined,
    });

    const capturedStream = createStream();
    scanner.prepareAutomaticCaptureLifecycleTest(capturedStream);
    const acceptedCapturePromise = scanner.capturePhoto();
    assert.deepEqual(
      freezeLiveQualified,
      [false],
      'a non-qualified internal capture keeps the full document checks',
    );
    assert.equal(
      await waitUntil(() => captureProcessingCalls === 1),
      true,
      'capture processing must start before lifecycle assertions run',
    );
    assert.equal(frozenFrameCalls, 1);
    assert.equal(captureProcessingCalls, 1);
    assert.deepEqual(vibrations, [[80, 40, 120]]);
    assert.equal(capturedStream.track.stopCalls, 1);
    assert.deepEqual(
      orientationLockModes,
      [],
      'processing must leave the phone orientation unrestricted',
    );
    assert.deepEqual(scanner.automaticCaptureLifecycleState(), {
      state: 'capturing',
      cameraHidden: true,
      processingHidden: false,
      processingRetryHidden: true,
      processingTitle: 'Scan wird geprüft',
      reviewHidden: true,
      cameraSource: null,
    });
    await scanner.capturePhoto();
    assert.equal(
      frozenFrameCalls,
      1,
      'a pending capture must not freeze twice',
    );
    assert.equal(captureProcessingCalls, 1);
    assert.equal(vibrations.length, 1);
    captureProcessor.resolve({
      quality: { accepted: true, status: 'accepted' },
      blob: new Blob(['accepted'], { type: 'image/jpeg' }),
      bytes: new Uint8Array([1, 2, 3]),
      width: 1_600,
      height: 1_008,
    });
    await acceptedCapturePromise;
    assert.deepEqual(scanner.automaticCaptureLifecycleState(), {
      state: 'review',
      cameraHidden: true,
      processingHidden: true,
      processingRetryHidden: true,
      processingTitle: 'Scan wird geprüft',
      reviewHidden: false,
      cameraSource: null,
    });
    assert.equal(capturedStream.track.stopCalls, 1);

    const blurryStream = createStream();
    captureProcessor = deferred();
    rejectPortraitLock = true;
    scanner.prepareGreenShutterTest(blurryStream);
    const blurryCapturePromise = scanner.capturePhoto();
    assert.equal(
      freezeLiveQualified.at(-1),
      true,
      'a stable automatic frame counts as live-qualified',
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    captureProcessor.resolve({
      quality: {
        accepted: false,
        status: 'blurred',
        message: 'Das Dokument ist unscharf.',
      },
      blob: new Blob(['blurry-but-reviewable'], { type: 'image/jpeg' }),
      bytes: new Uint8Array([4, 5, 6]),
      width: 1_600,
      height: 1_008,
    });
    await blurryCapturePromise;
    assert.equal(blurryStream.track.stopCalls, 1);
    assert.deepEqual(orientationLockModes, []);
    assert.equal(
      getUserMediaCalls,
      5,
      'reviewing a scan must not reopen the camera',
    );
    assert.deepEqual(scanner.automaticCaptureLifecycleState(), {
      state: 'review',
      cameraHidden: true,
      processingHidden: true,
      processingRetryHidden: true,
      processingTitle: 'Scan wird geprüft',
      reviewHidden: false,
      cameraSource: null,
    });

    // Even a quality warning reaches the same user-controlled review screen.
    const incompleteStream = createStream();
    captureProcessor = deferred();
    scanner.prepareGreenShutterTest(incompleteStream);
    const incompleteCapturePromise = scanner.capturePhoto();
    await new Promise((resolve) => setTimeout(resolve, 0));
    captureProcessor.resolve({
      quality: {
        accepted: false,
        status: 'card-incomplete',
        message:
          'Die Karte ist nicht vollständig zu sehen. Bitte die ganze Karte mit allen vier Ecken und etwas Abstand zum Rand in den Rahmen bringen – am besten flach auf einem ruhigen, kontrastreichen Untergrund.',
      },
      blob: new Blob(['incomplete-but-reviewable'], { type: 'image/jpeg' }),
      bytes: new Uint8Array([7, 8, 9]),
      width: 1_600,
      height: 1_008,
    });
    await incompleteCapturePromise;
    assert.equal(incompleteStream.track.stopCalls, 1);
    assert.equal(getUserMediaCalls, 5);
    assert.deepEqual(scanner.automaticCaptureLifecycleState(), {
      state: 'review',
      cameraHidden: true,
      processingHidden: true,
      processingRetryHidden: true,
      processingTitle: 'Scan wird geprüft',
      reviewHidden: false,
      cameraSource: null,
    });
    rejectPortraitLock = false;

    const cachedStream = createStream();
    scanner.prepareAutomaticCaptureLifecycleTest(cachedStream);
    scanner.handlePageHide({ persisted: true });
    assert.equal(cachedStream.track.stopCalls, 1);
    assert.deepEqual(
      {
        pageCacheSuspended: scanner.cameraLifecycleState().pageCacheSuspended,
        sessionClosed: scanner.cameraLifecycleState().sessionClosed,
      },
      { pageCacheSuspended: true, sessionClosed: false },
      'BFCache suspension must stop the camera without destroying the live session',
    );
    scanner.handlePageShow({ persisted: true });
    assert.equal(getUserMediaCalls, 6);
    const cachedResumeResult = scanner.cameraLifecycleState().cameraPromise;
    const cachedResumeStream = createStream();
    bfcacheCamera.resolve(cachedResumeStream);
    assert.equal(await cachedResumeResult, true);
    assert.equal(scanner.cameraLifecycleState().pageCacheSuspended, false);
    assert.equal(
      scanner.cameraLifecycleState().mediaStream,
      cachedResumeStream,
    );
    scanner.stopCamera();
    assert.equal(cachedResumeStream.track.stopCalls, 1);

    await scanner.waitForPresentationQueue();
    scanner.preparePresentationRaceTest();
    await Promise.all([
      scanner.requestPortraitPostCapturePresentation(),
      scanner.requestNaturalPresentation(),
    ]);
    assert.deepEqual(orientationLockModes, []);
    assert.deepEqual(scanner.presentationLifecycleState(), {
      requested: 'natural',
      needsPortrait: false,
    });
    scanner.prepareFinalConfirmationRetryTest();
    assert.equal(
      scanner.documentLifecycleState().finishDisabled,
      false,
      'an uncertain confirmation must allow retry at the final step',
    );
    let confirmations = 0;
    defineGlobal('fetch', async (_url, options) => {
      const request = JSON.parse(options.body);
      assert.equal(request.action, 'confirm');
      confirmations += 1;
      return Response.json({
        schemaVersion: 1,
        action: 'confirm',
        status: 'ready',
      });
    });
    await scanner.finishDocumentSession();
    assert.equal(confirmations, 1);
    assert.equal(scanner.documentLifecycleState().state, 'complete');

    // A native rear-camera photo of a set-10 card opens the same explicit
    // review and consent step before any transfer can be confirmed.
    scanner.prepareHiringWizardTest(10, 3);
    const bankPhoto = new File(
      [Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])],
      'bankkarte.jpg',
      { type: 'image/jpeg' },
    );
    const cameraInput = element('wizard-camera-input');
    nativePhotoPreparedSlot = 'bank-proof';
    cameraInput.files = [bankPhoto];
    cameraInput.value = 'bankkarte.jpg';
    cameraInput.dispatchEvent({ type: 'change' });
    assert.equal(scanner.reviewControlsState().reviewHidden, false);
    assert.equal(cameraInput.value, '');
    assert.equal(nativePhotoCalls.length, 0);
    assert.equal(preparedCaptureCalls.length, 0);
    assert.equal(transferredPayloads.length, 0);
    const { originalPhoto, previewBlob, ...bankReview } =
      scanner.reviewControlsState();
    assert.strictEqual(originalPhoto, bankPhoto);
    assert.strictEqual(previewBlob, bankPhoto);
    assert.deepEqual(bankReview, {
      reviewHidden: false,
      title: 'Bankverbindung',
      consent:
        'Bitte prüfen Sie, ob das Dokument vollständig und gut lesbar ist.',
      consentChecked: false,
      confirmDisabled: true,
      previewVisible: true,
      confirmText: 'Aufnahme verwenden',
      repeatText: 'Neu aufnehmen',
      processingHidden: true,
      originalPhotoStyle: true,
    });
    await scanner.useCapture();
    assert.equal(
      nativePhotoCalls.length,
      1,
      'review warms the local upload copy',
    );
    assert.equal(
      preparedCaptureCalls.length,
      0,
      'without consent no relay payload exists',
    );
    assert.equal(transferredPayloads.length, 0);
    const bankDefinition = scanner.currentWizardDocumentForTest();
    element('consent').checked = true;
    scanner.updateReviewControls();
    assert.equal(scanner.reviewControlsState().confirmDisabled, false);
    await scanner.useCapture();
    assert.equal(nativePhotoCalls.length, 1);
    assert.deepEqual(nativePhotoCalls[0], {
      file: bankPhoto,
      documentId: 'bank-card',
      targetSlot: 'bank-card',
    });
    assert.equal(
      preparedCaptureCalls.length,
      0,
      'the original File is read and packed only after Fertig',
    );
    assert.equal(
      transferredPayloads.length,
      0,
      'review keeps the original File locally',
    );
    assert.deepEqual(scanner.queuedDocumentCaptureStateForTest(), [
      { slot: 'bank-proof', chunks: null, bytes: [0xff, 0xd8, 0xff, 0xd9] },
    ]);
    assert.equal(scanner.documentLifecycleState().state, 'dashboard');
    const transfersBeforeRetry = transferredPayloads.length;

    // A discarded photo must wipe its locally prepared upload copy even if
    // the preparation was still running when the applicant tapped retake.
    scanner.prepareHiringWizardTest(10, 3);
    let releaseNativePhoto;
    nativePhotoHold = new Promise((resolve) => {
      releaseNativePhoto = resolve;
    });
    const callsBeforeRetake = nativePhotoCalls.length;
    cameraInput.files = [bankPhoto];
    cameraInput.value = 'bankkarte.jpg';
    cameraInput.dispatchEvent({ type: 'change' });
    assert.equal(
      await waitUntil(() => nativePhotoCalls.length === callsBeforeRetake + 1),
      true,
    );
    const discardedBytes = nativePhotoBytes.at(-1);
    scanner.repeatCapture();
    releaseNativePhoto();
    nativePhotoHold = null;
    assert.equal(
      await waitUntil(() => discardedBytes.every((byte) => byte === 0)),
      true,
    );
    assert.equal(transferredPayloads.length, transfersBeforeRetry);

    // Two accepted documents remain only on this phone until "Fertig".
    // A failed second transfer keeps its local payload for another attempt,
    // while the first successful transfer is removed from the queue.
    scanner.prepareHiringWizardTest(10, 3);
    nativePhotoPreparedSlot = null;
    const transfersBeforeQueuedFinish = transferredPayloads.length;
    const preparedBeforeQueuedFinish = preparedCaptureCalls.length;
    const confirmationsBeforeQueuedFinish = confirmations;
    cameraInput.files = [bankPhoto];
    cameraInput.value = 'bankkarte.jpg';
    scanner.applyWizardCameraPhoto(cameraInput);
    element('consent').checked = true;
    scanner.updateReviewControls();
    await scanner.useCapture();
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'registration-certificate',
    );
    assert.deepEqual(scanner.queuedDocumentCaptureStateForTest(), [
      { slot: 'bank-card', chunks: null, bytes: [0xff, 0xd8, 0xff, 0xd9] },
    ]);

    cameraInput.files = [bankPhoto];
    cameraInput.value = 'bankkarte.jpg';
    scanner.applyWizardCameraPhoto(cameraInput);
    element('consent').checked = true;
    scanner.updateReviewControls();
    await scanner.useCapture();
    assert.deepEqual(scanner.queuedDocumentCaptureStateForTest(), [
      { slot: 'bank-card', chunks: null, bytes: [0xff, 0xd8, 0xff, 0xd9] },
      {
        slot: 'registration-certificate-000001',
        chunks: null,
        bytes: [0xff, 0xd8, 0xff, 0xd9],
      },
    ]);
    assert.equal(transferredPayloads.length, transfersBeforeQueuedFinish);

    for (
      let step = 0;
      step < 20 && scanner.hiringWizardState().currentDocumentId;
      step += 1
    ) {
      scanner.advanceWizard();
    }
    assert.equal(scanner.hiringWizardState().currentDocumentId, null);
    assert.equal(scanner.documentLifecycleState().finishDisabled, false);
    scanner.setResumableUploadSupportedForTest(true);
    let releaseFirstTransfer;
    transferHoldSide = 'bank-card';
    transferHold = new Promise((resolve) => {
      releaseFirstTransfer = resolve;
    });
    failNextTransferSide = 'registration-certificate-000001';
    const firstFinish = scanner.finishDocumentSession();
    assert.equal(element('finish-transfer-progress').hidden, false);
    assert.equal(
      element('finish-transfer-progress').classList.contains('is-active'),
      true,
    );
    assert.equal(
      element('finish-transfer-track').attributes.get('aria-valuetext'),
      'Übertragung läuft',
    );
    const bothTransfersStarted = await waitUntil(
      () => transferredPayloads.length === transfersBeforeQueuedFinish + 2,
    );
    releaseFirstTransfer();
    transferHoldSide = null;
    transferHold = null;
    await firstFinish;
    assert.equal(element('finish-transfer-progress').hidden, true);
    assert.equal(
      bothTransfersStarted,
      true,
      'resumable transfers start in parallel',
    );
    assert.equal(confirmations, confirmationsBeforeQueuedFinish);
    assert.equal(preparedCaptureCalls.length, preparedBeforeQueuedFinish + 2);
    for (const capture of preparedCaptureCalls.slice(preparedBeforeQueuedFinish)) {
      assert.equal(capture.originalMime, 'image/jpeg');
      assert.equal(capture.fileName, 'bankkarte.jpg');
      assert.deepEqual(
        Array.from(capture.originalBytes),
        [0xff, 0xd8, 0xff, 0xd9],
      );
    }
    assert.equal(scanner.documentLifecycleState().state, 'dashboard');
    assert.equal(scanner.documentLifecycleState().pendingConfirm, false);
    assert.deepEqual(
      transferredPayloads
        .slice(transfersBeforeQueuedFinish)
        .map(({ side }) => side),
      ['bank-card', 'registration-certificate-000001'],
    );
    assert.deepEqual(
      Array.from(transferredPayloads[transfersBeforeQueuedFinish].ciphertext),
      [0, 0, 0],
    );
    assert.deepEqual(scanner.queuedDocumentCaptureStateForTest(), [
      {
        slot: 'registration-certificate-000001',
        chunks: null,
        bytes: [0xaa, 0xbb, 0xcc],
      },
    ]);
    assert.deepEqual(transferStatuses.slice(transfersBeforeQueuedFinish), [
      'Fotos und Dateien werden übertragen …',
      'Fotos und Dateien werden übertragen …',
    ]);

    await scanner.finishDocumentSession();
    assert.equal(element('finish-transfer-progress').hidden, true);
    assert.equal(confirmations, confirmationsBeforeQueuedFinish + 1);
    assert.equal(scanner.documentLifecycleState().state, 'complete');
    assert.equal(scanner.documentLifecycleState().sessionClosed, true);
    assert.deepEqual(
      transferredPayloads
        .slice(transfersBeforeQueuedFinish)
        .map(({ side }) => side),
      [
        'bank-card',
        'registration-certificate-000001',
        'registration-certificate-000001',
      ],
    );
    assert.deepEqual(scanner.queuedDocumentCaptureStateForTest(), []);
    assert.deepEqual(
      Array.from(transferredPayloads.at(-1).ciphertext),
      [0, 0, 0],
    );

    scanner.prepareHiringWizardTest(10, 3);
    const uploadedImageInput = element('wizard-file-input');
    uploadedImageInput.files = [bankPhoto];
    uploadedImageInput.value = 'bankkarte.jpg';
    await scanner.applyWizardFile(uploadedImageInput);
    assert.strictEqual(
      scanner.reviewControlsState().previewBlob,
      bankPhoto,
      'uploaded images are reviewed from their original File',
    );

    scanner.prepareHiringWizardTest(10, 3);
    const pdfFile = new File(
      [new TextEncoder().encode('%PDF-1.7\nTest\n%%EOF')],
      'bankbeleg.pdf',
      { type: 'application/pdf' },
    );
    uploadedImageInput.files = [pdfFile];
    uploadedImageInput.value = 'bankbeleg.pdf';
    await scanner.applyWizardFile(uploadedImageInput);
    assert.notStrictEqual(
      scanner.reviewControlsState().previewBlob,
      pdfFile,
      'a PDF needs an image preview in the existing review',
    );
    element('consent').checked = true;
    scanner.updateReviewControls();
    await scanner.useCapture();
    const pdfSlot = scanner.queuedDocumentCaptureStateForTest()[0]?.slot;
    const pdfPreview = scanner.completedPreviewForTest(pdfSlot);
    assert.ok(pdfPreview.originalPdfUrl);
    assert.deepEqual(
      new Uint8Array(await resolveObjectURL(pdfPreview.originalPdfUrl).arrayBuffer()),
      new Uint8Array(await pdfFile.arrayBuffer()),
      'the document title retains the full original PDF',
    );

    // The native camera photo uses its chosen slot without another document
    // detection pass. The original File is kept separately from this preview.
    scanner.prepareHiringWizardTest(10, 3);
    const detectionCallsBeforeNativePreview = stillDetectionCalls.length;
    const photoCanvases = [];
    canvasFactoryHook = () => {
      const operations = [];
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          save() {},
          restore() {},
          beginPath() {},
          moveTo() {},
          lineTo() {},
          closePath() {},
          clip() {
            operations.push('clip');
          },
          transform() {
            operations.push('transform');
          },
          drawImage(...args) {
            operations.push({ draw: args });
          },
          fillRect() {},
          getImageData() {
            operations.push('getImageData');
            return {
              width: canvas.width,
              height: canvas.height,
              data: new Uint8ClampedArray(canvas.width * canvas.height * 4),
            };
          },
          putImageData() {
            operations.push('putImageData');
          },
        }),
        toBlob(callback, type, quality) {
          operations.push({ encode: { type, quality } });
          callback(
            new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], {
              type: 'image/jpeg',
            }),
          );
        },
      };
      photoCanvases.push({ canvas, operations });
      return canvas;
    };
    let closedBitmaps = 0;
    defineGlobal('createImageBitmap', async () => ({
      width: 1600,
      height: 1200,
      close() {
        closedBitmaps += 1;
      },
    }));
    nextStillDetection = {
      corners: [
        { x: 550, y: 50 },
        { x: 1050, y: 50 },
        { x: 1050, y: 1150 },
        { x: 550, y: 1150 },
      ],
    };
    const routedBankPhoto = await scanner.prepareWizardCameraPhoto(
      bankPhoto,
      bankDefinition,
      'bank-card',
    );
    assert.equal(routedBankPhoto.slot, 'bank-card');
    assert.equal(routedBankPhoto.sourceWidth, 1800);
    assert.equal(photoCanvases.length, 0);
    routedBankPhoto.bytes.fill(0);

    photoCanvases.length = 0;
    nextStillDetection = null;
    const uncroppedBankPhoto = await scanner.prepareWizardCameraPhoto(
      bankPhoto,
      bankDefinition,
      'bank-card',
    );
    assert.equal(uncroppedBankPhoto.slot, 'bank-card');
    assert.equal(photoCanvases.length, 0);
    assert.equal(stillDetectionCalls.length, detectionCallsBeforeNativePreview);
    assert.equal(closedBitmaps, 0);
    uncroppedBankPhoto.bytes.fill(0);
    canvasFactoryHook = null;

    // The front-camera Passbild follows the same immediate original review.
    scanner.prepareHiringWizardTest(10, 1);
    const passbild = new File(['original-passbild'], 'passbild.jpg', {
      type: 'image/jpeg',
    });
    const selfieInput = element('wizard-selfie-input');
    const nativeCallsBeforePassbildReview = nativePhotoCalls.length;
    selfieInput.files = [passbild];
    selfieInput.value = 'passbild.jpg';
    selfieInput.dispatchEvent({ type: 'change' });
    assert.equal(scanner.reviewControlsState().reviewHidden, false);
    assert.equal(scanner.reviewControlsState().title, 'Passbild');
    assert.strictEqual(scanner.reviewControlsState().originalPhoto, passbild);
    assert.strictEqual(scanner.reviewControlsState().previewBlob, passbild);
    assert.equal(scanner.reviewControlsState().processingHidden, true);
    assert.equal(scanner.reviewControlsState().confirmDisabled, true);
    assert.equal(nativePhotoCalls.length, nativeCallsBeforePassbildReview);

    // The preview-only test session exercises the real review controls while
    // keeping captured documents entirely on this phone.
    let unexpectedNetworkCalls = 0;
    defineGlobal('fetch', async () => {
      unexpectedNetworkCalls += 1;
      throw new Error('Der Testmodus darf den Relay-Dienst nicht aufrufen.');
    });
    globalThis.window.location = { ...previewLocation, pathname: '/' };
    await scanner.startStandalonePreview();
    assert.equal(scanner.standalonePreviewActive, true);
    assert.throws(
      () => scanner.callScannerRelay('https://relay.example.test', 'claim', {}),
      /Testmodus/,
    );
    assert.equal(scanner.documentLifecycleState().state, 'dashboard');
    assert.equal(
      scanner.hiringWizardState().currentDocumentId,
      'identity-document',
    );
    assert.equal(unexpectedNetworkCalls, 0);

    const demoPhoto = new File(['desktop-frei'], 'ausweis.jpg', {
      type: 'image/jpeg',
    });
    const demoInput = element('wizard-camera-input');
    demoInput.files = [demoPhoto];
    demoInput.value = 'ausweis.jpg';
    scanner.applyWizardCameraPhoto(demoInput);
    assert.equal(scanner.reviewControlsState().reviewHidden, false);
    assert.strictEqual(scanner.reviewControlsState().originalPhoto, demoPhoto);
    assert.equal(scanner.reviewControlsState().confirmDisabled, true);
    const preparationsBeforeConsent = nativePhotoCalls.length;
    const payloadsBeforeConsent = preparedCaptureCalls.length;
    const transfersBeforeConsent = transferredPayloads.length;
    await scanner.useCapture();
    assert.equal(nativePhotoCalls.length, preparationsBeforeConsent + 1);
    assert.equal(preparedCaptureCalls.length, payloadsBeforeConsent);
    assert.equal(transferredPayloads.length, transfersBeforeConsent);
    assert.equal(unexpectedNetworkCalls, 0);

    element('consent').checked = true;
    scanner.updateReviewControls();
    assert.equal(scanner.reviewControlsState().confirmDisabled, false);
    await scanner.useCapture();
    assert.equal(nativePhotoCalls.length, preparationsBeforeConsent + 1);
    assert.strictEqual(nativePhotoCalls.at(-1).file, demoPhoto);
    assert.equal(preparedCaptureCalls.length, payloadsBeforeConsent);
    assert.equal(transferredPayloads.length, transfersBeforeConsent);
    assert.equal(unexpectedNetworkCalls, 0);
    assert.deepEqual(Array.from(nativePhotoBytes.at(-1)), [0, 0, 0, 0]);
    assert.equal(scanner.documentLifecycleState().state, 'dashboard');
    assert.ok(scanner.documentLifecycleState().completedSlots.length > 0);
    assert.equal(scanner.completedPreviewCountForTest(), 1);

    scanner.prepareHiringWizardTest(10, 11);
    assert.equal(scanner.documentLifecycleState().finishDisabled, false);
    await scanner.finishDocumentSession();
    assert.equal(scanner.documentLifecycleState().state, 'complete');
    assert.equal(scanner.documentLifecycleState().sessionClosed, true);
    assert.equal(unexpectedNetworkCalls, 0);
    assert.equal(scanner.completedPreviewCountForTest(), 0);
  } finally {
    for (const [name, descriptor] of originalGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test('simplified identity capture shows front and back, then uploads only on "Abschließen"', async () => {
  const source = await readFile(new URL('scanner.js', directory), 'utf8');
  const version = source.match(/const PAGE_VERSION = '([^']+)';/)?.[1];
  assert.ok(version);
  const stub = (code) =>
    `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  const fileCaptureStubUrl = stub(`
export function validatePhoneFile() {}
export async function pickPhoneFiles() { return null; }
export async function preloadPhoneFileRenderer() {}
export async function readOriginalPhoneFile() { throw new Error('not used'); }
export async function renderPhoneFile(file, options) {
  globalThis.__identityRenderCalls.push({ name: file.name, ...options });
  const bytes = new Uint8Array([255, 216, 1, 2, 3, 255, 217]);
  return {
    blob: new Blob([bytes], { type: 'image/jpeg' }),
    bytes,
    pdfBytes: null,
    width: options.outputWidth,
    height: Math.round(options.outputWidth / options.aspectRatio),
    pageCount: file.pageCount ?? 1,
  };
}
`);
  const recognizerStubUrl = stub(`
export function recognizeDocumentCanvas() { return Promise.resolve({ accepted: false }); }
export function cancelDocumentRecognition() { return Promise.resolve(); }
export function disposeDocumentRecognizer() { return Promise.resolve(); }
`);
  const instrumentedSource = source
    .replace(
      `from './scanner-core.js?v=${version}';`,
      `from ${JSON.stringify(new URL('scanner-core.js', directory).href)};`,
    )
    .replace(
      `from './document-recognizer.js?v=${version}';`,
      `from ${JSON.stringify(recognizerStubUrl)};`,
    )
    .replace(
      `from './relay-client.js?v=${version}';`,
      `from ${JSON.stringify(new URL('relay-client.js', directory).href)};`,
    )
    .replace(
      `from './file-capture.js?v=${version}';`,
      `from ${JSON.stringify(fileCaptureStubUrl)};`,
    )
    .replace(
      `from './document-detector.js?v=${version}';`,
      `from ${JSON.stringify(new URL('document-detector.js', directory).href)};`,
    )
    .replace(
      `from './document-scanner-controller.js?v=${version}';`,
      `from ${JSON.stringify(new URL('document-scanner-controller.js', directory).href)};`,
    )
    .replace(
      /\nvoid start\(\);\s*$/,
      `
export {
  completeIdentityCapture,
  restartIdentityCapture,
  addIdentityFiles,
  useIdentityWithoutBack,
};
export function prepareIdentityTest(key) {
  protocolVersion = '2';
  captureMode = 'documents-v2';
  documentSetVersion = 5;
  sessionClaimed = true;
  sessionClosed = false;
  busy = false;
  pendingConfirm = false;
  completedSlots.clear();
  deferredDocumentIds.clear();
  clearIdentityCapture();
  sessionId = '11111111-1111-4111-8111-111111111111';
  phoneSession = 'phone-session-proof';
  endpoint = 'https://script.google.com/macros/s/test/exec';
  encryptionKey = key;
  payloadTransport = 'plain-v1';
  showIdentity();
}
export function seedFinalizedIdentitySlotsForTest(slots) {
  completedSlots.clear();
  deferredDocumentIds.clear();
  for (const slot of slots) completedSlots.add(slot);
  renderIdentity();
}
export function identityTestState() {
  return {
    state,
    sessionClosed,
    title: elements.identityTitle.textContent,
    identityHidden: elements.identity.hidden,
    completeHidden: elements.complete.hidden,
    fatalHidden: elements.fatal.hidden,
    previewsHidden: elements.identityPreviews.hidden,
    frontImageHidden: elements.identityFrontZoom.hidden,
    backFigureHidden: elements.identityBackFigure.hidden,
    backImageHidden: elements.identityBackZoom.hidden,
    zoomHintHidden: elements.identityZoomHint.hidden,
    methodsHidden: elements.identityMethods.hidden,
    noBackHidden: elements.identityNoBack.hidden,
    finishHidden: elements.identityFinish.hidden,
    restartHidden: elements.identityRestart.hidden,
    completeText: elements.identityComplete.textContent,
    status: elements.identityStatus.textContent,
  };
}
`,
    );
  assert.doesNotMatch(instrumentedSource, /\nvoid start\(\);\s*$/);
  assert.match(instrumentedSource, /data:text\/javascript;base64/);

  const names = [
    'cancelAnimationFrame',
    'document',
    'fetch',
    'HTMLButtonElement',
    'requestAnimationFrame',
    'screen',
    'window',
    '__identityRenderCalls',
  ];
  const originals = names.map((name) => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]);
  const defineGlobal = (name, value) =>
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const names = new Set();
      elements.set(id, {
        attributes: new Map(),
        classList: {
          add: (...items) => items.forEach((item) => names.add(item)),
          remove: (...items) => items.forEach((item) => names.delete(item)),
          toggle: (name, force) => {
            const on = force === undefined ? !names.has(name) : Boolean(force);
            if (on) names.add(name);
            else names.delete(name);
            return on;
          },
          contains: (name) => names.has(name),
        },
        disabled: false,
        files: [],
        firstElementChild: { style: {} },
        focus() {},
        hidden: false,
        pause() {},
        replaceChildren() {},
        srcObject: null,
        style: {
          setProperty(name, value) {
            this[name] = String(value);
          },
          removeProperty(name) {
            delete this[name];
          },
        },
        textContent: '',
        value: '',
        addEventListener() {},
        removeEventListener() {},
        removeAttribute(name) {
          this.attributes.delete(name);
          if (name === 'src') this.src = '';
        },
        setAttribute(name, value) {
          this.attributes.set(name, String(value));
        },
      });
    }
    return elements.get(id);
  };

  const relayCalls = [];
  let finalizeMissingFor = null;
  const respond = (action, payload) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ schemaVersion: 1, action, ...payload }),
  });
  try {
    defineGlobal('__identityRenderCalls', []);
    defineGlobal('HTMLButtonElement', class {});
    defineGlobal('requestAnimationFrame', () => 1);
    defineGlobal('cancelAnimationFrame', () => {});
    defineGlobal('screen', { orientation: { unlock() {} } });
    defineGlobal('window', {
      addEventListener() {},
      clearTimeout,
      setTimeout,
    });
    defineGlobal('document', {
      addEventListener() {},
      getElementById: element,
      createElement: () => ({ getContext: () => ({}) }),
      visibilityState: 'visible',
    });
    defineGlobal('fetch', async (_endpoint, init) => {
      const { action, request } = JSON.parse(init.body);
      relayCalls.push({ action, request });
      if (action === 'upload') return respond(action, { status: 'stored' });
      if (action === 'finalize') {
        if (finalizeMissingFor === request.side) {
          return respond(action, { status: 'missing', missingIndices: [0] });
        }
        return respond(action, { status: 'finalized' });
      }
      if (action === 'confirm') return respond(action, { status: 'ready' });
      throw new Error(`unexpected relay action ${action}`);
    });

    const scanner = await import(stub(instrumentedSource));
    const key = await globalThis.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt'],
    );
    const picked = (...files) => ({ files, value: 'C:\\fakepath\\x' });
    const photo = (name) => ({ name, type: 'image/jpeg', size: 4_000_000 });
    const slotsOf = (action) =>
      relayCalls
        .filter((call) => call.action === action)
        .map((call) => call.request.side ?? call.request.slots);

    // 1) Front by camera, back by a second photo.
    scanner.prepareIdentityTest(key);
    let view = scanner.identityTestState();
    assert.equal(view.state, 'identity');
    assert.equal(view.title, 'Ausweis erfassen');
    assert.equal(view.methodsHidden, false);
    assert.equal(view.finishHidden, true);
    assert.equal(view.previewsHidden, true);
    assert.equal(view.restartHidden, true, 'nothing to retake yet');
    assert.equal(view.zoomHintHidden, true);

    await scanner.addIdentityFiles(picked(photo('vorderseite.jpg')));
    view = scanner.identityTestState();
    assert.equal(view.title, 'Jetzt die Rückseite');
    assert.equal(view.previewsHidden, false);
    assert.equal(view.frontImageHidden, false);
    assert.equal(view.backImageHidden, true);
    assert.equal(view.noBackHidden, false);
    assert.equal(view.finishHidden, true);
    assert.equal(view.zoomHintHidden, false);
    assert.equal(
      view.restartHidden,
      false,
      'a blurry front can be retaken before the back is captured',
    );
    assert.equal(
      relayCalls.length,
      0,
      'nothing is uploaded before Abschließen',
    );

    // Retaking at the back step clears the front instead of filling the back.
    scanner.restartIdentityCapture();
    view = scanner.identityTestState();
    assert.equal(view.title, 'Ausweis erfassen');
    assert.equal(view.previewsHidden, true);
    await scanner.addIdentityFiles(picked(photo('vorderseite-neu.jpg')));
    view = scanner.identityTestState();
    assert.equal(view.title, 'Jetzt die Rückseite');

    await scanner.addIdentityFiles(picked(photo('rueckseite.jpg')));
    view = scanner.identityTestState();
    assert.equal(view.title, 'Bitte prüfen');
    assert.equal(view.methodsHidden, true);
    assert.equal(view.finishHidden, false);
    assert.equal(view.backImageHidden, false);
    assert.equal(view.completeText, 'Abschließen');
    assert.equal(relayCalls.length, 0);
    for (const call of globalThis.__identityRenderCalls) {
      assert.equal(call.outputWidth, 1_800);
      assert.equal(call.maxFileBytes, 30 * 1024 * 1024);
      assert.equal(call.aspectRatio, 85.6 / 53.98);
      assert.equal(call.maxImagePixels, 64_000_000);
      assert.equal(call.background, '#dcdfe2');
      assert.equal(call.trimWhiteMargins, true);
    }
    // The second file filled the back: a PDF would be read from page 2.
    assert.deepEqual(
      globalThis.__identityRenderCalls.map((call) => call.pageNumber),
      [1, 1, 2],
    );

    await scanner.completeIdentityCapture();
    view = scanner.identityTestState();
    assert.equal(view.completeHidden, false);
    assert.equal(view.identityHidden, true);
    assert.equal(view.fatalHidden, true);
    assert.deepEqual(slotsOf('finalize'), ['id-front', 'id-back']);
    assert.deepEqual(slotsOf('confirm'), [['id-back', 'id-front']]);

    // 2) One two-page PDF fills both sides at once.
    relayCalls.length = 0;
    globalThis.__identityRenderCalls.length = 0;
    scanner.prepareIdentityTest(key);
    await scanner.addIdentityFiles(
      picked({
        name: 'ausweis.pdf',
        type: 'application/pdf',
        size: 900_000,
        pageCount: 2,
      }),
    );
    view = scanner.identityTestState();
    assert.equal(view.finishHidden, false);
    assert.deepEqual(
      globalThis.__identityRenderCalls.map((call) => call.pageNumber),
      [1, 2],
    );
    // A multi-page passport PDF can still be declared single-sided.
    assert.equal(view.noBackHidden, false);
    await scanner.useIdentityWithoutBack();
    view = scanner.identityTestState();
    assert.equal(view.backFigureHidden, true);
    assert.equal(view.noBackHidden, true);
    assert.equal(view.finishHidden, false);

    // 3) A document without a back side uses the single passport slot.
    relayCalls.length = 0;
    globalThis.__identityRenderCalls.length = 0;
    scanner.prepareIdentityTest(key);
    await scanner.addIdentityFiles(picked(photo('reisepass.jpg')));
    await scanner.useIdentityWithoutBack();
    view = scanner.identityTestState();
    assert.equal(view.backFigureHidden, true);
    assert.equal(view.finishHidden, false);
    assert.equal(globalThis.__identityRenderCalls.at(-1).aspectRatio, 125 / 88);
    await scanner.completeIdentityCapture();
    assert.deepEqual(slotsOf('finalize'), ['passport-data']);
    assert.deepEqual(slotsOf('confirm'), [['passport-data']]);

    // 3b) A multi-page PDF plus a photo picked together: the photo is the
    //     back side, the PDF only provides the front.
    relayCalls.length = 0;
    globalThis.__identityRenderCalls.length = 0;
    scanner.prepareIdentityTest(key);
    await scanner.addIdentityFiles(
      picked(
        {
          name: 'vorne.pdf',
          type: 'application/pdf',
          size: 500_000,
          pageCount: 2,
        },
        photo('hinten.jpg'),
      ),
    );
    assert.deepEqual(
      globalThis.__identityRenderCalls.map((call) => [
        call.name,
        call.pageNumber,
      ]),
      [
        ['vorne.pdf', 1],
        ['hinten.jpg', 2],
      ],
    );
    assert.equal(scanner.identityTestState().finishHidden, false);

    // 3c) After a reload the relay already holds the front; a blurry new
    //     back can still be retaken, the finalized front is kept.
    relayCalls.length = 0;
    scanner.prepareIdentityTest(key);
    scanner.seedFinalizedIdentitySlotsForTest(['id-front']);
    view = scanner.identityTestState();
    assert.equal(view.title, 'Jetzt die Rückseite');
    await scanner.addIdentityFiles(picked(photo('rueckseite-unscharf.jpg')));
    view = scanner.identityTestState();
    assert.equal(view.title, 'Bitte prüfen');
    assert.equal(view.restartHidden, false);
    scanner.restartIdentityCapture();
    view = scanner.identityTestState();
    assert.equal(view.title, 'Jetzt die Rückseite');
    await scanner.addIdentityFiles(picked(photo('rueckseite-scharf.jpg')));
    await scanner.completeIdentityCapture();
    assert.deepEqual(slotsOf('finalize'), ['id-back']);
    assert.deepEqual(slotsOf('confirm'), [['id-back', 'id-front']]);

    // 4) An interrupted transfer is retried without re-uploading a finalized
    //    side and with the identical prepared payload for the missing side.
    relayCalls.length = 0;
    scanner.prepareIdentityTest(key);
    await scanner.addIdentityFiles(
      picked(photo('vorderseite.jpg'), photo('rueckseite.jpg')),
    );
    finalizeMissingFor = 'id-back';
    await scanner.completeIdentityCapture();
    view = scanner.identityTestState();
    assert.equal(view.identityHidden, false);
    assert.equal(view.completeHidden, true);
    assert.equal(view.completeText, 'Erneut versuchen');
    assert.equal(
      view.restartHidden,
      true,
      'no new capture once uploading began',
    );
    assert.match(view.status, /noch nicht vollständig/);
    const firstBackManifest = relayCalls.find(
      (call) => call.action === 'finalize' && call.request.side === 'id-back',
    ).request;

    finalizeMissingFor = null;
    await scanner.completeIdentityCapture();
    view = scanner.identityTestState();
    assert.equal(view.completeHidden, false);
    const finalized = relayCalls.filter((call) => call.action === 'finalize');
    assert.equal(
      finalized.filter((call) => call.request.side === 'id-front').length,
      1,
      'the finalized front side is not sent again',
    );
    assert.equal(
      finalized.at(-1).request.ivBase64url,
      firstBackManifest.ivBase64url,
      'the retry reuses the already encrypted back side',
    );
    assert.deepEqual(slotsOf('confirm'), [['id-back', 'id-front']]);
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test('an outdated cached page reloads once under a fresh URL and keeps the QR fragment', async () => {
  const source = await readFile(new URL('scanner.js', directory), 'utf8');
  const version = source.match(/const PAGE_VERSION = '([^']+)';/)?.[1];
  assert.ok(version);
  const stub = (code) =>
    `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  const emptyModule = stub(
    'export const IDENTITY_ONLY_DOCUMENT_SET_VERSION = 5; export function renderPhoneFile() {} export function pickPhoneFiles() {} export function preloadPhoneFileRenderer() {} export function readOriginalPhoneFile() {}',
  );
  const instrumented = source
    .replace(
      `from './scanner-core.js?v=${version}';`,
      `from ${JSON.stringify(new URL('scanner-core.js', directory).href)};`,
    )
    .replace(
      `from './document-recognizer.js?v=${version}';`,
      `from ${JSON.stringify(stub('export function recognizeDocumentCanvas() {} export function cancelDocumentRecognition() {} export function disposeDocumentRecognizer() {}'))};`,
    )
    .replace(
      `from './relay-client.js?v=${version}';`,
      `from ${JSON.stringify(new URL('relay-client.js', directory).href)};`,
    )
    .replace(
      `from './file-capture.js?v=${version}';`,
      `from ${JSON.stringify(emptyModule)};`,
    )
    .replace(
      `from './document-detector.js?v=${version}';`,
      `from ${JSON.stringify(new URL('document-detector.js', directory).href)};`,
    )
    .replace(
      `from './document-scanner-controller.js?v=${version}';`,
      `from ${JSON.stringify(new URL('document-scanner-controller.js', directory).href)};`,
    );
  assert.match(instrumented, new RegExp(`const PAGE_VERSION = '${version}';`));

  const originals = ['document', 'window'].map((name) => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]);
  const run = async (search) => {
    const replaced = [];
    const loadingText = {
      textContent: 'Verbindung wird hergestellt …',
    };
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: {
        // The old HTML has none of the new identity elements.
        getElementById: () => null,
        querySelector: (selector) =>
          selector === '#loading p' ? loadingText : null,
      },
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        __SN_SCANNER_BOOTSTRAP_HASH__: '#vG0123456789ABCDEFGHIJ',
        location: {
          pathname: '/',
          search,
          hash: '',
          replace: (url) => replaced.push(url),
        },
      },
    });
    // A unique query keeps each run a separate module instance.
    await assert.rejects(
      () => import(`${stub(instrumented)}#${search || 'plain'}`),
      /Veraltete Seitenversion/,
    );
    return { replaced, loadingText: loadingText.textContent };
  };
  try {
    const first = await run('');
    assert.deepEqual(first.replaced, [
      `/?seite=${version}#vG0123456789ABCDEFGHIJ`,
    ]);
    const oldQr = await run('?scanner=40');
    assert.deepEqual(oldQr.replaced, [
      `/?scanner=40&seite=${version}#vG0123456789ABCDEFGHIJ`,
    ]);
    const newQr = await run('?scanner=47');
    assert.deepEqual(newQr.replaced, [
      `/?scanner=47&seite=${version}#vG0123456789ABCDEFGHIJ`,
    ]);
    // Already reloaded once: no loop, a clear message instead.
    const second = await run(`?seite=${version}`);
    assert.deepEqual(second.replaced, []);
    assert.match(second.loadingText, /veraltet/);
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test('index.html and scanner.js carry the same page version for the stale-cache guard', async () => {
  const [html, script] = await Promise.all([
    readFile(new URL('index.html', directory), 'utf8'),
    readFile(new URL('scanner.js', directory), 'utf8'),
  ]);
  const version = script.match(/const PAGE_VERSION = '([^']+)';/)?.[1];
  assert.ok(version);
  assert.match(html, new RegExp(`id="page-version-${version}"`));
  for (const asset of ['bootstrap-hash.js', 'styles.css', 'scanner.js']) {
    assert.match(
      html,
      new RegExp(`${asset.replace('.', '\\.')}\\?v=${version}"`),
    );
  }
  for (const module of [
    'scanner-core.js',
    'document-recognizer.js',
    'relay-client.js',
    'file-capture.js',
    'document-detector.js',
    'document-scanner-controller.js',
  ]) {
    assert.match(
      script,
      new RegExp(`from '\\./${module.replace('.', '\\.')}\\?v=${version}';`),
    );
  }
});

test('scanner browser policies do not block new upload or preview hosts', async () => {
  const html = await readFile(new URL('index.html', directory), 'utf8');
  const pagePolicy = html.match(
    /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/,
  )?.[1];
  const policies = [pagePolicy];
  try {
    const hostingSource = await readFile(
      new URL('firebase.json', directory),
      'utf8',
    );
    policies.push(
      JSON.parse(hostingSource)
        .hosting.headers.flatMap(({ headers }) => headers)
        .find(({ key }) => key === 'Content-Security-Policy')?.value,
    );
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  for (const policy of policies) {
    assert.ok(policy);
    assert.match(policy, /(?:^|;)\s*connect-src \*(?:;|$)/);
    assert.match(policy, /(?:^|;)\s*img-src \* blob: data:(?:;|$)/);
  }
});

// The release and PR runners check the sources out on Windows with CRLF
// line endings (`* text=auto`, core.autocrlf), so source matches must not
// assume LF.
function withWindowsLineEndings(text) {
  return text.replace(/\r?\n/g, '\r\n');
}

// Text of a top-level function from its signature to its closing brace.
function topLevelFunction(source, signature) {
  const start = source.indexOf(signature);
  if (start < 0) return undefined;
  return source.slice(start).match(/^[\s\S]*?\r?\n}\r?\n/)?.[0];
}

test('queued uploads use schema 2/3 for old QR codes and schema 4 for new ones', async () => {
  const source = await readFile(new URL('scanner.js', directory), 'utf8');
  const body = topLevelFunction(source, 'async function prepareQueuedOriginalCapture(');
  assert.ok(body);
  const run = async ({ search, side, pdfBytes = null }) => {
    let renderedOptions = null;
    let originalReads = 0;
    const capture = {
      side,
      originalFile: { name: pdfBytes ? 'file.pdf' : 'photo.png' },
      previewBytes: new Uint8Array([5, 6, 7]),
      pageNumber: 2,
      width: 2200,
      height: 1500,
      prepared: null,
    };
    const prepare = runInNewContext(`${body}\nprepareQueuedOriginalCapture`, {
      desktopSupportsOriginalFiles: scannerSupportsOriginalFileTransfer(search),
      sessionId: '11111111-1111-4111-8111-111111111111',
      phoneSession: 'phone-session',
      protocolVersion: '2',
      profileForSlot: () => ({ aspectRatio: 85.6 / 53.98 }),
      renderPhoneFile: async (_file, options) => {
        renderedOptions = options;
        return {
          bytes: new Uint8Array([1, 2, 3, 4]),
          pdfBytes,
          width: 1400,
          height: 882,
        };
      },
      readOriginalPhoneFile: async () => {
        originalReads += 1;
        return {
          bytes: new Uint8Array([9, 8, 7, 6]),
          mime: 'image/png',
          fileName: 'photo.png',
        };
      },
      prepareCapturePayload: (options) =>
        preparePlainCapture({
          ...options,
          cryptoApi: webcrypto,
          includeChunks: false,
        }),
      IDENTITY_CAPTURE_MAX_FILE_BYTES: 30 * 1024 * 1024,
      ORIGINAL_PREVIEW_MAX_BYTES: 2 * 1024 * 1024,
      LEGACY_RELAY_MAX_BYTES: 8 * 1024 * 1024,
    });
    const prepared = await prepare(capture);
    assert.equal(await prepare(capture), prepared, 'retry reuses prepared bytes');
    const headerLength = new DataView(prepared.payload.buffer).getUint32(0, false);
    const header = JSON.parse(
      new TextDecoder().decode(prepared.payload.subarray(4, 4 + headerLength)),
    );
    return { header, renderedOptions, originalReads, capture };
  };

  const oldPhoto = await run({ search: '?scanner=40', side: 'identity-document-000001' });
  assert.equal(oldPhoto.header.schemaVersion, 2);
  assert.equal(oldPhoto.header.mime, 'image/jpeg');
  assert.equal(oldPhoto.header.width, 1400);
  assert.equal(oldPhoto.header.height, 882);
  assert.equal(oldPhoto.renderedOptions.pageNumber, 2);
  assert.equal(oldPhoto.renderedOptions.preserveSourceAspect, undefined);
  assert.equal(oldPhoto.originalReads, 0);
  assert.deepEqual([...oldPhoto.capture.previewBytes], [5, 6, 7]);

  const oldPdf = await run({
    search: '?scanner=40',
    side: 'resume',
    pdfBytes: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]),
  });
  assert.equal(oldPdf.header.schemaVersion, 3);
  assert.equal(oldPdf.header.mime, 'application/pdf');
  assert.equal(oldPdf.header.previewBytes, 4);
  assert.equal(oldPdf.originalReads, 0);

  const oversizedPdf = await run({
    search: '?scanner=40',
    side: 'resume',
    pdfBytes: new Uint8Array(8 * 1024 * 1024),
  });
  assert.equal(oversizedPdf.header.schemaVersion, 2);
  assert.equal(oversizedPdf.header.mime, 'image/jpeg');

  const newPhoto = await run({ search: '?scanner=47', side: 'identity-document-000001' });
  assert.equal(newPhoto.header.schemaVersion, 4);
  assert.equal(newPhoto.header.mime, 'image/png');
  assert.equal(newPhoto.header.width, 2200);
  assert.equal(newPhoto.header.height, 1500);
  assert.equal(newPhoto.renderedOptions, null);
  assert.equal(newPhoto.originalReads, 1);
});

test('camera scans use detected corners, perspective correction and automatic capture', async () => {
  const original = await readFile(new URL('scanner.js', directory), 'utf8');
  for (const script of [original, withWindowsLineEndings(original)]) {
    const freeze = topLevelFunction(script, 'function freezeGuidedVideoFrame(');
    assert.ok(freeze);
    assert.match(freeze, /latestDocumentDetection/);
    assert.match(freeze, /scaleDocumentQuad\(/);
    assert.match(freeze, /documentScan:/);
    assert.match(freeze, /cornerOffsets:/);
    const produce = topLevelFunction(script, 'async function produceCapture(');
    assert.ok(produce);
    assert.match(produce, /await detectDocumentInStill\(\s*still,/);
    // Cards keep the former area floors, paper may be small.
    assert.match(
      produce,
      /documentMinAreaShare\(capturedSlot, \{ final: true \}\)/,
    );
    assert.match(produce, /documentOutputSize\(/);
    assert.match(produce, /drawPerspectiveQuadAsRectangle\(/);
    assert.doesNotMatch(produce, /analyzeCardCompletenessInSource\(/);
    const live = topLevelFunction(script, 'function beginAnalysis(');
    assert.ok(live);
    assert.match(live, /detectDocumentPixels\(/);
    assert.match(live, /updateDocumentAutoCaptureState\(/);
    assert.match(live, /applyDocumentCornerOffsets\(/);
    assert.match(live, /capturePhoto\(\{ automatic: true \}\)/);
    const finalScan = topLevelFunction(script, 'function finalDocumentScan(');
    assert.ok(finalScan);
    assert.match(finalScan, /applyDocumentCornerOffsets\(/);
    assert.match(finalScan, /live\.manuallyAdjusted === true/);
    assert.match(finalScan, /documentQuadArea\(detected\.corners\)/);
    assert.match(finalScan, /documentQuadArea\(live\.corners\)/);
  }
});

test('camera scans of any shape reach the laptop on the slot page', async () => {
  const original = await readFile(new URL('scanner.js', directory), 'utf8');
  for (const script of [original, withWindowsLineEndings(original)]) {
    const produce = topLevelFunction(script, 'async function produceCapture(');
    assert.ok(produce);
    // Narrow receipts are not rejected as "zu klein" (live and strict check).
    assert.equal(
      produce.match(/documentScanEdgeMinimums\(nativeWidth, nativeHeight/g)
        ?.length,
      2,
    );
    // Card or paper decides the slot before the page is built for it.
    const decide = produce.indexOf('automaticCaptureSlot(');
    const layout = produce.indexOf(
      'relayPageLayout(outputSlot, nativeWidth, nativeHeight)',
    );
    const encode = produce.indexOf('await canvasToJpeg(pageCanvas)');
    assert.ok(decide > 0 && layout > decide && encode > layout);
    assert.match(produce, /currentWizardDocument\(\),\s+completedSlots,/);
    assert.match(produce, /relayPageBackground\(outputSlot\)/);
    // The header carries the page size the laptop checks against the JPEG.
    assert.match(
      produce,
      /slot: outputSlot,[\s\S]*?width: page\.width,\s+height: page\.height,/,
    );
    assert.doesNotMatch(produce, /canvasToJpeg\(canvas\)/);
    const capture = topLevelFunction(script, 'async function capturePhoto(');
    assert.ok(capture);
    const adopt = capture.indexOf('side = result.slot;');
    assert.ok(adopt > 0 && adopt < capture.indexOf('showCaptureReview('));
    const file = topLevelFunction(script, 'async function applyWizardFile(');
    assert.ok(file);
    assert.match(file, /const targetSlot = fileUploadSlot\(/);
    const retake = topLevelFunction(script, 'function repeatCapture(');
    assert.ok(retake);
    assert.match(retake, /side = cameraSlot;/);
  }
});

test('source checks in this suite also hold for a CRLF checkout', async () => {
  const original = await readFile(new URL('scanner.js', directory), 'utf8');
  const windows = withWindowsLineEndings(original);
  assert.ok(windows.includes('\r\n'));
  assert.ok(!/[^\r]\n/.test(windows));
  for (const signature of [
    'function frozenCaptureCrop(',
    'async function produceCapture(',
    'function beginAnalysis(',
  ]) {
    const lf = topLevelFunction(original, signature);
    const crlf = topLevelFunction(windows, signature);
    assert.ok(lf && crlf, signature);
    assert.equal(crlf, withWindowsLineEndings(lf), signature);
  }
  // The instrumented page swaps produceCapture and start() by pattern; both
  // patterns must find their target with either line ending.
  for (const source of [original, windows]) {
    assert.match(
      source,
      /    const result = await produceCapture\(\r?\n      frozenCapture,\r?\n      capturedCameraGeneration,\r?\n    \);/,
    );
    assert.match(source, /\nvoid start\(\);\s*$/);
  }
});
