import {
  analyzeCaptureQuality,
  analyzeDocumentPresence,
  automaticCaptureSlot,
  canCompleteDocumentSession,
  containViewRect,
  documentAcceptsSlot,
  documentScanEdgeMinimums,
  documentScanStatus,
  documentSlotsForDefinition,
  drawPerspectiveQuadAsRectangle,
  enhanceScanPixels,
  fileUploadSlot,
  ID_CARD_ASPECT_RATIO,
  IDENTITY_CAPTURE_BACKGROUND,
  IDENTITY_CAPTURE_MAX_FILE_BYTES,
  IDENTITY_CAPTURE_MAX_IMAGE_PIXELS,
  IDENTITY_CAPTURE_OUTPUT_WIDTH,
  IDENTITY_ONLY_DOCUMENT_SET_VERSION,
  HIRING_DOCUMENT_SET_VERSION,
  identityCaptureStateFromSlots,
  identityCaptureUploadSlots,
  identityDocumentPage,
  identityDocumentAwaitsBack,
  isIdentityDocumentSlot,
  isQualificationCertificateSlot,
  isSingleSidedIdentityCapture,
  isWholeCardSlot,
  isRegistrationCertificateSlot,
  isPlausibleSocialSecurityNumber,
  isPlausibleTaxId,
  isPlausibleTaxNumber,
  nextIdentityCaptureSide,
  nextDocumentSlot,
  normalizeSocialSecurityNumber,
  normalizeTaxId,
  normalizeTaxNumber,
  parseDiscoveredScannerBootstrap,
  parseScannerBootstrap,
  PASSPORT_ASPECT_RATIO,
  qualificationCertificateSlotNumber,
  reconcileDiscoveredDocumentSetVersion,
  registrationCertificateSlotNumber,
  relayPageBackground,
  relayPageLayout,
  scannerDocumentsForSession,
  scannerSupportsOriginalFileTransfer,
} from './scanner-core.js?v=20261204-compatible-files-v48';
import {
  cancelDocumentRecognition,
  disposeDocumentRecognizer,
  recognizeDocumentCanvas,
} from './document-recognizer.js?v=20261204-compatible-files-v48';
import {
  callRelayWithRecovery,
  createPhoneSession,
  deriveCompactStaticPairing,
  decryptStaticBootstrap,
  disposePreparedCapture,
  ensureCaptureChunks,
  importCaptureKey,
  importStaticPairingKey,
  PLAIN_CAPTURE_TRANSPORT,
  prepareEncryptedCapture,
  preparePlainCapture,
  releaseCaptureChunks,
  RelayError,
  uploadChunksConcurrently,
  uploadChunksWithBatchFallback,
  uploadResumablePayload,
  waitForStaticSession,
} from './relay-client.js?v=20261204-compatible-files-v48';

import {
  pickPhoneFiles,
  preloadPhoneFileRenderer,
  readOriginalPhoneFile,
  renderPhoneFile,
} from './file-capture.js?v=20261204-compatible-files-v48';
import {
  detectDocument,
  quadAspect,
  quadSize,
} from './document-detector.js?v=20261204-compatible-files-v48';
import {
  applyDocumentCornerOffsets,
  createDocumentAutoCaptureState,
  defaultDocumentGuideQuad,
  documentQuadArea,
  documentOutputSize,
  documentQuadMatchesGuide,
  documentQuadsAreConsistent,
  moveDocumentQuadCorner,
  namedDocumentQuad,
  scaleDocumentQuad,
  updateDocumentAutoCaptureState,
} from './document-scanner-controller.js?v=20261204-compatible-files-v48';

// The QR code opens "/". A browser may still hold an older cached copy of
// that page, which then loads this newer script (Firebase serves the current
// file for every ?v= query). Such mixed versions would crash on missing
// elements, so the page reloads itself once under a fresh URL. The secure
// fragment is re-attached; bootstrap-hash.js already moved it into memory.
// index.html carries an element named after its exact version.
const PAGE_VERSION = '20261204-compatible-files-v48';
const FRESH_PAGE_PARAMETER = 'seite';
const desktopSupportsOriginalFiles = scannerSupportsOriginalFileTransfer(
  window.location?.search ?? '',
);
const STANDALONE_PREVIEW_HOST =
  'sicherheit-nord-ausweisscan--scanner-test-a6dnfer6.web.app';

function isStandalonePreviewMode(location, bootstrapHash) {
  return (
    location?.hostname === STANDALONE_PREVIEW_HOST &&
    new URLSearchParams(location.search).get('demo') === '1' &&
    !location.hash &&
    !bootstrapHash
  );
}

function callScannerRelay(...args) {
  if (standalonePreviewActive) {
    throw new Error('Im Testmodus ist keine Übertragung möglich.');
  }
  return callRelayWithRecovery(...args);
}
if (!document.getElementById(`page-version-${PAGE_VERSION}`)) {
  const parameters = new URLSearchParams(window.location.search);
  if (parameters.get(FRESH_PAGE_PARAMETER) !== PAGE_VERSION) {
    const fragment =
      typeof window.__SN_SCANNER_BOOTSTRAP_HASH__ === 'string'
        ? window.__SN_SCANNER_BOOTSTRAP_HASH__
        : window.location.hash;
    parameters.set(FRESH_PAGE_PARAMETER, PAGE_VERSION);
    window.location.replace(
      `${window.location.pathname}?${parameters.toString()}${fragment}`,
    );
  } else {
    const loadingText = document.querySelector('#loading p');
    if (loadingText) {
      loadingText.textContent =
        'Die Seite ist veraltet. Bitte den QR-Code erneut scannen.';
    }
  }
  throw new Error('Veraltete Seitenversion.');
}

const MAX_FINALIZE_ATTEMPTS = 5;
const LIVE_ANALYSIS_INTERVAL_MS = 180;
const MAX_LIVE_ANALYSIS_EDGE = 360;
const FINAL_DOCUMENT_DETECTION_EDGE = 900;
const DOCUMENT_MIN_AREA_SHARE = 0.025;
// Cards keep the former floors: a smaller quad inside a card is its photo or
// a printed box, not the card. Only paper (receipts, letters) may be small.
const CARD_LIVE_MIN_AREA_SHARE = 0.08;
const CARD_FINAL_MIN_AREA_SHARE = 0.06;
const FINAL_DOCUMENT_MINIMUM_LIVE_AREA_RATIO = 0.8;
const AUTO_CAPTURE_HOLD_MS = 1_200;
const MAX_CAPTURE_LONG_EDGE = 2_000;
const NATIVE_PHOTO_UPLOAD_LONG_EDGE = 1_800;
const NATIVE_PHOTO_JPEG_QUALITY = 0.88;
const ORIGINAL_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;
const LEGACY_RELAY_MAX_BYTES = 8 * 1024 * 1024;
const VIDEO_FALLBACK_MIN_LONG_EDGE = 640;
const VIDEO_FALLBACK_MIN_SHORT_EDGE = 400;
const VIDEO_FALLBACK_MIN_SHARPNESS = 12;
const CAPTURE_VIBRATION_PATTERN = [80, 40, 120];
const RELAY_RECOVERY_DELAY_MS = 900;
const UPLOAD_CONCURRENCY = 8;
const UPLOAD_BATCH_CONCURRENCY = 4;
let batchUploadSupported = false;
let resumableUploadSupported = false;
let legacyUploadTail = Promise.resolve();
const TAX_ID_PAGE_WIDTH = 1_400;
const TAX_ID_PAGE_HEIGHT = 1_980;
const CAMERA_FRAME_INSTRUCTION = 'Kamera ruhig über das Dokument halten.';
const CARD_FRAME_INSTRUCTION = 'Kamera ruhig über die Karte halten.';
const IDENTITY_FRAME_INSTRUCTION =
  'Kamera ruhig über das Ausweisdokument halten.';
const ID_CARD_BACK_FRAME_INSTRUCTION =
  'Kamera ruhig über die Rückseite halten.';
const GREEN_FRAME_STATUS = 'Dokument erkannt – ruhig halten.';
const DEFAULT_VIEWPORT_CONTENT =
  'width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover';
const CAMERA_VIEWPORT_CONTENT =
  'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, shrink-to-fit=no, viewport-fit=cover';

const elements = Object.fromEntries(
  [
    'app',
    'viewport-meta',
    'loading',
    'loading-hint',
    'dashboard',
    'dashboard-title',
    'demo-mode-note',
    'document-list',
    'wizard-progress',
    'wizard-meter',
    'wizard-instruction',
    'wizard-methods',
    'wizard-camera',
    'wizard-file',
    'wizard-file-sources',
    'wizard-file-documents',
    'wizard-file-media',
    'wizard-tax-type',
    'wizard-already-available',
    'wizard-file-input',
    'wizard-media-input',
    'wizard-camera-input',
    'wizard-selfie-input',
    'wizard-back',
    'wizard-next',
    'document-finish',
    'finish-session',
    'finish-transfer-progress',
    'finish-transfer-track',
    'finish-transfer-fill',
    'dashboard-status',
    'identity',
    'identity-title',
    'identity-instruction',
    'identity-previews',
    'identity-front-zoom',
    'identity-front-image',
    'identity-front-placeholder',
    'identity-back-figure',
    'identity-back-zoom',
    'identity-back-image',
    'identity-back-placeholder',
    'identity-zoom-hint',
    'identity-methods',
    'identity-scan',
    'identity-upload',
    'identity-no-back',
    'identity-finish',
    'identity-complete',
    'identity-restart',
    'identity-progress',
    'identity-status',
    'identity-camera-input',
    'identity-file-input',
    'document-preview',
    'document-preview-title',
    'document-preview-back',
    'document-preview-grid',
    'image-preview',
    'image-preview-title',
    'image-preview-close',
    'image-preview-image',
    'tax-id-card',
    'tax-id-stage',
    'tax-id-title',
    'tax-id-back',
    'tax-id-methods',
    'tax-id-type',
    'tax-id-photo',
    'tax-id-form',
    'tax-id-input-label',
    'tax-id-input',
    'tax-id-error',
    'tax-id-submit',
    'tax-id-photo-input',
    'camera-stage',
    'camera',
    'rotate-phone',
    'id-guide',
    'document-outline-shade',
    'document-outline-polygon',
    'document-corner-loupe',
    'countdown',
    'side-label',
    'camera-status',
    'start-camera',
    'back-to-dashboard',
    'torch-toggle',
    'capture-document',
    'capture-processing',
    'capture-processing-image',
    'capture-processing-spinner',
    'capture-processing-title',
    'capture-processing-status',
    'capture-processing-retry',
    'review',
    'review-title',
    'demo-review-note',
    'review-preview-open',
    'preview',
    'consent',
    'consent-label',
    'use-capture',
    'repeat-capture',
    'upload-progress',
    'review-status',
    'fatal',
    'fatal-message',
    'complete',
    'demo-complete-note',
    'analysis-canvas',
    'capture-canvas',
  ].map((id) => [
    id.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase()),
    document.getElementById(id),
  ]),
);
const documentCornerHandles = Array.from({ length: 4 }, (_value, index) =>
  document.getElementById(`document-corner-${index}`),
);
const documentCornerBrackets = Array.from({ length: 4 }, (_value, index) =>
  document.getElementById(`document-corner-bracket-${index}`),
);

let endpoint = '';
let sessionId = '';
let phoneSession = '';
let encryptionKey = null;
let payloadTransport = 'encrypted-v1';
let sessionClaimed = false;
let sessionClosed = false;
let standalonePreviewActive = false;
let protocolVersion = '1';
let captureMode = 'identity-v1';
let documentSetVersion = 2;
let side = 'front';
const completedSlots = new Set();
// Confirmed document captures stay on this phone until the final step. A
// successful upload removes only that slot, so a failed finish can be retried.
const queuedDocumentCaptures = new Map();
const deferredDocumentIds = new Set();
// Local-only choice: the applicant confirms that the CV already exists. It
// must not create a placeholder slot or send any bytes to the laptop.
const alreadyAvailableDocumentIds = new Set();
// Ausweis pages transferred in this page session whose scan was clearly no
// card; see identitySlotOptions.
const singleSidedIdentitySlots = new Set();
const completedCapturePreviews = new Map();
const selectedDocumentIds = new Set();
let selectionLocked = false;
let wizardIndex = 0;
let wizardFileSourcesOpen = false;
let state = 'starting';
let mediaStream = null;
let mediaStreamRequest = null;
let activeVideoTrack = null;
let torchSupported = false;
let torchEnabled = false;
let torchDesired = false;
let torchPending = false;
let torchOperationId = 0;
let torchTransitionPromise = null;
let torchSuppressClicksUntil = 0;
let cameraRequest = null;
let cameraGeneration = 0;
let analysisGeneration = 0;
let analysisFrame = 0;
let lastAnalysisAt = 0;
let documentDetectorWorker = null;
let documentDetectorRequestId = 0;
const documentDetectorRequests = new Map();
let documentDetectionPending = false;
let latestDocumentDetection = null;
let documentAutoCaptureState = createDocumentAutoCaptureState();
let documentCornerOffsets = createDocumentCornerOffsets();
let documentCornerDrag = null;
let automaticCapturePending = false;
let acceptedCapture = null;
let previewUrl = '';
let retryPayload = null;
let pendingConfirm = false;
let busy = false;
let expiryTimer = 0;
let captureFeedbackTimer = 0;
let orientationRefreshFrame = 0;
let orientationResumeFrame = 0;
let cameraViewportLocked = false;
let cameraPresentationGeneration = 0;
let cameraPresentationQueue = Promise.resolve(false);
let cameraFullscreenRequest = null;
let requestedCameraPresentation = 'natural';
let documentOpenPending = false;
let pageCacheSuspended = false;
let activeViewAnimation = null;
let activeViewAnimationTarget = null;
let previewReturnState = 'dashboard';
let expandedPreviewFocusTarget = null;
// Simplified set-5 flow: rendered pages stay only in memory until
// "Abschließen" encrypts and uploads them.
const identitySides = { front: null, back: null };
let identitySingleSided = false;
let loadingHintTimer = 0;
const LOADING_HINT_DELAY_MS = 6_000;
const identityPrepared = new Map();
const SLOT_PROFILES = Object.freeze({
  resume: {
    title: 'Lebenslauf',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Lebenslauf vollständig fotografieren.',
  },
  front: {
    title: 'Vorderseite Personalausweis',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: CARD_FRAME_INSTRUCTION,
  },
  back: {
    title: 'Rückseite Personalausweis',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: ID_CARD_BACK_FRAME_INSTRUCTION,
  },
  'id-front': {
    title: 'Vorderseite Personalausweis',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: CARD_FRAME_INSTRUCTION,
  },
  'id-back': {
    title: 'Rückseite Personalausweis',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: ID_CARD_BACK_FRAME_INSTRUCTION,
  },
  'passport-data': {
    title: 'Datenseite Reisepass',
    aspectRatio: PASSPORT_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: CAMERA_FRAME_INSTRUCTION,
  },
  'health-front': {
    title: 'Vorderseite Krankenkassenkarte',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: CARD_FRAME_INSTRUCTION,
  },
  'health-back': {
    title: 'Rückseite Krankenkassenkarte',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: CARD_FRAME_INSTRUCTION,
  },
  'passport-photo': {
    title: 'Passbild',
    aspectRatio: 35 / 45,
    captureOrientation: 'portrait',
    instruction: 'Gesicht vollständig und gut beleuchtet aufnehmen.',
  },
  'tax-id': {
    title: 'Steueridentifikationsnummer',
    aspectRatio: TAX_ID_PAGE_WIDTH / TAX_ID_PAGE_HEIGHT,
    captureOrientation: 'landscape',
    instruction:
      'Nur den Bereich mit der Steueridentifikationsnummer fotografieren.',
  },
  'police-certificate': {
    title: 'Führungszeugnis',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Führungszeugnis vollständig fotografieren.',
  },
  'bank-card': {
    title: 'Bankkarte',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: 'Kamera ruhig über die Vorderseite der Bankkarte halten.',
  },
  'registration-certificate': {
    title: 'Meldebescheinigung',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Meldebescheinigung vollständig fotografieren.',
  },
  'social-security-number': {
    title: 'Sozialversicherungsnummer',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Nachweis vollständig fotografieren.',
  },
  'tax-number': {
    title: 'Steuernummer',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Nachweis der Steuernummer vollständig fotografieren.',
  },
  'driving-license-front': {
    title: 'Führerschein – Vorderseite',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: CARD_FRAME_INSTRUCTION,
  },
  'driving-license-back': {
    title: 'Führerschein – Rückseite',
    aspectRatio: ID_CARD_ASPECT_RATIO,
    captureOrientation: 'landscape',
    instruction: ID_CARD_BACK_FRAME_INSTRUCTION,
  },
  // Set-10 full pages use the same adaptive scanner as cards; file upload
  // remains available as an alternative.
  'health-insurance-document': {
    title: 'Nachweis der Krankenversicherung',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Nachweis vollständig fotografieren.',
  },
  'bank-proof': {
    title: 'Nachweis Online-Banking',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Name und IBAN gut lesbar aufnehmen.',
    // Phone screenshots are tall: keep their own shape on a portrait canvas.
    sourceAspectRange: Object.freeze([0.4, 1]),
  },
  'qualification-certificate': {
    title: 'Qualifikationsnachweis',
    aspectRatio: 210 / 297,
    captureOrientation: 'portrait',
    instruction: 'Qualifikationsnachweis vollständig fotografieren.',
  },
});

const NUMBER_ENTRY_PROFILES = Object.freeze({
  'tax-id': Object.freeze({
    title: 'Steueridentifikationsnummer',
    buttonLabel: 'Steuer-ID eingeben',
    label: '11-stellige Steueridentifikationsnummer',
    inputMode: 'numeric',
    maxLength: 18,
    autocapitalize: 'none',
    normalize: normalizeTaxId,
    validate: isPlausibleTaxId,
    display: taxIdDisplayValue,
    error:
      'Diese Steueridentifikationsnummer ist nicht gültig. Bitte prüfen Sie die 11 Ziffern.',
    noteLines: Object.freeze([
      'Vom Bewerber eingegeben und bestätigt.',
      'Die amtliche Zuordnung erfolgt im ELStAM-Verfahren.',
    ]),
  }),
  'social-security-number': Object.freeze({
    title: 'Sozialversicherungsnummer',
    buttonLabel: 'Nummer eingeben',
    label: '12-stellige Sozialversicherungsnummer',
    inputMode: 'text',
    maxLength: 20,
    autocapitalize: 'characters',
    normalize: normalizeSocialSecurityNumber,
    validate: isPlausibleSocialSecurityNumber,
    display: socialSecurityNumberDisplayValue,
    error:
      'Bitte prüfen Sie die 12 Stellen: acht Ziffern, ein Buchstabe und drei Ziffern.',
    noteLines: Object.freeze(['Vom Bewerber eingegeben und bestätigt.']),
  }),
  'tax-number': Object.freeze({
    title: 'Steuernummer',
    buttonLabel: 'Nummer eingeben',
    label: 'Steuernummer laut Schreiben des Finanzamts',
    inputMode: 'numeric',
    maxLength: 24,
    autocapitalize: 'none',
    normalize: normalizeTaxNumber,
    validate: isPlausibleTaxNumber,
    display: (value) => value,
    error:
      'Bitte prüfen Sie die Steuernummer. Sie muss 10, 11 oder 13 Ziffern enthalten.',
    noteLines: Object.freeze(['Vom Bewerber eingegeben und bestätigt.']),
  }),
});

function numberEntryProfile(slot = side) {
  return NUMBER_ENTRY_PROFILES[slot] || null;
}

// Every camera document except the pass photo uses adaptive corner detection.
function profileForSlot(slot) {
  const profile = baseProfileForSlot(slot);
  return {
    ...profile,
    autoScan: slot !== 'passport-photo',
    // The adaptive corner detector proves that all four edges are visible;
    // the former fixed-card crop and its duplicate whole-card gate are gone.
    wholeCard: false,
  };
}

function baseProfileForSlot(slot) {
  if (isIdentityDocumentSlot(slot)) {
    const page = identityDocumentPage(slot);
    const documentTitle =
      page.document === 1
        ? 'Ausweis'
        : `Ausweis – Zusatzdokument ${page.document - 1}`;
    const title =
      page.document === 1
        ? page.back
          ? 'Ausweis – Rückseite'
          : 'Ausweis – Vorderseite oder Datenseite'
        : page.back
          ? `${documentTitle} (Rückseite)`
          : documentTitle;
    return {
      title,
      aspectRatio: ID_CARD_ASPECT_RATIO,
      captureOrientation: 'landscape',
      instruction: page.back
        ? ID_CARD_BACK_FRAME_INSTRUCTION
        : IDENTITY_FRAME_INSTRUCTION,
    };
  }
  if (isRegistrationCertificateSlot(slot)) {
    const number = registrationCertificateSlotNumber(slot);
    return {
      ...SLOT_PROFILES['registration-certificate'],
      title: `Meldebescheinigung ${number}`,
    };
  }
  if (isQualificationCertificateSlot(slot)) {
    const number = qualificationCertificateSlotNumber(slot);
    return {
      ...SLOT_PROFILES['qualification-certificate'],
      title: `Qualifikationsnachweis ${number}`,
    };
  }
  return SLOT_PROFILES[slot] || SLOT_PROFILES.front;
}

function availableDocuments() {
  return scannerDocumentsForSession(documentSetVersion, completedSlots);
}

function activeProfile() {
  return profileForSlot(side);
}

function sideTitle() {
  if (protocolVersion === '2' && captureMode === 'documents-v2') {
    return currentWizardDocument()?.title || activeProfile().title;
  }
  return activeProfile().title;
}

function reviewDocumentTitle() {
  if (protocolVersion === '2' && captureMode === 'documents-v2') {
    return currentWizardDocument()?.title || sideTitle();
  }
  return side === 'front' || side === 'back' ? 'Personalausweis' : sideTitle();
}

function applyProfileVisuals() {
  const profile = activeProfile();
  const passport = profile.aspectRatio === PASSPORT_ASPECT_RATIO;
  const taxId = side === 'tax-id';
  elements.cameraStage.classList.toggle(
    'is-document-scanner',
    profile.autoScan,
  );
  elements.captureDocument.hidden = !profile.autoScan;
  if (!profile.autoScan) clearDocumentOutline();
  elements.preview.parentElement.classList.toggle('is-passport', passport);
  elements.preview.parentElement.classList.toggle('is-tax-id', taxId);
  elements.sideLabel.textContent = sideTitle();
  elements.reviewTitle.textContent = reviewDocumentTitle();
}

function setCameraMessage(instruction, status = '') {
  elements.sideLabel.textContent = sideTitle();
  elements.cameraStatus.textContent = status || instruction;
}

function setGuide(valid) {
  window.clearTimeout(captureFeedbackTimer);
  captureFeedbackTimer = 0;
  elements.idGuide.classList.remove('is-capture');
  elements.idGuide.classList.toggle('is-ready', valid);
}

function createDocumentCornerOffsets() {
  return Array.from({ length: 4 }, () => ({ x: 0, y: 0 }));
}

function resetDocumentCornerAdjustment() {
  try {
    documentCornerDrag?.target?.releasePointerCapture?.(
      documentCornerDrag.pointerId,
    );
  } catch {
    // The pointer may already have ended while the camera was closing.
  }
  documentCornerDrag = null;
  documentCornerOffsets = createDocumentCornerOffsets();
  elements.idGuide.classList.remove('is-adjusting');
  elements.documentCornerLoupe.hidden = true;
}

function clearDocumentOutline() {
  elements.idGuide.hidden = true;
  elements.idGuide.classList.remove(
    'is-guide',
    'is-stable',
    'is-ready',
    'is-capture',
    'is-adjusting',
  );
  elements.documentOutlineShade.removeAttribute('d');
  elements.documentOutlinePolygon.removeAttribute('points');
  for (const bracket of documentCornerBrackets) {
    bracket.removeAttribute('d');
  }
  for (const handle of documentCornerHandles) {
    handle.removeAttribute('transform');
  }
  elements.documentCornerLoupe.hidden = true;
}

function currentDocumentGuideDetection(
  frameWidth = elements.camera.videoWidth,
  frameHeight = elements.camera.videoHeight,
) {
  if (
    !activeProfile().autoScan ||
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return null;
  }
  const aspect = activeProfile().aspectRatio;
  const corners = defaultDocumentGuideQuad(frameWidth, frameHeight, aspect);
  return {
    corners,
    rawCorners: corners.map((point) => ({ ...point })),
    aspect,
    confidence: 1,
    cornerOffsets: createDocumentCornerOffsets(),
    frameWidth,
    frameHeight,
    capturedAt: performance.now(),
    guideFallback: true,
  };
}

function renderDefaultDocumentGuide() {
  const guide = currentDocumentGuideDetection();
  if (!guide) {
    clearDocumentOutline();
    return;
  }
  renderDocumentOutline(guide, 0, false, { guide: true });
}

function pointToward(from, to, distance) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!length) return { ...from };
  const scale = Math.min(distance, length * 0.3) / length;
  return {
    x: from.x + dx * scale,
    y: from.y + dy * scale,
  };
}

function renderDocumentCornerLoupe(event, detection) {
  const canvas = elements.documentCornerLoupe;
  const video = elements.camera;
  if (
    !detection?.corners ||
    !video.videoWidth ||
    !video.videoHeight ||
    typeof canvas.getContext !== 'function'
  ) {
    canvas.hidden = true;
    return;
  }
  const framePoint = documentFramePointFromPointer(event, detection);
  const context = canvas.getContext('2d');
  if (!framePoint || !context) {
    canvas.hidden = true;
    return;
  }

  const sourceX = (framePoint.x / detection.frameWidth) * video.videoWidth;
  const sourceY = (framePoint.y / detection.frameHeight) * video.videoHeight;
  const sourceSize = Math.max(
    72,
    Math.min(160, Math.min(video.videoWidth, video.videoHeight) * 0.11),
  );
  const sourceLeft = Math.max(
    0,
    Math.min(video.videoWidth - sourceSize, sourceX - sourceSize / 2),
  );
  const sourceTop = Math.max(
    0,
    Math.min(video.videoHeight - sourceSize, sourceY - sourceSize / 2),
  );
  const width = canvas.width;
  const height = canvas.height;

  context.clearRect(0, 0, width, height);
  context.save();
  context.beginPath();
  context.arc(width / 2, height / 2, width / 2 - 4, 0, Math.PI * 2);
  context.clip();
  context.drawImage(
    video,
    sourceLeft,
    sourceTop,
    sourceSize,
    sourceSize,
    0,
    0,
    width,
    height,
  );
  context.strokeStyle = 'rgba(112, 228, 240, 0.98)';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(width / 2, 18);
  context.lineTo(width / 2, height - 18);
  context.moveTo(18, height / 2);
  context.lineTo(width - 18, height / 2);
  context.stroke();
  context.restore();

  const stageRect = elements.cameraStage.getBoundingClientRect();
  const displaySize = 144;
  const pointerX = event.clientX - stageRect.left;
  const pointerY = event.clientY - stageRect.top;
  const preferredTop = pointerY - displaySize - 68;
  const top = Math.max(
    12,
    Math.min(
      stageRect.height - displaySize - 12,
      preferredTop >= 12 ? preferredTop : pointerY + 68,
    ),
  );
  const left = Math.max(
    12,
    Math.min(stageRect.width - displaySize - 12, pointerX - displaySize / 2),
  );
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  canvas.hidden = false;
}

function renderDocumentOutline(
  detection,
  progress = 0,
  ready = false,
  { guide = false } = {},
) {
  if (!detection?.corners || !activeProfile().autoScan) {
    clearDocumentOutline();
    return;
  }
  const stageRect = elements.cameraStage.getBoundingClientRect();
  if (!stageRect.width || !stageRect.height) {
    clearDocumentOutline();
    return;
  }
  const cameraView = containViewRect(
    elements.camera.videoWidth,
    elements.camera.videoHeight,
    stageRect.width,
    stageRect.height,
  );
  const points = detection.corners.map(({ x, y }) => ({
    x: cameraView.x + (x / detection.frameWidth) * cameraView.width,
    y: cameraView.y + (y / detection.frameHeight) * cameraView.height,
  }));
  elements.idGuide.setAttribute(
    'viewBox',
    `0 0 ${stageRect.width} ${stageRect.height}`,
  );
  elements.documentOutlineShade.setAttribute(
    'd',
    `M 0 0 H ${stageRect.width} V ${stageRect.height} H 0 Z M ${points
      .map(({ x, y }) => `${x} ${y}`)
      .join(' L ')} Z`,
  );
  elements.documentOutlinePolygon.setAttribute(
    'points',
    points.map(({ x, y }) => `${x},${y}`).join(' '),
  );
  points.forEach((point, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const towardPrevious = pointToward(point, previous, 34);
    const towardNext = pointToward(point, next, 34);
    documentCornerBrackets[index].setAttribute(
      'd',
      `M ${towardPrevious.x} ${towardPrevious.y} L ${point.x} ${point.y} L ${towardNext.x} ${towardNext.y}`,
    );
    documentCornerHandles[index].setAttribute(
      'transform',
      `translate(${point.x} ${point.y})`,
    );
  });
  elements.idGuide.hidden = false;
  elements.idGuide.classList.toggle('is-guide', guide);
  elements.idGuide.classList.toggle(
    'is-stable',
    !guide && progress > 0 && !ready,
  );
  elements.idGuide.classList.toggle('is-ready', !guide && ready);
}

function documentFramePointFromPointer(event, detection) {
  const stageRect = elements.cameraStage.getBoundingClientRect();
  if (!stageRect.width || !stageRect.height) return null;
  const cameraView = containViewRect(
    elements.camera.videoWidth,
    elements.camera.videoHeight,
    stageRect.width,
    stageRect.height,
  );
  if (!cameraView.width || !cameraView.height) return null;
  return {
    x:
      ((event.clientX - stageRect.left - cameraView.x) / cameraView.width) *
      detection.frameWidth,
    y:
      ((event.clientY - stageRect.top - cameraView.y) / cameraView.height) *
      detection.frameHeight,
  };
}

function beginDocumentCornerDrag(event) {
  if (
    state !== 'scanning' ||
    busy ||
    automaticCapturePending ||
    !latestDocumentDetection?.rawCorners
  ) {
    return;
  }
  const handle = event.target?.closest?.('[data-document-corner]');
  const cornerIndex = Number(handle?.dataset?.documentCorner);
  if (!Number.isInteger(cornerIndex) || cornerIndex < 0 || cornerIndex > 3) {
    return;
  }
  event.preventDefault();
  handle.setPointerCapture?.(event.pointerId);
  documentCornerDrag = {
    cornerIndex,
    pointerId: event.pointerId,
    target: handle,
  };
  documentAutoCaptureState = createDocumentAutoCaptureState();
  elements.idGuide.classList.remove('is-stable', 'is-ready');
  elements.idGuide.classList.add('is-adjusting');
  renderDocumentCornerLoupe(event, latestDocumentDetection);
}

function moveDocumentCornerDrag(event) {
  if (!documentCornerDrag || event.pointerId !== documentCornerDrag.pointerId) {
    return;
  }
  const detection = latestDocumentDetection;
  if (!detection?.rawCorners) return;
  event.preventDefault();
  const point = documentFramePointFromPointer(event, detection);
  if (!point) return;
  const corners = moveDocumentQuadCorner(
    detection.corners,
    documentCornerDrag.cornerIndex,
    point,
    detection.frameWidth,
    detection.frameHeight,
  );
  const corner = corners[documentCornerDrag.cornerIndex];
  const rawCorner = detection.rawCorners[documentCornerDrag.cornerIndex];
  documentCornerOffsets[documentCornerDrag.cornerIndex] = {
    x: (corner.x - rawCorner.x) / detection.frameWidth,
    y: (corner.y - rawCorner.y) / detection.frameHeight,
  };
  latestDocumentDetection = {
    ...detection,
    corners,
    aspect: quadAspect(corners, detection.frameWidth, detection.frameHeight),
    cornerOffsets: documentCornerOffsets.map((offset) => ({ ...offset })),
    capturedAt: performance.now(),
    manuallyAdjusted: true,
  };
  renderDocumentOutline(latestDocumentDetection, 0, false);
  elements.idGuide.classList.add('is-adjusting');
  renderDocumentCornerLoupe(event, latestDocumentDetection);
}

function finishDocumentCornerDrag(event) {
  if (!documentCornerDrag || event.pointerId !== documentCornerDrag.pointerId) {
    return;
  }
  event.preventDefault();
  try {
    documentCornerDrag.target.releasePointerCapture?.(event.pointerId);
  } catch {
    // Pointer capture is already gone.
  }
  elements.documentCornerLoupe.hidden = true;
  documentCornerDrag = null;
  elements.idGuide.classList.remove('is-adjusting');
  const detection = latestDocumentDetection;
  if (!detection?.corners) return;
  const observedAt = performance.now();
  documentAutoCaptureState = updateDocumentAutoCaptureState(
    createDocumentAutoCaptureState(),
    {
      corners: detection.corners,
      confidence: Math.max(0.5, Number(detection.confidence) || 0),
    },
    observedAt,
    { width: detection.frameWidth, height: detection.frameHeight },
    { holdMs: AUTO_CAPTURE_HOLD_MS },
  );
  latestDocumentDetection = { ...detection, capturedAt: observedAt };
  renderDocumentOutline(latestDocumentDetection, 0, false);
}

function documentRecognitionMessage(result) {
  if (result?.reason === 'wrong-document') {
    return 'Das ausgewählte Dokument liegt noch nicht passend im Rahmen.';
  }
  if (
    result?.code === 'recognition-timeout' ||
    result?.code === 'recognition-unavailable'
  ) {
    return result.reason;
  }
  return 'Dokumenttyp nicht eindeutig erkannt. Bitte vollständig und lesbar ausrichten.';
}

function phoneViewportMetrics() {
  const viewport = window.visualViewport;
  const width = Number(viewport?.width) || Number(globalThis.innerWidth) || 0;
  const height =
    Number(viewport?.height) || Number(globalThis.innerHeight) || 0;
  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}

function phoneViewportIsLandscape(metrics = phoneViewportMetrics()) {
  return metrics.width > metrics.height;
}

function syncCameraViewport() {
  const metrics = phoneViewportMetrics();
  const { width, height } = metrics;
  elements.cameraStage.style.setProperty(
    '--camera-viewport-width',
    `${width}px`,
  );
  elements.cameraStage.style.setProperty(
    '--camera-viewport-height',
    `${height}px`,
  );
  if (elements.camera.videoWidth && elements.camera.videoHeight) {
    const cameraView = containViewRect(
      elements.camera.videoWidth,
      elements.camera.videoHeight,
      width,
      height,
    );
    elements.cameraStage.style.setProperty(
      '--camera-content-width',
      `${cameraView.width}px`,
    );
    elements.cameraStage.style.setProperty(
      '--camera-content-height',
      `${cameraView.height}px`,
    );
  } else {
    elements.cameraStage.style.removeProperty('--camera-content-width');
    elements.cameraStage.style.removeProperty('--camera-content-height');
  }
  const landscape = phoneViewportIsLandscape(metrics);
  elements.cameraStage.classList.toggle('is-landscape', landscape);
  elements.cameraStage.classList.toggle(
    'is-compact-landscape',
    landscape && height <= 620,
  );
  return landscape;
}

function setCameraViewportMode(enabled) {
  const nextLocked = Boolean(enabled);
  if (cameraViewportLocked !== nextLocked) {
    cameraViewportLocked = nextLocked;
    elements.viewportMeta.setAttribute(
      'content',
      nextLocked ? CAMERA_VIEWPORT_CONTENT : DEFAULT_VIEWPORT_CONTENT,
    );
  }
  elements.cameraStage.classList.toggle('is-viewport-locked', nextLocked);
  if (!nextLocked) return;
  syncCameraViewport();
  try {
    window.scrollTo?.(0, 0);
  } catch {
    // Some embedded browsers expose scrollTo but reject it in fullscreen.
  }
}

function clearLandscapeRequirement() {
  elements.cameraStage.classList.remove('needs-landscape');
  elements.rotatePhone.hidden = true;
}

function updatePhoneOrientation() {
  syncCameraViewport();
  clearLandscapeRequirement();
  return true;
}

function schedulePhoneOrientationRefresh() {
  // Old iPhones can update the visual viewport before their media queries.
  // Resize the fixed camera surface immediately, then restart analysis after
  // two painted frames once the rotated video dimensions have settled.
  syncCameraViewport();
  cancelAnimationFrame(orientationRefreshFrame);
  orientationRefreshFrame = requestAnimationFrame(() => {
    orientationRefreshFrame = requestAnimationFrame(() => {
      orientationRefreshFrame = 0;
      if (
        sessionClosed ||
        state !== 'scanning' ||
        elements.cameraStage.hidden
      ) {
        return;
      }
      stopAnalysis({ cancelRecognition: false });
      lastAnalysisAt = 0;
      setGuide(false);
      resumeAnalysisWhenCameraReady();
    });
  });
}

function resumeAnalysisWhenCameraReady() {
  cancelAnimationFrame(orientationResumeFrame);
  orientationResumeFrame = 0;
  const resume = () => {
    orientationResumeFrame = 0;
    if (
      sessionClosed ||
      state !== 'scanning' ||
      elements.cameraStage.hidden ||
      !updatePhoneOrientation() ||
      !sessionClaimed ||
      !mediaStream
    ) {
      return;
    }
    if (elements.camera.readyState >= 2) {
      beginAnalysis();
      return;
    }
    orientationResumeFrame = requestAnimationFrame(resume);
  };
  resume();
}

function unlockScreenOrientation() {
  try {
    globalThis.screen?.orientation?.unlock?.();
  } catch {
    // The overview still works when a browser manages orientation itself.
  }
}

function cameraPresentationIsCurrent(generation, mode) {
  return (
    generation === cameraPresentationGeneration &&
    requestedCameraPresentation === mode &&
    (mode !== 'landscape' || (!sessionClosed && selectionLocked))
  );
}

async function leaveFullscreenForPortraitFallback(generation) {
  if (!cameraPresentationIsCurrent(generation, 'portrait')) return;
  try {
    if (
      document.fullscreenElement &&
      typeof document.exitFullscreen === 'function'
    ) {
      await document.exitFullscreen();
    }
  } catch {
    // The upright prompt remains visible even when fullscreen cannot exit.
  }
  if (cameraPresentationIsCurrent(generation, 'portrait')) {
    unlockScreenOrientation();
  }
}

function requestCameraFullscreen() {
  if (document.fullscreenElement) return Promise.resolve(true);
  if (cameraFullscreenRequest) return cameraFullscreenRequest;
  const root = document.documentElement;
  if (typeof root?.requestFullscreen !== 'function')
    return Promise.resolve(false);
  try {
    cameraFullscreenRequest = Promise.resolve(
      root.requestFullscreen({
        navigationUI: 'hide',
      }),
    )
      .then(() => true)
      .catch(() => false)
      .finally(() => {
        cameraFullscreenRequest = null;
      });
  } catch {
    cameraFullscreenRequest = null;
    return Promise.resolve(false);
  }
  return cameraFullscreenRequest;
}

function queueCameraPresentation(mode) {
  const generation = ++cameraPresentationGeneration;
  requestedCameraPresentation = mode;
  elements.app.classList.toggle('needs-portrait', mode === 'portrait');

  // Release any orientation lock left by an older scanner presentation. The
  // queued call repeats the unlock after pending requests have settled.
  if (mode !== 'landscape') unlockScreenOrientation();

  const operation = cameraPresentationQueue
    .catch(() => false)
    .then(async () => {
      if (!cameraPresentationIsCurrent(generation, mode)) return false;
      if (mode === 'natural') {
        unlockScreenOrientation();
        return true;
      }
      if (mode === 'landscape') {
        // Best effort only. Safari versions without element fullscreen still
        // get the physical landscape gate and the visual-viewport layout.
        await requestCameraFullscreen();
        if (!cameraPresentationIsCurrent(generation, mode)) return false;
      }

      try {
        const orientation = globalThis.screen?.orientation;
        if (typeof orientation?.lock !== 'function') {
          throw new Error('orientation lock unavailable');
        }
        await orientation.lock(mode);
        return cameraPresentationIsCurrent(generation, mode);
      } catch {
        if (!cameraPresentationIsCurrent(generation, mode)) return false;
        unlockScreenOrientation();
        if (mode === 'portrait') {
          await leaveFullscreenForPortraitFallback(generation);
        }
        return false;
      }
    });
  cameraPresentationQueue = operation;
  return operation;
}

function requestPortraitPostCapturePresentation() {
  setCameraViewportMode(false);
  return requestNaturalPresentation();
}

function requestNaturalPresentation() {
  setCameraViewportMode(false);
  return queueCameraPresentation('natural');
}

function setProgress(percent) {
  elements.uploadProgress.firstElementChild.style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

function setFinishTransferProgress(percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  elements.finishTransferFill.style.width = `${clamped}%`;
  if (
    clamped === 0 &&
    elements.finishTransferProgress.classList.contains('is-active')
  ) {
    elements.finishTransferTrack.removeAttribute('aria-valuenow');
    elements.finishTransferTrack.setAttribute(
      'aria-valuetext',
      'Übertragung läuft',
    );
  } else {
    elements.finishTransferTrack.setAttribute('aria-valuenow', String(clamped));
    elements.finishTransferTrack.removeAttribute('aria-valuetext');
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function animateViewIn(container, direction = 'forward', targetSelf = false) {
  if (
    !container ||
    container.hidden ||
    prefersReducedMotion() ||
    typeof container.animate !== 'function'
  ) {
    return;
  }

  const isCamera = container === elements.cameraStage;
  const isOverlay =
    container === elements.captureProcessing ||
    container === elements.review ||
    container === elements.complete ||
    container === elements.fatal;
  const target =
    targetSelf || isCamera
      ? container
      : container.firstElementChild || container;
  if (typeof target.animate !== 'function') return;

  if (activeViewAnimation && activeViewAnimationTarget) {
    activeViewAnimation.cancel();
  }

  const offset = direction === 'backward' ? -14 : 14;
  const frames = isCamera
    ? [{ opacity: 0.72 }, { opacity: 1 }]
    : isOverlay
      ? [
          { opacity: 0.58, transform: 'translateY(10px) scale(0.985)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' },
        ]
      : [
          {
            opacity: 0.62,
            transform: `translate3d(${offset}px, 0, 0) scale(0.992)`,
          },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ];
  const animation = target.animate(frames, {
    duration: isCamera ? 160 : 210,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    fill: 'both',
  });
  activeViewAnimation = animation;
  activeViewAnimationTarget = target;
  void animation.finished
    .catch(() => {})
    .finally(() => {
      if (activeViewAnimation === animation) {
        activeViewAnimation = null;
        activeViewAnimationTarget = null;
      }
      animation.cancel();
    });
}

function triggerCaptureFeedback() {
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(CAPTURE_VIBRATION_PATTERN);
    }
  } catch {
    // Vibration is optional and is not available in every mobile browser.
  }
  elements.idGuide.classList.add('is-capture');
  captureFeedbackTimer = window.setTimeout(() => {
    captureFeedbackTimer = 0;
    elements.idGuide.classList.remove('is-capture');
  }, 320);
}

function updateTorchUi() {
  const visible = torchSupported && Boolean(activeVideoTrack);
  // The camera driver can need about a second. Reflect the user's requested
  // state immediately and only roll back if the driver rejects it.
  const displayedEnabled = torchPending ? torchDesired : torchEnabled;
  elements.torchToggle.hidden = !visible;
  elements.torchToggle.classList.toggle('is-on', visible && displayedEnabled);
  elements.torchToggle.classList.toggle('is-pending', visible && torchPending);
  // Keep the control responsive while the camera driver switches. A second
  // tap updates torchDesired and is applied immediately after the active
  // transition instead of being ignored by a disabled button.
  elements.torchToggle.disabled = false;
  elements.torchToggle.setAttribute(
    'aria-pressed',
    String(visible && displayedEnabled),
  );
  if (visible && torchPending) {
    elements.torchToggle.setAttribute('aria-busy', 'true');
  } else {
    elements.torchToggle.removeAttribute('aria-busy');
  }
  const label = displayedEnabled ? 'Licht aus' : 'Licht an';
  elements.torchToggle.textContent = label;
  if (visible && torchPending) {
    elements.torchToggle.setAttribute(
      'aria-label',
      torchDesired ? 'Licht wird eingeschaltet' : 'Licht wird ausgeschaltet',
    );
  } else {
    elements.torchToggle.removeAttribute('aria-label');
  }
}

function waitForTorchUiPaint() {
  // Some mobile camera drivers block the browser while applyConstraints()
  // switches the lamp. Give the browser one real rendering opportunity first
  // so the requested yellow state is already visible during that delay.
  return new Promise((resolve) => {
    let settled = false;
    let fallbackTimer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      resolve();
    };
    fallbackTimer = window.setTimeout(finish, 80);
    try {
      requestAnimationFrame(() => window.setTimeout(finish, 0));
    } catch {
      // The fallback timer still yields the current event task.
    }
  });
}

function readTorchSetting(track) {
  try {
    const setting = track?.getSettings?.()?.torch;
    return typeof setting === 'boolean' ? setting : null;
  } catch {
    return null;
  }
}

function torchOperationIsCurrent(track, operationId) {
  return operationId === torchOperationId && activeVideoTrack === track;
}

async function confirmedTorchSetting(track, requested, operationId) {
  let observed = readTorchSetting(track);
  // Older Android browsers expose the torch capability but omit it from
  // getSettings(). In that case applyConstraints resolving is the strongest
  // confirmation available.
  if (observed === null) return requested;
  for (let attempt = 0; attempt < 7 && observed !== requested; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 35));
    if (!torchOperationIsCurrent(track, operationId)) return null;
    observed = readTorchSetting(track);
    if (observed === null) return requested;
  }
  return observed;
}

function switchTorchOff(track) {
  void track
    ?.applyConstraints?.({ advanced: [{ torch: false }] })
    .catch(() => {});
}

async function runTorchTransitions(track, operationId) {
  let succeeded = true;
  torchPending = true;
  updateTorchUi();
  try {
    while (
      torchOperationIsCurrent(track, operationId) &&
      torchSupported &&
      torchEnabled !== torchDesired
    ) {
      await waitForTorchUiPaint();
      if (!torchOperationIsCurrent(track, operationId)) return false;
      if (torchEnabled === torchDesired) break;
      const requested = torchDesired;
      await track.applyConstraints({ advanced: [{ torch: requested }] });
      if (!torchOperationIsCurrent(track, operationId)) {
        switchTorchOff(track);
        return false;
      }
      const confirmed = await confirmedTorchSetting(
        track,
        requested,
        operationId,
      );
      if (!torchOperationIsCurrent(track, operationId) || confirmed === null) {
        switchTorchOff(track);
        return false;
      }
      // The visible state changes only after the camera reports the new torch
      // setting. This keeps "Licht an/aus" aligned with the real lamp.
      torchEnabled = confirmed;
      updateTorchUi();
      if (confirmed !== requested) {
        torchDesired = confirmed;
        succeeded = false;
        break;
      }
    }
  } catch (error) {
    if (!torchOperationIsCurrent(track, operationId)) {
      switchTorchOff(track);
      return false;
    }
    const observed = readTorchSetting(track);
    if (observed !== null) torchEnabled = observed;
    torchDesired = torchEnabled;
    succeeded = false;
    if (
      error?.name === 'NotSupportedError' ||
      error?.name === 'OverconstrainedError'
    ) {
      torchSupported = false;
    }
  } finally {
    if (torchOperationIsCurrent(track, operationId)) {
      torchPending = false;
      torchTransitionPromise = null;
      updateTorchUi();
    }
  }
  return succeeded;
}

async function setTorch(enabled) {
  if (!activeVideoTrack || !torchSupported) return false;
  const track = activeVideoTrack;
  const requested = Boolean(enabled);
  torchDesired = requested;
  if (!torchPending && torchEnabled === requested) {
    updateTorchUi();
    return true;
  }
  if (!torchTransitionPromise) {
    const operationId = ++torchOperationId;
    torchTransitionPromise = runTorchTransitions(track, operationId);
  } else {
    updateTorchUi();
  }
  await torchTransitionPromise;
  return activeVideoTrack === track && torchEnabled === requested;
}

function resetTorchState() {
  const track = activeVideoTrack;
  torchOperationId += 1;
  torchSuppressClicksUntil = 0;
  torchPending = false;
  torchTransitionPromise = null;
  if (track && (torchEnabled || torchDesired)) {
    switchTorchOff(track);
  }
  torchEnabled = false;
  torchDesired = false;
  torchSupported = false;
  activeVideoTrack = null;
  updateTorchUi();
}

function stopAnalysis({ cancelRecognition = true } = {}) {
  analysisGeneration += 1;
  cancelAnimationFrame(analysisFrame);
  analysisFrame = 0;
  latestDocumentDetection = null;
  documentAutoCaptureState = createDocumentAutoCaptureState();
  resetDocumentCornerAdjustment();
  automaticCapturePending = false;
  clearDocumentOutline();
  elements.countdown.textContent = '';
  if (cancelRecognition) void cancelDocumentRecognition();
}

function stopStreamTracks(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

function releaseCameraStream(stream, request) {
  if (!stream) return;
  if (mediaStream === stream && mediaStreamRequest !== request) {
    // A newer request may receive the same browser-managed stream object.
    // The stale request must not tear down its successor's active camera.
    return;
  }
  if (mediaStream === stream) {
    mediaStream = null;
    mediaStreamRequest = null;
    resetTorchState();
    if (elements.camera.srcObject === stream) {
      elements.camera.pause();
      elements.camera.srcObject = null;
    }
  }
  stopStreamTracks(stream);
}

function stopCamera({ cancelRecognition = true } = {}) {
  stopAnalysis({ cancelRecognition });
  cameraPresentationGeneration += 1;
  cancelAnimationFrame(orientationRefreshFrame);
  orientationRefreshFrame = 0;
  cancelAnimationFrame(orientationResumeFrame);
  orientationResumeFrame = 0;
  clearLandscapeRequirement();
  cameraGeneration += 1;
  cameraRequest = null;
  const stream = mediaStream;
  mediaStream = null;
  mediaStreamRequest = null;
  resetTorchState();
  stopStreamTracks(stream);
  elements.camera.pause();
  elements.camera.srcObject = null;
}

function clearPreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = '';
  elements.preview.removeAttribute('src');
}

function clearCaptureProcessing() {
  elements.captureProcessingImage.removeAttribute('src');
  elements.captureProcessing.classList.remove('is-error');
  elements.captureProcessingSpinner.hidden = false;
  elements.captureProcessingRetry.hidden = true;
  elements.captureProcessing.hidden = true;
}

function clearAcceptedCapture() {
  if (acceptedCapture?.bytes) acceptedCapture.bytes.fill(0);
  acceptedCapture?.preparedPhoto?.bytes.fill(0);
  acceptedCapture?.pdfBytes?.fill(0);
  acceptedCapture = null;
  clearPreview();
  elements.consent.checked = false;
}

function clearRetryPayload() {
  if (!retryPayload) return;
  disposePreparedCapture(retryPayload);
  retryPayload = null;
}

function clearQueuedDocumentCaptures() {
  for (const capture of queuedDocumentCaptures.values()) {
    disposeQueuedDocumentCapture(capture);
  }
  queuedDocumentCaptures.clear();
}

function disposeQueuedDocumentCapture(capture) {
  if (capture.originalFile) {
    capture.previewBytes.fill(0);
    disposePreparedCapture(capture.prepared);
    capture.prepared = null;
    capture.originalFile = null;
  } else {
    disposePreparedCapture(capture);
  }
}

function clearCompletedCapturePreviews() {
  for (const preview of completedCapturePreviews.values()) {
    URL.revokeObjectURL(preview.url);
    if (preview.originalPdfUrl) URL.revokeObjectURL(preview.originalPdfUrl);
  }
  completedCapturePreviews.clear();
  elements.documentPreviewGrid.replaceChildren();
  elements.imagePreviewImage.removeAttribute('src');
  elements.imagePreview.hidden = true;
  elements.documentPreview.inert = false;
  elements.documentPreview.removeAttribute('aria-hidden');
  expandedPreviewFocusTarget = null;
}

function rememberCompletedCapturePreview(
  slot,
  {
    blob = acceptedCapture?.blob,
    originalFile = null,
    width = acceptedCapture?.width,
    height = acceptedCapture?.height,
  } = {},
) {
  if (!(blob instanceof Blob)) return false;
  const previous = completedCapturePreviews.get(slot);
  if (previous) {
    URL.revokeObjectURL(previous.url);
    if (previous.originalPdfUrl) URL.revokeObjectURL(previous.originalPdfUrl);
  }
  let originalPdfUrl = null;
  try {
    originalPdfUrl =
      originalFile instanceof Blob &&
      (originalFile.type === 'application/pdf' ||
        /\.pdf$/iu.test(originalFile.name || ''))
        ? URL.createObjectURL(originalFile)
        : null;
    completedCapturePreviews.set(slot, {
      url: URL.createObjectURL(blob),
      originalPdfUrl,
      width,
      height,
    });
    return true;
  } catch {
    if (originalPdfUrl) URL.revokeObjectURL(originalPdfUrl);
    completedCapturePreviews.delete(slot);
    return false;
  }
}

function hasCompletedDocumentPreview(documentDefinition) {
  const slots = documentSlotsForDefinition(documentDefinition, completedSlots);
  return slots.some(
    (slot) => completedSlots.has(slot) && completedCapturePreviews.has(slot),
  );
}

function scannerResumeStore() {
  const store = window.__SN_SCANNER_RESUME__;
  return store &&
    typeof store.load === 'function' &&
    typeof store.save === 'function' &&
    typeof store.clear === 'function'
    ? store
    : null;
}

function loadScannerResumeCapsule() {
  try {
    return scannerResumeStore()?.load() ?? null;
  } catch {
    return null;
  }
}

function saveScannerResumeCapsule(capsule) {
  try {
    return scannerResumeStore()?.save(capsule) === true;
  } catch {
    return false;
  }
}

function clearScannerResumeCapsule() {
  try {
    scannerResumeStore()?.clear();
  } catch {
    // Resume support is best effort; the active in-memory session stays valid.
  }
}

function disposeSensitiveState({ clearResume = true } = {}) {
  sessionClosed = true;
  pageCacheSuspended = false;
  documentOpenPending = false;
  if (activeViewAnimation) activeViewAnimation.cancel();
  activeViewAnimation = null;
  activeViewAnimationTarget = null;
  clearTimeout(expiryTimer);
  expiryTimer = 0;
  stopCamera();
  setCameraViewportMode(false);
  clearAcceptedCapture();
  clearCaptureProcessing();
  clearRetryPayload();
  clearQueuedDocumentCaptures();
  clearCompletedCapturePreviews();
  clearIdentityCapture();
  encryptionKey = null;
  payloadTransport = 'encrypted-v1';
  phoneSession = '';
  sessionId = '';
  endpoint = '';
  pendingConfirm = false;
  completedSlots.clear();
  deferredDocumentIds.clear();
  alreadyAvailableDocumentIds.clear();
  singleSidedIdentitySlots.clear();
  selectedDocumentIds.clear();
  selectionLocked = false;
  clearTaxIdEntry();
  elements.analysisCanvas.width = 0;
  elements.analysisCanvas.height = 0;
  elements.captureCanvas.width = 0;
  elements.captureCanvas.height = 0;
  disposeDocumentDetector();
  void disposeDocumentRecognizer();
  if (clearResume) clearScannerResumeCapsule();
}

function fail(message) {
  if (!sessionClosed) disposeSensitiveState();
  state = 'fatal';
  setCameraViewportMode(false);
  elements.loading.hidden = true;
  elements.dashboard.hidden = true;
  elements.identity.hidden = true;
  elements.cameraStage.hidden = true;
  elements.captureProcessing.hidden = true;
  elements.review.hidden = true;
  elements.taxIdStage.hidden = true;
  elements.documentPreview.hidden = true;
  elements.imagePreview.hidden = true;
  elements.complete.hidden = true;
  elements.fatal.hidden = false;
  elements.fatalMessage.textContent = message;
  elements.app.setAttribute('aria-busy', 'false');
  animateViewIn(elements.fatal, 'forward');
  elements.fatal.focus({ preventScroll: true });
}

function scheduleExpiry(expiresAt) {
  const expiry = Number(expiresAt);
  if (!Number.isSafeInteger(expiry) || expiry <= Date.now()) {
    throw new RelayError(
      'Die sichere Sitzung ist abgelaufen. Bitte am Laptop einen neuen QR-Code öffnen.',
      false,
      'expired',
    );
  }
  clearTimeout(expiryTimer);
  expiryTimer = setTimeout(
    () =>
      fail(
        'Die sichere Sitzung ist abgelaufen. Bitte am Laptop einen neuen QR-Code öffnen.',
      ),
    Math.min(2_147_000_000, Math.max(1, expiry - Date.now())),
  );
}

function cameraFailureMessage(error) {
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'Dieser Browser unterstützt den direkten Kamerazugriff nicht.';
  }
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
    return 'Bitte erlauben Sie den Kamerazugriff im Browser.';
  }
  if (error?.name === 'NotFoundError') {
    return 'Auf diesem Gerät wurde keine Kamera gefunden.';
  }
  if (error?.name === 'NotReadableError') {
    return 'Die Kamera wird bereits von einer anderen App verwendet.';
  }
  return 'Die Kamera konnte nicht geöffnet werden. Bitte erneut versuchen.';
}

async function waitForVideoMetadata(video) {
  if (video.readyState >= 1 && video.videoWidth && video.videoHeight) return;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Die Kamera liefert kein Bild.'));
    }, 8_000);
    const loaded = () => {
      cleanup();
      resolve();
    };
    const failed = () => {
      cleanup();
      reject(new Error('Die Kamera liefert kein Bild.'));
    };
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener('loadedmetadata', loaded);
      video.removeEventListener('error', failed);
    };
    video.addEventListener('loadedmetadata', loaded, { once: true });
    video.addEventListener('error', failed, { once: true });
  });
}

async function requestCamera() {
  if (sessionClosed) return false;
  if (mediaStream) {
    const liveTrack = mediaStream
      .getVideoTracks()
      .some((track) => track.readyState === 'live');
    if (liveTrack) return true;
    stopCamera();
  }
  if (cameraRequest) return cameraRequest.promise;
  const request = {
    generation: ++cameraGeneration,
    promise: null,
  };
  cameraRequest = request;
  elements.startCamera.hidden = true;
  setCameraMessage(
    'Kamera wird geöffnet …',
    'Beim ersten Mal bitte den Kamerazugriff bestätigen.',
  );
  request.promise = (async () => {
    let stream;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new DOMException('getUserMedia fehlt', 'NotSupportedError');
      }
      const supportedConstraints =
        navigator.mediaDevices.getSupportedConstraints?.() ?? {};
      const videoConstraints = {
        facingMode: { ideal: 'environment' },
        // Full HD contains enough detail for the 2,000 px scan output and
        // keeps older phones from decoding a 4K preview while detecting edges.
        width: { ideal: 1_920, max: 1_920 },
        frameRate: { ideal: 30 },
      };
      if (supportedConstraints.resizeMode) {
        videoConstraints.resizeMode = { ideal: 'none' };
      }
      if (supportedConstraints.zoom) {
        videoConstraints.zoom = { ideal: 1 };
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: videoConstraints,
      });
      if (
        cameraRequest !== request ||
        request.generation !== cameraGeneration ||
        sessionClosed
      ) {
        releaseCameraStream(stream, request);
        return false;
      }
      const track = stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.();
      const zoom = capabilities?.zoom;
      if (
        Number.isFinite(zoom?.min) &&
        Number.isFinite(zoom?.max) &&
        zoom.min <= 1 &&
        zoom.max >= 1
      ) {
        try {
          await track.applyConstraints({ advanced: [{ zoom: 1 }] });
        } catch {
          // Browsers that expose but reject zoom keep their native 1x view.
        }
      }
      if (capabilities?.focusMode?.includes?.('continuous')) {
        try {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' }],
          });
        } catch {
          // Continuous autofocus is an optional enhancement only.
        }
      }
      if (
        cameraRequest !== request ||
        request.generation !== cameraGeneration ||
        sessionClosed
      ) {
        releaseCameraStream(stream, request);
        return false;
      }
      mediaStream = stream;
      mediaStreamRequest = request;
      activeVideoTrack = track;
      torchSupported = capabilities?.torch === true;
      torchEnabled = readTorchSetting(track) ?? false;
      torchDesired = torchEnabled;
      updateTorchUi();
      elements.camera.srcObject = stream;
      await waitForVideoMetadata(elements.camera);
      syncCameraViewport();
      if (
        cameraRequest !== request ||
        request.generation !== cameraGeneration ||
        sessionClosed ||
        mediaStream !== stream ||
        mediaStreamRequest !== request
      ) {
        releaseCameraStream(stream, request);
        return false;
      }
      await elements.camera.play();
      if (
        cameraRequest !== request ||
        request.generation !== cameraGeneration ||
        sessionClosed ||
        mediaStream !== stream ||
        mediaStreamRequest !== request
      ) {
        releaseCameraStream(stream, request);
        return false;
      }
      applyProfileVisuals();
      setCameraMessage(activeProfile().instruction);
      const landscapeReady = updatePhoneOrientation();
      if (sessionClaimed && landscapeReady) beginAnalysis();
      return true;
    } catch (error) {
      releaseCameraStream(stream, request);
      if (
        cameraRequest === request &&
        request.generation === cameraGeneration &&
        !sessionClosed
      ) {
        setGuide(false);
        setCameraMessage('Kamera wird benötigt.', cameraFailureMessage(error));
        elements.startCamera.hidden = false;
      }
      return false;
    } finally {
      if (cameraRequest === request) cameraRequest = null;
    }
  })();
  return request.promise;
}

function detectorResultOnMainThread(image, options) {
  const detection = detectDocument(image, options);
  if (!detection) return null;
  const measured = quadSize(detection.corners);
  const measuredAspect = measured.width / Math.max(1, measured.height);
  const recoveredAspect = quadAspect(
    detection.corners,
    image.width,
    image.height,
  );
  return {
    corners: detection.corners,
    confidence: detection.confidence,
    aspect:
      Number.isFinite(recoveredAspect) &&
      recoveredAspect >= 0.2 &&
      recoveredAspect <= 5
        ? recoveredAspect
        : measuredAspect,
  };
}

function rejectDocumentDetectorRequests(error) {
  for (const { reject } of documentDetectorRequests.values()) reject(error);
  documentDetectorRequests.clear();
}

function ensureDocumentDetectorWorker() {
  if (documentDetectorWorker || typeof Worker !== 'function') {
    return documentDetectorWorker;
  }
  try {
    const worker = new Worker(
      new URL(
        './document-scanner-worker.js?v=20261204-compatible-files-v48',
        import.meta.url,
      ),
    );
    worker.addEventListener('message', ({ data: message }) => {
      const pending = documentDetectorRequests.get(message?.id);
      if (!pending) return;
      documentDetectorRequests.delete(message.id);
      if (message.error) pending.reject(new Error(message.error));
      else pending.resolve(message.detection ?? null);
    });
    worker.addEventListener('error', () => {
      const error = new Error('Die Dokumenterkennung wurde unterbrochen.');
      rejectDocumentDetectorRequests(error);
      worker.terminate();
      if (documentDetectorWorker === worker) documentDetectorWorker = null;
    });
    documentDetectorWorker = worker;
  } catch {
    documentDetectorWorker = null;
  }
  return documentDetectorWorker;
}

function detectDocumentPixels(
  image,
  { workSize = 280, refineSize = 360, minArea = 0.08 } = {},
) {
  const worker = ensureDocumentDetectorWorker();
  if (!worker) {
    return Promise.resolve(
      detectorResultOnMainThread(image, { workSize, refineSize, minArea }),
    );
  }
  const id = ++documentDetectorRequestId;
  const promise = new Promise((resolve, reject) => {
    documentDetectorRequests.set(id, { resolve, reject });
  });
  worker.postMessage(
    {
      id,
      width: image.width,
      height: image.height,
      buffer: image.data.buffer,
      workSize,
      refineSize,
      minArea,
    },
    [image.data.buffer],
  );
  return promise;
}

function disposeDocumentDetector() {
  rejectDocumentDetectorRequests(
    new Error('Die Dokumenterkennung wurde beendet.'),
  );
  documentDetectorWorker?.terminate();
  documentDetectorWorker = null;
}

function visibleFrame(canvas, source, sourceWidth, sourceHeight) {
  const scale = MAX_LIVE_ANALYSIS_EDGE / Math.max(sourceWidth, sourceHeight);
  canvas.width = Math.max(3, Math.round(sourceWidth * scale));
  canvas.height = Math.max(3, Math.round(sourceHeight * scale));
  const context = canvas.getContext('2d', {
    alpha: false,
    willReadFrequently: true,
  });
  context.drawImage(
    source,
    0,
    0,
    sourceWidth,
    sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return { context };
}

function beginAnalysis() {
  if (
    sessionClosed ||
    !sessionClaimed ||
    !mediaStream ||
    elements.camera.readyState < 2
  ) {
    return;
  }
  stopAnalysis({ cancelRecognition: false });
  state = 'scanning';
  lastAnalysisAt = 0;
  latestDocumentDetection = null;
  documentAutoCaptureState = createDocumentAutoCaptureState();
  automaticCapturePending = false;
  clearDocumentOutline();
  applyProfileVisuals();
  if (!updatePhoneOrientation()) return;
  const profile = activeProfile();
  if (!profile.autoScan) {
    setCameraMessage(profile.instruction, 'Kamera bereit.');
    return;
  }
  setCameraMessage(profile.instruction, 'Kamera über das Dokument halten.');
  renderDefaultDocumentGuide();
  const generation = analysisGeneration;
  const loop = (timestamp) => {
    if (
      generation !== analysisGeneration ||
      sessionClosed ||
      state !== 'scanning'
    ) {
      return;
    }
    analysisFrame = requestAnimationFrame(loop);
    if (
      !documentDetectionPending &&
      timestamp - lastAnalysisAt >= LIVE_ANALYSIS_INTERVAL_MS
    ) {
      lastAnalysisAt = timestamp;
      documentDetectionPending = true;
      let image = null;
      try {
        const frame = visibleFrame(
          elements.analysisCanvas,
          elements.camera,
          elements.camera.videoWidth,
          elements.camera.videoHeight,
        );
        image = frame.context.getImageData(
          0,
          0,
          elements.analysisCanvas.width,
          elements.analysisCanvas.height,
        );
        void detectDocumentPixels(image, {
          workSize: MAX_LIVE_ANALYSIS_EDGE,
          refineSize: 480,
          minArea: documentMinAreaShare(side),
        })
          .then((detection) => {
            if (
              generation !== analysisGeneration ||
              sessionClosed ||
              state !== 'scanning'
            ) {
              return;
            }
            const frameSize = {
              width: elements.analysisCanvas.width,
              height: elements.analysisCanvas.height,
            };
            if (documentCornerDrag) return;
            const observedAt = performance.now();
            const rawCorners = detection?.corners
              ? detection.corners.map((point) => ({ ...point }))
              : null;
            const adjustedDetection = rawCorners
              ? {
                  ...detection,
                  corners: applyDocumentCornerOffsets(
                    rawCorners,
                    documentCornerOffsets,
                    frameSize.width,
                    frameSize.height,
                  ),
                }
              : null;
            if (adjustedDetection) {
              adjustedDetection.aspect = quadAspect(
                adjustedDetection.corners,
                frameSize.width,
                frameSize.height,
              );
            }
            const guideCorners = defaultDocumentGuideQuad(
              frameSize.width,
              frameSize.height,
              profile.aspectRatio,
            );
            const guidedDetection =
              adjustedDetection?.corners &&
              documentQuadMatchesGuide(
                adjustedDetection.corners,
                guideCorners,
                frameSize.width,
                frameSize.height,
              )
                ? adjustedDetection
                : null;
            documentAutoCaptureState = updateDocumentAutoCaptureState(
              documentAutoCaptureState,
              guidedDetection,
              observedAt,
              frameSize,
              { holdMs: AUTO_CAPTURE_HOLD_MS },
            );
            if (!documentAutoCaptureState.visible) {
              latestDocumentDetection = null;
              resetDocumentCornerAdjustment();
              renderDefaultDocumentGuide();
              setCameraMessage(
                profile.instruction,
                'Dokument vollständig in den blauen Rahmen legen.',
              );
              return;
            }
            if (!guidedDetection?.corners) {
              if (latestDocumentDetection) {
                renderDocumentOutline(
                  latestDocumentDetection,
                  documentAutoCaptureState.progress,
                  false,
                );
              }
              return;
            }
            if (documentAutoCaptureState.stableFrames < 2) {
              latestDocumentDetection = null;
              renderDefaultDocumentGuide();
              return;
            }
            latestDocumentDetection = {
              ...guidedDetection,
              rawCorners,
              corners: documentAutoCaptureState.corners,
              cornerOffsets: documentCornerOffsets.map((offset) => ({
                ...offset,
              })),
              frameWidth: frameSize.width,
              frameHeight: frameSize.height,
              capturedAt: observedAt,
            };
            renderDocumentOutline(
              latestDocumentDetection,
              documentAutoCaptureState.progress,
              documentAutoCaptureState.ready,
            );
            setCameraMessage(
              profile.instruction,
              documentAutoCaptureState.progress > 0
                ? 'Stillhalten – Aufnahme erfolgt automatisch.'
                : GREEN_FRAME_STATUS,
            );
            if (documentAutoCaptureState.ready && !automaticCapturePending) {
              automaticCapturePending = true;
              void capturePhoto({ automatic: true });
            }
          })
          .catch(() => {
            if (generation === analysisGeneration && state === 'scanning') {
              latestDocumentDetection = null;
              documentAutoCaptureState = createDocumentAutoCaptureState();
              resetDocumentCornerAdjustment();
              renderDefaultDocumentGuide();
              setCameraMessage(
                profile.instruction,
                'Kamera über das Dokument halten.',
              );
            }
          })
          .finally(() => {
            try {
              if (image?.data?.byteLength) image.data.fill(0);
            } catch {
              // The worker owns a transferred pixel buffer.
            }
            documentDetectionPending = false;
          });
      } catch {
        try {
          if (image?.data?.byteLength) image.data.fill(0);
        } catch {
          // Ignore a transferred buffer.
        }
        documentDetectionPending = false;
        resetDocumentCornerAdjustment();
        renderDefaultDocumentGuide();
        setCameraMessage(
          profile.instruction,
          'Kamera über das Dokument halten.',
        );
      }
    }
  };
  analysisFrame = requestAnimationFrame(loop);
}

function captureVideoFrame() {
  const width = elements.camera.videoWidth;
  const height = elements.camera.videoHeight;
  if (!width || !height) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }
  context.drawImage(elements.camera, 0, 0, width, height);
  return {
    source: canvas,
    width,
    height,
    close: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
    kind: 'video',
  };
}

function centeredAspectCrop(width, height, aspectRatio) {
  if (!width || !height || !Number.isFinite(aspectRatio) || aspectRatio <= 0) {
    throw new TypeError('Der Fotoausschnitt ist ungültig.');
  }
  let cropWidth = width;
  let cropHeight = cropWidth / aspectRatio;
  if (cropHeight > height) {
    cropHeight = height;
    cropWidth = cropHeight * aspectRatio;
  }
  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  };
}

function freezeGuidedVideoFrame(liveQualified = false) {
  const still = captureVideoFrame();
  if (!still) return null;
  const profile = activeProfile();
  if (profile.autoScan) {
    const detection = latestDocumentDetection;
    if (
      !detection?.corners ||
      !detection.frameWidth ||
      !detection.frameHeight ||
      performance.now() - detection.capturedAt > 1_200
    ) {
      still.close();
      return null;
    }
    return {
      still,
      slot: side,
      liveQualified,
      profile: {
        aspectRatio: profile.aspectRatio,
        autoScan: true,
        captureOrientation: profile.captureOrientation,
        wholeCard: false,
      },
      documentScan: {
        corners: scaleDocumentQuad(
          detection.corners,
          detection.frameWidth,
          detection.frameHeight,
          still.width,
          still.height,
        ),
        aspect: detection.aspect,
        confidence: detection.confidence,
        cornerOffsets: documentCornerOffsets.map((offset) => ({ ...offset })),
        manuallyAdjusted: detection.manuallyAdjusted === true,
      },
    };
  }
  return {
    still,
    slot: side,
    liveQualified,
    profile: {
      aspectRatio: profile.aspectRatio,
      autoScan: false,
      captureOrientation: profile.captureOrientation,
      wholeCard: false,
    },
    manualCrop: centeredAspectCrop(
      still.width,
      still.height,
      profile.aspectRatio,
    ),
  };
}

function frozenCaptureCrop(frozenCapture) {
  if (!frozenCapture?.manualCrop) {
    throw new TypeError('Der Fotoausschnitt ist nicht verfügbar.');
  }
  return {
    crop: frozenCapture.manualCrop,
    portraitGuide: false,
    guideBox: frozenCapture.manualCrop,
  };
}

function frozenCapturePreview(frozenCapture) {
  const previewCanvas = document.createElement('canvas');
  try {
    let crop = null;
    if (frozenCapture.documentScan) {
      const layout = documentOutputSize(
        frozenCapture.documentScan.corners,
        frozenCapture.documentScan.aspect,
        { maximumLongEdge: 900, minimumLongEdge: 500 },
      );
      previewCanvas.width = layout.width;
      previewCanvas.height = layout.height;
    } else {
      crop = frozenCaptureCrop(frozenCapture).crop;
      const scale = Math.min(1, 900 / Math.max(crop.width, crop.height));
      previewCanvas.width = Math.max(1, Math.round(crop.width * scale));
      previewCanvas.height = Math.max(1, Math.round(crop.height * scale));
    }
    const context = previewCanvas.getContext('2d', { alpha: false });
    if (!context) return '';
    if (frozenCapture.documentScan) {
      drawPerspectiveQuadAsRectangle(
        context,
        frozenCapture.still.source,
        namedDocumentQuad(frozenCapture.documentScan.corners),
        previewCanvas.width,
        previewCanvas.height,
      );
    } else {
      context.drawImage(
        frozenCapture.still.source,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        previewCanvas.width,
        previewCanvas.height,
      );
    }
    return previewCanvas.toDataURL('image/jpeg', 0.86);
  } catch {
    return '';
  } finally {
    previewCanvas.width = 0;
    previewCanvas.height = 0;
  }
}

function showCaptureProcessing(frozenCapture) {
  setCameraViewportMode(false);
  elements.captureProcessingImage.removeAttribute('src');
  const previewAspect =
    frozenCapture.documentScan?.aspect || frozenCapture.profile.aspectRatio;
  elements.captureProcessingImage.parentElement.style.aspectRatio =
    String(previewAspect);
  elements.captureProcessing.classList.remove('is-error');
  elements.captureProcessingTitle.textContent = 'Scan wird geprüft';
  elements.captureProcessingStatus.textContent =
    'Das Dokument wird verarbeitet …';
  elements.captureProcessingSpinner.hidden = false;
  elements.captureProcessingRetry.hidden = true;
  elements.cameraStage.hidden = true;
  elements.review.hidden = true;
  elements.captureProcessing.hidden = false;
  elements.app.setAttribute('aria-busy', 'true');
  animateViewIn(elements.captureProcessing, 'forward');
  elements.captureProcessing.focus({ preventScroll: true });
}

function setCaptureProcessingPreview(frozenCapture) {
  const preview = frozenCapturePreview(frozenCapture);
  if (preview) elements.captureProcessingImage.src = preview;
}

function documentMinAreaShare(slot, { final = false } = {}) {
  if (!isWholeCardSlot(slot)) return DOCUMENT_MIN_AREA_SHARE;
  return final ? CARD_FINAL_MIN_AREA_SHARE : CARD_LIVE_MIN_AREA_SHARE;
}

async function detectDocumentInStill(still, minArea) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(
    1,
    FINAL_DOCUMENT_DETECTION_EDGE / Math.max(still.width, still.height),
  );
  canvas.width = Math.max(3, Math.round(still.width * scale));
  canvas.height = Math.max(3, Math.round(still.height * scale));
  let image = null;
  try {
    const context = canvas.getContext('2d', {
      alpha: false,
      willReadFrequently: true,
    });
    context.drawImage(
      still.source,
      0,
      0,
      still.width,
      still.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    image = context.getImageData(0, 0, canvas.width, canvas.height);
    const detection = await detectDocumentPixels(image, {
      workSize: 420,
      refineSize: FINAL_DOCUMENT_DETECTION_EDGE,
      minArea,
    });
    if (!detection?.corners) return null;
    return {
      ...detection,
      corners: scaleDocumentQuad(
        detection.corners,
        canvas.width,
        canvas.height,
        still.width,
        still.height,
      ),
    };
  } catch {
    return null;
  } finally {
    try {
      if (image?.data?.byteLength) image.data.fill(0);
    } catch {
      // The worker owns a transferred pixel buffer.
    }
    canvas.width = 0;
    canvas.height = 0;
  }
}

function finalDocumentScan(frozenCapture, detected) {
  const live = frozenCapture.documentScan;
  if (!detected?.corners || live.manuallyAdjusted === true) return live;
  // A faint paper edge can disappear in the frozen high-resolution frame
  // while a stronger printed box remains visible. Never let this refinement
  // replace the complete live outline with only part of the document.
  if (
    documentQuadArea(detected.corners) <
    documentQuadArea(live.corners) * FINAL_DOCUMENT_MINIMUM_LIVE_AREA_RATIO
  ) {
    return live;
  }
  // This pass analyses the pixels that were actually frozen. It is therefore
  // authoritative if the phone or document moved after the last live sample.
  // A touch correction remains an intentional user decision and is therefore
  // applied to this sharper, full-resolution detection as normalized offsets.
  const corners = applyDocumentCornerOffsets(
    detected.corners,
    live.cornerOffsets || createDocumentCornerOffsets(),
    frozenCapture.still.width,
    frozenCapture.still.height,
  );
  if (
    !documentQuadsAreConsistent(
      live.corners,
      corners,
      frozenCapture.still.width,
      frozenCapture.still.height,
    )
  ) {
    // The sharp still-image pass may lock onto a table, monitor or picture
    // frame. Never replace the outline the applicant actually saw with a
    // different rectangle after the shutter was pressed.
    return live;
  }
  return {
    corners,
    aspect: quadAspect(
      corners,
      frozenCapture.still.width,
      frozenCapture.still.height,
    ),
    confidence: detected.confidence,
    cornerOffsets: live.cornerOffsets,
    manuallyAdjusted: live.manuallyAdjusted === true,
  };
}

function showCaptureFailure(message, title = 'Scan nicht übernommen') {
  state = 'capture-rejected';
  setCameraViewportMode(false);
  elements.captureProcessing.classList.add('is-error');
  elements.captureProcessingTitle.textContent = title;
  elements.captureProcessingStatus.textContent = message;
  elements.captureProcessingSpinner.hidden = true;
  elements.captureProcessingRetry.hidden = false;
  elements.cameraStage.hidden = true;
  elements.captureProcessing.hidden = false;
  elements.app.setAttribute('aria-busy', 'false');
  elements.captureProcessingRetry.focus({ preventScroll: true });
}

function retryRejectedCapture() {
  if (busy || sessionClosed || state !== 'capture-rejected') return;
  clearCaptureProcessing();
  elements.cameraStage.hidden = false;
  state = 'scanning';
  setCameraViewportMode(true);
  setGuide(false);
  setCameraMessage(
    'Kamera wird geöffnet …',
    'Bitte das Dokument bereithalten.',
  );
  elements.app.setAttribute('aria-busy', 'false');
  animateViewIn(elements.cameraStage, 'backward');
  elements.cameraStage.focus({ preventScroll: true });
  resumeOrRequestCamera();
}

async function canvasToJpeg(canvas, quality = 0.91) {
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  );
  if (!blob) throw new Error('Die Aufnahme konnte nicht verarbeitet werden.');
  return { blob, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

function clearTaxIdEntry() {
  elements.taxIdInput.value = '';
  elements.taxIdInput.removeAttribute('aria-invalid');
  elements.taxIdError.textContent = '';
  elements.taxIdPhotoInput.value = '';
}

function showCaptureReview(result, consentCopy) {
  acceptedCapture = result;
  stopCamera();
  setCameraViewportMode(false);
  void requestPortraitPostCapturePresentation();
  elements.cameraStage.hidden = true;
  clearCaptureProcessing();
  previewUrl = URL.createObjectURL(result.blob);
  elements.preview.src = previewUrl;
  const originalPhoto = result.originalPhotoFile instanceof Blob;
  elements.preview.parentElement.classList.toggle(
    'is-original-photo',
    originalPhoto || result.originalFile instanceof Blob,
  );
  elements.reviewTitle.textContent = reviewDocumentTitle();
  elements.consentLabel.textContent = standalonePreviewActive
    ? 'Ich habe die Aufnahme geprüft und möchte im Test fortfahren.'
    : consentCopy;
  elements.consent.checked = false;
  elements.useCapture.disabled = true;
  const enteredNumber = side === 'tax-id' || result.fromTypedNumber === true;
  elements.useCapture.textContent = enteredNumber
    ? 'Nummer übernehmen'
    : 'Aufnahme verwenden';
  elements.repeatCapture.textContent = enteredNumber
    ? 'Ändern'
    : 'Neu aufnehmen';
  elements.repeatCapture.disabled = false;
  elements.reviewStatus.textContent = '';
  elements.uploadProgress.hidden = true;
  elements.taxIdStage.hidden = true;
  elements.review.hidden = false;
  state = 'review';
  elements.app.setAttribute('aria-busy', 'false');
  animateViewIn(elements.review, 'forward');
  elements.reviewTitle.focus({ preventScroll: true });
}

function taxIdDisplayValue(value) {
  return `${value.slice(0, 2)} ${value.slice(2, 5)} ${value.slice(5, 8)} ${value.slice(8)}`;
}

function socialSecurityNumberDisplayValue(value) {
  return `${value.slice(0, 2)} ${value.slice(2, 8)} ${value.slice(8, 9)} ${value.slice(9)}`;
}

async function renderTypedNumber(profile, value) {
  const canvas = document.createElement('canvas');
  canvas.width = TAX_ID_PAGE_WIDTH;
  canvas.height = TAX_ID_PAGE_HEIGHT;
  try {
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#d8e0e2';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#07545a';
    context.fillRect(0, 0, canvas.width, 190);
    context.fillStyle = '#ffffff';
    context.font = '700 58px system-ui, sans-serif';
    context.fillText('SICHERHEIT NORD', 90, 120);
    context.fillStyle = '#12223d';
    context.font = '700 54px system-ui, sans-serif';
    context.fillText(profile.title, 90, 410);
    context.fillStyle = '#ffffff';
    context.strokeStyle = '#6f858d';
    context.lineWidth = 5;
    context.fillRect(80, 570, 1_240, 300);
    context.strokeRect(80, 570, 1_240, 300);
    context.fillStyle = '#12223d';
    const displayValue = profile.display(value);
    const fontSize = Math.max(48, Math.min(74, 1_050 / displayValue.length));
    context.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Consolas, monospace`;
    context.textAlign = 'center';
    context.fillText(displayValue, 700, 750);
    context.textAlign = 'left';
    context.font = '500 38px system-ui, sans-serif';
    profile.noteLines.forEach((line, index) => {
      context.fillText(line, 90, 1_080 + index * 70);
    });
    const encoded = await canvasToJpeg(canvas);
    return {
      quality: { accepted: true, status: 'accepted' },
      blob: encoded.blob,
      bytes: encoded.bytes,
      width: canvas.width,
      height: canvas.height,
      fromTypedNumber: true,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function markResumeAlreadyAvailable() {
  const current = currentWizardDocument();
  if (
    current?.id !== 'resume' ||
    busy ||
    pendingConfirm ||
    sessionClosed ||
    !sessionClaimed
  ) {
    return;
  }
  const targetSlot = nextDocumentSlot(current, completedSlots);
  if (targetSlot !== 'resume') return;
  alreadyAvailableDocumentIds.add(current.id);
  wizardIndex = Math.min(wizardIndex + 1, availableDocuments().length);
  selectedDocumentIds.clear();
  selectionLocked = false;
  showDashboard();
}

async function imageSourceFromFile(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Safari versions without this option use the image element fallback.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function normalizeTaxIdPhoto(file) {
  if (!(file instanceof File) || !file.type.startsWith('image/')) {
    throw new Error('Bitte ein Foto auswählen.');
  }
  const decoded = await imageSourceFromFile(file);
  const canvas = document.createElement('canvas');
  canvas.width = TAX_ID_PAGE_WIDTH;
  canvas.height = TAX_ID_PAGE_HEIGHT;
  try {
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#d8e0e2';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const padding = 36;
    const scale = Math.min(
      (canvas.width - padding * 2) / decoded.width,
      (canvas.height - padding * 2) / decoded.height,
    );
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      decoded.source,
      Math.round((canvas.width - width) / 2),
      Math.round((canvas.height - height) / 2),
      width,
      height,
    );
    const encoded = await canvasToJpeg(canvas);
    return {
      quality: { accepted: true, status: 'accepted' },
      blob: encoded.blob,
      bytes: encoded.bytes,
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    decoded.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

// Every technically captured image reaches the review screen. The applicant
// decides there whether it is sharp and complete; automated quality or OCR
// guesses must never reject a scan.
function requiresPostCaptureDocumentChecks(_frozenCapture) {
  return false;
}

function requiresStrictQualityCheck(_frozenCapture) {
  return false;
}

async function produceCapture(frozenCapture, capturedCameraGeneration) {
  const still = frozenCapture?.still;
  if (!still) throw new Error('Das Kamerabild ist noch nicht bereit.');
  const canvas = elements.captureCanvas;
  const capturedSlot = frozenCapture.slot;
  const captureKind = still.kind;
  let image = null;
  let pageCanvas = null;
  try {
    let nativeWidth;
    let nativeHeight;
    let context;
    if (frozenCapture.documentScan) {
      const detected = await detectDocumentInStill(
        still,
        documentMinAreaShare(capturedSlot, { final: true }),
      );
      if (
        sessionClosed ||
        state !== 'capturing' ||
        side !== capturedSlot ||
        cameraGeneration !== capturedCameraGeneration
      ) {
        return {
          quality: {
            accepted: false,
            status: 'interrupted',
            message: 'Die Aufnahme wurde unterbrochen. Bitte erneut versuchen.',
          },
        };
      }
      const scan = finalDocumentScan(frozenCapture, detected);
      const layout = documentOutputSize(scan.corners, scan.aspect, {
        maximumLongEdge: MAX_CAPTURE_LONG_EDGE,
        minimumLongEdge: 1_200,
      });
      nativeWidth = layout.width;
      nativeHeight = layout.height;
      canvas.width = nativeWidth;
      canvas.height = nativeHeight;
      context = canvas.getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      });
      if (!context) {
        throw new Error('Die Aufnahme konnte nicht verarbeitet werden.');
      }
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      drawPerspectiveQuadAsRectangle(
        context,
        still.source,
        namedDocumentQuad(scan.corners),
        nativeWidth,
        nativeHeight,
      );
    } else {
      const { crop } = frozenCaptureCrop(frozenCapture);
      const scale = Math.min(
        1,
        MAX_CAPTURE_LONG_EDGE / Math.max(crop.width, crop.height),
      );
      nativeWidth = Math.max(1, Math.round(crop.width * scale));
      nativeHeight = Math.max(1, Math.round(crop.height * scale));
      canvas.width = nativeWidth;
      canvas.height = nativeHeight;
      context = canvas.getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      });
      if (!context) {
        throw new Error('Die Aufnahme konnte nicht verarbeitet werden.');
      }
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(
        still.source,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        nativeWidth,
        nativeHeight,
      );
    }
    still.close();

    const qualityRect = {
      x: 0,
      y: 0,
      width: nativeWidth,
      height: nativeHeight,
    };
    image = context.getImageData(
      qualityRect.x,
      qualityRect.y,
      qualityRect.width,
      qualityRect.height,
    );
    const tolerateLocalizedSecurityReflection =
      capturedSlot === 'id-back' ||
      identityDocumentPage(capturedSlot)?.back === true;
    const runPostCaptureDocumentChecks =
      requiresPostCaptureDocumentChecks(frozenCapture);
    const runStrictQualityCheck = requiresStrictQualityCheck(frozenCapture);
    const videoMinimums =
      captureKind === 'video'
        ? {
            minimumLongEdge: VIDEO_FALLBACK_MIN_LONG_EDGE,
            minimumShortEdge: VIDEO_FALLBACK_MIN_SHORT_EDGE,
          }
        : {};
    const nativeQuality = analyzeCaptureQuality(image, {
      ...videoMinimums,
      ...(frozenCapture.documentScan
        ? documentScanEdgeMinimums(nativeWidth, nativeHeight, videoMinimums)
        : {}),
      ...(captureKind === 'video'
        ? { minimumSharpness: VIDEO_FALLBACK_MIN_SHARPNESS }
        : {}),
      tolerateLocalizedSecurityReflection,
    });
    if (runStrictQualityCheck && !nativeQuality.accepted) {
      image.data.fill(0);
      return { quality: nativeQuality };
    }

    if (runPostCaptureDocumentChecks) {
      const documentPresence = analyzeDocumentPresence(image, {
        slot: capturedSlot,
        liveQualified: false,
      });
      if (!documentPresence.accepted) {
        image.data.fill(0);
        return { quality: documentPresence };
      }
    }
    image.data.fill(0);
    image = null;

    if (runPostCaptureDocumentChecks) {
      const recognition = await recognizeDocumentCanvas(canvas, capturedSlot);
      if (
        sessionClosed ||
        state !== 'capturing' ||
        side !== capturedSlot ||
        cameraGeneration !== capturedCameraGeneration
      ) {
        return {
          quality: {
            accepted: false,
            status: 'interrupted',
            message: 'Die Aufnahme wurde unterbrochen. Bitte erneut versuchen.',
          },
        };
      }
      if (!recognition.accepted) {
        return {
          quality: {
            accepted: false,
            status: 'document-type',
            message: documentRecognitionMessage(recognition),
          },
        };
      }
    }

    if (frozenCapture.documentScan) {
      image = context.getImageData(0, 0, nativeWidth, nativeHeight);
      enhanceScanPixels(image);
      context.putImageData(image, 0, 0);
      image.data.fill(0);
      image = null;
    }

    let observedQuality = nativeQuality;
    if (runStrictQualityCheck) {
      const finalImage = context.getImageData(0, 0, nativeWidth, nativeHeight);
      observedQuality = analyzeCaptureQuality(finalImage, {
        ...(frozenCapture.documentScan
          ? documentScanEdgeMinimums(nativeWidth, nativeHeight)
          : {}),
        tolerateLocalizedSecurityReflection,
      });
      finalImage.data.fill(0);
      if (!observedQuality.accepted) return { quality: observedQuality };
    }
    const quality = observedQuality.accepted
      ? observedQuality
      : {
          accepted: true,
          status: 'accepted-for-review',
          message:
            'Bitte prüfen Sie selbst, ob das Dokument vollständig und gut lesbar ist.',
        };

    // Health insurance and bank details: card or paper, decided by shape.
    const outputSlot = automaticCaptureSlot(
      currentWizardDocument(),
      completedSlots,
      capturedSlot,
      { width: nativeWidth, height: nativeHeight },
    );
    // The laptop accepts each slot only in its exact page shape. The scan
    // keeps its own shape (receipt, letter, card) and sits unscaled on such
    // a page, the same convention as for picked files.
    const page = relayPageLayout(outputSlot, nativeWidth, nativeHeight);
    pageCanvas = document.createElement('canvas');
    pageCanvas.width = page.width;
    pageCanvas.height = page.height;
    const pageContext = pageCanvas.getContext('2d', { alpha: false });
    if (!pageContext) {
      throw new Error('Die Aufnahme konnte nicht verarbeitet werden.');
    }
    pageContext.fillStyle = relayPageBackground(outputSlot);
    pageContext.fillRect(0, 0, page.width, page.height);
    pageContext.imageSmoothingEnabled = true;
    pageContext.imageSmoothingQuality = 'high';
    pageContext.drawImage(
      canvas,
      0,
      0,
      nativeWidth,
      nativeHeight,
      page.x,
      page.y,
      page.drawWidth,
      page.drawHeight,
    );
    const encoded = await canvasToJpeg(pageCanvas);
    if (
      sessionClosed ||
      state !== 'capturing' ||
      side !== capturedSlot ||
      cameraGeneration !== capturedCameraGeneration
    ) {
      encoded.bytes.fill(0);
      return {
        quality: {
          accepted: false,
          status: 'interrupted',
          message: 'Die Aufnahme wurde unterbrochen. Bitte erneut versuchen.',
        },
      };
    }
    return {
      quality,
      blob: encoded.blob,
      bytes: encoded.bytes,
      slot: outputSlot,
      singleSidedIdentityPage:
        Boolean(frozenCapture.documentScan) &&
        isIdentityDocumentSlot(outputSlot) &&
        isSingleSidedIdentityCapture(nativeWidth, nativeHeight),
      width: page.width,
      height: page.height,
    };
  } finally {
    if (image) image.data.fill(0);
    still.close();
    canvas.width = 0;
    canvas.height = 0;
    if (pageCanvas) {
      pageCanvas.width = 0;
      pageCanvas.height = 0;
    }
  }
}

function closeExpandedDocumentPreview({ restoreFocus = true } = {}) {
  const previewWasOpen = !elements.imagePreview.hidden;
  elements.imagePreview.hidden = true;
  elements.imagePreviewImage.removeAttribute('src');
  elements.documentPreview.inert = false;
  elements.documentPreview.removeAttribute('aria-hidden');
  elements.identity.inert = false;
  elements.identity.removeAttribute('aria-hidden');
  elements.review.inert = false;
  elements.review.removeAttribute('aria-hidden');
  const focusTarget = expandedPreviewFocusTarget;
  expandedPreviewFocusTarget = null;
  if (previewWasOpen && restoreFocus && focusTarget?.isConnected) {
    focusTarget.focus({ preventScroll: true });
  }
}

function openReviewPreview() {
  if (state !== 'review' || elements.review.hidden || !previewUrl) return;
  expandedPreviewFocusTarget = elements.reviewPreviewOpen;
  elements.imagePreviewTitle.textContent = reviewDocumentTitle();
  elements.imagePreviewImage.src = previewUrl;
  elements.imagePreviewImage.alt = `Große Vorschau: ${reviewDocumentTitle()}`;
  elements.review.inert = true;
  elements.review.setAttribute('aria-hidden', 'true');
  elements.imagePreview.hidden = false;
  elements.imagePreviewClose.focus({ preventScroll: true });
}

function openExpandedDocumentPreview(documentDefinition, slot, focusTarget) {
  const preview = completedCapturePreviews.get(slot);
  if (!preview) return;
  if (preview.originalPdfUrl) {
    const opened = window.open?.(preview.originalPdfUrl, '_blank');
    if (opened) {
      opened.opener = null;
      return;
    }
  }
  expandedPreviewFocusTarget = focusTarget;
  elements.imagePreviewTitle.textContent = documentDefinition.title;
  elements.imagePreviewImage.src = preview.url;
  elements.imagePreviewImage.alt = documentDefinition.title;
  elements.documentPreview.inert = true;
  elements.documentPreview.setAttribute('aria-hidden', 'true');
  elements.imagePreview.hidden = false;
  elements.imagePreviewClose.focus({ preventScroll: true });
}

function renderCompletedDocumentPreview(documentDefinition) {
  if (!hasCompletedDocumentPreview(documentDefinition)) return false;
  const fragment = document.createDocumentFragment();
  const slots = documentSlotsForDefinition(
    documentDefinition,
    completedSlots,
  ).filter(
    (slot) => completedSlots.has(slot) && completedCapturePreviews.has(slot),
  );
  for (const [index, slot] of slots.entries()) {
    const preview = completedCapturePreviews.get(slot);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'document-preview-thumbnail';
    button.setAttribute(
      'aria-label',
      preview.originalPdfUrl
        ? `${documentDefinition.title}, Original-PDF öffnen`
        : `${documentDefinition.title}, Bild ${index + 1} groß anzeigen`,
    );
    const image = document.createElement('img');
    image.src = preview.url;
    image.alt = '';
    image.decoding = 'async';
    image.className =
      preview.height > preview.width ? 'is-portrait' : 'is-landscape';
    button.append(image);
    button.addEventListener('click', () =>
      openExpandedDocumentPreview(documentDefinition, slot, button),
    );
    fragment.append(button);
  }
  elements.documentPreviewGrid.replaceChildren(fragment);
  return true;
}

function showCompletedDocumentPreview(documentDefinition) {
  if (!renderCompletedDocumentPreview(documentDefinition)) return;
  previewReturnState = state === 'dashboard-complete' ? state : 'dashboard';
  elements.documentPreviewTitle.textContent = documentDefinition.title;
  elements.dashboard.hidden = true;
  elements.documentPreview.hidden = false;
  state = 'document-preview';
  animateViewIn(elements.documentPreview, 'forward');
  elements.documentPreviewTitle.focus({ preventScroll: true });
}

function closeCompletedDocumentPreview() {
  closeExpandedDocumentPreview({ restoreFocus: false });
  elements.documentPreview.hidden = true;
  elements.documentPreviewGrid.replaceChildren();
  elements.dashboard.hidden = false;
  state = previewReturnState;
  renderDashboard();
  elements.dashboardTitle.focus({ preventScroll: true });
}

function currentWizardDocument() {
  return availableDocuments()[wizardIndex] || null;
}

// Older document sets require both sides of the health card. In set 10, one
// confirmed image is enough for health insurance and the driving licence.
function confirmableCompletedSlots() {
  if (documentSetVersion === HIRING_DOCUMENT_SET_VERSION)
    return [...completedSlots];
  if (completedSlots.has('health-front') && completedSlots.has('health-back'))
    return [...completedSlots];
  return [...completedSlots].filter(
    (slot) => slot !== 'health-front' && slot !== 'health-back',
  );
}

// Slots the relay reports after a reload must all belong to a document of the
// negotiated set (card, set-10 alternative or numbered repeatable slot).
function claimedSlotsBelongToSession(slots) {
  const documents = availableDocuments();
  return (
    Array.isArray(slots) &&
    slots.every((slot) =>
      documents.some((documentDefinition) =>
        documentAcceptsSlot(documentDefinition, slot),
      ),
    )
  );
}

// Ausweis step without a "Rückseite | Weiteres Dokument" choice: after a page
// that was clearly no card (passport data page, sheet) the next page starts a
// further document; otherwise it is the back. Unclear shapes, picked files
// and pages from before a reload keep the usual front-then-back order.
function identitySlotOptions(documentDefinition) {
  if (
    documentDefinition?.id !== 'identity-document' ||
    !identityDocumentAwaitsBack(completedSlots)
  ) {
    return {};
  }
  const lastPage = [...completedSlots]
    .filter(isIdentityDocumentSlot)
    .sort((first, second) => first.localeCompare(second))
    .at(-1);
  return { newDocument: singleSidedIdentitySlots.has(lastPage) };
}

// The slot the adaptive camera scanner opens next for a document.
function cameraTargetSlot(documentDefinition) {
  return nextDocumentSlot(
    documentDefinition,
    completedSlots,
    identitySlotOptions(documentDefinition),
  );
}

// The scanner accepts any rectangular document directly. Card/document and
// back/additional-document chooser buttons are therefore unnecessary: health
// and bank scans are told apart by shape, the Ausweis continues with the back
// unless the last page was clearly single-sided.
function wizardTargetSlot(documentDefinition) {
  if (alreadyAvailableDocumentIds.has(documentDefinition?.id)) return null;
  return nextDocumentSlot(
    documentDefinition,
    completedSlots,
    identitySlotOptions(documentDefinition),
  );
}

function renderDashboard() {
  const documents = availableDocuments();
  const current = currentWizardDocument();
  const confirmableSlots = confirmableCompletedSlots();
  const nextSlot = current ? wizardTargetSlot(current) : null;
  const currentAlreadyAvailable = alreadyAvailableDocumentIds.has(current?.id);
  const currentStatus = current
    ? currentAlreadyAvailable
      ? 'complete'
      : documentScanStatus(current, completedSlots)
    : null;
  const partial = currentStatus === 'in-progress';
  const partialCanContinue =
    current?.id === 'health-card' ||
    (documentSetVersion === HIRING_DOCUMENT_SET_VERSION &&
      current?.id === 'driving-license');
  const hasCapturedCurrent = Boolean(
    current &&
    [...completedSlots].some((slot) => documentAcceptsSlot(current, slot)),
  );
  const typedNumber = nextSlot ? numberEntryProfile(nextSlot) : null;
  const identityOnly =
    documentSetVersion === IDENTITY_ONLY_DOCUMENT_SET_VERSION;
  const choosePassport =
    identityOnly && current?.id === 'identity-card' && currentStatus === 'open';
  const uncapturedLastIdentityOption =
    identityOnly &&
    currentStatus === 'open' &&
    wizardIndex === documents.length - 1;
  const locked = busy || pendingConfirm || sessionClosed || !sessionClaimed;
  elements.documentList.querySelectorAll('[data-document]').forEach((card) => {
    const definition = documents.find(
      (candidate) => candidate.id === card.dataset.document,
    );
    card.hidden = !definition || definition.id !== current?.id;
    if (!definition) {
      card.disabled = true;
      return;
    }
    const captured = [...completedSlots].some((slot) =>
      documentAcceptsSlot(definition, slot),
    );
    const previewable = hasCompletedDocumentPreview(definition);
    card.classList.toggle('has-uploaded-photo', captured);
    card.classList.toggle('is-previewable', previewable);
    // The title opens every locally available uploaded image, including a
    // first Ausweis photo while more photos can still be added.
    card.disabled =
      locked || alreadyAvailableDocumentIds.has(definition.id) || !previewable;
    // Set 10 renames "Krankenkassenkarte" and "Bankkarte"; older sets keep
    // the static label.
    const title = card.querySelector('strong');
    if (title) title.textContent = definition.title;
    card.setAttribute(
      'aria-label',
      `${definition.title}${captured ? ', Foto gespeichert' : ''}${previewable ? ', ansehen' : ''}`,
    );
  });
  elements.dashboardTitle.textContent = current
    ? 'Dokumente erfassen'
    : 'Fertig';
  // The document card or the finish button already provides the visible name.
  elements.dashboardTitle.classList.add('visually-hidden');
  elements.wizardProgress.hidden = !current;
  elements.wizardProgress.textContent = current
    ? `Dokument ${wizardIndex + 1} von ${documents.length}`
    : '';
  elements.wizardMeter.hidden = !current;
  elements.wizardMeter.max = documents.length;
  elements.wizardMeter.value = wizardIndex;
  // No per-document "Vorderseite …: Scannen oder eine Datei …" text: the two
  // buttons speak for themselves. After a confirmed repeatable document, the
  // blank status and the "Weiter" button are enough; no explanatory copy is
  // inserted below the controls.
  const wizardInstruction = '';
  elements.wizardInstruction.hidden = !wizardInstruction;
  elements.wizardInstruction.textContent = wizardInstruction;
  elements.wizardMethods.hidden = !nextSlot;
  elements.wizardCamera.textContent = 'Foto aufnehmen';
  elements.wizardFile.textContent = 'Datei hochladen';
  elements.wizardCamera.disabled = locked;
  elements.wizardFile.disabled = locked;
  elements.wizardFileDocuments.disabled = locked;
  elements.wizardFileMedia.disabled = locked;
  setWizardFileSourcesOpen(
    wizardFileSourcesOpen && Boolean(nextSlot) && !locked,
  );
  elements.wizardTaxType.hidden = !typedNumber;
  elements.wizardTaxType.textContent = typedNumber
    ? typedNumber.buttonLabel
    : 'Nummer eingeben';
  elements.wizardTaxType.disabled = locked;
  elements.wizardAlreadyAvailable.hidden =
    current?.id !== 'resume' || !nextSlot;
  elements.wizardAlreadyAvailable.disabled = locked;
  // The first document has nothing to go back to, so the button is not shown.
  elements.wizardBack.hidden = wizardIndex === 0;
  elements.wizardBack.disabled = locked || wizardIndex === 0;
  elements.wizardNext.hidden = !current || uncapturedLastIdentityOption;
  elements.wizardNext.disabled = locked || (partial && !partialCanContinue);
  elements.wizardNext.textContent = choosePassport
    ? 'Reisepass verwenden'
    : hasCapturedCurrent
      ? 'Weiter'
      : nextSlot
        ? 'Später nachreichen'
        : 'Weiter';
  elements.documentFinish.hidden =
    Boolean(current) ||
    (documentSetVersion !== HIRING_DOCUMENT_SET_VERSION &&
      confirmableSlots.length === 0);
  elements.finishSession.disabled =
    Boolean(current) ||
    busy ||
    sessionClosed ||
    !sessionClaimed ||
    !canCompleteDocumentSession(confirmableSlots, documentSetVersion);
}

function advanceWizard() {
  if (busy || pendingConfirm || sessionClosed || !sessionClaimed) return;
  const current = currentWizardDocument();
  if (
    current &&
    documentScanStatus(current, completedSlots) === 'in-progress'
  ) {
    // Keep the first confirmed image at the relay. The applicant can return
    // and add another side, but set 10 can proceed with one image.
    if (
      current.id !== 'health-card' &&
      !(
        documentSetVersion === HIRING_DOCUMENT_SET_VERSION &&
        current.id === 'driving-license'
      )
    )
      return;
    deferredDocumentIds.add(current.id);
  }
  wizardIndex = Math.min(wizardIndex + 1, availableDocuments().length);
  selectedDocumentIds.clear();
  selectionLocked = false;
  showDashboard();
}

function chooseWizardCamera() {
  const current = currentWizardDocument();
  if (!current || busy || !sessionClaimed || sessionClosed || pendingConfirm)
    return;
  setWizardFileSourcesOpen(false);
  if (current.id === 'passport-photo') {
    elements.wizardSelfieInput.value = '';
    elements.wizardSelfieInput.click();
    return;
  }
  elements.wizardCameraInput.value = '';
  elements.wizardCameraInput.click();
}

function validateWizardCameraPhoto(file) {
  if (
    !file ||
    file.size < 1 ||
    file.size > IDENTITY_CAPTURE_MAX_FILE_BYTES ||
    (!file.type?.startsWith('image/') &&
      !/\.(jpe?g|png|webp|heic|heif)$/iu.test(file.name || ''))
  ) {
    throw new Error('Bitte ein Foto bis 30 MB aufnehmen.');
  }
}

// Current hiring scans keep the native camera File for the final transfer.
// This function prepares only the separate JPEG preview. Older document sets
// still use their negotiated page shape.
async function prepareWizardCameraPhoto(file, current, targetSlot) {
  validateWizardCameraPhoto(file);
  if (documentSetVersion === HIRING_DOCUMENT_SET_VERSION) {
    const preview = await renderPhoneFile(file, {
      slot: targetSlot,
      aspectRatio: profileForSlot(targetSlot).aspectRatio,
      outputWidth: NATIVE_PHOTO_UPLOAD_LONG_EDGE,
      preserveSourceAspect: true,
      maxFileBytes: IDENTITY_CAPTURE_MAX_FILE_BYTES,
      maxImagePixels: Number.MAX_SAFE_INTEGER,
      maxPreviewBytes: ORIGINAL_PREVIEW_MAX_BYTES,
    });
    return {
      ...preview,
      slot: targetSlot,
      sourceWidth: preview.width,
      sourceHeight: preview.height,
      singleSidedIdentityPage: false,
    };
  }
  let decoded;
  try {
    decoded = await imageSourceFromFile(file);
  } catch {
    throw new Error(
      'Dieses Foto kann auf diesem Handy nicht geöffnet werden. Bitte ein JPG- oder PNG-Foto aufnehmen.',
    );
  }
  let pageCanvas = null;
  try {
    if (
      !decoded.width ||
      !decoded.height ||
      decoded.width * decoded.height > IDENTITY_CAPTURE_MAX_IMAGE_PIXELS
    ) {
      throw new Error('Das Foto hat eine zu hohe Auflösung.');
    }
    const detection =
      targetSlot === 'passport-photo'
        ? null
        : await detectDocumentInStill(
            decoded,
            documentMinAreaShare(targetSlot, { final: true }),
          );
    let detectedWidth = 0;
    let detectedHeight = 0;
    if (detection?.corners) {
      const measured = quadSize(detection.corners);
      const aspect =
        quadAspect(detection.corners, decoded.width, decoded.height) ??
        measured.width / Math.max(1, measured.height);
      const layout = documentOutputSize(detection.corners, aspect, {
        maximumLongEdge: NATIVE_PHOTO_UPLOAD_LONG_EDGE,
        minimumLongEdge: 1_200,
      });
      detectedWidth = layout.width;
      detectedHeight = layout.height;
    }
    const outputSlot = detection?.corners
      ? automaticCaptureSlot(current, completedSlots, targetSlot, {
          width: detectedWidth,
          height: detectedHeight,
        })
      : targetSlot;
    const scale = Math.min(
      1,
      NATIVE_PHOTO_UPLOAD_LONG_EDGE / Math.max(decoded.width, decoded.height),
    );
    const nativeWidth = Math.max(1, Math.round(decoded.width * scale));
    const nativeHeight = Math.max(1, Math.round(decoded.height * scale));
    const page = relayPageLayout(outputSlot, nativeWidth, nativeHeight);
    pageCanvas = document.createElement('canvas');
    pageCanvas.width = page.width;
    pageCanvas.height = page.height;
    const pageContext = pageCanvas.getContext('2d', { alpha: false });
    if (!pageContext)
      throw new Error('Das Foto konnte nicht verarbeitet werden.');
    pageContext.fillStyle = relayPageBackground(outputSlot);
    pageContext.fillRect(0, 0, page.width, page.height);
    pageContext.imageSmoothingEnabled = true;
    pageContext.imageSmoothingQuality = 'high';
    pageContext.drawImage(
      decoded.source,
      0,
      0,
      decoded.width,
      decoded.height,
      page.x,
      page.y,
      page.drawWidth,
      page.drawHeight,
    );
    const encoded = await canvasToJpeg(pageCanvas, NATIVE_PHOTO_JPEG_QUALITY);
    return {
      quality: { accepted: true, status: 'accepted-for-review' },
      bytes: encoded.bytes,
      slot: outputSlot,
      singleSidedIdentityPage:
        Boolean(detection?.corners) &&
        isIdentityDocumentSlot(outputSlot) &&
        isSingleSidedIdentityCapture(detectedWidth, detectedHeight),
      width: page.width,
      height: page.height,
      sourceWidth: decoded.width,
      sourceHeight: decoded.height,
    };
  } finally {
    decoded.close();
    if (pageCanvas) {
      pageCanvas.width = 0;
      pageCanvas.height = 0;
    }
  }
}

function applyWizardCameraPhoto(input) {
  const file = input.files?.[0];
  input.value = '';
  const current = currentWizardDocument();
  if (
    !file ||
    !current ||
    busy ||
    !sessionClaimed ||
    pendingConfirm ||
    sessionClosed
  )
    return;
  const targetSlot = cameraTargetSlot(current);
  if (!targetSlot) return;
  try {
    validateWizardCameraPhoto(file);
  } catch (error) {
    elements.dashboardStatus.textContent = error.message;
    elements.wizardCamera.focus({ preventScroll: true });
    return;
  }
  clearAcceptedCapture();
  selectedDocumentIds.clear();
  selectedDocumentIds.add(current.id);
  selectionLocked = true;
  side = targetSlot;
  applyProfileVisuals();
  elements.dashboard.hidden = true;
  const capture = {
    blob: file,
    originalPhotoFile: file,
    originalFile: file,
    bytes: null,
    slot: targetSlot,
    fromFile: true,
    quality: { accepted: true, status: 'accepted-for-review' },
  };
  showCaptureReview(capture, wizardFileConsentCopy(targetSlot, {}));
  // Prepare the smaller relay copy while the applicant checks the original.
  // No data leaves the phone before the consent checkbox is confirmed.
  capture.photoPreparation = Promise.resolve()
    .then(() =>
      acceptedCapture === capture && !sessionClosed
        ? prepareWizardCameraPhoto(file, current, targetSlot)
        : null,
    )
    .then(
      (prepared) => {
        if (!prepared)
          return { error: new Error('Die Aufnahme wurde verworfen.') };
        if (acceptedCapture !== capture || sessionClosed) {
          prepared.bytes.fill(0);
          return { error: new Error('Die Aufnahme wurde verworfen.') };
        }
        capture.preparedPhoto = prepared;
        return { prepared };
      },
      (error) => ({ error }),
    );
  updateReviewControls();
}

function setWizardFileSourcesOpen(open) {
  wizardFileSourcesOpen = open;
  elements.wizardFileSources.hidden = !open;
  elements.wizardFile.setAttribute('aria-expanded', String(open));
}

function chooseWizardFileUpload() {
  if (busy || !sessionClaimed || sessionClosed || pendingConfirm) return;
  const open = !wizardFileSourcesOpen;
  setWizardFileSourcesOpen(open);
  if (open) {
    // Hide the comparatively expensive first PDF.js import behind the time in
    // which the applicant chooses a source and a file.
    void preloadPhoneFileRenderer().catch(() => {});
    elements.wizardFileDocuments.focus({ preventScroll: true });
  }
}

async function chooseWizardDocumentFile() {
  if (busy || !sessionClaimed || sessionClosed || pendingConfirm) return;
  setWizardFileSourcesOpen(false);
  elements.dashboardStatus.textContent = '';
  // System document picker (Downloads, Bilder …) without "Kamera" where the
  // browser supports it (Chrome on Android); otherwise the classic input.
  let files;
  try {
    files = await pickPhoneFiles({ multiple: false });
  } catch (error) {
    elements.dashboardStatus.textContent =
      error instanceof Error ? error.message : 'Bitte erneut versuchen.';
    return;
  }
  if (files === null) {
    elements.wizardFileInput.click();
    return;
  }
  if (files.length) await applyWizardFile({ files, value: '' });
}

function chooseWizardMediaFile() {
  if (busy || !sessionClaimed || sessionClosed || pendingConfirm) return;
  setWizardFileSourcesOpen(false);
  elements.dashboardStatus.textContent = '';
  elements.wizardMediaInput.value = '';
  elements.wizardMediaInput.click();
}

async function applyWizardFile(input) {
  const file = input.files?.[0];
  input.value = '';
  const current = currentWizardDocument();
  if (
    !file ||
    !current ||
    busy ||
    !sessionClaimed ||
    pendingConfirm ||
    sessionClosed
  )
    return;
  const targetSlot = fileUploadSlot(
    alreadyAvailableDocumentIds.has(current.id) ? null : current,
    completedSlots,
    identitySlotOptions(current),
  );
  if (!targetSlot) return;
  if (
    targetSlot === 'passport-photo' &&
    !file.type.startsWith('image/') &&
    !/\.(jpe?g|png|webp|heic|heif)$/iu.test(file.name)
  ) {
    elements.dashboardStatus.textContent =
      'Bitte für das Passbild ein Foto auswählen.';
    return;
  }
  busy = true;
  elements.app.setAttribute('aria-busy', 'true');
  elements.dashboardStatus.textContent = '';
  renderDashboard();
  let result = null;
  try {
    const targetProfile = profileForSlot(targetSlot);
    const pageNumber = Math.max(1, current.slots.indexOf(targetSlot) + 1);
    result = await renderPhoneFile(file, {
      slot: targetSlot,
      aspectRatio: targetProfile.aspectRatio,
      pageNumber,
      sourceAspectRange: targetProfile.sourceAspectRange ?? null,
      ...(documentSetVersion === HIRING_DOCUMENT_SET_VERSION
        ? {
            preserveSourceAspect: true,
            outputWidth: NATIVE_PHOTO_UPLOAD_LONG_EDGE,
            maxFileBytes: IDENTITY_CAPTURE_MAX_FILE_BYTES,
            maxImagePixels: Number.MAX_SAFE_INTEGER,
            maxPreviewBytes: ORIGINAL_PREVIEW_MAX_BYTES,
          }
        : {}),
    });
    if (sessionClosed) {
      result.bytes.fill(0);
      result.pdfBytes?.fill(0);
      return;
    }
    clearAcceptedCapture();
    selectedDocumentIds.clear();
    selectedDocumentIds.add(current.id);
    selectionLocked = true;
    side = targetSlot;
    applyProfileVisuals();
    elements.dashboard.hidden = true;
    const isPdfUpload =
      file.type === 'application/pdf' || /\.pdf$/iu.test(file.name || '');
    const completePdfIsCertain =
      desktopSupportsOriginalFiles ||
      (result.pdfBytes &&
        file.size + ORIGINAL_PREVIEW_MAX_BYTES + 4096 <=
          LEGACY_RELAY_MAX_BYTES);
    const consentCopy = wizardFileConsentCopy(
      targetSlot,
      isPdfUpload && documentSetVersion === HIRING_DOCUMENT_SET_VERSION
        ? { ...result, pdfBytes: completePdfIsCertain || null }
        : result,
    );
    if (documentSetVersion === HIRING_DOCUMENT_SET_VERSION) {
      result.originalFile = file;
      result.pageNumber = pageNumber;
      if (result.pdfBytes) {
        result.pdfBytes.fill(0);
        result.pdfBytes = null;
      }
      if (!isPdfUpload) {
        result.blob = file;
      }
    }
    showCaptureReview(result, consentCopy);
    result = null;
  } catch (error) {
    if (!sessionClosed)
      elements.dashboardStatus.textContent =
        error?.message || 'Die Datei konnte nicht geöffnet werden.';
  } finally {
    result?.bytes?.fill(0);
    result?.pdfBytes?.fill(0);
    busy = false;
    elements.app.setAttribute('aria-busy', 'false');
    if (state === 'dashboard') renderDashboard();
    updateReviewControls();
  }
}

// A multi-page PDF shows only its first page, but the whole file is
// transferred; the consent names exactly that document.
function wizardFileConsentCopy(slot, result) {
  if (result?.pdfBytes && slot === 'resume')
    return 'Die erste PDF-Seite wird als Vorschau angezeigt. Bitte bestätigen Sie die Übertragung des vollständigen Lebenslaufs.';
  if (result?.pdfBytes && slot === 'police-certificate')
    return 'Die erste PDF-Seite wird als Vorschau angezeigt. Bitte bestätigen Sie die Übertragung des vollständigen Führungszeugnisses.';
  if (result?.pdfBytes && isIdentityDocumentSlot(slot))
    return 'Die erste PDF-Seite wird als Vorschau angezeigt. Bitte bestätigen Sie die Übertragung des vollständigen Ausweisdokuments.';
  if (
    result?.pdfBytes &&
    (slot === 'registration-certificate' ||
      isRegistrationCertificateSlot(slot) ||
      slot === 'social-security-number' ||
      slot === 'tax-number' ||
      slot === 'health-insurance-document' ||
      slot === 'bank-proof' ||
      isQualificationCertificateSlot(slot))
  )
    return 'Die erste PDF-Seite wird als Vorschau angezeigt. Bitte bestätigen Sie die Übertragung des vollständigen Dokuments.';
  if (slot === 'bank-proof')
    return 'Bitte prüfen Sie, ob Name und IBAN vollständig und gut lesbar sind.';
  return 'Bitte prüfen Sie, ob das Dokument vollständig und gut lesbar ist.';
}

function showDashboard(direction = 'forward') {
  stopCamera();
  setCameraViewportMode(false);
  clearCaptureProcessing();
  void requestNaturalPresentation();
  clearTaxIdEntry();
  elements.loading.hidden = true;
  elements.identity.hidden = true;
  elements.cameraStage.hidden = true;
  elements.review.hidden = true;
  elements.taxIdStage.hidden = true;
  elements.documentPreview.hidden = true;
  elements.imagePreview.hidden = true;
  elements.dashboard.hidden = false;
  elements.backToDashboard.hidden = true;
  if (!sessionClosed) elements.dashboardStatus.textContent = '';
  state = 'dashboard';
  elements.app.setAttribute('aria-busy', 'false');
  renderDashboard();
  animateViewIn(elements.dashboard, direction);
  elements.dashboardTitle.focus({ preventScroll: true });
}

function configureNumberEntryForm(profile) {
  elements.taxIdTitle.textContent = profile.title;
  elements.taxIdInputLabel.textContent = profile.label;
  elements.taxIdInput.inputMode = profile.inputMode;
  elements.taxIdInput.maxLength = profile.maxLength;
  elements.taxIdInput.setAttribute('autocapitalize', profile.autocapitalize);
  elements.taxIdInput.placeholder = profile.placeholder || '';
}

function showNumberEntryStage(
  direction = 'forward',
  { inputOnly = side !== 'tax-id' } = {},
) {
  const profile = numberEntryProfile();
  if (!profile) {
    showDashboard('backward');
    return;
  }
  stopCamera();
  setCameraViewportMode(false);
  clearCaptureProcessing();
  clearTaxIdEntry();
  configureNumberEntryForm(profile);
  elements.dashboard.hidden = true;
  elements.cameraStage.hidden = true;
  elements.review.hidden = true;
  elements.taxIdStage.hidden = false;
  elements.taxIdTitle.parentElement.hidden = inputOnly;
  elements.taxIdMethods.hidden = inputOnly;
  elements.taxIdForm.hidden = !inputOnly;
  state = inputOnly ? 'number-entry' : 'tax-id-method';
  elements.app.setAttribute('aria-busy', 'false');
  animateViewIn(elements.taxIdStage, direction);
  (inputOnly ? elements.taxIdInput : elements.taxIdTitle).focus({
    preventScroll: true,
  });
}

function backFromNumberEntryStage() {
  if (busy || pendingConfirm || sessionClosed) return;
  selectedDocumentIds.clear();
  selectionLocked = false;
  showDashboard('backward');
}

function showNumberEntryInput() {
  if (busy || pendingConfirm || sessionClosed) return;
  const profile = numberEntryProfile();
  if (!profile) return;
  configureNumberEntryForm(profile);
  elements.taxIdMethods.hidden = true;
  elements.taxIdForm.hidden = false;
  state = 'number-entry';
  animateViewIn(elements.taxIdForm, 'forward', true);
  elements.taxIdInput.focus({ preventScroll: true });
}

async function submitTypedNumber(event) {
  event.preventDefault();
  if (busy || pendingConfirm || sessionClosed) return;
  const profile = numberEntryProfile();
  if (!profile) return;
  const normalized = profile.normalize(elements.taxIdInput.value);
  if (!normalized || !profile.validate(normalized)) {
    elements.taxIdInput.setAttribute('aria-invalid', 'true');
    elements.taxIdError.textContent = profile.error;
    elements.taxIdInput.focus({ preventScroll: true });
    return;
  }
  busy = true;
  elements.taxIdSubmit.disabled = true;
  elements.taxIdError.textContent = '';
  elements.app.setAttribute('aria-busy', 'true');
  try {
    applyProfileVisuals();
    const result = await renderTypedNumber(profile, normalized);
    clearTaxIdEntry();
    showCaptureReview(result, `${profile.title} auf Richtigkeit geprüft.`);
  } catch (error) {
    elements.taxIdError.textContent =
      error instanceof Error
        ? error.message
        : `${profile.title} konnte nicht vorbereitet werden.`;
  } finally {
    busy = false;
    elements.taxIdSubmit.disabled = false;
    elements.app.setAttribute('aria-busy', 'false');
    updateReviewControls();
  }
}

async function useTaxIdPhoto() {
  if (busy || pendingConfirm || sessionClosed) return;
  const file = elements.taxIdPhotoInput.files?.[0];
  if (!file) return;
  busy = true;
  elements.taxIdPhoto.disabled = true;
  elements.taxIdError.textContent = '';
  elements.app.setAttribute('aria-busy', 'true');
  try {
    side = 'tax-id';
    applyProfileVisuals();
    const result = await normalizeTaxIdPhoto(file);
    clearTaxIdEntry();
    showCaptureReview(
      result,
      'Steueridentifikationsnummer und Name lesbar – Dokumentausschnitt bestätigen.',
    );
  } catch (error) {
    elements.taxIdError.textContent =
      error instanceof Error
        ? error.message
        : 'Das Foto konnte nicht verarbeitet werden.';
  } finally {
    elements.taxIdPhotoInput.value = '';
    busy = false;
    elements.taxIdPhoto.disabled = false;
    elements.app.setAttribute('aria-busy', 'false');
    updateReviewControls();
  }
}

function openDocument(documentId) {
  if (
    busy ||
    pendingConfirm ||
    sessionClosed ||
    protocolVersion !== '2' ||
    captureMode !== 'documents-v2' ||
    !selectionLocked ||
    !selectedDocumentIds.has(documentId)
  ) {
    return;
  }
  const documentDefinition = availableDocuments().find(
    (candidate) => candidate.id === documentId,
  );
  if (!documentDefinition) return;
  const nextSlot = cameraTargetSlot(documentDefinition);
  if (!nextSlot) return;
  side = nextSlot;
  applyProfileVisuals();
  elements.dashboard.hidden = true;
  clearCaptureProcessing();
  elements.review.hidden = true;
  elements.cameraStage.hidden = false;
  elements.backToDashboard.hidden = false;
  state = 'scanning';
  setCameraViewportMode(true);
  setGuide(false);
  setCameraMessage(
    'Kamera wird geöffnet …',
    'Bitte das Dokument bereithalten.',
  );
  animateViewIn(elements.cameraStage, 'forward');
  elements.cameraStage.focus({ preventScroll: true });
  void requestCamera();
}

function startNumberEntry(documentId) {
  if (
    busy ||
    pendingConfirm ||
    sessionClosed ||
    protocolVersion !== '2' ||
    captureMode !== 'documents-v2'
  ) {
    return;
  }
  const documentDefinition = availableDocuments().find(
    (candidate) => candidate.id === documentId,
  );
  const nextSlot = documentDefinition
    ? nextDocumentSlot(documentDefinition, completedSlots)
    : null;
  if (!documentDefinition || !nextSlot || !numberEntryProfile(nextSlot)) return;
  selectedDocumentIds.clear();
  selectedDocumentIds.add(documentId);
  selectionLocked = true;
  side = nextSlot;
  applyProfileVisuals();
  renderDashboard();
  showNumberEntryStage('forward', { inputOnly: true });
}

// Covered by scanner-page.test.js while this legacy camera path is retained.
// oxlint-disable-next-line no-unused-vars
function startDocument(documentId, pressedCard = null) {
  if (
    busy ||
    pendingConfirm ||
    sessionClosed ||
    protocolVersion !== '2' ||
    captureMode !== 'documents-v2'
  ) {
    return;
  }
  const documentDefinition = availableDocuments().find(
    (candidate) => candidate.id === documentId,
  );
  const firstSlot = documentDefinition
    ? cameraTargetSlot(documentDefinition)
    : null;
  if (!documentDefinition || !firstSlot) return;
  selectedDocumentIds.clear();
  selectedDocumentIds.add(documentId);
  selectionLocked = true;
  renderDashboard();
  setCameraViewportMode(true);
  void requestNaturalPresentation();
  if (
    pressedCard &&
    typeof requestAnimationFrame === 'function' &&
    !prefersReducedMotion() &&
    !documentOpenPending
  ) {
    documentOpenPending = true;
    pressedCard.classList.add('is-activating');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        documentOpenPending = false;
        pressedCard.classList.remove('is-activating');
        openDocument(documentId);
      });
    });
    return;
  }
  openDocument(documentId);
}

function backToDashboard() {
  if (
    busy ||
    sessionClosed ||
    protocolVersion !== '2' ||
    state !== 'scanning'
  ) {
    return;
  }
  const activeDocument = availableDocuments().find((documentDefinition) =>
    selectedDocumentIds.has(documentDefinition.id),
  );
  if (
    activeDocument &&
    documentScanStatus(activeDocument, completedSlots) === 'open'
  ) {
    selectedDocumentIds.clear();
    selectionLocked = false;
  }
  showDashboard('backward');
}

function resumeSelectedDocumentAfterClaim() {
  if (state !== 'scanning') {
    showDashboard();
    return;
  }
  const activeDocument = availableDocuments().find((documentDefinition) =>
    selectedDocumentIds.has(documentDefinition.id),
  );
  if (!activeDocument) {
    selectionLocked = false;
    showDashboard();
    return;
  }
  const nextSlot = cameraTargetSlot(activeDocument);
  if (!nextSlot) {
    selectedDocumentIds.clear();
    selectionLocked = false;
    showDashboard();
    return;
  }
  side = nextSlot;
  applyProfileVisuals();
  resumeOrRequestCamera();
}

function resumeOrRequestCamera() {
  if (sessionClosed) return;
  setCameraViewportMode(true);
  void requestNaturalPresentation();
  state = 'scanning';
  if (mediaStream) {
    if (updatePhoneOrientation()) beginAnalysis();
    return;
  }
  setGuide(false);
  setCameraMessage(
    'Kamera wird geöffnet …',
    'Bitte das Dokument bereithalten.',
  );
  if (document.visibilityState === 'visible') void requestCamera();
}

async function capturePhoto({ automatic = false } = {}) {
  if (state !== 'scanning' || busy || sessionClosed || !mediaStream) return;
  const profile = activeProfile();
  if (profile.autoScan && automatic && !documentAutoCaptureState.ready) {
    automaticCapturePending = false;
    return;
  }
  if (profile.autoScan && !latestDocumentDetection) {
    latestDocumentDetection = currentDocumentGuideDetection();
    if (!latestDocumentDetection) {
      automaticCapturePending = false;
      return;
    }
  }
  const guideWasGreen =
    profile.autoScan && documentAutoCaptureState.ready === true;
  let frozenCapture = null;
  let captureHandedOff = false;
  let captureConfirmed = false;
  try {
    frozenCapture = freezeGuidedVideoFrame(guideWasGreen);
    if (!frozenCapture) {
      automaticCapturePending = false;
      setCameraMessage(
        'Kamerabild noch nicht bereit.',
        profile.autoScan
          ? 'Kamera ruhig über das Dokument halten.'
          : 'Bitte erneut versuchen.',
      );
      return;
    }

    state = 'capturing';
    triggerCaptureFeedback();
    stopAnalysis({ cancelRecognition: false });
    elements.countdown.textContent = '';
    setCameraMessage(profile.instruction, 'Scan wird erstellt …');

    // From this exact boundary onward the vibration means that real pixels
    // have been frozen. Close the live camera immediately; the post-capture
    // checks may continue for a while, but the applicant must never see a
    // live feed afterward.
    captureConfirmed = true;
    stopCamera({ cancelRecognition: false });
    const capturedCameraGeneration = cameraGeneration;
    void requestPortraitPostCapturePresentation();
    showCaptureProcessing(frozenCapture);

    // Give the browser one rendering opportunity to replace the live camera
    // before generating the preview and starting CPU-heavy image checks.
    await wait(0);
    if (sessionClosed || state !== 'capturing') return;
    setCaptureProcessingPreview(frozenCapture);
    captureHandedOff = true;
    const result = await produceCapture(
      frozenCapture,
      capturedCameraGeneration,
    );
    if (sessionClosed || state !== 'capturing') return;
    if (
      !(result?.blob instanceof Blob) ||
      !(result?.bytes instanceof Uint8Array)
    ) {
      showCaptureFailure(
        'Die Aufnahme konnte technisch nicht gespeichert werden. Bitte neu aufnehmen.',
      );
      return;
    }
    if (!result.quality?.accepted) {
      result.quality = {
        accepted: true,
        status: 'accepted-for-review',
      };
    }
    if (result.slot && result.slot !== side) {
      side = result.slot;
      applyProfileVisuals();
    }
    showCaptureReview(
      result,
      'Bitte prüfen Sie die Aufnahme und bestätigen Sie die Dokumentenkopie.',
    );
  } catch (error) {
    if (sessionClosed || state !== 'capturing') return;
    if (!captureConfirmed) {
      state = 'scanning';
      setGuide(false);
      setCameraMessage(
        'Kamerabild noch nicht bereit.',
        'Kamera ruhig über das Dokument halten.',
      );
      resumeOrRequestCamera();
      return;
    }
    showCaptureFailure(
      error instanceof Error
        ? `${error.message} Bitte neu aufnehmen.`
        : 'Die Aufnahme konnte nicht geprüft werden. Bitte neu aufnehmen.',
    );
  } finally {
    automaticCapturePending = false;
    if (frozenCapture && !captureHandedOff) frozenCapture.still.close();
  }
}

function updateReviewControls() {
  elements.useCapture.disabled =
    busy ||
    !sessionClaimed ||
    (!pendingConfirm &&
      !retryPayload &&
      (!acceptedCapture || !elements.consent.checked));
  elements.repeatCapture.disabled =
    busy || Boolean(retryPayload || pendingConfirm);
  elements.consent.disabled = busy || Boolean(retryPayload || pendingConfirm);
}

async function transferPreparedPayload(
  prepared,
  ui = {
    status: (text) => {
      elements.reviewStatus.textContent = text;
    },
    progress: setProgress,
  },
  statusText = 'Foto wird übertragen …',
) {
  ui.progress(0);
  ui.status(statusText);
  const uploadOptions = {
    waitImpl: wait,
    shouldContinue: () => !sessionClosed,
    retryDelayMs: RELAY_RECOVERY_DELAY_MS,
  };
  if (resumableUploadSupported) {
    try {
      const rawBytes = prepared.payload ?? prepared.ciphertext;
      let putSucceeded = false;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const started = await callScannerRelay(
          endpoint,
          'start-resumable',
          { ...prepared.manifest, origin: window.location.origin },
          uploadOptions,
        );
        if (Number.isSafeInteger(started.expiresAt)) {
          scheduleExpiry(started.expiresAt);
        }
        if (started.status === 'upload-ready') {
          try {
            await uploadResumablePayload(started.uploadUrl, rawBytes, {
              shouldContinue: () => !sessionClosed,
              onProgress: (confirmedBytes, totalBytes) =>
                ui.progress((confirmedBytes / totalBytes) * 90),
            });
          } catch (error) {
            if (
              !(error instanceof RelayError) ||
              error.code !== 'upload-session-expired'
            ) {
              throw error;
            }
            await callScannerRelay(
              endpoint,
              'abort-resumable',
              { sessionId, phoneSession, side: prepared.side },
              uploadOptions,
            );
            if (attempt === 1) throw error;
            continue;
          }
        } else if (
          !['uploaded', 'already-finalized', 'finalized'].includes(
            started.status,
          )
        ) {
          throw new RelayError(
            'Der Dienst hat einen unerwarteten Upload-Status geliefert.',
            false,
            'invalid-response',
          );
        }
        putSucceeded = true;
        break;
      }
      if (!putSucceeded) {
        throw new RelayError(
          'Die Upload-Sitzung konnte nicht erneuert werden.',
          true,
          'upload-session-expired',
        );
      }
      ui.progress(90);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          const completed = await callScannerRelay(
            endpoint,
            'complete-resumable',
            prepared.manifest,
            uploadOptions,
          );
          if (completed.status !== 'finalized') {
            throw new RelayError(
              'Der Dienst hat einen unerwarteten Upload-Status geliefert.',
              false,
              'invalid-response',
            );
          }
          ui.progress(100);
          return;
        } catch (error) {
          if (
            !(error instanceof RelayError) ||
            error.code !== 'not-ready' ||
            attempt === 3
          ) {
            throw error;
          }
          await wait(600);
        }
      }
    } catch (error) {
      // A browser can block the direct Drive request even when the relay is
      // reachable. Free that slot before using the established relay upload.
      if (
        !(error instanceof RelayError) ||
        error.code !== 'upload-interrupted'
      ) {
        throw error;
      }
      const aborted = await callScannerRelay(
        endpoint,
        'abort-resumable',
        { sessionId, phoneSession, side: prepared.side },
        uploadOptions,
      );
      if (aborted.status === 'finalized') {
        ui.progress(100);
        return;
      }
      if (aborted.status !== 'aborted') {
        throw new RelayError(
          'Der Dienst hat einen unerwarteten Upload-Status geliefert.',
          false,
          'invalid-response',
        );
      }
      resumableUploadSupported = false;
      ui.progress(0);
    }
  }
  if (prepared.manifest.sizeBytes > LEGACY_RELAY_MAX_BYTES) {
    throw new RelayError(
      'Die direkte Dateiübertragung ist gerade nicht erreichbar. Bitte bei „Fertig“ erneut versuchen.',
      true,
      'upload-interrupted',
    );
  }
  // The relay's chunk staging area accepts only one document at a time.
  // Several direct uploads may fail together, so serialize their fallback.
  const previousLegacyUpload = legacyUploadTail;
  let releaseLegacyUpload;
  legacyUploadTail = new Promise((resolve) => {
    releaseLegacyUpload = resolve;
  });
  await previousLegacyUpload;
  try {
    ensureCaptureChunks(prepared);
    batchUploadSupported = await uploadChunksWithBatchFallback(
      prepared.chunks,
      async (chunks) => {
        const response = await callScannerRelay(
          endpoint,
          'upload-batch',
          {
            sessionId,
            phoneSession,
            side: prepared.side,
            totalChunks: prepared.chunks.length,
            chunks,
          },
          uploadOptions,
        );
        if (!['received', 'already-finalized'].includes(response.status)) {
          throw new RelayError(
            'Der Dienst hat einen unerwarteten Status geliefert.',
            false,
            'invalid-response',
          );
        }
      },
      async (index, chunkBase64) => {
        await callScannerRelay(
          endpoint,
          'upload',
          {
            sessionId,
            phoneSession,
            side: prepared.side,
            index,
            totalChunks: prepared.chunks.length,
            chunkBase64,
          },
          uploadOptions,
        );
      },
      {
        allowBatch: batchUploadSupported,
        confirmedBatchSupport: batchUploadSupported,
        batchConcurrency: UPLOAD_BATCH_CONCURRENCY,
        chunkConcurrency: UPLOAD_CONCURRENCY,
        onProgress: (completed, total) => {
          ui.progress((completed / total) * 90);
        },
        onBatchUnsupported: () => {
          batchUploadSupported = false;
        },
      },
    );
    // Finalize is a required integrity check, not a second user-facing phase.
    // Keep one continuous upload status instead of looking like an extra wait.
    ui.progress(90);
    for (let attempt = 0; attempt < MAX_FINALIZE_ATTEMPTS; attempt += 1) {
      const response = await callScannerRelay(
        endpoint,
        'finalize',
        prepared.manifest,
        {
          waitImpl: wait,
          shouldContinue: () => !sessionClosed,
          retryDelayMs: RELAY_RECOVERY_DELAY_MS,
        },
      );
      if (response.status === 'finalized') {
        ui.progress(100);
        return;
      }
      if (
        response.status !== 'missing' ||
        !Array.isArray(response.missingIndices) ||
        response.missingIndices.length < 1
      ) {
        throw new RelayError(
          'Der Dienst hat einen unerwarteten Status geliefert.',
          false,
          'invalid-response',
        );
      }
      const missing = [...new Set(response.missingIndices)];
      if (
        missing.length !== response.missingIndices.length ||
        missing.some(
          (index) =>
            !Number.isSafeInteger(index) ||
            index < 0 ||
            index >= prepared.chunks.length,
        )
      ) {
        throw new RelayError(
          'Der Dienst hat einen unerwarteten Status geliefert.',
          false,
          'invalid-response',
        );
      }
      if (attempt === MAX_FINALIZE_ATTEMPTS - 1) {
        throw new RelayError(
          'Die Übertragung ist noch nicht vollständig. Bitte erneut versuchen.',
          true,
          'chunks-missing',
        );
      }
      await uploadChunksConcurrently(
        missing,
        async (_missingIndex, index) => {
          await callScannerRelay(
            endpoint,
            'upload',
            {
              sessionId,
              phoneSession,
              side: prepared.side,
              index,
              totalChunks: prepared.chunks.length,
              chunkBase64: prepared.chunks[index],
            },
            {
              waitImpl: wait,
              shouldContinue: () => !sessionClosed,
              retryDelayMs: RELAY_RECOVERY_DELAY_MS,
            },
          );
        },
        { maxConcurrency: UPLOAD_CONCURRENCY },
      );
    }
  } finally {
    releaseLegacyUpload();
  }
}

function prepareCapturePayload(options) {
  const captureOptions = {
    ...options,
    includeChunks: protocolVersion !== '2' || isIdentityOnlySession(),
  };
  if (payloadTransport === PLAIN_CAPTURE_TRANSPORT) {
    return preparePlainCapture(captureOptions);
  }
  return prepareEncryptedCapture({ key: encryptionKey, ...captureOptions });
}

async function prepareQueuedOriginalCapture(capture) {
  if (capture.prepared) return capture.prepared;
  if (!desktopSupportsOriginalFiles) {
    // Older installed desktops accept only the fixed-ratio JPEG preview (or
    // a PDF with that preview), not the set-10 original-file container.
    const profile = profileForSlot(capture.side);
    const rendered = await renderPhoneFile(capture.originalFile, {
      slot: capture.side,
      aspectRatio: profile.aspectRatio,
      pageNumber: capture.pageNumber ?? 1,
      sourceAspectRange: profile.sourceAspectRange ?? null,
      maxFileBytes: IDENTITY_CAPTURE_MAX_FILE_BYTES,
      maxImagePixels: Number.MAX_SAFE_INTEGER,
      maxPreviewBytes: ORIGINAL_PREVIEW_MAX_BYTES,
    });
    try {
      const pdfFitsLegacyRelay =
        rendered.pdfBytes &&
        4 + rendered.bytes.length + rendered.pdfBytes.length + 4096 <=
          LEGACY_RELAY_MAX_BYTES;
      capture.prepared = await prepareCapturePayload({
        sessionId,
        phoneSession,
        side: capture.side,
        protocolVersion,
        jpegBytes: rendered.bytes.slice(),
        pdfBytes: pdfFitsLegacyRelay ? rendered.pdfBytes.slice() : null,
        width: rendered.width,
        height: rendered.height,
      });
      return capture.prepared;
    } finally {
      rendered.bytes.fill(0);
      rendered.pdfBytes?.fill(0);
    }
  }
  const original = await readOriginalPhoneFile(capture.originalFile);
  try {
    capture.prepared = await prepareCapturePayload({
      sessionId,
      phoneSession,
      side: capture.side,
      protocolVersion,
      jpegBytes: capture.previewBytes.slice(),
      originalBytes: original.bytes,
      originalMime: original.mime,
      fileName: original.fileName,
      width: capture.width,
      height: capture.height,
    });
    return capture.prepared;
  } finally {
    original.bytes.fill(0);
  }
}

async function confirmCompletedSession() {
  const request = {
    sessionId,
    phoneSession,
  };
  if (protocolVersion === '2') {
    request.slots = confirmableCompletedSlots().sort((left, right) =>
      left.localeCompare(right),
    );
  }
  const response = await callScannerRelay(
    endpoint,
    'confirm',
    { ...request },
    {
      waitImpl: wait,
      shouldContinue: () => !sessionClosed,
      retryDelayMs: RELAY_RECOVERY_DELAY_MS,
    },
  );
  if (response.status !== 'ready') {
    throw new RelayError(
      'Der Dienst hat einen unerwarteten Status geliefert.',
      false,
      'invalid-response',
    );
  }
  pendingConfirm = false;
}

function advanceAfterFinalizedDocumentSlot(finalizedSide) {
  completedSlots.add(finalizedSide);
  const current = currentWizardDocument();
  if (
    (current?.id === 'health-card' || current?.id === 'driving-license') &&
    documentScanStatus(current, completedSlots) === 'complete'
  ) {
    deferredDocumentIds.delete(current.id);
  }
  if (current && !nextDocumentSlot(current, completedSlots)) wizardIndex += 1;
  clearAcceptedCapture();
  selectedDocumentIds.clear();
  selectionLocked = false;
  showDashboard();
}

async function useCapture() {
  if (busy || sessionClosed) return;
  if (
    !pendingConfirm &&
    !retryPayload &&
    (!acceptedCapture || !elements.consent.checked)
  ) {
    return;
  }
  busy = true;
  updateReviewControls();
  // The bar is the only sign of life while the scan travels to the relay
  // (several seconds on mobile data); without it the screen looks frozen.
  const localOriginalQueue =
    documentSetVersion === HIRING_DOCUMENT_SET_VERSION &&
    protocolVersion === '2' &&
    !isIdentityOnlySession() &&
    Boolean(acceptedCapture?.originalFile);
  if (!pendingConfirm && !standalonePreviewActive && !localOriginalQueue)
    setProgress(0);
  elements.uploadProgress.hidden =
    pendingConfirm || standalonePreviewActive || localOriginalQueue;
  const transferStatus = acceptedCapture?.fromTypedNumber
    ? 'Nummer wird übertragen …'
    : acceptedCapture?.fromFile && !acceptedCapture?.originalPhotoFile
      ? 'Datei wird übertragen …'
      : 'Foto wird übertragen …';
  elements.reviewStatus.textContent =
    pendingConfirm || standalonePreviewActive
      ? ''
      : localOriginalQueue
        ? 'Foto wird vorbereitet …'
        : transferStatus;
  try {
    if (pendingConfirm) {
      if (standalonePreviewActive) {
        completeSession();
        return;
      }
      await confirmCompletedSession();
      completeSession();
      return;
    }
    let localPreviewBlob = null;
    let payloadWidth = acceptedCapture?.width;
    let payloadHeight = acceptedCapture?.height;
    if (!retryPayload) {
      if (acceptedCapture.originalPhotoFile) {
        elements.reviewStatus.textContent = standalonePreviewActive
          ? 'Foto wird lokal geprüft …'
          : localOriginalQueue
            ? 'Foto wird vorbereitet …'
            : transferStatus;
        const preparation = acceptedCapture.photoPreparation;
        const { prepared: preparedPhoto, error: preparationError } = preparation
          ? await preparation
          : {
              prepared: await prepareWizardCameraPhoto(
                acceptedCapture.originalPhotoFile,
                currentWizardDocument(),
                side,
              ),
            };
        if (preparationError) throw preparationError;
        if (!preparedPhoto?.bytes) {
          throw new Error('Das Foto konnte nicht vorbereitet werden.');
        }
        if (sessionClosed) {
          preparedPhoto.bytes.fill(0);
          return;
        }
        side = preparedPhoto.slot;
        acceptedCapture.bytes = preparedPhoto.bytes;
        acceptedCapture.singleSidedIdentityPage =
          preparedPhoto.singleSidedIdentityPage;
        acceptedCapture.width = preparedPhoto.sourceWidth;
        acceptedCapture.height = preparedPhoto.sourceHeight;
        payloadWidth = preparedPhoto.width;
        payloadHeight = preparedPhoto.height;
        applyProfileVisuals();
      }
      if (standalonePreviewActive) {
        const finalizedSide = side;
        if (
          acceptedCapture?.singleSidedIdentityPage === true &&
          isIdentityDocumentSlot(finalizedSide)
        ) {
          singleSidedIdentitySlots.add(finalizedSide);
        }
        rememberCompletedCapturePreview(finalizedSide);
        advanceAfterFinalizedDocumentSlot(finalizedSide);
        return;
      }
      if (localOriginalQueue && acceptedCapture.originalFile) {
        if (!acceptedCapture.bytes?.length) {
          throw new Error('Die Vorschau konnte nicht vorbereitet werden.');
        }
        const capturedSide = side;
        rememberCompletedCapturePreview(capturedSide, {
          blob: acceptedCapture.blob,
          originalFile: acceptedCapture.originalFile,
          width: payloadWidth,
          height: payloadHeight,
        });
        const previous = queuedDocumentCaptures.get(capturedSide);
        if (previous) disposeQueuedDocumentCapture(previous);
        queuedDocumentCaptures.set(capturedSide, {
          side: capturedSide,
          originalFile: acceptedCapture.originalFile,
          previewBytes: acceptedCapture.bytes,
          pageNumber: acceptedCapture.pageNumber ?? 1,
          width: payloadWidth,
          height: payloadHeight,
          prepared: null,
        });
        acceptedCapture.bytes = null;
        acceptedCapture.preparedPhoto = null;
        advanceAfterFinalizedDocumentSlot(capturedSide);
        return;
      }
      localPreviewBlob =
        protocolVersion === '2' &&
        !isIdentityOnlySession() &&
        acceptedCapture.bytes
          ? new Blob([acceptedCapture.bytes], { type: 'image/jpeg' })
          : null;
      retryPayload = await prepareCapturePayload({
        sessionId,
        phoneSession,
        side,
        protocolVersion,
        jpegBytes: acceptedCapture.bytes,
        pdfBytes: acceptedCapture.pdfBytes,
        width: payloadWidth,
        height: payloadHeight,
      });
      acceptedCapture.bytes = null;
    }
    if (protocolVersion === '2' && !isIdentityOnlySession()) {
      const capturedSide = retryPayload.side;
      const savedPreviewBlob = localPreviewBlob ?? acceptedCapture.blob;
      if (
        acceptedCapture?.singleSidedIdentityPage === true &&
        isIdentityDocumentSlot(capturedSide)
      ) {
        singleSidedIdentitySlots.add(capturedSide);
      }
      rememberCompletedCapturePreview(capturedSide, {
        blob: savedPreviewBlob,
        width: payloadWidth,
        height: payloadHeight,
      });
      const previous = queuedDocumentCaptures.get(capturedSide);
      if (previous) disposeQueuedDocumentCapture(previous);
      queuedDocumentCaptures.set(capturedSide, retryPayload);
      retryPayload = null;
      advanceAfterFinalizedDocumentSlot(capturedSide);
      return;
    }
    await transferPreparedPayload(retryPayload, undefined, transferStatus);
    const finalizedSide = retryPayload.side;
    if (
      acceptedCapture?.singleSidedIdentityPage === true &&
      isIdentityDocumentSlot(finalizedSide)
    ) {
      singleSidedIdentitySlots.add(finalizedSide);
    }
    if (protocolVersion === '2') {
      rememberCompletedCapturePreview(finalizedSide);
    }
    clearRetryPayload();
    if (protocolVersion === '2') {
      advanceAfterFinalizedDocumentSlot(finalizedSide);
      return;
    }
    if (finalizedSide === 'front') {
      clearAcceptedCapture();
      side = 'back';
      elements.sideLabel.textContent = sideTitle();
      elements.reviewTitle.textContent = reviewDocumentTitle();
      elements.review.hidden = true;
      elements.cameraStage.hidden = false;
      state = 'scanning';
      elements.app.setAttribute('aria-busy', 'false');
      animateViewIn(elements.cameraStage, 'forward');
      resumeOrRequestCamera();
      return;
    }
    pendingConfirm = true;
    elements.uploadProgress.hidden = true;
    await confirmCompletedSession();
    completeSession();
  } catch (error) {
    if (sessionClosed) return;
    if (error instanceof RelayError && !error.retryable) {
      fail(error.message);
      return;
    }
    if (
      !retryPayload &&
      !pendingConfirm &&
      acceptedCapture?.originalPhotoFile
    ) {
      acceptedCapture.bytes?.fill(0);
      acceptedCapture.bytes = null;
      acceptedCapture.preparedPhoto?.bytes.fill(0);
      acceptedCapture.preparedPhoto = null;
      acceptedCapture.photoPreparation = null;
      elements.reviewStatus.textContent =
        error?.message ||
        (standalonePreviewActive
          ? 'Das Foto konnte nicht lokal verarbeitet werden.'
          : 'Das Foto konnte nicht übertragen werden.');
      return;
    }
    if (!retryPayload && !pendingConfirm && acceptedCapture?.fromFile) {
      clearAcceptedCapture();
      selectedDocumentIds.clear();
      selectionLocked = false;
      showDashboard('backward');
      elements.dashboardStatus.textContent =
        error?.message || 'Bitte die Datei erneut auswählen.';
      return;
    }
    if (!retryPayload && !pendingConfirm && acceptedCapture?.fromTypedNumber) {
      clearAcceptedCapture();
      elements.review.hidden = true;
      showNumberEntryStage('backward', { inputOnly: true });
      elements.taxIdError.textContent =
        error?.message || 'Bitte die Nummer erneut eingeben.';
      return;
    }
    if (!retryPayload && !pendingConfirm) {
      clearAcceptedCapture();
      elements.review.hidden = true;
      elements.cameraStage.hidden = false;
      animateViewIn(elements.cameraStage, 'backward');
      setCameraMessage(
        'Aufnahme muss wiederholt werden.',
        error instanceof Error ? error.message : 'Bitte erneut versuchen.',
      );
      resumeOrRequestCamera();
      return;
    }
    elements.reviewStatus.textContent =
      error instanceof Error
        ? error.message
        : 'Die Übertragung wurde unterbrochen.';
    elements.useCapture.textContent = pendingConfirm
      ? 'Abschluss erneut bestätigen'
      : 'Übertragung erneut versuchen';
  } finally {
    busy = false;
    elements.uploadProgress.hidden = true;
    updateReviewControls();
    if (state === 'dashboard') renderDashboard();
  }
}

async function finishDocumentSession() {
  if (
    busy ||
    sessionClosed ||
    state !== 'dashboard' ||
    !sessionClaimed ||
    protocolVersion !== '2' ||
    captureMode !== 'documents-v2' ||
    !canCompleteDocumentSession(confirmableCompletedSlots(), documentSetVersion)
  ) {
    return;
  }

  if (standalonePreviewActive) {
    completeSession();
    return;
  }

  busy = true;
  pendingConfirm = true;
  elements.dashboardStatus.textContent =
    'Fotos und Dateien werden übertragen …';
  elements.finishTransferProgress.hidden = false;
  elements.finishTransferProgress.classList.add('is-active');
  setFinishTransferProgress(0);
  renderDashboard();

  try {
    const queued = [...queuedDocumentCaptures];
    const progressBySide = new Map(
      queued.map(([queuedSide]) => [queuedSide, 0]),
    );
    const updateOverallProgress = (queuedSide, percent) => {
      progressBySide.set(
        queuedSide,
        Math.max(progressBySide.get(queuedSide) || 0, percent),
      );
      const completedPercent = [...progressBySide.values()].reduce(
        (sum, current) => sum + current,
        0,
      );
      setFinishTransferProgress((completedPercent / queued.length) * 0.95);
    };
    let nextQueueIndex = 0;
    let uploadFailure = null;
    const uploadNext = async () => {
      while (nextQueueIndex < queued.length && !uploadFailure) {
        const [queuedSide, capture] = queued[nextQueueIndex++];
        elements.dashboardStatus.textContent =
          'Fotos und Dateien werden übertragen …';
        try {
          const prepared = capture.originalFile
            ? await prepareQueuedOriginalCapture(capture)
            : capture;
          await transferPreparedPayload(
            prepared,
            {
              status: (text) => {
                elements.dashboardStatus.textContent = text;
              },
              progress: (percent) => updateOverallProgress(queuedSide, percent),
            },
            'Fotos und Dateien werden übertragen …',
          );
          updateOverallProgress(queuedSide, 100);
          queuedDocumentCaptures.delete(queuedSide);
          disposeQueuedDocumentCapture(capture);
        } catch (error) {
          uploadFailure ??= error;
        }
      }
    };
    const largestOriginal = Math.max(
      0,
      ...queued.map(([, capture]) => capture.originalFile?.size ?? 0),
    );
    const concurrency = resumableUploadSupported
      ? Math.min(largestOriginal > LEGACY_RELAY_MAX_BYTES ? 1 : 2, queued.length)
      : 1;
    await Promise.all(Array.from({ length: concurrency }, () => uploadNext()));
    if (uploadFailure) throw uploadFailure;
    setFinishTransferProgress(95);
    await confirmCompletedSession();
    setFinishTransferProgress(100);
    completeSession();
  } catch (error) {
    if (sessionClosed) return;
    if (
      error instanceof RelayError &&
      !error.retryable &&
      ['unauthorized', 'expired'].includes(error.code)
    ) {
      fail(error.message);
      return;
    }
    if (queuedDocumentCaptures.size) pendingConfirm = false;
    for (const capture of queuedDocumentCaptures.values()) {
      releaseCaptureChunks(capture.prepared ?? capture);
    }
    elements.dashboardStatus.textContent =
      error instanceof Error
        ? error.message
        : 'Die Übertragung konnte nicht abgeschlossen werden.';
  } finally {
    busy = false;
    elements.finishTransferProgress.hidden = true;
    elements.finishTransferProgress.classList.remove('is-active');
    if (!sessionClosed) {
      elements.finishSession.textContent = pendingConfirm
        ? 'Abschluss erneut versuchen'
        : 'Fertig';
      renderDashboard();
    }
  }
}

function repeatCapture() {
  if (busy || retryPayload || pendingConfirm || sessionClosed) return;
  if (acceptedCapture?.fromFile) {
    clearAcceptedCapture();
    selectedDocumentIds.clear();
    selectionLocked = false;
    showDashboard('backward');
    return;
  }
  const repeatedTypedNumber = acceptedCapture?.fromTypedNumber === true;
  clearAcceptedCapture();
  clearCaptureProcessing();
  elements.review.hidden = true;
  if (repeatedTypedNumber) {
    showNumberEntryStage('backward', { inputOnly: true });
    return;
  }
  if (side === 'tax-id') {
    showNumberEntryStage('backward');
    return;
  }
  // A health or bank scan may have been stored as the document page; the
  // next attempt starts on the card again and is decided by shape anew.
  const current = currentWizardDocument();
  if (current?.alternativeSlots?.length && documentAcceptsSlot(current, side)) {
    const cameraSlot = cameraTargetSlot(current);
    if (cameraSlot && cameraSlot !== side) {
      side = cameraSlot;
      applyProfileVisuals();
    }
  }
  elements.cameraStage.hidden = false;
  setCameraViewportMode(true);
  elements.app.setAttribute('aria-busy', 'false');
  animateViewIn(elements.cameraStage, 'backward');
  if (mediaStream) beginAnalysis();
  else resumeOrRequestCamera();
}

function completeSession(returnToDashboard = false) {
  stopCamera();
  disposeDocumentDetector();
  setCameraViewportMode(false);
  clearCaptureProcessing();
  void disposeDocumentRecognizer();
  if (!standalonePreviewActive) clearScannerResumeCapsule();
  clearTimeout(expiryTimer);
  expiryTimer = 0;
  clearRetryPayload();
  clearQueuedDocumentCaptures();
  clearAcceptedCapture();
  clearCompletedCapturePreviews();
  clearIdentityCapture();
  encryptionKey = null;
  payloadTransport = 'encrypted-v1';
  phoneSession = '';
  sessionId = '';
  endpoint = '';
  sessionClosed = true;
  elements.loading.hidden = true;
  elements.identity.hidden = true;
  elements.cameraStage.hidden = true;
  elements.captureProcessing.hidden = true;
  elements.review.hidden = true;
  elements.taxIdStage.hidden = true;
  elements.documentPreview.hidden = true;
  elements.imagePreview.hidden = true;
  elements.fatal.hidden = true;
  elements.app.setAttribute('aria-busy', 'false');
  if (returnToDashboard) {
    void requestNaturalPresentation();
    selectedDocumentIds.clear();
    selectionLocked = false;
    state = 'dashboard-complete';
    elements.complete.hidden = true;
    elements.dashboard.hidden = false;
    elements.dashboardStatus.textContent = '';
    elements.finishSession.textContent = 'Abgeschlossen';
    renderDashboard();
    animateViewIn(elements.dashboard, 'backward');
    elements.dashboardTitle.focus({ preventScroll: true });
    return;
  }
  state = 'complete';
  elements.dashboard.hidden = true;
  elements.complete.hidden = false;
  animateViewIn(elements.complete, 'forward');
  elements.complete.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Simplified identity capture (document set 5)
//
// Only two entry points: "Jetzt scannen" opens the phone's own camera app and
// "Hochladen" picks one or two files (photos or a PDF). Both feed the same
// local renderer. Nothing is uploaded before "Abschließen", because a relay
// slot cannot be replaced once it has been finalized.
// ---------------------------------------------------------------------------

function isIdentityOnlySession() {
  return (
    protocolVersion === '2' &&
    documentSetVersion === IDENTITY_ONLY_DOCUMENT_SET_VERSION
  );
}

function releaseIdentityPage(page) {
  if (!page) return;
  page.bytes?.fill(0);
  page.bytes = null;
  if (page.url) URL.revokeObjectURL(page.url);
  page.url = '';
  page.file = null;
}

function clearIdentityCapture() {
  releaseIdentityPage(identitySides.front);
  releaseIdentityPage(identitySides.back);
  identitySides.front = null;
  identitySides.back = null;
  identitySingleSided = false;
  for (const prepared of identityPrepared.values()) {
    disposePreparedCapture(prepared);
  }
  identityPrepared.clear();
  if (elements.identityFrontImage) {
    elements.identityFrontImage.removeAttribute('src');
  }
  if (elements.identityBackImage) {
    elements.identityBackImage.removeAttribute('src');
  }
}

function identityProgressState() {
  const finalized = identityCaptureStateFromSlots(completedSlots);
  const singleSided = identitySingleSided || finalized.singleSided;
  return {
    singleSided,
    finalized,
    hasFront: Boolean(identitySides.front) || finalized.frontDone,
    hasBack: Boolean(identitySides.back) || finalized.backDone,
  };
}

function nextIdentitySide() {
  return nextIdentityCaptureSide(identityProgressState());
}

function setIdentityProgress(percent) {
  elements.identityProgress.firstElementChild.style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

function renderIdentityPreview(page, zoom, image, placeholder, uploadedText) {
  if (page?.url) {
    image.src = page.url;
    zoom.hidden = false;
    zoom.disabled = busy;
    placeholder.hidden = true;
    return;
  }
  image.removeAttribute('src');
  zoom.hidden = true;
  placeholder.hidden = false;
  placeholder.textContent = uploadedText;
}

// A multi-page PDF (e.g. passport scan) may have filled the back side from
// the same file automatically; the applicant can still declare it one-sided.
function identityBackCameFromFrontFile() {
  return Boolean(
    identitySides.front?.file &&
    identitySides.back?.file === identitySides.front.file,
  );
}

function renderIdentity() {
  const progress = identityProgressState();
  const next = nextIdentityCaptureSide(progress);
  const locked = busy || !sessionClaimed || sessionClosed;
  const uploadStarted = completedSlots.size > 0 || identityPrepared.size > 0;
  const hasLocalPage = Boolean(identitySides.front || identitySides.back);

  if (next === 'front') {
    elements.identityTitle.textContent = 'Ausweis erfassen';
    elements.identityInstruction.textContent =
      'Personalausweis: Vorderseite. Reisepass: Seite mit Foto. Bitte scannen oder hochladen.';
  } else if (next === 'back') {
    elements.identityTitle.textContent = 'Jetzt die Rückseite';
    elements.identityInstruction.textContent =
      'Ausweis umdrehen und die Rückseite scannen oder hochladen.';
  } else {
    elements.identityTitle.textContent = 'Bitte prüfen';
    elements.identityInstruction.textContent =
      'Sind alle Angaben gut lesbar? Dann auf „Abschließen“ tippen.';
  }

  elements.identityPreviews.hidden = !progress.hasFront && !progress.hasBack;
  elements.identityFrontZoom.setAttribute(
    'aria-label',
    'Ausweisbild 1 groß ansehen',
  );
  renderIdentityPreview(
    identitySides.front,
    elements.identityFrontZoom,
    elements.identityFrontImage,
    elements.identityFrontPlaceholder,
    progress.finalized.frontDone ? '' : 'Noch kein Foto',
  );
  elements.identityBackFigure.hidden = progress.singleSided;
  renderIdentityPreview(
    identitySides.back,
    elements.identityBackZoom,
    elements.identityBackImage,
    elements.identityBackPlaceholder,
    progress.finalized.backDone ? '' : 'Noch kein Foto',
  );
  elements.identityZoomHint.hidden = !hasLocalPage;

  elements.identityMethods.hidden = next === null;
  elements.identityScan.disabled = locked;
  elements.identityUpload.disabled = locked;
  elements.identityNoBack.hidden =
    uploadStarted ||
    progress.singleSided ||
    !(next === 'back' || identityBackCameFromFrontFile());
  elements.identityNoBack.disabled = locked;

  elements.identityFinish.hidden = next !== null;
  elements.identityComplete.disabled = locked;
  // Retaking is possible at every step until the upload starts, so a blurry
  // front never has to be "used up" as the back side.
  // Local pages that have not been prepared yet can always be retaken; sides
  // the relay already finalized (e.g. after a reload) remain locked.
  elements.identityRestart.hidden = identityPrepared.size > 0 || !hasLocalPage;
  elements.identityRestart.disabled = locked;
  if (!sessionClaimed && !sessionClosed && !busy) {
    elements.identityStatus.textContent = 'Verbindung wird hergestellt …';
  } else if (
    sessionClaimed &&
    elements.identityStatus.textContent === 'Verbindung wird hergestellt …'
  ) {
    elements.identityStatus.textContent = '';
  }
  if (!busy) {
    elements.identityComplete.textContent = pendingConfirm
      ? 'Abschluss erneut versuchen'
      : identityPrepared.size > 0 || completedSlots.size > 0
        ? 'Erneut versuchen'
        : 'Abschließen';
  }
}

function showIdentity(direction = 'forward') {
  stopCamera();
  clearCaptureProcessing();
  void requestNaturalPresentation();
  elements.loading.hidden = true;
  elements.dashboard.hidden = true;
  elements.cameraStage.hidden = true;
  elements.review.hidden = true;
  elements.taxIdStage.hidden = true;
  elements.documentPreview.hidden = true;
  elements.imagePreview.hidden = true;
  elements.complete.hidden = true;
  elements.identity.hidden = false;
  if (!sessionClosed) elements.identityStatus.textContent = '';
  state = 'identity';
  elements.app.setAttribute('aria-busy', 'false');
  renderIdentity();
  animateViewIn(elements.identity, direction);
  elements.identityTitle.focus({ preventScroll: true });
}

async function renderIdentityPage(
  file,
  { pageNumber = 1, singleSided = false } = {},
) {
  const rendered = await renderPhoneFile(file, {
    slot: singleSided ? 'passport-data' : 'id-front',
    aspectRatio: singleSided ? PASSPORT_ASPECT_RATIO : ID_CARD_ASPECT_RATIO,
    pageNumber,
    outputWidth: IDENTITY_CAPTURE_OUTPUT_WIDTH,
    maxFileBytes: IDENTITY_CAPTURE_MAX_FILE_BYTES,
    maxImagePixels: IDENTITY_CAPTURE_MAX_IMAGE_PIXELS,
    background: IDENTITY_CAPTURE_BACKGROUND,
    trimWhiteMargins: true,
  });
  return {
    file,
    pageNumber,
    pageCount: rendered.pageCount ?? 1,
    bytes: rendered.bytes,
    width: rendered.width,
    height: rendered.height,
    url: URL.createObjectURL(rendered.blob),
  };
}

function setIdentitySide(side, page) {
  releaseIdentityPage(identitySides[side]);
  identitySides[side] = page;
}

// The small previews are the applicant's only legibility check, so each one
// opens the existing full-screen image view.
function openIdentityPreview(side, focusTarget) {
  const page = identitySides[side];
  if (!page?.url || busy || state !== 'identity') return;
  expandedPreviewFocusTarget = focusTarget;
  elements.imagePreviewTitle.textContent = 'Ausweisdokument';
  elements.imagePreviewImage.src = page.url;
  elements.imagePreviewImage.alt = 'Ausweisdokument';
  elements.identity.inert = true;
  elements.identity.setAttribute('aria-hidden', 'true');
  elements.imagePreview.hidden = false;
  elements.imagePreviewClose.focus({ preventScroll: true });
}

function canChangeIdentityCapture() {
  return (
    isIdentityOnlySession() &&
    state === 'identity' &&
    sessionClaimed &&
    !sessionClosed &&
    !busy &&
    !pendingConfirm
  );
}

function chooseIdentityCamera() {
  if (!canChangeIdentityCapture() || !nextIdentitySide()) return;
  elements.identityStatus.textContent = '';
  elements.identityCameraInput.click();
}

async function chooseIdentityUpload() {
  if (!canChangeIdentityCapture() || !nextIdentitySide()) return;
  elements.identityStatus.textContent = '';
  void preloadPhoneFileRenderer().catch(() => {});
  // System document picker without "Kamera" where supported (Chrome on
  // Android); otherwise the classic file input.
  let files;
  try {
    files = await pickPhoneFiles({ multiple: true });
  } catch (error) {
    elements.identityStatus.textContent =
      error instanceof Error ? error.message : 'Bitte erneut versuchen.';
    return;
  }
  if (files === null) {
    elements.identityFileInput.click();
    return;
  }
  if (files.length) await addIdentityFiles({ files, value: '' });
}

async function addIdentityFiles(input) {
  const files = Array.from(input.files || []).slice(0, 2);
  input.value = '';
  if (!files.length || !canChangeIdentityCapture()) return;

  busy = true;
  const stepBefore = nextIdentitySide();
  elements.identityStatus.textContent = '';
  renderIdentity();
  try {
    for (const file of files) {
      const target = nextIdentitySide();
      if (!target) break;
      // For a PDF the page follows the side: page 1 front, page 2 back.
      // renderPhoneFile clamps to the last page of shorter files.
      const page = await renderIdentityPage(file, {
        pageNumber: target === 'back' ? 2 : 1,
        singleSided: identitySingleSided,
      });
      if (sessionClosed) {
        releaseIdentityPage(page);
        return;
      }
      setIdentitySide(target, page);
      // A two-page PDF (e.g. a scanned card) fills the back side as well.
      // Only when the PDF was the single choice; with two files the second
      // one is the back side.
      if (
        files.length === 1 &&
        target === 'front' &&
        page.pageCount >= 2 &&
        nextIdentitySide() === 'back'
      ) {
        const backPage = await renderIdentityPage(file, { pageNumber: 2 });
        if (sessionClosed) {
          releaseIdentityPage(backPage);
          return;
        }
        setIdentitySide('back', backPage);
      }
    }
    elements.identityStatus.textContent = '';
  } catch (error) {
    if (sessionClosed) return;
    elements.identityStatus.textContent =
      error instanceof Error && error.message
        ? error.message
        : 'Die Datei konnte nicht geöffnet werden. Bitte erneut versuchen.';
  } finally {
    busy = false;
    if (!sessionClosed) {
      renderIdentity();
      // Move focus only when the step changed; on an error the status text
      // must be announced and the focus stays on the button just used.
      if (nextIdentitySide() !== stepBefore) {
        elements.identityTitle.focus({ preventScroll: true });
      }
    }
  }
}

async function useIdentityWithoutBack() {
  const front = identitySides.front;
  if (
    !canChangeIdentityCapture() ||
    !(nextIdentitySide() === 'back' || identityBackCameFromFrontFile()) ||
    !front?.file ||
    completedSlots.size > 0 ||
    identityPrepared.size > 0
  ) {
    return;
  }
  busy = true;
  const wasSingleSided = identitySingleSided;
  elements.identityStatus.textContent = '';
  renderIdentity();
  try {
    // A single-page document is transferred in the passport slot, whose
    // relay contract expects the ID-3 aspect ratio.
    const page = await renderIdentityPage(front.file, {
      pageNumber: front.pageNumber,
      singleSided: true,
    });
    if (sessionClosed) {
      releaseIdentityPage(page);
      return;
    }
    setIdentitySide('front', page);
    // A back side auto-filled from page 2 of the same PDF is discarded.
    setIdentitySide('back', null);
    identitySingleSided = true;
    elements.identityStatus.textContent = '';
  } catch (error) {
    if (sessionClosed) return;
    elements.identityStatus.textContent =
      error instanceof Error && error.message
        ? error.message
        : 'Bitte das Dokument erneut erfassen.';
  } finally {
    busy = false;
    if (!sessionClosed) {
      renderIdentity();
      // The link just used is hidden now; announce the new step. On an error
      // the status text is read out and focus stays where it was.
      if (identitySingleSided && !wasSingleSided) {
        elements.identityTitle.focus({ preventScroll: true });
      }
    }
  }
}

function restartIdentityCapture() {
  if (!canChangeIdentityCapture() || identityPrepared.size > 0) {
    return;
  }
  clearIdentityCapture();
  elements.identityStatus.textContent = '';
  renderIdentity();
  elements.identityTitle.focus({ preventScroll: true });
}

async function completeIdentityCapture() {
  if (
    busy ||
    sessionClosed ||
    !sessionClaimed ||
    state !== 'identity' ||
    !isIdentityOnlySession() ||
    nextIdentitySide() !== null
  ) {
    return;
  }
  busy = true;
  elements.identityProgress.hidden = false;
  renderIdentity();
  elements.identityStatus.textContent = 'Fotos werden übertragen …';

  const slots = identityCaptureUploadSlots({
    singleSided: identityProgressState().singleSided,
  });
  const pendingSlots = slots.filter((slot) => !completedSlots.has(slot));
  try {
    for (const [index, slot] of pendingSlots.entries()) {
      let prepared = identityPrepared.get(slot);
      if (!prepared) {
        const page =
          slot === 'id-back' ? identitySides.back : identitySides.front;
        if (!page?.bytes) {
          throw new RelayError(
            'Eine Seite fehlt. Bitte am Laptop einen neuen QR-Code öffnen.',
            false,
            'missing-page',
          );
        }
        // The preparation helper wipes its input; keep the preview bytes for
        // a possible retry before the payload exists.
        prepared = await prepareCapturePayload({
          sessionId,
          phoneSession,
          side: slot,
          protocolVersion,
          jpegBytes: page.bytes.slice(),
          width: page.width,
          height: page.height,
        });
        identityPrepared.set(slot, prepared);
      }
      await transferPreparedPayload(
        prepared,
        {
          status: (text) => {
            elements.identityStatus.textContent = text;
          },
          progress: (percent) =>
            setIdentityProgress(
              ((index + percent / 100) / pendingSlots.length) * 95,
            ),
        },
        'Fotos werden übertragen …',
      );
      completedSlots.add(slot);
      identityPrepared.delete(slot);
      disposePreparedCapture(prepared);
    }
    pendingConfirm = true;
    setIdentityProgress(97);
    await confirmCompletedSession();
    setIdentityProgress(100);
    completeSession();
  } catch (error) {
    if (sessionClosed) return;
    if (error instanceof RelayError && !error.retryable) {
      fail(error.message);
      return;
    }
    elements.identityStatus.textContent =
      error instanceof Error && error.message
        ? error.message
        : 'Die Übertragung wurde unterbrochen. Bitte erneut versuchen.';
  } finally {
    busy = false;
    if (!sessionClosed) {
      elements.identityProgress.hidden = true;
      renderIdentity();
      // Keep the retry button focused so the error is read out next to it.
      elements.identityComplete.focus({ preventScroll: true });
    }
  }
}

async function resolveScannerBootstrap(
  initialBootstrap,
  { bootstrapHash = '', resumeCapsule = null } = {},
) {
  if (initialBootstrap.version !== '3' && initialBootstrap.version !== '4') {
    if (resumeCapsule) clearScannerResumeCapsule();
    return initialBootstrap;
  }

  const staticEndpoint = initialBootstrap.endpoint;
  const staticPairing =
    initialBootstrap.version === '4'
      ? await deriveCompactStaticPairing(initialBootstrap.compactCodeBytes)
      : {
          stationId: initialBootstrap.stationId,
          pairingKey: await importStaticPairingKey(
            initialBootstrap.pairingKeyBytes,
          ),
        };
  const { stationId, pairingKey } = staticPairing;
  let matchingResume =
    resumeCapsule?.stationId === stationId ? resumeCapsule : null;
  if (resumeCapsule && !matchingResume) clearScannerResumeCapsule();
  let discovered;
  let decrypted;
  try {
    discovered = await waitForStaticSession(staticEndpoint, stationId, {
      shouldContinue: () => !sessionClosed,
      ...(matchingResume
        ? {
            resumeSessionId: matchingResume.sessionId,
            phoneSession: matchingResume.phoneSession,
          }
        : {}),
    });
    if (matchingResume && discovered.sessionId !== matchingResume.sessionId) {
      clearScannerResumeCapsule();
      matchingResume = null;
    }
    decrypted = await decryptStaticBootstrap({
      key: pairingKey,
      stationId,
      sessionId: discovered.sessionId,
      bootstrapIvBase64url: discovered.bootstrapIvBase64url,
      bootstrapCiphertextBase64url: discovered.bootstrapCiphertextBase64url,
    });
    const parsed = parseDiscoveredScannerBootstrap(decrypted, {
      sessionId: discovered.sessionId,
      endpoint: staticEndpoint,
    });
    return {
      ...parsed,
      documentSetVersion: reconcileDiscoveredDocumentSetVersion(
        parsed.documentSetVersion,
        discovered.documentSetVersion,
      ),
      resumeContext: {
        stationId,
        phoneSession: matchingResume?.phoneSession || '',
        bootstrapHash,
        expiresAt: discovered.expiresAt,
      },
    };
  } finally {
    if (discovered) {
      discovered.bootstrapIvBase64url = '';
      discovered.bootstrapCiphertextBase64url = '';
      discovered.sessionId = '';
    }
    if (decrypted && typeof decrypted === 'object') {
      for (const field of Object.keys(decrypted)) decrypted[field] = '';
    }
  }
}

function takeScannerBootstrapHash() {
  const bootstrapHash =
    typeof window.__SN_SCANNER_BOOTSTRAP_HASH__ === 'string'
      ? window.__SN_SCANNER_BOOTSTRAP_HASH__
      : window.location.hash;
  try {
    delete window.__SN_SCANNER_BOOTSTRAP_HASH__;
  } catch {
    window.__SN_SCANNER_BOOTSTRAP_HASH__ = '';
  }
  if (window.location.hash) {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  }
  return bootstrapHash;
}

function startStandalonePreview() {
  if (
    !isStandalonePreviewMode(
      window.location,
      window.__SN_SCANNER_BOOTSTRAP_HASH__,
    )
  ) {
    return false;
  }
  standalonePreviewActive = true;
  protocolVersion = '2';
  captureMode = 'documents-v2';
  documentSetVersion = HIRING_DOCUMENT_SET_VERSION;
  sessionClaimed = true;
  sessionClosed = false;
  pendingConfirm = false;
  busy = false;
  wizardIndex = 0;
  side = 'front';
  completedSlots.clear();
  clearQueuedDocumentCaptures();
  deferredDocumentIds.clear();
  alreadyAvailableDocumentIds.clear();
  singleSidedIdentitySlots.clear();
  selectedDocumentIds.clear();
  selectionLocked = false;
  elements.demoModeNote.hidden = false;
  elements.demoReviewNote.hidden = false;
  elements.demoCompleteNote.hidden = false;
  showDashboard();
  return true;
}

async function start() {
  try {
    if (
      isStandalonePreviewMode(
        window.location,
        window.__SN_SCANNER_BOOTSTRAP_HASH__,
      )
    ) {
      if (!window.isSecureContext || !window.crypto?.subtle) {
        throw new Error(
          'Dieser Browser unterstützt die Kameraerfassung nicht.',
        );
      }
      startStandalonePreview();
      return;
    }
    let bootstrapHash = takeScannerBootstrapHash();
    let resumeCapsule = loadScannerResumeCapsule();
    if (!window.isSecureContext || !window.crypto?.subtle) {
      bootstrapHash = '';
      resumeCapsule = null;
      throw new Error(
        'Dieser Browser unterstützt die sichere Kameraerfassung nicht.',
      );
    }
    let parsedBootstrap;
    let bootstrap;
    try {
      parsedBootstrap = parseScannerBootstrap(bootstrapHash);
      if (
        parsedBootstrap.version !== '3' &&
        parsedBootstrap.version !== '4' &&
        resumeCapsule
      ) {
        clearScannerResumeCapsule();
        resumeCapsule = null;
      }
      if (
        parsedBootstrap.version === '2' ||
        parsedBootstrap.version === '3' ||
        parsedBootstrap.version === '4'
      ) {
        // The document index is useful immediately and does not depend on relay
        // data. Keep the secure discovery/claim in the background so a permanent
        // QR never strands the applicant on a loading screen while the laptop is
        // still publishing its current session.
        protocolVersion = '2';
        captureMode = 'documents-v2';
        documentSetVersion =
          parsedBootstrap.version === '3' || parsedBootstrap.version === '4'
            ? 3
            : 2;
        // Only a direct v2 QR already knows its document set. The permanent
        // station QR (v3/compact) serves both the hiring documents and the
        // identity-only set 5, so the neutral loading screen stays until the
        // laptop's current session is known instead of flashing the wrong
        // document list.
        if (parsedBootstrap.version === '2') showDashboard();
      }
      // A permanent station QR waits until the laptop publishes its session.
      // Explain that wait instead of an endless "Verbindung wird hergestellt".
      loadingHintTimer = setTimeout(() => {
        if (!elements.loading.hidden) elements.loadingHint.hidden = false;
      }, LOADING_HINT_DELAY_MS);
      bootstrap = await resolveScannerBootstrap(parsedBootstrap, {
        bootstrapHash,
        resumeCapsule,
      });
    } finally {
      bootstrapHash = '';
      resumeCapsule = null;
      clearTimeout(loadingHintTimer);
      elements.loadingHint.hidden = true;
    }
    sessionId = bootstrap.sessionId;
    endpoint = bootstrap.endpoint;
    protocolVersion = bootstrap.version;
    payloadTransport = bootstrap.payloadTransport ?? 'encrypted-v1';
    captureMode = protocolVersion === '2' ? 'documents-v2' : 'identity-v1';
    documentSetVersion =
      protocolVersion === '2' ? (bootstrap.documentSetVersion ?? 2) : 2;
    if (protocolVersion === '2') {
      if (isIdentityOnlySession()) showIdentity();
      else if (elements.dashboard.hidden) showDashboard();
      else renderDashboard();
    }
    side = 'front';
    const resumeContext = bootstrap.resumeContext ?? null;
    phoneSession = resumeContext?.phoneSession || createPhoneSession();
    if (resumeContext) {
      saveScannerResumeCapsule({
        stationId: resumeContext.stationId,
        sessionId,
        phoneSession,
        bootstrapHash: resumeContext.bootstrapHash,
        expiresAt: resumeContext.expiresAt,
      });
    }
    let cameraAttempt = Promise.resolve(false);
    if (protocolVersion === '1') {
      elements.loading.hidden = true;
      elements.cameraStage.hidden = false;
      state = 'scanning';
      setCameraViewportMode(true);
      void requestNaturalPresentation();
      applyProfileVisuals();
      cameraAttempt = requestCamera();
    }
    if (payloadTransport === PLAIN_CAPTURE_TRANSPORT) {
      bootstrap.keyBytes.fill(0);
      encryptionKey = null;
    } else {
      encryptionKey = await importCaptureKey(bootstrap.keyBytes);
    }
    let uploadCapability = bootstrap.uploadCapability;
    let claimed;
    try {
      claimed = await callScannerRelay(
        endpoint,
        'claim',
        {
          sessionId,
          uploadCapability,
          phoneSession,
        },
        {
          waitImpl: wait,
          shouldContinue: () => !sessionClosed,
          retryDelayMs: RELAY_RECOVERY_DELAY_MS,
        },
      );
    } finally {
      uploadCapability = '';
    }
    if (claimed.status !== 'claimed') {
      throw new RelayError(
        'Die Sitzung konnte nicht gestartet werden.',
        false,
        'invalid-response',
      );
    }
    batchUploadSupported = claimed.supportsBatchUpload === true;
    resumableUploadSupported = claimed.supportsResumableUpload === true;
    if (protocolVersion === '2') {
      const claimedDocumentSetVersion = claimed.documentSetVersion ?? 2;
      if (
        claimed.captureMode !== 'documents-v2' ||
        claimedDocumentSetVersion !== documentSetVersion ||
        !claimedSlotsBelongToSession(claimed.slotsReceived)
      ) {
        throw new RelayError(
          'Der Dienst hat einen unerwarteten Status geliefert.',
          false,
          'invalid-response',
        );
      }
      completedSlots.clear();
      deferredDocumentIds.clear();
      alreadyAvailableDocumentIds.clear();
      singleSidedIdentitySlots.clear();
      for (const slot of claimed.slotsReceived) completedSlots.add(slot);
    }
    scheduleExpiry(claimed.expiresAt);
    if (resumeContext) {
      saveScannerResumeCapsule({
        stationId: resumeContext.stationId,
        sessionId,
        phoneSession,
        bootstrapHash: resumeContext.bootstrapHash,
        expiresAt: claimed.expiresAt,
      });
      resumeContext.bootstrapHash = '';
      resumeContext.phoneSession = '';
    }
    sessionClaimed = true;
    if (protocolVersion === '2') {
      void preloadPhoneFileRenderer().catch(() => {});
    }
    elements.app.setAttribute('aria-busy', 'false');
    if (protocolVersion === '2') {
      if (isIdentityOnlySession()) {
        if (state === 'identity') renderIdentity();
        else showIdentity();
        return;
      }
      resumeSelectedDocumentAfterClaim();
      return;
    }
    await cameraAttempt;
    if (mediaStream) beginAnalysis();
    else if (!cameraRequest) elements.startCamera.hidden = false;
  } catch (error) {
    if (sessionClosed) return;
    fail(
      error instanceof Error
        ? error.message
        : 'Die Sitzung konnte nicht gestartet werden.',
    );
  }
}

let activePressedButton = null;
let pressedButtonTimer = 0;

function enabledButtonFromTarget(target) {
  const button = target?.closest?.('button');
  return button instanceof HTMLButtonElement && !button.disabled
    ? button
    : null;
}

function beginButtonPress(button) {
  window.clearTimeout(pressedButtonTimer);
  pressedButtonTimer = 0;
  if (activePressedButton && activePressedButton !== button) {
    activePressedButton.classList.remove('is-pressing');
  }
  activePressedButton = button;
  button.classList.add('is-pressing');
}

function endButtonPress(linger = true) {
  const button = activePressedButton;
  activePressedButton = null;
  if (!button) return;
  window.clearTimeout(pressedButtonTimer);
  if (!linger) {
    button.classList.remove('is-pressing');
    return;
  }
  pressedButtonTimer = window.setTimeout(() => {
    pressedButtonTimer = 0;
    button.classList.remove('is-pressing');
  }, 110);
}

function handlePageHide(event) {
  endButtonPress(false);
  if (event?.persisted === true) {
    pageCacheSuspended = true;
    if (mediaStream || cameraRequest) {
      stopCamera({ cancelRecognition: state !== 'capturing' });
    }
    disposeDocumentDetector();
    return;
  }
  // A normal reload/navigation gets a fresh module instance. Remove only the
  // in-memory material here; the origin-scoped, TTL-bound resume capsule stays
  // available so the same authenticated phone session can be reclaimed.
  disposeSensitiveState({ clearResume: false });
}

function handlePageShow(event) {
  if (event?.persisted !== true || sessionClosed) return;
  pageCacheSuspended = false;
  if (state === 'scanning') {
    setGuide(false);
    setCameraMessage(
      'Kamera wird geöffnet …',
      'Bitte das Dokument bereithalten.',
    );
    resumeOrRequestCamera();
    return;
  }
  if (
    state === 'capturing' ||
    state === 'capture-rejected' ||
    state === 'review'
  ) {
    void requestPortraitPostCapturePresentation();
    return;
  }
  void requestNaturalPresentation();
}

elements.startCamera.addEventListener('click', () => {
  setCameraViewportMode(true);
  void requestNaturalPresentation();
  void requestCamera();
});
elements.captureDocument.addEventListener('click', () => {
  void capturePhoto({ automatic: false });
});
elements.documentList.addEventListener('click', (event) => {
  const card = event.target.closest('[data-document]');
  if (!(card instanceof HTMLButtonElement) || card.hidden || card.disabled)
    return;
  const current = currentWizardDocument();
  if (!current || card.dataset.document !== current.id) return;
  if (alreadyAvailableDocumentIds.has(current.id)) return;
  // The card only names the document. The camera opens solely via
  // "Foto aufnehmen"; a transferred document can still be viewed.
  if (hasCompletedDocumentPreview(current))
    showCompletedDocumentPreview(current);
});
elements.wizardCamera.addEventListener('click', chooseWizardCamera);
elements.wizardFile.addEventListener('click', chooseWizardFileUpload);
elements.wizardFileDocuments.addEventListener(
  'click',
  () => void chooseWizardDocumentFile(),
);
elements.wizardFileMedia.addEventListener('click', chooseWizardMediaFile);
elements.wizardFileInput.addEventListener(
  'change',
  () => void applyWizardFile(elements.wizardFileInput),
);
elements.wizardMediaInput.addEventListener(
  'change',
  () => void applyWizardFile(elements.wizardMediaInput),
);
elements.wizardCameraInput.addEventListener('change', () =>
  applyWizardCameraPhoto(elements.wizardCameraInput),
);
elements.wizardSelfieInput.addEventListener('change', () =>
  applyWizardCameraPhoto(elements.wizardSelfieInput),
);
elements.wizardTaxType.addEventListener('click', () => {
  if (busy || !sessionClaimed || sessionClosed || pendingConfirm) return;
  const current = currentWizardDocument();
  if (current) startNumberEntry(current.id);
});
elements.wizardAlreadyAvailable.addEventListener(
  'click',
  markResumeAlreadyAvailable,
);
elements.wizardNext.addEventListener('click', advanceWizard);
elements.wizardBack.addEventListener('click', () => {
  if (!busy && !pendingConfirm && !sessionClosed && sessionClaimed) {
    wizardIndex = Math.max(0, wizardIndex - 1);
    selectedDocumentIds.clear();
    selectionLocked = false;
    showDashboard('backward');
  }
});
elements.documentPreviewBack.addEventListener(
  'click',
  closeCompletedDocumentPreview,
);
elements.imagePreviewClose.addEventListener('click', () =>
  closeExpandedDocumentPreview(),
);
elements.reviewPreviewOpen.addEventListener('click', openReviewPreview);
elements.taxIdBack.addEventListener('click', backFromNumberEntryStage);
elements.taxIdType.addEventListener('click', showNumberEntryInput);
elements.taxIdPhoto.addEventListener('click', () => {
  if (!busy && !pendingConfirm && !sessionClosed) {
    elements.taxIdPhotoInput.click();
  }
});
elements.taxIdPhotoInput.addEventListener('change', () => void useTaxIdPhoto());
elements.taxIdForm.addEventListener(
  'submit',
  (event) => void submitTypedNumber(event),
);
elements.taxIdInput.addEventListener('input', () => {
  elements.taxIdInput.removeAttribute('aria-invalid');
  elements.taxIdError.textContent = '';
});
elements.backToDashboard.addEventListener('click', backToDashboard);
elements.finishSession.addEventListener(
  'click',
  () => void finishDocumentSession(),
);
elements.identityScan.addEventListener('click', chooseIdentityCamera);
elements.identityUpload.addEventListener('click', chooseIdentityUpload);
elements.identityCameraInput.addEventListener(
  'change',
  () => void addIdentityFiles(elements.identityCameraInput),
);
elements.identityFileInput.addEventListener(
  'change',
  () => void addIdentityFiles(elements.identityFileInput),
);
elements.identityNoBack.addEventListener(
  'click',
  () => void useIdentityWithoutBack(),
);
elements.identityRestart.addEventListener('click', restartIdentityCapture);
elements.identityComplete.addEventListener(
  'click',
  () => void completeIdentityCapture(),
);
elements.identityFrontZoom.addEventListener('click', (event) =>
  openIdentityPreview('front', event.currentTarget),
);
elements.identityBackZoom.addEventListener('click', (event) =>
  openIdentityPreview('back', event.currentTarget),
);
elements.idGuide.addEventListener('pointerdown', beginDocumentCornerDrag);
elements.idGuide.addEventListener('pointermove', moveDocumentCornerDrag);
elements.idGuide.addEventListener('pointerup', finishDocumentCornerDrag);
elements.idGuide.addEventListener('pointercancel', finishDocumentCornerDrag);
const toggleTorchFromControl = () => {
  void setTorch(!(torchPending ? torchDesired : torchEnabled));
};
const toggleTorchImmediately = () => {
  // Pointer clicks and legacy iOS touch clicks are synthesized after this
  // immediate press. Some iOS versions report that follow-up click with
  // detail=0, so consume the first click in the guard window regardless of
  // how the browser labels it.
  torchSuppressClicksUntil = Date.now() + 1_000;
  toggleTorchFromControl();
};
function handleTorchPointerDown(event) {
  if (event.isPrimary === false || event.button !== 0) return;
  toggleTorchImmediately();
}
function handleTorchTouchStart(event) {
  // iOS versions without Pointer Events otherwise wait for the delayed click.
  if ('PointerEvent' in window) return;
  if (event.touches?.length !== 1) return;
  beginButtonPress(elements.torchToggle);
  toggleTorchImmediately();
}
function handleTorchTouchEnd() {
  if (!('PointerEvent' in window)) endButtonPress(true);
}
function handleTorchTouchCancel() {
  if (!('PointerEvent' in window)) endButtonPress(false);
}
function handleTorchClick() {
  if (Date.now() < torchSuppressClicksUntil) {
    torchSuppressClicksUntil = 0;
    return;
  }
  torchSuppressClicksUntil = 0;
  toggleTorchFromControl();
}
elements.torchToggle.addEventListener('pointerdown', handleTorchPointerDown);
elements.torchToggle.addEventListener('touchstart', handleTorchTouchStart, {
  passive: true,
});
elements.torchToggle.addEventListener('touchend', handleTorchTouchEnd, {
  passive: true,
});
elements.torchToggle.addEventListener('touchcancel', handleTorchTouchCancel, {
  passive: true,
});
elements.torchToggle.addEventListener('click', handleTorchClick);
elements.captureProcessingRetry.addEventListener('click', retryRejectedCapture);
elements.consent.addEventListener('change', updateReviewControls);
elements.useCapture.addEventListener('click', () => void useCapture());
elements.repeatCapture.addEventListener('click', repeatCapture);
const preventCameraMagnification = (event) => {
  if (cameraViewportLocked && !elements.cameraStage.hidden) {
    event.preventDefault();
  }
};
// Legacy iOS Safari does not consistently honour touch-action for pinch
// gestures. Keep its camera view at the scale selected when scanning starts.
document.addEventListener('gesturestart', preventCameraMagnification, {
  passive: false,
});
document.addEventListener('gesturechange', preventCameraMagnification, {
  passive: false,
});
document.addEventListener(
  'pointerdown',
  (event) => {
    if (event.button !== 0 || event.isPrimary === false) return;
    const button = enabledButtonFromTarget(event.target);
    if (button) beginButtonPress(button);
  },
  { passive: true },
);
document.addEventListener('pointerup', () => endButtonPress(true), {
  passive: true,
});
document.addEventListener('pointercancel', () => endButtonPress(false), {
  passive: true,
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!elements.imagePreview.hidden) {
      event.preventDefault();
      closeExpandedDocumentPreview();
      return;
    }
    if (!elements.documentPreview.hidden) {
      event.preventDefault();
      closeCompletedDocumentPreview();
      return;
    }
  }
  if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  const button = enabledButtonFromTarget(event.target);
  if (!button) return;
  beginButtonPress(button);
  if (event.key === 'Enter') {
    event.preventDefault();
    requestAnimationFrame(() => {
      if (!button.isConnected || button.disabled) {
        endButtonPress(false);
        return;
      }
      button.click();
      endButtonPress(true);
    });
  }
});
document.addEventListener('keyup', (event) => {
  if (event.key === ' ') endButtonPress(true);
});
window.addEventListener('blur', () => endButtonPress(false));
window.addEventListener('resize', schedulePhoneOrientationRefresh);
window.addEventListener('orientationchange', schedulePhoneOrientationRefresh);
window.visualViewport?.addEventListener(
  'resize',
  schedulePhoneOrientationRefresh,
);
window.addEventListener('pagehide', handlePageHide);
window.addEventListener('pageshow', handlePageShow);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (mediaStream || cameraRequest) stopCamera();
    disposeDocumentDetector();
    if (state !== 'capturing') void disposeDocumentRecognizer();
    return;
  }
  if (
    !pageCacheSuspended &&
    !sessionClosed &&
    sessionClaimed &&
    state === 'scanning' &&
    !mediaStream
  ) {
    state = 'scanning';
    setGuide(false);
    setCameraMessage(
      'Kamera wird geöffnet …',
      'Bitte das Dokument bereithalten.',
    );
    void requestCamera();
  }
});

void start();
