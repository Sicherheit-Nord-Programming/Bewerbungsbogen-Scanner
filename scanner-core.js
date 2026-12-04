export const ID_CARD_ASPECT_RATIO = 85.6 / 53.98;
export const ID_CARD_PORTRAIT_ASPECT_RATIO = 1 / ID_CARD_ASPECT_RATIO;
export const PASSPORT_ASPECT_RATIO = 125 / 88;
export const ID_CARD_GUIDE_VIEWBOX = Object.freeze({
  x: 0,
  y: 0,
  width: 100,
  height: 63,
});
export const ID_CARD_GUIDE_QUAD = Object.freeze({
  topLeft: Object.freeze({ x: 14, y: 7 }),
  topRight: Object.freeze({ x: 86, y: 11 }),
  bottomRight: Object.freeze({ x: 98, y: 59 }),
  bottomLeft: Object.freeze({ x: 2, y: 55 }),
});
export const HOLD_DURATION_MS = 3_000;
export const INVALID_GRACE_MS = 650;
export const MAX_STABLE_MOVEMENT = 0.035;

export const CAPTURE_MIN_LONG_EDGE = 1_280;
export const CAPTURE_MIN_SHORT_EDGE = 720;

const MAX_ANALYSIS_LONG_EDGE = 960;
const MIN_BRIGHTNESS = 48;
const MAX_BRIGHTNESS = 222;
const MAX_CLIPPED_DARK = 0.16;
const MAX_CLIPPED_LIGHT = 0.16;
const MIN_CONTRAST = 22;
const MIN_LAPLACIAN_SHARPNESS = 9;
const MAX_GLARE_TILE = 0.68;
const MIN_GLOBAL_GLARE_SUPPORT = 0.012;
const MAX_SECURITY_STRIP_GLARE_SUPPORT = 0.12;
const MIN_SECURITY_STRIP_COMPONENT_SHARE = 0.55;
const MIN_SECURITY_STRIP_ASPECT_RATIO = 4;
const MIN_SECURITY_STRIP_MAJOR_EXTENT = 0.35;
const MAX_SECURITY_STRIP_MINOR_EXTENT = 0.14;

const SESSION_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const CAPABILITY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const COMPACT_CODE_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const STATION_PATTERN = /^[a-f0-9]{64}$/;
const APPS_SCRIPT_ENDPOINT_PATTERN = /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
export const PRODUCTION_ID_CAPTURE_RELAY_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbyDgqHC15aidB_SzxGwgU_vei18jCbSN-YGfHpq6GVify7dFzKHC6nfR2wdsZaprbvvig/exec';
export const IDENTITY_ONLY_DOCUMENT_SET_VERSION = 5;
// Set 6 = hiring set 4 plus the optional 'police-certificate' slot
// (Führungszeugnis). It builds on set 4, never on the identity-only set 5, and
// only updated laptops request it; sets 2–5 stay unchanged.
export const POLICE_CERTIFICATE_DOCUMENT_SET_VERSION = 6;
// Set 7 replaces the separate identity-card/passport steps in the hiring
// scanner with one repeatable "Ausweis" step and adds the remaining hiring
// documents. Set 8 adds the pass photo and resume without changing already-open
// set-7 sessions. Set 9 makes the registration certificate repeatable. Set 10
// adds compatible health/bank document slots and repeatable qualification
// certificates. The current UI scans health and bank details directly without
// a source chooser. Set 5 stays the narrow application identity flow.
export const PREVIOUS_HIRING_DOCUMENT_SET_VERSION = 7;
export const PASS_PHOTO_HIRING_DOCUMENT_SET_VERSION = 8;
export const REPEATABLE_REGISTRATION_HIRING_DOCUMENT_SET_VERSION = 9;
export const HIRING_DOCUMENT_SET_VERSION = 10;
// The desktop advertises its scanner generation in the QR URL. Installed
// desktops with older QR codes only understand JPEG/PDF containers (schemas
// 2/3); generation 47 and newer also understands original files (schema 4).
export function scannerSupportsOriginalFileTransfer(search) {
  const generation = new URLSearchParams(search).get('scanner');
  if (!/^[1-9]\d*$/u.test(generation ?? '')) return false;
  const version = Number(generation);
  return Number.isSafeInteger(version) && version >= 47;
}
export const IDENTITY_DOCUMENT_SLOT_PREFIX = 'identity-document-';
const IDENTITY_DOCUMENT_SLOT_PATTERN = /^identity-document-([0-9]{6})$/u;
export const REGISTRATION_CERTIFICATE_SLOT_PREFIX = 'registration-certificate-';
const REGISTRATION_CERTIFICATE_SLOT_PATTERN =
  /^registration-certificate-([0-9]{6})$/u;
export const QUALIFICATION_CERTIFICATE_SLOT_PREFIX =
  'qualification-certificate-';
const QUALIFICATION_CERTIFICATE_SLOT_PATTERN =
  /^qualification-certificate-([0-9]{6})$/u;
// Set-10 alternatives: one full-page document (photo or complete PDF) in its
// own unpaired slot instead of the card.
export const HEALTH_INSURANCE_DOCUMENT_SLOT = 'health-insurance-document';
export const BANK_PROOF_SLOT = 'bank-proof';
// Set 5 (Ausweis vor dem Bewerbungsbogen-Mailversand) uses the phone's own
// camera app or a picked file. The result is contain-fitted onto an exact
// ID-1/ID-3 canvas, so the long edge carries the card detail even when the
// photo shows some background around the document. 1800 px remains well above
// the relay minimum while substantially reducing work on older phones.
export const IDENTITY_CAPTURE_OUTPUT_WIDTH = 1_800;
export const IDENTITY_CAPTURE_MAX_FILE_BYTES = 30 * 1024 * 1024;
// Current 48/50 MP camera modes must still be accepted (the output is only
// 1800 px wide); larger sources are refused before they exhaust memory.
export const IDENTITY_CAPTURE_MAX_IMAGE_PIXELS = 64_000_000;
// Neutral padding around a contain-fitted photo. Pure white counts as clipped
// highlight in the desktop quality check (luma >= 250) and was reported there
// as "Spiegelung"; this light grey (luma about 222) is not.
export const IDENTITY_CAPTURE_BACKGROUND = '#dcdfe2';
// Whole-card check for ID-1 card captures (ID card, health card, bank card,
// driving licence and the repeatable Ausweis pages). The uploaded crop is the
// on-screen guide plus a small ring, so a card aligned with the corner marks
// stays complete; the analysed region reaches further out so that a real card
// edge just outside the uploaded crop is seen and rejects the photo.
export const CARD_CAPTURE_OUTPUT_MARGIN = 0.06;
export const CARD_COMPLETENESS_ANALYSIS_MARGIN = 0.2;
export const CARD_INCOMPLETE_MESSAGE =
  'Die Karte ist nicht vollständig zu sehen. Bitte die ganze Karte mit allen vier Ecken und etwas Abstand zum Rand in den Rahmen bringen – am besten flach auf einem ruhigen, kontrastreichen Untergrund.';
// Reisepass-Datenseiten und Zusatzdokumente liegen ebenfalls auf
// Ausweisseiten, sind aber keine Karte. Der Weg über „Datei hochladen“
// bleibt deshalb ausdrücklich offen.
export const IDENTITY_UPLOAD_ALTERNATIVE_HINT =
  'Bei einem Reisepass oder einem anderen Dokument können Sie stattdessen „Datei hochladen“ wählen.';
export const CARD_TOO_SMALL_MESSAGE =
  'Die Karte ist zu weit entfernt. Bitte näher heran, bis die Karte den Rahmen fast ausfüllt.';
export const CARD_INCOMPLETE_LIVE_HINT =
  'Karte nicht ganz im Rahmen – alle vier Ecken müssen zu sehen sein.';
const CARD_ANALYSIS_LONG_EDGE = 480;
const CARD_BORDER_GAP = 0.012;
const CARD_SUBSEGMENTS = 10;
const CARD_MIN_SUPPORTING_SUBSEGMENTS = 6;
const CARD_EDGE_MIN_STEP = 12;
const CARD_EDGE_MIN_COVERAGE = 0.6;
const CARD_EDGE_MIN_POLARITY = 0.85;
const CARD_EDGE_MIN_MEAN_STEP = 8;
const CARD_LINE_RESIDUAL = 0.02;
const CARD_INWARD_SEARCH = 0.35;
const CARD_ASPECT_TOLERANCE = 0.15;
// On a polarity tie the inner quadrilateral may miss the ID-1 aspect by at
// most this much. A colour band flush with one card edge that merges with a
// holder shortens it by far more; phone tilt in the guide (up to about 30°)
// stays below it.
const CARD_TIE_MAX_ASPECT_ERROR = 0.12;
const CARD_MIN_GUIDE_SHARE = 0.6;
// Background-edge handling of the whole-card check (in analysis pixels).
const CARD_MAX_INNER_BORDERS = 6;
const CARD_MAX_BACKGROUND_CHECKS = 32;
const CARD_STRIP_SAMPLES = 16;
const CARD_STRIP_CLEARANCE = 3;
// Bands beside a border: 2-4 px, clear of the border blur and of the text
// printed a few millimetres inside the card.
const CARD_BAND_NEAR = 2;
const CARD_BAND_FAR = 4;
const CARD_CORNER_START = 4;
const CARD_CORNER_MIN_REACH = 6;
const CARD_CORNER_CONTINUATION_SHARE = 0.35;
const CARD_UNIFORM_STRIP_DEVIATION = 12;
const CARD_UNIFORM_STRIP_SPREAD = 20;
const CARD_RESCUE_MIN_SUPPORT = 8;
const CARD_RESCUE_MAX_RESIDUAL = 2;
const WHOLE_CARD_SLOTS = new Set([
  'front',
  'back',
  'id-front',
  'id-back',
  'health-front',
  'health-back',
  'bank-card',
  'driving-license-front',
  'driving-license-back',
]);

/**
 * Which side the next scanned or uploaded page fills in the simplified
 * set-5 flow, or null when nothing is missing anymore.
 */
export function nextIdentityCaptureSide({
  hasFront = false,
  hasBack = false,
  singleSided = false,
} = {}) {
  if (!hasFront) return 'front';
  if (!singleSided && !hasBack) return 'back';
  return null;
}

/**
 * Desktop releases up to 1.0.371 encrypt documentSetVersion 4 into the QR
 * bootstrap of an identity-only (set 5) session, while the relay correctly
 * reports set 5 for the session the laptop actually created. Set 5 is strictly
 * narrower than set 4 (exactly one identity document, no other slots), so the
 * phone follows the relay only from 4 up to 5 – never in any other direction.
 */
export function reconcileDiscoveredDocumentSetVersion(
  bootstrapVersion,
  relayVersion,
) {
  return bootstrapVersion === 4 &&
    relayVersion === IDENTITY_ONLY_DOCUMENT_SET_VERSION
    ? IDENTITY_ONLY_DOCUMENT_SET_VERSION
    : bootstrapVersion;
}

/** Relay slots that the simplified set-5 flow uploads, in upload order. */
export function identityCaptureUploadSlots({ singleSided = false } = {}) {
  return singleSided ? ['passport-data'] : ['id-front', 'id-back'];
}

/**
 * Derives the local set-5 state from slots that the relay already finalized
 * (e.g. after the page was reloaded during an upload).
 */
export function identityCaptureStateFromSlots(slots = []) {
  const received = new Set(slots);
  if (received.has('passport-data')) {
    return { singleSided: true, frontDone: true, backDone: true };
  }
  return {
    singleSided: false,
    frontDone: received.has('id-front'),
    backDone: received.has('id-back'),
  };
}

export const SCANNER_DOCUMENTS = Object.freeze([
  Object.freeze({
    id: 'identity-card',
    title: 'Personalausweis',
    description: 'Vorder- und Rückseite',
    slots: Object.freeze(['id-front', 'id-back']),
  }),
  Object.freeze({
    id: 'passport',
    title: 'Reisepass',
    description: 'Datenseite',
    slots: Object.freeze(['passport-data']),
  }),
  Object.freeze({
    id: 'health-card',
    title: 'Krankenkassenkarte',
    description: 'Vorder- und Rückseite',
    slots: Object.freeze(['health-front', 'health-back']),
  }),
  Object.freeze({
    id: 'tax-id',
    title: 'Steueridentifikationsnummer',
    description: 'Eingeben oder fotografieren',
    slots: Object.freeze(['tax-id']),
    documentSetVersion: 3,
  }),
  Object.freeze({
    id: 'police-certificate',
    title: 'Führungszeugnis',
    description: 'Dokument oder Foto',
    slots: Object.freeze(['police-certificate']),
    documentSetVersion: POLICE_CERTIFICATE_DOCUMENT_SET_VERSION,
  }),
  Object.freeze({
    id: 'resume',
    title: 'Lebenslauf',
    description: 'PDF oder Foto · kann nachgereicht werden',
    slots: Object.freeze(['resume']),
    documentSetVersion: 4,
  }),
]);

export const PREVIOUS_HIRING_SCANNER_DOCUMENTS = Object.freeze([
  Object.freeze({
    id: 'identity-document',
    title: 'Ausweis',
    description: 'Vorder- und Rückseite · mehrere Dokumente möglich',
    slots: Object.freeze([]),
    repeatable: true,
  }),
  Object.freeze({
    id: 'health-card',
    title: 'Krankenkassenkarte',
    description: 'Vorder- und Rückseite',
    slots: Object.freeze(['health-front', 'health-back']),
  }),
  Object.freeze({
    id: 'bank-card',
    title: 'Bankkarte',
    description: 'Vorderseite',
    slots: Object.freeze(['bank-card']),
  }),
  Object.freeze({
    id: 'registration-certificate',
    title: 'Meldebescheinigung',
    description: 'PDF oder Foto',
    slots: Object.freeze(['registration-certificate']),
  }),
  Object.freeze({
    id: 'social-security-number',
    title: 'Sozialversicherungsnummer',
    description: 'Eingeben, Dokument oder Foto',
    slots: Object.freeze(['social-security-number']),
  }),
  Object.freeze({
    id: 'tax-number',
    title: 'Steuernummer',
    description: 'Eingeben, Dokument oder Foto',
    slots: Object.freeze(['tax-number']),
  }),
  Object.freeze({
    id: 'driving-license',
    title: 'Führerschein',
    description: 'Vorder- und Rückseite',
    slots: Object.freeze(['driving-license-front', 'driving-license-back']),
  }),
  Object.freeze({
    id: 'police-certificate',
    title: 'Führungszeugnis',
    description: 'Dokument oder Foto',
    slots: Object.freeze(['police-certificate']),
  }),
]);

export const PASS_PHOTO_HIRING_SCANNER_DOCUMENTS = Object.freeze([
  PREVIOUS_HIRING_SCANNER_DOCUMENTS[0],
  Object.freeze({
    id: 'passport-photo',
    title: 'Passbild',
    description: 'Foto aufnehmen oder hochladen',
    slots: Object.freeze(['passport-photo']),
  }),
  ...PREVIOUS_HIRING_SCANNER_DOCUMENTS.slice(1),
  Object.freeze({
    id: 'resume',
    title: 'Lebenslauf',
    description: 'PDF oder Foto',
    slots: Object.freeze(['resume']),
  }),
]);

export const REPEATABLE_REGISTRATION_HIRING_SCANNER_DOCUMENTS = Object.freeze(
  PASS_PHOTO_HIRING_SCANNER_DOCUMENTS.map((documentDefinition) =>
    documentDefinition.id === 'registration-certificate'
      ? Object.freeze({
          ...documentDefinition,
          description: 'Mehrere möglich',
          slots: Object.freeze([]),
          repeatable: true,
        })
      : documentDefinition,
  ),
);

const QUALIFICATION_SCANNER_DOCUMENT = Object.freeze({
  id: 'qualification',
  title: 'Qualifikationsnachweis',
  description: 'Sachkunde, GSSK, FKSS',
  slots: Object.freeze([]),
  repeatable: true,
});

// Set 10 renames the health and bank steps and keeps the former full-page
// alternative slots for sessions that already used them. The current mobile
// UI scans directly into the unchanged card slots without a chooser. The
// qualification certificates follow the Führungszeugnis.
export const HIRING_SCANNER_DOCUMENTS = Object.freeze(
  REPEATABLE_REGISTRATION_HIRING_SCANNER_DOCUMENTS.flatMap(
    (documentDefinition) => {
      if (documentDefinition.id === 'health-card') {
        return [
          Object.freeze({
            ...documentDefinition,
            title: 'Krankenversicherung',
            description: 'Vorder- und Rückseite',
            alternativeSlots: Object.freeze([HEALTH_INSURANCE_DOCUMENT_SLOT]),
          }),
        ];
      }
      if (documentDefinition.id === 'bank-card') {
        return [
          Object.freeze({
            ...documentDefinition,
            title: 'Bankverbindung',
            description: 'Name und IBAN',
            alternativeSlots: Object.freeze([BANK_PROOF_SLOT]),
          }),
        ];
      }
      if (documentDefinition.id === 'police-certificate') {
        return [documentDefinition, QUALIFICATION_SCANNER_DOCUMENT];
      }
      return [documentDefinition];
    },
  ),
);

function alternativeSlotsComplete(documentDefinition, completed) {
  const alternatives = documentDefinition?.alternativeSlots || [];
  return (
    alternatives.length > 0 && alternatives.every((slot) => completed.has(slot))
  );
}

export function identityDocumentSlotNumber(slot) {
  if (typeof slot !== 'string') return null;
  const match = IDENTITY_DOCUMENT_SLOT_PATTERN.exec(slot);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

export function isIdentityDocumentSlot(slot) {
  return identityDocumentSlotNumber(slot) !== null;
}

/**
 * Identity page contract shared with the desktop (sets 7-10): every identity
 * document starts at an odd number. Its front or data page is 2k-1 and its
 * back, if any, 2k. A single-sided document (passport data page) occupies only
 * 2k-1; the next document then starts at 2k+1. Returns the document number k
 * (1 = the first Ausweis) and whether the page is a back side.
 */
export function identityDocumentPage(slot) {
  const number = identityDocumentSlotNumber(slot);
  if (number === null) return null;
  return { document: Math.ceil(number / 2), back: number % 2 === 0 };
}

/**
 * True when the last identity document so far has only its front or data
 * page (odd number): the next page is its back unless the applicant starts a
 * further document.
 */
export function identityDocumentAwaitsBack(completedSlots) {
  const numbers = Array.from(completedSlots || [])
    .map(identityDocumentSlotNumber)
    .filter((number) => number !== null);
  return numbers.length > 0 && Math.max(...numbers) % 2 === 1;
}

function nextIdentityDocumentNumber(usedNumbers, newDocument) {
  if (usedNumbers.length === 0) return 1;
  const last = Math.max(...usedNumbers);
  if (last % 2 === 0) return last + 1;
  return newDocument ? last + 2 : last + 1;
}

/**
 * Card slots captured through the live ID-1 guide. Their photo is refused
 * until the whole card with all four corners lies inside the uploaded crop.
 * Full-page documents and the passport data page are not cards.
 */
export function isWholeCardSlot(slot) {
  return WHOLE_CARD_SLOTS.has(slot) || isIdentityDocumentSlot(slot);
}

export function registrationCertificateSlotNumber(slot) {
  if (typeof slot !== 'string') return null;
  const match = REGISTRATION_CERTIFICATE_SLOT_PATTERN.exec(slot);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

export function isRegistrationCertificateSlot(slot) {
  return registrationCertificateSlotNumber(slot) !== null;
}

export function qualificationCertificateSlotNumber(slot) {
  if (typeof slot !== 'string') return null;
  const match = QUALIFICATION_CERTIFICATE_SLOT_PATTERN.exec(slot);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

export function isQualificationCertificateSlot(slot) {
  return qualificationCertificateSlotNumber(slot) !== null;
}

export function createIdentityDocumentSlot(number) {
  if (!Number.isSafeInteger(number) || number < 1 || number > 999_999) {
    throw new TypeError('Die Nummer des Ausweisdokuments ist ungültig.');
  }
  return `${IDENTITY_DOCUMENT_SLOT_PREFIX}${String(number).padStart(6, '0')}`;
}

export function createRegistrationCertificateSlot(number) {
  if (!Number.isSafeInteger(number) || number < 1 || number > 999_999) {
    throw new TypeError('Die Nummer der Meldebescheinigung ist ungültig.');
  }
  return `${REGISTRATION_CERTIFICATE_SLOT_PREFIX}${String(number).padStart(6, '0')}`;
}

export function createQualificationCertificateSlot(number) {
  if (!Number.isSafeInteger(number) || number < 1 || number > 999_999) {
    throw new TypeError(
      'Die Nummer des Qualifikationsnachweises ist ungültig.',
    );
  }
  return `${QUALIFICATION_CERTIFICATE_SLOT_PREFIX}${String(number).padStart(6, '0')}`;
}

function repeatableDocumentSlotNumber(documentDefinition, slot) {
  if (documentDefinition?.id === 'identity-document') {
    return identityDocumentSlotNumber(slot);
  }
  if (documentDefinition?.id === 'registration-certificate') {
    return registrationCertificateSlotNumber(slot);
  }
  if (documentDefinition?.id === 'qualification') {
    return qualificationCertificateSlotNumber(slot);
  }
  return null;
}

function createRepeatableDocumentSlot(documentDefinition, number) {
  if (documentDefinition?.id === 'identity-document') {
    return createIdentityDocumentSlot(number);
  }
  if (documentDefinition?.id === 'registration-certificate') {
    return createRegistrationCertificateSlot(number);
  }
  if (documentDefinition?.id === 'qualification') {
    return createQualificationCertificateSlot(number);
  }
  return null;
}

/**
 * Whether `slot` belongs to `documentDefinition`: a card slot, a set-10
 * alternative slot or a numbered slot of a repeatable document.
 */
export function documentAcceptsSlot(documentDefinition, slot) {
  if (!documentDefinition || typeof slot !== 'string') return false;
  if (documentDefinition.repeatable) {
    return repeatableDocumentSlotNumber(documentDefinition, slot) !== null;
  }
  return (
    documentDefinition.slots.includes(slot) ||
    Boolean(documentDefinition.alternativeSlots?.includes(slot))
  );
}

export function documentSlotsForDefinition(
  documentDefinition,
  completedSlots = [],
) {
  if (!documentDefinition?.repeatable) {
    const completed = new Set(completedSlots);
    if (alternativeSlotsComplete(documentDefinition, completed)) {
      // The document proves the entry; card sides appear only as a pair.
      const cardSlots = Array.from(documentDefinition.slots);
      return [
        ...(cardSlots.every((slot) => completed.has(slot)) ? cardSlots : []),
        ...documentDefinition.alternativeSlots,
      ];
    }
    return Array.from(documentDefinition?.slots || []);
  }
  return Array.from(completedSlots)
    .filter(
      (slot) => repeatableDocumentSlotNumber(documentDefinition, slot) !== null,
    )
    .sort(
      (left, right) =>
        repeatableDocumentSlotNumber(documentDefinition, left) -
        repeatableDocumentSlotNumber(documentDefinition, right),
    );
}

/**
 * Hiring sets are additive: an entry's documentSetVersion names the first set
 * that offers it (2, 3, 4, then 6 for the Führungszeugnis). The identity-only
 * set 5 is not part of that chain and is listed explicitly.
 */
export function scannerDocumentsForVersion(documentSetVersion = 2) {
  if (documentSetVersion === HIRING_DOCUMENT_SET_VERSION) {
    return HIRING_SCANNER_DOCUMENTS;
  }
  if (
    documentSetVersion === REPEATABLE_REGISTRATION_HIRING_DOCUMENT_SET_VERSION
  ) {
    return REPEATABLE_REGISTRATION_HIRING_SCANNER_DOCUMENTS;
  }
  if (documentSetVersion === PASS_PHOTO_HIRING_DOCUMENT_SET_VERSION) {
    return PASS_PHOTO_HIRING_SCANNER_DOCUMENTS;
  }
  if (documentSetVersion === PREVIOUS_HIRING_DOCUMENT_SET_VERSION) {
    return PREVIOUS_HIRING_SCANNER_DOCUMENTS;
  }
  if (documentSetVersion === IDENTITY_ONLY_DOCUMENT_SET_VERSION) {
    return SCANNER_DOCUMENTS.filter(
      ({ id }) => id === 'identity-card' || id === 'passport',
    );
  }
  return SCANNER_DOCUMENTS.filter(
    (documentDefinition) =>
      (documentDefinition.documentSetVersion || 2) <= documentSetVersion,
  );
}

/**
 * Set 5 represents one identity document, not a bundle. As soon as one kind
 * has been started, the alternative is removed from the mobile workflow.
 */
export function scannerDocumentsForSession(
  documentSetVersion,
  completedSlots = [],
) {
  const documents = scannerDocumentsForVersion(documentSetVersion);
  if (documentSetVersion !== IDENTITY_ONLY_DOCUMENT_SET_VERSION) {
    return documents;
  }
  const completed = new Set(completedSlots);
  if (completed.has('id-front') || completed.has('id-back')) {
    return documents.filter(({ id }) => id === 'identity-card');
  }
  if (completed.has('passport-data')) {
    return documents.filter(({ id }) => id === 'passport');
  }
  return documents;
}

export function normalizeTaxId(value) {
  const raw = String(value ?? '');
  if (/[^0-9\s\u00a0\u2009\u202f-]/u.test(raw)) return null;
  return raw.replace(/[\s\u00a0\u2009\u202f-]/gu, '');
}

export function normalizeSocialSecurityNumber(value) {
  const raw = String(value ?? '')
    .trim()
    .toUpperCase();
  if (/[^0-9A-Z\s\u00a0\u2009\u202f-]/u.test(raw)) return null;
  return raw.replace(/[\s\u00a0\u2009\u202f-]/gu, '');
}

export function isPlausibleSocialSecurityNumber(value) {
  const normalized = normalizeSocialSecurityNumber(value);
  return Boolean(normalized && /^[0-9]{8}[A-Z][0-9]{3}$/u.test(normalized));
}

export function normalizeTaxNumber(value) {
  const raw = String(value ?? '').trim();
  if (/[^0-9\s\u00a0\u2009\u202f/-]/u.test(raw)) return null;
  const normalized = raw
    .replace(/[\s\u00a0\u2009\u202f]/gu, '')
    .replace(/-+/gu, '/');
  if (!normalized || /^\/|\/$|\/\//u.test(normalized)) return null;
  return normalized;
}

export function isPlausibleTaxNumber(value) {
  const normalized = normalizeTaxNumber(value);
  if (!normalized) return false;
  const digits = normalized.replace(/\//gu, '');
  return /^[0-9]+$/u.test(digits) && [10, 11, 13].includes(digits.length);
}

export function isPlausibleTaxId(value) {
  const normalized = normalizeTaxId(value);
  if (!normalized || !/^[1-9][0-9]{10}$/.test(normalized)) return false;

  const firstTen = normalized.slice(0, 10);
  const counts = Array.from({ length: 10 }, () => 0);
  for (const digit of firstTen) counts[Number(digit)] += 1;
  const repeated = counts
    .map((count, digit) => ({ count, digit }))
    .filter(({ count }) => count === 2 || count === 3);
  if (repeated.length !== 1) return false;
  if (
    counts.some(
      (count, digit) =>
        digit !== repeated[0].digit && count !== 0 && count !== 1,
    )
  ) {
    return false;
  }
  const absentDigits = counts.filter((count) => count === 0).length;
  if (
    (repeated[0].count === 2 && absentDigits !== 1) ||
    (repeated[0].count === 3 && absentDigits !== 2)
  ) {
    return false;
  }
  if (
    repeated[0].count === 3 &&
    firstTen.includes(String(repeated[0].digit).repeat(2))
  ) {
    return false;
  }

  let product = 10;
  for (const digit of firstTen) {
    let sum = (Number(digit) + product) % 10;
    if (sum === 0) sum = 10;
    product = (2 * sum) % 11;
  }
  let checkDigit = 11 - product;
  if (checkDigit === 10) checkDigit = 0;
  return checkDigit === Number(normalized[10]);
}

export function documentScanStatus(documentDefinition, completedSlots) {
  if (documentDefinition.repeatable) {
    return documentSlotsForDefinition(documentDefinition, completedSlots)
      .length > 0
      ? 'complete'
      : 'open';
  }
  const completed = new Set(completedSlots);
  if (alternativeSlotsComplete(documentDefinition, completed))
    return 'complete';
  const completedCount = documentDefinition.slots.filter((slot) =>
    completed.has(slot),
  ).length;
  if (completedCount === 0) return 'open';
  if (completedCount === documentDefinition.slots.length) return 'complete';
  return 'in-progress';
}

/**
 * Next slot to capture for a document, or null when it is complete. With
 * `alternative`, a set-10 entry with alternativeSlots is completed by its
 * document instead of the card; entries without alternatives ignore it.
 * With `newDocument`, the Ausweis step starts a further identity document
 * after a single-sided one instead of adding its back (identityDocumentPage).
 */
export function nextDocumentSlot(
  documentDefinition,
  completedSlots,
  { alternative = false, newDocument = false } = {},
) {
  if (documentDefinition.repeatable) {
    const usedNumbers = documentSlotsForDefinition(
      documentDefinition,
      completedSlots,
    ).map((slot) => repeatableDocumentSlotNumber(documentDefinition, slot));
    return createRepeatableDocumentSlot(
      documentDefinition,
      documentDefinition.id === 'identity-document'
        ? nextIdentityDocumentNumber(usedNumbers, newDocument)
        : usedNumbers.length === 0
          ? 1
          : Math.max(...usedNumbers) + 1,
    );
  }
  const completed = new Set(completedSlots);
  if (alternativeSlotsComplete(documentDefinition, completed)) return null;
  const slots =
    alternative && documentDefinition.alternativeSlots?.length
      ? documentDefinition.alternativeSlots
      : documentDefinition.slots;
  return slots.find((slot) => !completed.has(slot)) || null;
}

// Set 10 offers no card/document chooser for the health insurance and the
// bank details: the scanner tells them apart by shape, in either
// orientation. ID-1 is 1.586; the measured outline is not perspective
// corrected, so a card held at an angle reads up to about 1.8. A4/A5 and
// passport pages (1.41–1.42) stay below the band, receipts and phone
// screenshots (2 and more) above it. In doubt the capture is a document,
// because a card on a document page stays readable while a page squeezed
// onto a card would not.
const CARD_SHAPE_MIN_LONG_TO_SHORT = 1.48;
const CARD_SHAPE_MAX_LONG_TO_SHORT = 1.9;
// Clearly not a card: a passport data page (ID-3, 1.42), a sheet or a
// receipt. Only such a page starts a further Ausweis document on its own.
const SINGLE_SIDED_MAX_LONG_TO_SHORT = 1.45;
const SINGLE_SIDED_MIN_LONG_TO_SHORT = 1.95;

function longToShort(width, height) {
  if (!(width > 0) || !(height > 0)) return null;
  return Math.max(width, height) / Math.min(width, height);
}

export function isCardShapedCapture(width, height) {
  const ratio = longToShort(width, height);
  return (
    ratio !== null &&
    ratio >= CARD_SHAPE_MIN_LONG_TO_SHORT &&
    ratio <= CARD_SHAPE_MAX_LONG_TO_SHORT
  );
}

/**
 * Ausweis step without the former "Rückseite | Weiteres Dokument" choice: a
 * page that is clearly no card (passport data page, sheet) has no back, so
 * the next page starts a further document. Unclear shapes keep the usual
 * front-then-back order.
 */
export function isSingleSidedIdentityCapture(width, height) {
  const ratio = longToShort(width, height);
  return (
    ratio !== null &&
    (ratio <= SINGLE_SIDED_MAX_LONG_TO_SHORT ||
      ratio >= SINGLE_SIDED_MIN_LONG_TO_SHORT)
  );
}

/**
 * The slot a camera scan is stored in. Only entries with alternative slots
 * (set 10 health insurance and bank details) are decided here: a card-shaped
 * scan fills the next card slot, anything else the full-page document slot.
 * Once a card side is stored, the next scan always completes that card, so a
 * back held at an angle can never replace the confirmed front. All other
 * entries keep the camera slot.
 */
export function automaticCaptureSlot(
  documentDefinition,
  completedSlots,
  slot,
  { width, height } = {},
) {
  if (
    !documentDefinition?.alternativeSlots?.length ||
    !documentAcceptsSlot(documentDefinition, slot)
  ) {
    return slot;
  }
  const cardStarted =
    documentScanStatus(documentDefinition, completedSlots) === 'in-progress';
  const target =
    cardStarted || isCardShapedCapture(width, height)
      ? nextDocumentSlot(documentDefinition, completedSlots)
      : nextDocumentSlot(documentDefinition, completedSlots, {
          alternative: true,
        });
  return target || slot;
}

/**
 * The slot a picked file is stored in. A file (PDF, photo, screenshot) is a
 * document unless it completes a card whose front was already scanned.
 */
export function fileUploadSlot(
  documentDefinition,
  completedSlots,
  slotOptions = {},
) {
  if (!documentDefinition) return null;
  if (
    !documentDefinition.alternativeSlots?.length ||
    documentScanStatus(documentDefinition, completedSlots) === 'in-progress'
  ) {
    return nextDocumentSlot(documentDefinition, completedSlots, slotOptions);
  }
  return nextDocumentSlot(documentDefinition, completedSlots, {
    alternative: true,
  });
}

// Page shapes the laptop accepts per slot (inspectRelayJpeg in
// electron/phone-id-capture-relay.ts): ID-1 ±4 %, ID-3 and A4 portrait ±6 %,
// the online banking proof between 0.38 and 1.05, at least 1200 × 700 px.
// A camera scan keeps the measured shape of the paper (a receipt, a letter, a
// card) and is therefore placed unscaled on a page of exactly this shape,
// like a picked file. Older laptops in the field need no update for this.
const RELAY_ID1_ASPECT_RATIO = 85.6 / 53.98;
const RELAY_ID3_ASPECT_RATIO = 125 / 88;
const RELAY_A4_PORTRAIT_ASPECT_RATIO = 210 / 297;
const RELAY_PASSPORT_PHOTO_ASPECT_RATIO = 35 / 45;
const RELAY_BANK_PROOF_ASPECT_RANGE = Object.freeze([0.4, 1]);
const RELAY_PAGE_MIN_WIDTH = 1_200;
const RELAY_PAGE_MIN_HEIGHT = 700;
// White on full pages (the laptop runs no photo check there, as for picked
// files); the neutral grey on card pages keeps the laptop's card check from
// reporting the padding as "Spiegelung".
export const DOCUMENT_PAGE_BACKGROUND = '#ffffff';

function relayFullPageSlot(slot) {
  return (
    slot === 'tax-id' ||
    slot === 'resume' ||
    slot === 'police-certificate' ||
    slot === 'registration-certificate' ||
    isRegistrationCertificateSlot(slot) ||
    isQualificationCertificateSlot(slot) ||
    slot === 'social-security-number' ||
    slot === 'tax-number' ||
    slot === HEALTH_INSURANCE_DOCUMENT_SLOT
  );
}

export function relayPageAspectRange(slot) {
  if (slot === BANK_PROOF_SLOT) return RELAY_BANK_PROOF_ASPECT_RANGE;
  const aspectRatio =
    slot === 'passport-photo'
      ? RELAY_PASSPORT_PHOTO_ASPECT_RATIO
      : relayFullPageSlot(slot)
        ? RELAY_A4_PORTRAIT_ASPECT_RATIO
        : slot === 'passport-data'
          ? RELAY_ID3_ASPECT_RATIO
          : RELAY_ID1_ASPECT_RATIO;
  return [aspectRatio, aspectRatio];
}

export function relayPageBackground(slot) {
  return slot === BANK_PROOF_SLOT || relayFullPageSlot(slot)
    ? DOCUMENT_PAGE_BACKGROUND
    : IDENTITY_CAPTURE_BACKGROUND;
}

/**
 * Page size for a scan of `width` × `height` in `slot`, and where the scan
 * sits on it (centred, never cropped, never distorted, never scaled down).
 */
export function relayPageLayout(slot, width, height) {
  if (!(width > 0) || !(height > 0)) {
    throw new TypeError('Die Größe der Aufnahme ist ungültig.');
  }
  const [minimumAspectRatio, maximumAspectRatio] = relayPageAspectRange(slot);
  const pageAspectRatio = Math.min(
    maximumAspectRatio,
    Math.max(minimumAspectRatio, width / height),
  );
  let pageWidth;
  let pageHeight;
  if (width / height >= pageAspectRatio) {
    pageWidth = width;
    pageHeight = width / pageAspectRatio;
  } else {
    pageHeight = height;
    pageWidth = height * pageAspectRatio;
  }
  const scale = Math.max(
    1,
    RELAY_PAGE_MIN_WIDTH / pageWidth,
    RELAY_PAGE_MIN_HEIGHT / pageHeight,
  );
  // The width is rounded first and the height derived from it, so the
  // stored page keeps the exact ratio within a fraction of a percent.
  const outputWidth = Math.max(
    RELAY_PAGE_MIN_WIDTH,
    Math.round(pageWidth * scale),
  );
  const outputHeight = Math.max(
    RELAY_PAGE_MIN_HEIGHT,
    Math.round(outputWidth / pageAspectRatio),
  );
  const fit = Math.min(outputWidth / width, outputHeight / height);
  const drawWidth = Math.min(outputWidth, Math.round(width * fit));
  const drawHeight = Math.min(outputHeight, Math.round(height * fit));
  return {
    width: outputWidth,
    height: outputHeight,
    x: Math.floor((outputWidth - drawWidth) / 2),
    y: Math.floor((outputHeight - drawHeight) / 2),
    drawWidth,
    drawHeight,
  };
}

// Narrow paper such as a till receipt: the scan is resampled to a long edge
// of at least 1200 px, so the short-edge minimum only rejected the shape, not
// a lack of detail. Document scans keep a proportional floor instead.
export function documentScanEdgeMinimums(
  width,
  height,
  {
    minimumLongEdge = CAPTURE_MIN_LONG_EDGE,
    minimumShortEdge = CAPTURE_MIN_SHORT_EDGE,
  } = {},
) {
  const longEdge = Math.max(width, height);
  return {
    minimumLongEdge: Math.min(minimumLongEdge, RELAY_PAGE_MIN_WIDTH),
    minimumShortEdge: Math.min(
      minimumShortEdge,
      Math.max(120, Math.round(longEdge / 10)),
    ),
  };
}

export function canCompleteDocumentSession(
  completedSlots,
  documentSetVersion = 4,
) {
  if (documentSetVersion === IDENTITY_ONLY_DOCUMENT_SET_VERSION) {
    const completed = new Set(completedSlots);
    const identityCard =
      completed.size === 2 &&
      completed.has('id-front') &&
      completed.has('id-back');
    const passport = completed.size === 1 && completed.has('passport-data');
    return identityCard || passport;
  }
  const documents = scannerDocumentsForVersion(documentSetVersion);
  const statuses = documents.map(
    (documentDefinition) =>
      documentScanStatus(documentDefinition, completedSlots),
  );
  const hasDisallowedPartial = statuses.some((status, index) => {
    if (status !== 'in-progress') return false;
    return !(
      documentSetVersion === HIRING_DOCUMENT_SET_VERSION &&
      (documents[index].id === 'health-card' ||
        documents[index].id === 'driving-license')
    );
  });
  return (
    !hasDisallowedPartial &&
    (documentSetVersion === HIRING_DOCUMENT_SET_VERSION ||
      statuses.includes('complete'))
  );
}

export function selectedDocumentPlanComplete(documentIds, completedSlots) {
  if (!documentIds || typeof documentIds[Symbol.iterator] !== 'function') {
    return false;
  }
  const selectedIds = new Set(documentIds);
  if (selectedIds.size === 0) return false;
  const selectedDocuments = SCANNER_DOCUMENTS.filter((documentDefinition) =>
    selectedIds.has(documentDefinition.id),
  );
  return (
    selectedDocuments.length === selectedIds.size &&
    selectedDocuments.every(
      (documentDefinition) =>
        documentScanStatus(documentDefinition, completedSlots) === 'complete',
    )
  );
}

export function nextSelectedPlanStep(
  documentIds,
  completedSlots,
  finalizedSlot,
) {
  const selectedIds = new Set(documentIds || []);
  const activeDocument = SCANNER_DOCUMENTS.find(
    (documentDefinition) =>
      selectedIds.has(documentDefinition.id) &&
      documentDefinition.slots.includes(finalizedSlot),
  );
  if (!activeDocument) return { kind: 'invalid' };
  const nextSlot = nextDocumentSlot(activeDocument, completedSlots);
  if (nextSlot) return { kind: 'capture', slot: nextSlot };
  return { kind: 'dashboard' };
}

function base64urlToBytes(value) {
  const base64 =
    value.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (value.length % 4)) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function bytesToBase64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function parseRelayEndpoint(value) {
  let endpoint;
  try {
    endpoint = new URL(value);
  } catch {
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.hostname !== 'script.google.com' ||
    endpoint.search ||
    endpoint.hash ||
    !APPS_SCRIPT_ENDPOINT_PATTERN.test(endpoint.pathname)
  ) {
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }
  return endpoint.href;
}

function decodeSecret(value) {
  let bytes;
  try {
    bytes = base64urlToBytes(value);
  } catch {
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }
  if (!CAPABILITY_PATTERN.test(value) || bytes.length !== 32) {
    bytes.fill(0);
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }
  return bytes;
}

function decodeCompactCode(value) {
  let bytes;
  try {
    bytes = base64urlToBytes(value);
  } catch {
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }
  if (
    !COMPACT_CODE_PATTERN.test(value) ||
    bytes.length !== 16 ||
    bytesToBase64url(bytes) !== value
  ) {
    bytes.fill(0);
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }
  return bytes;
}

function parseOneUseBootstrap(values) {
  const version = values.v || '';
  const sessionId = values.s || '';
  const uploadCapability = values.u || '';
  const encodedKey = values.k || '';
  const payloadTransport = values.t || '';
  const endpoint = parseRelayEndpoint(values.e || '');
  const keyBytes = decodeSecret(encodedKey);

  if (
    (version !== '1' && version !== '2') ||
    !SESSION_PATTERN.test(sessionId) ||
    !CAPABILITY_PATTERN.test(uploadCapability) ||
    (payloadTransport && payloadTransport !== 'plain-v1')
  ) {
    keyBytes.fill(0);
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }

  return {
    version,
    sessionId,
    uploadCapability,
    keyBytes,
    endpoint,
    ...(payloadTransport ? { payloadTransport } : {}),
  };
}

/**
 * Parses a one-use v1/v2, legacy static v3 or compact static v4 QR fragment
 * without ever placing its secrets in a query string. The relay endpoint is
 * deliberately fixed or restricted to the production Apps Script host so a
 * forged QR code cannot redirect uploaded ID material.
 */
export function parseScannerBootstrap(hash) {
  const serialized = String(hash || '').replace(/^#/, '');
  if (COMPACT_CODE_PATTERN.test(serialized)) {
    return {
      version: '4',
      compactCodeBytes: decodeCompactCode(serialized),
      endpoint: parseRelayEndpoint(PRODUCTION_ID_CAPTURE_RELAY_ENDPOINT),
    };
  }

  const fragment = new URLSearchParams(serialized);
  const version = fragment.get('v') || '';
  if (version !== '3') {
    return parseOneUseBootstrap({
      v: version,
      s: fragment.get('s') || '',
      u: fragment.get('u') || '',
      k: fragment.get('k') || '',
      e: fragment.get('e') || '',
      t: fragment.get('t') || '',
    });
  }

  const stationId = fragment.get('d') || '';
  const encodedPairingKey = fragment.get('p') || '';
  const endpoint = parseRelayEndpoint(fragment.get('e') || '');
  const pairingKeyBytes = decodeSecret(encodedPairingKey);
  const expectedFields = ['d', 'e', 'p', 'v'];
  const actualFields = [...fragment.keys()].sort();
  if (
    !STATION_PATTERN.test(stationId) ||
    actualFields.length !== expectedFields.length ||
    actualFields.some((field, index) => field !== expectedFields[index])
  ) {
    pairingKeyBytes.fill(0);
    throw new Error('Der QR-Code ist unvollständig oder ungültig.');
  }

  return {
    version,
    stationId,
    pairingKeyBytes,
    endpoint,
  };
}

/** Validates the authenticated one-use v2 bootstrap recovered through v3. */
export function parseDiscoveredScannerBootstrap(
  value,
  { sessionId: expectedSessionId, endpoint: expectedEndpoint },
) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Die sichere Sitzung ist unvollständig oder ungültig.');
  }
  const expectedFields = ['e', 'k', 's', 'u', 'v'];
  const expectedVersionedFields = [
    ...expectedFields,
    'documentSetVersion',
  ].sort();
  const expectedTransportFields = [...expectedFields, 't'].sort();
  const expectedVersionedTransportFields = [
    ...expectedVersionedFields,
    't',
  ].sort();
  const actualFields = Object.keys(value).sort();
  const fieldsMatch =
    (actualFields.length === expectedFields.length &&
      actualFields.every((field, index) => field === expectedFields[index])) ||
    (actualFields.length === expectedVersionedFields.length &&
      actualFields.every(
        (field, index) => field === expectedVersionedFields[index],
      )) ||
    (actualFields.length === expectedTransportFields.length &&
      actualFields.every(
        (field, index) => field === expectedTransportFields[index],
      )) ||
    (actualFields.length === expectedVersionedTransportFields.length &&
      actualFields.every(
        (field, index) => field === expectedVersionedTransportFields[index],
      ));
  if (
    !fieldsMatch ||
    (value.documentSetVersion !== undefined &&
      ![
        3,
        4,
        IDENTITY_ONLY_DOCUMENT_SET_VERSION,
        POLICE_CERTIFICATE_DOCUMENT_SET_VERSION,
        PREVIOUS_HIRING_DOCUMENT_SET_VERSION,
        PASS_PHOTO_HIRING_DOCUMENT_SET_VERSION,
        REPEATABLE_REGISTRATION_HIRING_DOCUMENT_SET_VERSION,
        HIRING_DOCUMENT_SET_VERSION,
      ].includes(value.documentSetVersion))
  ) {
    throw new Error('Die sichere Sitzung ist unvollständig oder ungültig.');
  }
  const parsed = parseOneUseBootstrap({
    v: value.v,
    s: value.s,
    u: value.u,
    k: value.k,
    e: value.e,
    t: value.t,
  });
  if (
    parsed.version !== '2' ||
    parsed.sessionId !== expectedSessionId ||
    parsed.endpoint !== expectedEndpoint
  ) {
    parsed.keyBytes.fill(0);
    throw new Error('Die sichere Sitzung ist unvollständig oder ungültig.');
  }
  return {
    ...parsed,
    documentSetVersion: value.documentSetVersion ?? 2,
  };
}

function assertImageShape(image) {
  if (
    !Number.isInteger(image?.width) ||
    !Number.isInteger(image?.height) ||
    image.width <= 0 ||
    image.height <= 0
  ) {
    throw new TypeError('Die Bildabmessungen sind ungültig.');
  }
  const pixelCount = image.width * image.height;
  if (
    image.data?.length !== pixelCount &&
    image.data?.length !== pixelCount * 4
  ) {
    throw new TypeError(
      'Die Bilddaten müssen Graustufen- oder RGBA-Pixel enthalten.',
    );
  }
}

function lumaAt(data, pixel, rgba) {
  if (!rgba) return Math.max(0, Math.min(255, Number(data[pixel]) || 0));
  const offset = pixel * 4;
  return Math.max(
    0,
    Math.min(
      255,
      data[offset] * 0.2126 +
        data[offset + 1] * 0.7152 +
        data[offset + 2] * 0.0722,
    ),
  );
}

function grayscaleGrid(image, maximumLongEdge = MAX_ANALYSIS_LONG_EDGE) {
  assertImageShape(image);
  const longEdge = Math.max(image.width, image.height);
  const scale = Math.min(1, maximumLongEdge / longEdge);
  const width = Math.max(3, Math.round(image.width * scale));
  const height = Math.max(3, Math.round(image.height * scale));
  const result = new Float32Array(width * height);
  const rgba = image.data.length === image.width * image.height * 4;

  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(
      image.height - 1,
      Math.floor(((y + 0.5) * image.height) / height),
    );
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(
        image.width - 1,
        Math.floor(((x + 0.5) * image.width) / width),
      );
      result[y * width + x] = lumaAt(
        image.data,
        sourceY * image.width + sourceX,
        rgba,
      );
    }
  }
  return { data: result, width, height };
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

const QUAD_POINT_NAMES = Object.freeze([
  'topLeft',
  'topRight',
  'bottomRight',
  'bottomLeft',
]);

function assertRect(rect, message) {
  if (
    !rect ||
    ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    throw new TypeError(message);
  }
}

function assertQuad(quad, message = 'Das Scanviereck ist ungültig.') {
  if (
    !quad ||
    QUAD_POINT_NAMES.some(
      (name) =>
        !quad[name] ||
        !Number.isFinite(quad[name].x) ||
        !Number.isFinite(quad[name].y),
    )
  ) {
    throw new TypeError(message);
  }

  const points = QUAD_POINT_NAMES.map((name) => quad[name]);
  let winding = 0;
  for (let index = 0; index < points.length; index += 1) {
    const first = points[index];
    const second = points[(index + 1) % points.length];
    const third = points[(index + 2) % points.length];
    const cross =
      (second.x - first.x) * (third.y - second.y) -
      (second.y - first.y) * (third.x - second.x);
    if (Math.abs(cross) <= 1e-8) throw new TypeError(message);
    const currentWinding = Math.sign(cross);
    if (winding !== 0 && currentWinding !== winding) {
      throw new TypeError(message);
    }
    winding = currentWinding;
  }
  return quad;
}

function mapQuad(quad, mapPoint) {
  return Object.fromEntries(
    QUAD_POINT_NAMES.map((name) => [name, mapPoint(quad[name])]),
  );
}

function quadBounds(quad) {
  const points = QUAD_POINT_NAMES.map((name) => quad[name]);
  const left = Math.min(...points.map(({ x }) => x));
  const right = Math.max(...points.map(({ x }) => x));
  const top = Math.min(...points.map(({ y }) => y));
  const bottom = Math.max(...points.map(({ y }) => y));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Maps SVG/view-box guide points into the guide element's pixel rectangle. */
export function guideQuadInRect(
  guideRect,
  guideQuad = ID_CARD_GUIDE_QUAD,
  guideViewBox = ID_CARD_GUIDE_VIEWBOX,
) {
  assertRect(guideRect, 'Der Scanrahmen ist ungültig.');
  assertRect(guideViewBox, 'Die Ansichtsbox des Scanrahmens ist ungültig.');
  assertQuad(guideQuad);
  return mapQuad(guideQuad, (point) => ({
    x:
      guideRect.x +
      ((point.x - guideViewBox.x) / guideViewBox.width) * guideRect.width,
    y:
      guideRect.y +
      ((point.y - guideViewBox.y) / guideViewBox.height) * guideRect.height,
  }));
}

function projectiveMapForQuad(quad) {
  assertQuad(quad);
  const { topLeft, topRight, bottomRight, bottomLeft } = quad;
  const deltaX1 = topRight.x - bottomRight.x;
  const deltaX2 = bottomLeft.x - bottomRight.x;
  const deltaX3 = topLeft.x - topRight.x + bottomRight.x - bottomLeft.x;
  const deltaY1 = topRight.y - bottomRight.y;
  const deltaY2 = bottomLeft.y - bottomRight.y;
  const deltaY3 = topLeft.y - topRight.y + bottomRight.y - bottomLeft.y;

  let perspectiveX = 0;
  let perspectiveY = 0;
  if (Math.abs(deltaX3) > 1e-10 || Math.abs(deltaY3) > 1e-10) {
    const determinant = deltaX1 * deltaY2 - deltaX2 * deltaY1;
    if (Math.abs(determinant) <= 1e-10) {
      throw new TypeError('Das Scanviereck kann nicht entzerrt werden.');
    }
    perspectiveX = (deltaX3 * deltaY2 - deltaX2 * deltaY3) / determinant;
    perspectiveY = (deltaX1 * deltaY3 - deltaX3 * deltaY1) / determinant;
  }

  return {
    xx: topRight.x - topLeft.x + perspectiveX * topRight.x,
    xy: bottomLeft.x - topLeft.x + perspectiveY * bottomLeft.x,
    x0: topLeft.x,
    yx: topRight.y - topLeft.y + perspectiveX * topRight.y,
    yy: bottomLeft.y - topLeft.y + perspectiveY * bottomLeft.y,
    y0: topLeft.y,
    perspectiveX,
    perspectiveY,
  };
}

function mapProjectivePoint(projectiveMap, horizontal, vertical) {
  const denominator =
    projectiveMap.perspectiveX * horizontal +
    projectiveMap.perspectiveY * vertical +
    1;
  if (Math.abs(denominator) <= 1e-10) {
    throw new TypeError('Das Scanviereck kann nicht entzerrt werden.');
  }
  return {
    x:
      (projectiveMap.xx * horizontal +
        projectiveMap.xy * vertical +
        projectiveMap.x0) /
      denominator,
    y:
      (projectiveMap.yx * horizontal +
        projectiveMap.yy * vertical +
        projectiveMap.y0) /
      denominator,
  };
}

/** Returns the source point at a normalized position inside a perspective quad. */
export function projectPointInQuad(quad, horizontal, vertical) {
  if (
    !Number.isFinite(horizontal) ||
    !Number.isFinite(vertical) ||
    horizontal < 0 ||
    horizontal > 1 ||
    vertical < 0 ||
    vertical > 1
  ) {
    throw new TypeError('Die Position im Scanviereck ist ungültig.');
  }
  return mapProjectivePoint(projectiveMapForQuad(quad), horizontal, vertical);
}

function rotatePoint(point, center, radians) {
  if (radians === 0) return point;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const x = point.x - center.x;
  const y = point.y - center.y;
  return {
    x: center.x + x * cosine - y * sine,
    y: center.y + x * sine + y * cosine,
  };
}

function perspectiveGuideQuad(guide, topInsetFraction, rollDegrees) {
  const topInset = guide.width * topInsetFraction;
  const center = {
    x: guide.x + guide.width / 2,
    y: guide.y + guide.height / 2,
  };
  const radians = (rollDegrees * Math.PI) / 180;
  return {
    topLeft: rotatePoint(
      { x: guide.x + topInset, y: guide.y },
      center,
      radians,
    ),
    topRight: rotatePoint(
      { x: guide.x + guide.width - topInset, y: guide.y },
      center,
      radians,
    ),
    bottomRight: rotatePoint(
      { x: guide.x + guide.width, y: guide.y + guide.height },
      center,
      radians,
    ),
    bottomLeft: rotatePoint(
      { x: guide.x, y: guide.y + guide.height },
      center,
      radians,
    ),
  };
}

function searchSegmentEdge(gray, start, end, normalTolerance) {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const length = Math.hypot(deltaX, deltaY);
  if (length < 4) return { offset: 0, score: 0, coverage: 0 };
  const normalX = -deltaY / length;
  const normalY = deltaX / length;
  const sampleCount = Math.max(12, Math.floor(length / 2));
  const offsetStep = Math.max(1, Math.floor(normalTolerance / 18));
  let best = {
    offset: 0,
    score: 0,
    coverage: 0,
    longestRunCoverage: 0,
    signedContrast: 0,
    polarityAgreement: 0,
  };
  const candidates = [];

  for (
    let offset = -normalTolerance;
    offset <= normalTolerance;
    offset += offsetStep
  ) {
    let energy = 0;
    let covered = 0;
    let samples = 0;
    let signedEnergy = 0;
    let positive = 0;
    let negative = 0;
    let currentRun = 0;
    let longestRun = 0;
    for (let sample = 1; sample < sampleCount; sample += 1) {
      const progress = sample / sampleCount;
      const x = start.x + deltaX * progress + normalX * offset;
      const y = start.y + deltaY * progress + normalY * offset;
      const beforeX = Math.round(x - normalX * 1.5);
      const beforeY = Math.round(y - normalY * 1.5);
      const afterX = Math.round(x + normalX * 1.5);
      const afterY = Math.round(y + normalY * 1.5);
      if (
        beforeX < 0 ||
        beforeX >= gray.width ||
        afterX < 0 ||
        afterX >= gray.width ||
        beforeY < 0 ||
        beforeY >= gray.height ||
        afterY < 0 ||
        afterY >= gray.height
      ) {
        continue;
      }
      const signedGradient =
        gray.data[afterY * gray.width + afterX] -
        gray.data[beforeY * gray.width + beforeX];
      const gradient = Math.abs(signedGradient);
      energy += gradient;
      signedEnergy += signedGradient;
      if (gradient >= 14) {
        covered += 1;
        currentRun += 1;
        longestRun = Math.max(longestRun, currentRun);
        if (signedGradient >= 0) positive += 1;
        else negative += 1;
      } else {
        currentRun = 0;
      }
      samples += 1;
    }
    const coverage = covered / Math.max(1, samples);
    const score = energy / Math.max(1, samples) + coverage * 18;
    const candidate = {
      offset,
      score,
      coverage,
      longestRunCoverage: longestRun / Math.max(1, samples),
      signedContrast: signedEnergy / Math.max(1, samples),
      polarityAgreement:
        covered > 0 ? Math.max(positive, negative) / covered : 0,
    };
    candidates.push(candidate);
    if (score > best.score) best = candidate;
  }
  const runnerUp = candidates
    .filter(
      (candidate) =>
        Math.abs(candidate.offset - best.offset) >
        Math.max(2, normalTolerance * 0.08),
    )
    .reduce((highest, candidate) => Math.max(highest, candidate.score), 0);
  return {
    ...best,
    peakMargin: best.score - runnerUp,
    peakDominance: best.score / Math.max(1, runnerUp),
  };
}

function shiftedLine(start, end, offset) {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const length = Math.hypot(deltaX, deltaY);
  const normalX = -deltaY / length;
  const normalY = deltaX / length;
  return {
    start: {
      x: start.x + normalX * offset,
      y: start.y + normalY * offset,
    },
    end: {
      x: end.x + normalX * offset,
      y: end.y + normalY * offset,
    },
  };
}

function lineIntersection(first, second) {
  const firstX = first.end.x - first.start.x;
  const firstY = first.end.y - first.start.y;
  const secondX = second.end.x - second.start.x;
  const secondY = second.end.y - second.start.y;
  const determinant = firstX * secondY - firstY * secondX;
  if (Math.abs(determinant) <= 1e-8) return null;
  const relativeX = second.start.x - first.start.x;
  const relativeY = second.start.y - first.start.y;
  const progress = (relativeX * secondY - relativeY * secondX) / determinant;
  return {
    x: first.start.x + progress * firstX,
    y: first.start.y + progress * firstY,
  };
}

function detectedQuadFromEdges(guideQuad, edges) {
  const lines = {
    left: shiftedLine(
      guideQuad.topLeft,
      guideQuad.bottomLeft,
      edges.left.offset,
    ),
    right: shiftedLine(
      guideQuad.topRight,
      guideQuad.bottomRight,
      edges.right.offset,
    ),
    top: shiftedLine(guideQuad.topLeft, guideQuad.topRight, edges.top.offset),
    bottom: shiftedLine(
      guideQuad.bottomLeft,
      guideQuad.bottomRight,
      edges.bottom.offset,
    ),
  };
  const quad = {
    topLeft: lineIntersection(lines.top, lines.left),
    topRight: lineIntersection(lines.top, lines.right),
    bottomRight: lineIntersection(lines.bottom, lines.right),
    bottomLeft: lineIntersection(lines.bottom, lines.left),
  };
  if (Object.values(quad).some((point) => !point)) return null;
  try {
    assertQuad(quad);
  } catch {
    return null;
  }
  return quad;
}

function sampledDocumentRegion(gray, box, quad = null) {
  const bounds = quad ? quadBounds(quad) : box;
  const aspectRatio = bounds.width / bounds.height;
  const maximumEdge = 140;
  const width = Math.max(
    48,
    Math.round(aspectRatio >= 1 ? maximumEdge : maximumEdge * aspectRatio),
  );
  const height = Math.max(
    48,
    Math.round(aspectRatio >= 1 ? maximumEdge / aspectRatio : maximumEdge),
  );
  const values = new Float32Array(width * height);
  const projectiveMap = quad ? projectiveMapForQuad(quad) : null;
  for (let row = 0; row < height; row += 1) {
    const vertical = 0.045 + ((row + 0.5) / height) * 0.91;
    for (let column = 0; column < width; column += 1) {
      const horizontal = 0.04 + ((column + 0.5) / width) * 0.92;
      const point = projectiveMap
        ? mapProjectivePoint(projectiveMap, horizontal, vertical)
        : {
            x: box.x + box.width * horizontal,
            y: box.y + box.height * vertical,
          };
      const x = clamp(Math.round(point.x), 0, gray.width - 1);
      const y = clamp(Math.round(point.y), 0, gray.height - 1);
      values[row * width + column] = gray.data[y * gray.width + x];
    }
  }
  return { data: values, width, height };
}

function projectionRegularity(values) {
  if (values.length < 7)
    return {
      regular: false,
      peaks: 0,
      spacingCv: 1,
      periodicCorrelation: 0,
      period: 0,
    };
  const mean =
    values.reduce((total, value) => total + value, 0) / values.length;
  const variance =
    values.reduce((total, value) => total + (value - mean) ** 2, 0) /
    values.length;
  const threshold = mean + Math.sqrt(variance) * 0.8;
  const candidates = [];
  for (let index = 1; index < values.length - 1; index += 1) {
    if (
      values[index] >= threshold &&
      values[index] >= values[index - 1] &&
      values[index] >= values[index + 1]
    ) {
      const previous = candidates.at(-1);
      if (previous !== undefined && index - previous < 3) {
        if (values[index] > values[previous])
          candidates[candidates.length - 1] = index;
      } else {
        candidates.push(index);
      }
    }
  }
  const spacings = candidates
    .slice(1)
    .map((value, index) => value - candidates[index]);
  const spacingMean =
    spacings.length > 0
      ? spacings.reduce((total, value) => total + value, 0) / spacings.length
      : 0;
  const spacingVariance =
    spacings.length > 0
      ? spacings.reduce(
          (total, value) => total + (value - spacingMean) ** 2,
          0,
        ) / spacings.length
      : 0;
  const spacingCv =
    spacings.length > 0
      ? Math.sqrt(spacingVariance) / Math.max(1, spacingMean)
      : 1;
  let periodicCorrelation = 0;
  let period = 0;
  for (let lag = 3; lag <= Math.floor(values.length / 4); lag += 1) {
    let numerator = 0;
    let leftEnergy = 0;
    let rightEnergy = 0;
    for (let index = 0; index < values.length - lag; index += 1) {
      const left = values[index] - mean;
      const right = values[index + lag] - mean;
      numerator += left * right;
      leftEnergy += left * left;
      rightEnergy += right * right;
    }
    const correlation =
      numerator / Math.max(1e-6, Math.sqrt(leftEnergy * rightEnergy));
    if (correlation > periodicCorrelation) {
      periodicCorrelation = correlation;
      period = lag;
    }
  }
  return {
    regular:
      (candidates.length >= 5 && spacingCv <= 0.3) ||
      periodicCorrelation >= 0.42,
    peaks: candidates.length,
    spacingCv,
    periodicCorrelation,
    period,
  };
}

function documentTextureMetrics(
  gray,
  box,
  quad,
  slot = 'generic',
  { live = false } = {},
) {
  const sample = sampledDocumentRegion(gray, box, quad);
  const { data, width, height } = sample;
  const sorted = Array.from(data).sort((left, right) => left - right);
  const percentile = (fraction) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
  const p10 = percentile(0.1);
  const p75 = percentile(0.75);
  const p90 = percentile(0.9);
  const brightness =
    data.reduce((total, value) => total + value, 0) / data.length;

  const stride = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowTotal = 0;
    for (let x = 0; x < width; x += 1) {
      rowTotal += data[y * width + x];
      integral[(y + 1) * stride + x + 1] =
        integral[y * stride + x + 1] + rowTotal;
    }
  }

  const strokes = new Uint8Array(width * height);
  let strokePixels = 0;
  const radius = 4;
  // The live preview is intentionally analysed on a compact grid. Phone
  // autofocus and motion blur can reduce otherwise legible characters to
  // only a few grey levels there. Use the lower threshold only for the
  // positioning preview; the frozen full-resolution frame keeps the
  // stricter document and quality gates below.
  const localContrast = live ? 7 : 12;
  const percentileOffset = live ? 3 : 6;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width - 1, x + radius);
      const top = Math.max(0, y - radius);
      const bottom = Math.min(height - 1, y + radius);
      const area = (right - left + 1) * (bottom - top + 1);
      const sum =
        integral[(bottom + 1) * stride + right + 1] -
        integral[top * stride + right + 1] -
        integral[(bottom + 1) * stride + left] +
        integral[top * stride + left];
      const localMean = sum / area;
      const index = y * width + x;
      if (
        localMean - data[index] >= localContrast &&
        data[index] <= p75 - percentileOffset
      ) {
        strokes[index] = 1;
        strokePixels += 1;
      }
    }
  }

  const components = [];
  const queue = new Int32Array(strokes.length);
  for (let start = 0; start < strokes.length; start += 1) {
    if (strokes[start] === 0) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    strokes[start] = 0;
    let area = 0;
    let minimumX = width;
    let maximumX = 0;
    let minimumY = height;
    let maximumY = 0;
    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);
      area += 1;
      minimumX = Math.min(minimumX, x);
      maximumX = Math.max(maximumX, x);
      minimumY = Math.min(minimumY, y);
      maximumY = Math.max(maximumY, y);
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          if (offsetX === 0 && offsetY === 0) continue;
          const nextX = x + offsetX;
          const nextY = y + offsetY;
          if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height)
            continue;
          const next = nextY * width + nextX;
          if (strokes[next] === 0) continue;
          strokes[next] = 0;
          queue[tail++] = next;
        }
      }
    }
    const componentWidth = maximumX - minimumX + 1;
    const componentHeight = maximumY - minimumY + 1;
    const fill = area / (componentWidth * componentHeight);
    if (
      area >= 2 &&
      area <= data.length * 0.0045 &&
      componentWidth <= width * 0.18 &&
      componentHeight <= height * 0.14 &&
      fill >= 0.08 &&
      fill <= 1
    ) {
      components.push({
        area,
        centerX: (minimumX + maximumX) / 2,
        centerY: (minimumY + maximumY) / 2,
      });
    }
  }

  // Every supported identity document carries text in its center/right area.
  // Ignoring the far-left photo zone prevents portrait texture from being
  // mistaken for one continuous text block.
  const textComponents = components.filter(
    (component) => component.centerX >= width * 0.25,
  );
  const rowHits = new Uint16Array(height);
  const occupiedTiles = new Set();
  for (const component of textComponents) {
    rowHits[clamp(Math.round(component.centerY), 0, height - 1)] += 1;
    occupiedTiles.add(
      `${Math.min(5, Math.floor((component.centerX / width) * 6))}:${Math.min(
        3,
        Math.floor((component.centerY / height) * 4),
      )}`,
    );
  }
  let textBands = 0;
  let bandStart = -1;
  let bandComponents = 0;
  const maximumBandHeight = Math.max(5, Math.ceil(height * 0.18));
  for (let y = 0; y <= height; y += 1) {
    const hits =
      y < height
        ? rowHits[y] + (rowHits[y - 1] || 0) + (rowHits[y + 1] || 0)
        : 0;
    if (hits >= 3) {
      if (bandStart < 0) {
        bandStart = y;
        bandComponents = 0;
      }
      bandComponents += rowHits[y] || 0;
    } else if (bandStart >= 0) {
      const bandHeight = y - bandStart;
      if (bandComponents >= 3 && bandHeight <= maximumBandHeight)
        textBands += 1;
      bandStart = -1;
      bandComponents = 0;
    }
  }

  const verticalProjection = new Float32Array(width);
  const horizontalProjection = new Float32Array(height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      verticalProjection[x] += Math.abs(data[index + 1] - data[index - 1]);
      horizontalProjection[y] += Math.abs(
        data[index + width] - data[index - width],
      );
    }
  }
  for (let x = 0; x < width; x += 1)
    verticalProjection[x] /= Math.max(1, height - 2);
  for (let y = 0; y < height; y += 1)
    horizontalProjection[y] /= Math.max(1, width - 2);
  const verticalRegularity = projectionRegularity(verticalProjection);
  const horizontalRegularity = projectionRegularity(horizontalProjection);
  const edgeDensity = strokePixels / data.length;
  const twoAxisGridLike =
    edgeDensity >= 0.02 &&
    verticalRegularity.regular &&
    horizontalRegularity.regular;
  // Real laptop keyboards are not perfect grids: their rows are staggered and
  // the space bar destroys vertical periodicity. They still produce an
  // unusually dense field of small edges, several evenly repeating rows and
  // many vertical peaks. Requiring that combination avoids treating ordinary
  // document text lines as keys merely because one projection is periodic.
  const staggeredKeyGridLike =
    edgeDensity >= 0.2 &&
    horizontalRegularity.regular &&
    horizontalRegularity.periodicCorrelation >= 0.48 &&
    verticalRegularity.peaks >= 8 &&
    textComponents.length >= 24 &&
    textBands >= 4 &&
    occupiedTiles.size >= 8;
  const gridLike = twoAxisGridLike || staggeredKeyGridLike;
  const minimumComponents = slot === 'passport-data' ? 10 : 8;
  const strongKeyboardPattern =
    staggeredKeyGridLike ||
    (gridLike &&
      edgeDensity >= 0.08 &&
      textComponents.length >= 20 &&
      textBands >= 4 &&
      occupiedTiles.size >= 6);
  const liveAccepted =
    brightness >= 36 &&
    p90 - p10 >= 8 &&
    edgeDensity >= 0.0025 &&
    edgeDensity <= 0.46 &&
    textComponents.length >= 3 &&
    textBands >= 1 &&
    occupiedTiles.size >= 2 &&
    !strongKeyboardPattern;
  const accepted =
    brightness >= 52 &&
    p75 >= 72 &&
    p90 - p10 >= 14 &&
    edgeDensity >= 0.006 &&
    edgeDensity <= 0.38 &&
    textComponents.length >= minimumComponents &&
    textBands >= 2 &&
    occupiedTiles.size >= 3 &&
    !gridLike;
  sample.data.fill(0);
  return {
    accepted,
    brightness,
    tonalRange: p90 - p10,
    edgeDensity,
    textComponents: textComponents.length,
    textBands,
    occupiedTiles: occupiedTiles.size,
    gridLike,
    staggeredKeyGridLike,
    strongKeyboardPattern,
    liveAccepted,
    verticalRegularity,
    horizontalRegularity,
  };
}

export function analyzeDocumentPresence(
  image,
  {
    regionRect = null,
    regionQuad = null,
    slot = 'generic',
    liveQualified = false,
  } = {},
) {
  assertImageShape(image);
  const fullRect = { x: 0, y: 0, width: image.width, height: image.height };
  const rect = regionRect || (regionQuad ? quadBounds(regionQuad) : fullRect);
  assertRect(rect, 'Der Dokumentbereich ist ungültig.');
  if (
    rect.x < 0 ||
    rect.y < 0 ||
    rect.x + rect.width > image.width ||
    rect.y + rect.height > image.height
  ) {
    throw new TypeError('Der Dokumentbereich ist ungültig.');
  }
  if (regionQuad) assertQuad(regionQuad, 'Der Dokumentbereich ist ungültig.');
  const gray = grayscaleGrid(image, 360);
  const normalizedRegion = normalizedRect(
    rect,
    image.width,
    image.height,
    gray.width,
    gray.height,
  );
  const normalizedRegionQuad = regionQuad
    ? normalizedQuad(
        regionQuad,
        image.width,
        image.height,
        gray.width,
        gray.height,
      )
    : null;
  const metrics = documentTextureMetrics(
    gray,
    normalizedRegion,
    normalizedRegionQuad,
    slot,
  );
  gray.data.fill(0);
  const accepted = metrics.accepted || liveQualified === true;
  return {
    accepted,
    status: accepted ? 'accepted' : 'document',
    message: accepted
      ? 'Dokument erkannt.'
      : 'Kein Dokument erkannt. Bitte nur den Ausweis oder Pass in den Rahmen halten.',
    metrics,
  };
}

function normalizedRect(rect, fromWidth, fromHeight, toWidth, toHeight) {
  return {
    x: (rect.x / fromWidth) * toWidth,
    y: (rect.y / fromHeight) * toHeight,
    width: (rect.width / fromWidth) * toWidth,
    height: (rect.height / fromHeight) * toHeight,
  };
}

function normalizedQuad(quad, fromWidth, fromHeight, toWidth, toHeight) {
  return mapQuad(quad, (point) => ({
    x: (point.x / fromWidth) * toWidth,
    y: (point.y / fromHeight) * toHeight,
  }));
}

function interiorDetail(gray, box) {
  const left = clamp(Math.floor(box.x + box.width * 0.05), 1, gray.width - 2);
  const right = clamp(
    Math.ceil(box.x + box.width * 0.95),
    left + 1,
    gray.width - 1,
  );
  const top = clamp(Math.floor(box.y + box.height * 0.07), 1, gray.height - 2);
  const bottom = clamp(
    Math.ceil(box.y + box.height * 0.93),
    top + 1,
    gray.height - 1,
  );
  let detailed = 0;
  let samples = 0;
  for (let y = top; y < bottom; y += 3) {
    for (let x = left; x < right; x += 3) {
      const index = y * gray.width + x;
      const gradient =
        Math.abs(gray.data[index + 1] - gray.data[index - 1]) +
        Math.abs(gray.data[index + gray.width] - gray.data[index - gray.width]);
      if (gradient >= 28) detailed += 1;
      samples += 1;
    }
  }
  return detailed / Math.max(1, samples);
}

function interiorDetailInQuad(gray, quad) {
  const bounds = quadBounds(quad);
  const horizontalSamples = Math.max(12, Math.floor(bounds.width / 3));
  const verticalSamples = Math.max(8, Math.floor(bounds.height / 3));
  const projectiveMap = projectiveMapForQuad(quad);
  let detailed = 0;
  let samples = 0;
  for (let row = 1; row < verticalSamples; row += 1) {
    const vertical = 0.07 + (row / verticalSamples) * 0.86;
    for (let column = 1; column < horizontalSamples; column += 1) {
      const horizontal = 0.05 + (column / horizontalSamples) * 0.9;
      const point = mapProjectivePoint(projectiveMap, horizontal, vertical);
      const x = clamp(Math.round(point.x), 1, gray.width - 2);
      const y = clamp(Math.round(point.y), 1, gray.height - 2);
      const index = y * gray.width + x;
      const gradient =
        Math.abs(gray.data[index + 1] - gray.data[index - 1]) +
        Math.abs(gray.data[index + gray.width] - gray.data[index - gray.width]);
      if (gradient >= 28) detailed += 1;
      samples += 1;
    }
  }
  return detailed / Math.max(1, samples);
}

/**
 * Lightweight document positioning. The strict mode used by the camera
 * requires one coherent printed-document surface; the legacy default keeps
 * this helper backwards compatible for callers that only need edge placement.
 */
export function analyzeFramePosition(
  image,
  guideRect,
  exactGuideQuad = null,
  { requireDocumentPresence = false, slot = 'generic' } = {},
) {
  assertImageShape(image);
  if (
    !guideRect ||
    guideRect.width <= 0 ||
    guideRect.height <= 0 ||
    guideRect.x < 0 ||
    guideRect.y < 0
  ) {
    throw new TypeError('Der Ausweisrahmen ist ungültig.');
  }
  if (exactGuideQuad) {
    assertQuad(exactGuideQuad, 'Das Scanviereck ist ungültig.');
    const bounds = quadBounds(exactGuideQuad);
    if (
      bounds.x < 0 ||
      bounds.y < 0 ||
      bounds.x + bounds.width > image.width ||
      bounds.y + bounds.height > image.height
    ) {
      throw new TypeError('Das Scanviereck ist ungültig.');
    }
  }

  // Positioning only needs edge geometry. A compact analysis grid keeps the
  // repeated live check responsive on older applicant phones while the final
  // scan still uses the camera's full resolution.
  const gray = grayscaleGrid(image, 360);
  const guide = normalizedRect(
    guideRect,
    image.width,
    image.height,
    gray.width,
    gray.height,
  );
  const normalizedExactQuad = exactGuideQuad
    ? normalizedQuad(
        exactGuideQuad,
        image.width,
        image.height,
        gray.width,
        gray.height,
      )
    : null;
  const edgeIsStrong = (edge) => edge.score >= 7 && edge.coverage >= 0.06;
  const edgeLooksLikeBoundary = (edge) =>
    edgeIsStrong(edge) &&
    edge.longestRunCoverage >= 0.16 &&
    edge.polarityAgreement >= 0.58;
  // Try the visible guide and the common straight placement first. Most live
  // frames therefore finish after one or two inexpensive hypotheses. The
  // remaining bounded candidates cover pronounced perspective and up to six
  // degrees of sideways roll without blocking the phone's main UI thread.
  const perspectiveCandidates = normalizedExactQuad
    ? [normalizedExactQuad]
    : [
        [0.06, 0],
        [0, 0],
        [0.1, 0],
        [0.14, 0],
        [-0.04, 0],
        [0.06, -6],
        [0.06, 6],
        [0, -6],
        [0, 6],
        [0.1, -6],
        [0.1, 6],
        [0.14, -6],
        [0.14, 6],
        [-0.04, -6],
        [-0.04, 6],
      ];
  let bestMatch = {
    strongEdges: 0,
    documentEdges: 0,
    uniqueEdges: 0,
    consistentPolarity: 0,
    score: 0,
    quad: normalizedExactQuad || perspectiveGuideQuad(guide, 0.06, 0),
    detectedQuad: null,
    edges: null,
  };
  for (const candidate of perspectiveCandidates) {
    const quad = normalizedExactQuad
      ? candidate
      : perspectiveGuideQuad(guide, candidate[0], candidate[1]);
    const edges = {
      left: searchSegmentEdge(
        gray,
        quad.topLeft,
        quad.bottomLeft,
        guide.width * 0.2,
      ),
      right: searchSegmentEdge(
        gray,
        quad.topRight,
        quad.bottomRight,
        guide.width * 0.2,
      ),
      top: searchSegmentEdge(
        gray,
        quad.topLeft,
        quad.topRight,
        guide.height * (requireDocumentPresence ? 0.2 : 0.22),
      ),
      bottom: searchSegmentEdge(
        gray,
        quad.bottomLeft,
        quad.bottomRight,
        guide.height * (requireDocumentPresence ? 0.2 : 0.22),
      ),
    };
    const strongEdges = Object.values(edges).filter(edgeIsStrong).length;
    const documentEdges = Object.values(edges).filter(
      edgeLooksLikeBoundary,
    ).length;
    const uniqueEdges = Object.values(edges).filter(
      (edge) =>
        edgeLooksLikeBoundary(edge) &&
        (edge.peakMargin >= 1.3 || edge.peakDominance >= 1.04),
    ).length;
    const normalizedOutsideContrast = {
      left: edges.left.signedContrast,
      right: -edges.right.signedContrast,
      top: -edges.top.signedContrast,
      bottom: edges.bottom.signedContrast,
    };
    const boundaryContrasts = Object.entries(normalizedOutsideContrast)
      .filter(
        ([name, contrast]) =>
          edgeLooksLikeBoundary(edges[name]) && Math.abs(contrast) >= 3,
      )
      .map(([, contrast]) => contrast);
    const positivePolarity = boundaryContrasts.filter(
      (contrast) => contrast > 0,
    ).length;
    const negativePolarity = boundaryContrasts.filter(
      (contrast) => contrast < 0,
    ).length;
    const consistentPolarity = Math.max(positivePolarity, negativePolarity);
    const detectedQuad = detectedQuadFromEdges(quad, edges);
    const score = Object.values(edges).reduce(
      (total, edge) => total + edge.score,
      0,
    );
    if (
      documentEdges > bestMatch.documentEdges ||
      (documentEdges === bestMatch.documentEdges &&
        consistentPolarity > bestMatch.consistentPolarity) ||
      (documentEdges === bestMatch.documentEdges &&
        consistentPolarity === bestMatch.consistentPolarity &&
        uniqueEdges > bestMatch.uniqueEdges) ||
      (documentEdges === bestMatch.documentEdges &&
        consistentPolarity === bestMatch.consistentPolarity &&
        uniqueEdges === bestMatch.uniqueEdges &&
        strongEdges > bestMatch.strongEdges) ||
      (documentEdges === bestMatch.documentEdges &&
        consistentPolarity === bestMatch.consistentPolarity &&
        uniqueEdges === bestMatch.uniqueEdges &&
        strongEdges === bestMatch.strongEdges &&
        score > bestMatch.score)
    ) {
      bestMatch = {
        strongEdges,
        documentEdges,
        uniqueEdges,
        consistentPolarity,
        score,
        quad,
        detectedQuad,
        edges,
      };
    }
    if (documentEdges === 4 && uniqueEdges >= 3 && consistentPolarity >= 3)
      break;
  }
  const strongEdges = bestMatch.strongEdges;
  const detectedBounds = bestMatch.detectedQuad
    ? quadBounds(bestMatch.detectedQuad)
    : guide;
  const detectedCenter = {
    x: detectedBounds.x + detectedBounds.width / 2,
    y: detectedBounds.y + detectedBounds.height / 2,
  };
  const guideCenter = {
    x: guide.x + guide.width / 2,
    y: guide.y + guide.height / 2,
  };
  const geometryCoherent =
    Boolean(bestMatch.detectedQuad) &&
    detectedBounds.width / guide.width >= 0.72 &&
    detectedBounds.width / guide.width <= 1.28 &&
    detectedBounds.height / guide.height >= 0.72 &&
    detectedBounds.height / guide.height <= 1.28 &&
    Math.abs(detectedCenter.x - guideCenter.x) <= guide.width * 0.15 &&
    Math.abs(detectedCenter.y - guideCenter.y) <= guide.height * 0.17;
  const detail = normalizedExactQuad
    ? interiorDetailInQuad(gray, normalizedExactQuad)
    : interiorDetail(gray, guide);
  const hasContent = detail >= 0.006;
  const texture = requireDocumentPresence
    ? documentTextureMetrics(
        gray,
        detectedBounds,
        bestMatch.detectedQuad,
        slot,
        { live: true },
      )
    : null;
  const boundaryAccepted =
    geometryCoherent &&
    bestMatch.documentEdges >= 2 &&
    bestMatch.uniqueEdges >= 1 &&
    bestMatch.consistentPolarity >= 1;
  const documentPresent = requireDocumentPresence
    ? Boolean(texture?.liveAccepted)
    : hasContent;
  const positioned = requireDocumentPresence
    ? boundaryAccepted && documentPresent
    : strongEdges >= 3 && hasContent;

  let reason = 'Ausweis vollständig in den Rahmen halten.';
  if (requireDocumentPresence && boundaryAccepted && !texture?.liveAccepted)
    reason =
      'Kein Dokument erkannt. Bitte nur den Ausweis oder Pass in den Rahmen halten.';
  else if (strongEdges >= 3 && !hasContent)
    reason = 'Ausweis ruhig und gut beleuchtet halten.';
  else if (positioned)
    reason = 'Dokument erkannt. Position passt. Bitte ruhig halten.';

  const resultBounds =
    requireDocumentPresence && bestMatch.detectedQuad ? detectedBounds : guide;
  const resultBox = normalizedRect(
    resultBounds,
    gray.width,
    gray.height,
    image.width,
    image.height,
  );
  const resultQuad =
    requireDocumentPresence && bestMatch.detectedQuad
      ? normalizedQuad(
          bestMatch.detectedQuad,
          gray.width,
          gray.height,
          image.width,
          image.height,
        )
      : exactGuideQuad
        ? mapQuad(exactGuideQuad, (point) => ({ ...point }))
        : null;
  gray.data.fill(0);
  return {
    positioned,
    documentPresent,
    reason,
    box: resultBox,
    quad: resultQuad,
    strongEdges,
    documentEdges: bestMatch.documentEdges,
    uniqueEdges: bestMatch.uniqueEdges,
    consistentPolarity: bestMatch.consistentPolarity,
    geometryCoherent,
    detail,
    texture,
  };
}

function boxMovement(previous, current, frameWidth, frameHeight) {
  if (!previous || !current) return 0;
  return Math.max(
    Math.abs(previous.x - current.x) / frameWidth,
    Math.abs(previous.y - current.y) / frameHeight,
    Math.abs(previous.width - current.width) / frameWidth,
    Math.abs(previous.height - current.height) / frameHeight,
  );
}

export function createHoldState() {
  return {
    stableSince: null,
    lastValidAt: null,
    box: null,
    holding: false,
    ready: false,
    remainingMs: HOLD_DURATION_MS,
    countdown: 3,
  };
}

/** Pure state transition used by both the live scanner and deterministic tests. */
export function updateHoldState(previous, observation, now, frameSize) {
  const reset = createHoldState();
  if (!Number.isFinite(now)) return reset;

  if (!observation?.positioned) {
    const withinGrace =
      previous?.stableSince !== null &&
      previous?.lastValidAt !== null &&
      now - previous.lastValidAt <= INVALID_GRACE_MS;
    if (!withinGrace) return reset;
    const elapsed = Math.max(0, now - previous.stableSince);
    const remainingMs = Math.max(0, HOLD_DURATION_MS - elapsed);
    return {
      ...previous,
      holding: true,
      ready: remainingMs === 0,
      remainingMs,
      countdown: remainingMs === 0 ? 0 : Math.ceil(remainingMs / 1_000),
    };
  }

  const movedTooFar =
    previous?.box &&
    boxMovement(
      previous.box,
      observation.box,
      frameSize.width,
      frameSize.height,
    ) > MAX_STABLE_MOVEMENT;
  const stableSince =
    previous?.stableSince === null || movedTooFar
      ? now
      : Math.min(now, previous.stableSince);
  const elapsed = Math.max(0, now - stableSince);
  const remainingMs = Math.max(0, HOLD_DURATION_MS - elapsed);
  return {
    stableSince,
    lastValidAt: now,
    box: observation.box,
    holding: true,
    ready: remainingMs === 0,
    remainingMs,
    countdown: remainingMs === 0 ? 0 : Math.ceil(remainingMs / 1_000),
  };
}

// The outward search reaches the border of the analysed region (guide plus
// CARD_COMPLETENESS_ANALYSIS_MARGIN), i.e. well beyond the uploaded crop.
function cardSideDefinitions(guide, gray) {
  return {
    left: {
      start: { x: guide.x, y: guide.y },
      end: { x: guide.x, y: guide.y + guide.height },
      outward: { x: -1, y: 0 },
      outwardLimit: guide.x,
      inwardLimit: guide.width * CARD_INWARD_SEARCH,
      span: guide.width,
    },
    right: {
      start: { x: guide.x + guide.width, y: guide.y },
      end: { x: guide.x + guide.width, y: guide.y + guide.height },
      outward: { x: 1, y: 0 },
      outwardLimit: gray.width - 1 - (guide.x + guide.width),
      inwardLimit: guide.width * CARD_INWARD_SEARCH,
      span: guide.width,
    },
    top: {
      start: { x: guide.x, y: guide.y },
      end: { x: guide.x + guide.width, y: guide.y },
      outward: { x: 0, y: -1 },
      outwardLimit: guide.y,
      inwardLimit: guide.height * CARD_INWARD_SEARCH,
      span: guide.height,
    },
    bottom: {
      start: { x: guide.x, y: guide.y + guide.height },
      end: { x: guide.x + guide.width, y: guide.y + guide.height },
      outward: { x: 0, y: 1 },
      outwardLimit: gray.height - 1 - (guide.y + guide.height),
      inwardLimit: guide.height * CARD_INWARD_SEARCH,
      span: guide.height,
    },
  };
}

function grayAt(gray, x, y) {
  const column = Math.round(x);
  const row = Math.round(y);
  if (column < 0 || column >= gray.width || row < 0 || row >= gray.height) {
    return null;
  }
  return gray.data[row * gray.width + column];
}

// All border candidates of one sub-segment of a guide side. A candidate is an
// offset across the side where a continuous single-polarity brightness step
// runs along most of the sub-segment.
function subsegmentBorderCandidates(
  gray,
  side,
  index,
  fromProgress,
  toProgress,
) {
  const deltaX = side.end.x - side.start.x;
  const deltaY = side.end.y - side.start.y;
  const length = Math.hypot(deltaX, deltaY);
  const sampleCount = Math.max(
    8,
    Math.round((toProgress - fromProgress) * length),
  );
  const maximumOutward = Math.max(0, Math.floor(side.outwardLimit - 3));
  const maximumInward = Math.ceil(side.inwardLimit);
  const candidates = [];
  let run = null;
  for (let offset = maximumOutward; offset >= -maximumInward; offset -= 1) {
    let covered = 0;
    let positive = 0;
    let stepTotal = 0;
    for (let sample = 0; sample < sampleCount; sample += 1) {
      const progress =
        fromProgress +
        ((sample + 0.5) / sampleCount) * (toProgress - fromProgress);
      const x = side.start.x + deltaX * progress + side.outward.x * offset;
      const y = side.start.y + deltaY * progress + side.outward.y * offset;
      const outsideNear = grayAt(
        gray,
        x + side.outward.x * 1.5,
        y + side.outward.y * 1.5,
      );
      const outsideFar = grayAt(
        gray,
        x + side.outward.x * 3,
        y + side.outward.y * 3,
      );
      const insideNear = grayAt(
        gray,
        x - side.outward.x * 1.5,
        y - side.outward.y * 1.5,
      );
      const insideFar = grayAt(
        gray,
        x - side.outward.x * 3,
        y - side.outward.y * 3,
      );
      // Pixels outside the photo count as "no border here".
      if (
        outsideNear === null ||
        outsideFar === null ||
        insideNear === null ||
        insideFar === null
      ) {
        continue;
      }
      const step =
        (outsideNear + outsideFar) / 2 - (insideNear + insideFar) / 2;
      stepTotal += step;
      if (Math.abs(step) >= CARD_EDGE_MIN_STEP) {
        covered += 1;
        if (step > 0) positive += 1;
      }
    }
    const coverage = covered / sampleCount;
    const polarity =
      covered > 0 ? Math.max(positive, covered - positive) / covered : 0;
    const meanStep = stepTotal / sampleCount;
    const qualifies =
      coverage >= CARD_EDGE_MIN_COVERAGE &&
      polarity >= CARD_EDGE_MIN_POLARITY &&
      Math.abs(meanStep) >= CARD_EDGE_MIN_MEAN_STEP;
    if (qualifies) {
      const sign = Math.sign(meanStep);
      if (run && run.sign === sign && run.lastOffset === offset + 1) {
        run.lastOffset = offset;
      } else {
        run = {
          index,
          along: (fromProgress + toProgress) / 2,
          offset,
          lastOffset: offset,
          sign,
        };
        candidates.push(run);
      }
    } else {
      run = null;
    }
  }
  // The step operator reaches 3 px to either side, so a border yields a short
  // run of qualifying offsets centred on the true border position.
  return candidates.map(({ index, along, offset, lastOffset, sign }) => ({
    index,
    along,
    offset: (offset + lastOffset) / 2,
    sign,
  }));
}

function supportedCardLine(first, second, candidates, residualLimit) {
  const slope = (second.offset - first.offset) / (second.along - first.along);
  const intercept = first.offset - slope * first.along;
  const bestPerSubsegment = new Map();
  for (const candidate of candidates) {
    if (candidate.sign !== first.sign) continue;
    const residual = Math.abs(
      candidate.offset - (slope * candidate.along + intercept),
    );
    if (residual > residualLimit) continue;
    const previous = bestPerSubsegment.get(candidate.index);
    if (!previous || residual < previous.residual) {
      bestPerSubsegment.set(candidate.index, { candidate, residual });
    }
  }
  return [...bestPerSubsegment.values()].map(({ candidate }) => candidate);
}

function leastSquaresCardLine(points) {
  const count = points.length;
  const meanAlong =
    points.reduce((total, point) => total + point.along, 0) / count;
  const meanOffset =
    points.reduce((total, point) => total + point.offset, 0) / count;
  let numerator = 0;
  let denominator = 0;
  for (const point of points) {
    numerator += (point.along - meanAlong) * (point.offset - meanOffset);
    denominator += (point.along - meanAlong) ** 2;
  }
  const slope = denominator > 1e-9 ? numerator / denominator : 0;
  return { slope, intercept: meanOffset - slope * meanAlong };
}

// Outermost straight border per polarity that enough sub-segments support.
// Printed content inside the card (portrait frame, header text) therefore
// never replaces a border that lies further out, and isolated noise never
// forms a supported line. Each border also lists the distinct supported lines
// of the same polarity further in (`inner`, outermost first): a straight
// background edge outside the card (shadow, desk edge, mat) can be the
// outermost line, and the card border is then one of these.
function outermostSupportedCardBorders(candidates, residualLimit) {
  const bestBySign = new Map();
  const fittedBySign = new Map();
  for (let first = 0; first < candidates.length; first += 1) {
    for (let second = first + 1; second < candidates.length; second += 1) {
      const a = candidates[first];
      const b = candidates[second];
      if (a.index === b.index || a.sign !== b.sign) continue;
      const inliers = supportedCardLine(a, b, candidates, residualLimit);
      if (inliers.length < CARD_MIN_SUPPORTING_SUBSEGMENTS) continue;
      const fitted = leastSquaresCardLine(inliers);
      const outwardness = fitted.slope * 0.5 + fitted.intercept;
      const line = {
        ...fitted,
        outwardness,
        support: inliers.length,
        residual:
          inliers.reduce(
            (total, point) =>
              total +
              Math.abs(
                point.offset - (fitted.slope * point.along + fitted.intercept),
              ),
            0,
          ) / inliers.length,
        sign: a.sign,
      };
      if (!fittedBySign.has(a.sign)) fittedBySign.set(a.sign, []);
      fittedBySign.get(a.sign).push(line);
      const best = bestBySign.get(a.sign);
      if (
        !best ||
        outwardness > best.outwardness + residualLimit ||
        (Math.abs(outwardness - best.outwardness) <= residualLimit &&
          inliers.length > best.support)
      ) {
        bestBySign.set(a.sign, line);
      }
    }
  }
  for (const [sign, best] of bestBySign) {
    bestBySign.set(sign, {
      ...best,
      inner: distinctInnerCardLines(
        fittedBySign.get(sign),
        best.outwardness - residualLimit,
        residualLimit,
      ),
    });
  }
  return bestBySign;
}

// Groups the supported lines further in than `limit` into distinct lines
// (outermost first). Each group keeps its best supported, best fitting line,
// so a regular pattern (stripes, wood grain) does not stand in for a straight
// border with a slanted line through several of its edges.
function distinctInnerCardLines(lines, limit, residualLimit) {
  const inner = lines
    .filter((line) => line.outwardness < limit)
    .sort((left, right) => right.outwardness - left.outwardness);
  const groups = [];
  for (const line of inner) {
    const group = groups.at(-1);
    if (!group || line.outwardness < group.top - residualLimit) {
      groups.push({ top: line.outwardness, line });
    } else if (
      line.support > group.line.support ||
      (line.support === group.line.support &&
        line.residual < group.line.residual)
    ) {
      group.line = line;
    }
  }
  return groups.map(({ line }) => line);
}

function cardBorderLineInImage(side, line) {
  const point = (progress) => {
    const offset = line.slope * progress + line.intercept;
    return {
      x:
        side.start.x +
        (side.end.x - side.start.x) * progress +
        side.outward.x * offset,
      y:
        side.start.y +
        (side.end.y - side.start.y) * progress +
        side.outward.y * offset,
    };
  };
  return { start: point(0), end: point(1) };
}

const CARD_SIDE_NEIGHBOURS = Object.freeze({
  left: ['top', 'bottom'],
  right: ['top', 'bottom'],
  top: ['left', 'right'],
  bottom: ['left', 'right'],
});
const CARD_SIDE_CORNERS = Object.freeze({
  left: ['topLeft', 'bottomLeft'],
  right: ['topRight', 'bottomRight'],
  top: ['topLeft', 'topRight'],
  bottom: ['bottomLeft', 'bottomRight'],
});

function cardCornerName(side, neighbour) {
  const vertical = side === 'top' || side === 'bottom' ? side : neighbour;
  const horizontal = side === 'left' || side === 'right' ? side : neighbour;
  return `${vertical}${horizontal[0].toUpperCase()}${horizontal.slice(1)}`;
}

// Offset (outward from the guide side) of the uploaded crop minus its gap.
function cardCropLimitOffset(name, guide, output, borderGap) {
  const gapX = output.width * borderGap;
  const gapY = output.height * borderGap;
  if (name === 'left') return guide.x - (output.x + gapX);
  if (name === 'right') {
    return output.x + output.width - gapX - (guide.x + guide.width);
  }
  if (name === 'top') return guide.y - (output.y + gapY);
  return output.y + output.height - gapY - (guide.y + guide.height);
}

function cardSideProgress(side, point) {
  const deltaX = side.end.x - side.start.x;
  const deltaY = side.end.y - side.start.y;
  return (
    ((point.x - side.start.x) * deltaX + (point.y - side.start.y) * deltaY) /
    (deltaX * deltaX + deltaY * deltaY)
  );
}

function cardLineOffset(line, progress) {
  return line.slope * progress + line.intercept;
}

// Mean and standard deviation of the grey values `from`..`to` pixels outward
// of a border (negative values lie inside the card), sampled along the middle
// of the quad edge between `start` and `end`. `reach(base)` may cap `to` per
// sample.
function cardBandStatistics(
  gray,
  side,
  start,
  end,
  from,
  to,
  reach = () => to,
) {
  let total = 0;
  let squares = 0;
  let count = 0;
  for (let sample = 0; sample < CARD_STRIP_SAMPLES; sample += 1) {
    const share = 0.15 + (0.7 * (sample + 0.5)) / CARD_STRIP_SAMPLES;
    const base = {
      x: start.x + (end.x - start.x) * share,
      y: start.y + (end.y - start.y) * share,
    };
    const last = Math.min(to, reach(base));
    for (let distance = from; distance <= last; distance += 1) {
      const value = grayAt(
        gray,
        base.x + side.outward.x * distance,
        base.y + side.outward.y * distance,
      );
      if (value === null) continue;
      total += value;
      squares += value * value;
      count += 1;
    }
  }
  if (count < CARD_STRIP_SAMPLES) return null;
  const mean = total / count;
  return {
    mean,
    deviation: Math.sqrt(Math.max(0, squares / count - mean * mean)),
  };
}

// True when the neighbouring border runs on beyond the corner into the strip
// outside `side`: the brightness still steps across its extension, so the
// card itself continues there and the strip is not background.
function cardBorderContinuesIntoStrip(
  gray,
  side,
  neighbourSide,
  neighbourLine,
  corner,
  outerLine,
) {
  const far = lineIntersection(neighbourLine, outerLine);
  if (!far) return true;
  const length = Math.hypot(far.x - corner.x, far.y - corner.y);
  const directionX = (far.x - corner.x) / Math.max(length, 1e-9);
  const directionY = (far.y - corner.y) / Math.max(length, 1e-9);
  if (directionX * side.outward.x + directionY * side.outward.y <= 0) {
    return true;
  }
  const last = Math.min(
    length - CARD_STRIP_CLEARANCE,
    CARD_CORNER_START +
      Math.max(
        CARD_CORNER_MIN_REACH,
        (length - CARD_CORNER_START - CARD_STRIP_CLEARANCE) / 2,
      ),
  );
  const normal = neighbourSide.outward;
  let valid = 0;
  let continued = 0;
  for (let distance = CARD_CORNER_START; distance <= last; distance += 1) {
    const x = corner.x + directionX * distance;
    const y = corner.y + directionY * distance;
    const outsideNear = grayAt(gray, x + normal.x * 1.5, y + normal.y * 1.5);
    const outsideFar = grayAt(gray, x + normal.x * 3, y + normal.y * 3);
    const insideNear = grayAt(gray, x - normal.x * 1.5, y - normal.y * 1.5);
    const insideFar = grayAt(gray, x - normal.x * 3, y - normal.y * 3);
    if (
      outsideNear === null ||
      outsideFar === null ||
      insideNear === null ||
      insideFar === null
    ) {
      continue;
    }
    valid += 1;
    const step = (outsideNear + outsideFar) / 2 - (insideNear + insideFar) / 2;
    if (Math.abs(step) >= CARD_EDGE_MIN_STEP) continued += 1;
  }
  return valid < 3 || continued / valid >= CARD_CORNER_CONTINUATION_SHARE;
}

// Every skipped strip (between a side's outermost line and its chosen inner
// line) must be background:
// - the neighbouring borders stop at the corner instead of running on into
//   the strip (a cut card continues there),
// - the strip differs from the card just inside the chosen line in the
//   direction of the card's brightness step,
// - it is closer to the background beside the kept borders than to the card
//   just inside them.
// Without a kept border there is no such reference; the strips must then be
// one uniform surface around the card (a mat or wallet), unlike printed card
// content between a cut card's border and an inner line.
function cardStripsAreBackground(chosen, outermost, evaluation, context) {
  const { gray, sides } = context;
  const names = Object.keys(chosen);
  const band = (name, from, to, reach) => {
    const [start, end] = CARD_SIDE_CORNERS[name].map(
      (corner) => evaluation.quad[corner],
    );
    return cardBandStatistics(gray, sides[name], start, end, from, to, reach);
  };
  const references = names
    .filter((name) => chosen[name] === outermost[name])
    .map((name) => ({
      inside: band(name, -CARD_BAND_FAR, -CARD_BAND_NEAR),
      outside: band(name, CARD_BAND_NEAR, CARD_BAND_FAR),
    }))
    .filter(({ inside, outside }) => inside && outside);
  const average = (values) =>
    values.reduce((total, value) => total + value, 0) / values.length;
  const reference =
    references.length > 0
      ? {
          inside: average(references.map(({ inside }) => inside.mean)),
          outside: average(references.map(({ outside }) => outside.mean)),
        }
      : null;
  const stripMeans = [];
  for (const name of names.filter((side) => chosen[side] !== outermost[side])) {
    const side = sides[name];
    const outer = outermost[name];
    const inner = chosen[name];
    const strip = band(
      name,
      CARD_STRIP_CLEARANCE,
      Number.POSITIVE_INFINITY,
      (base) => {
        const progress = cardSideProgress(side, base);
        return (
          cardLineOffset(outer, progress) -
          cardLineOffset(inner, progress) -
          CARD_STRIP_CLEARANCE
        );
      },
    );
    const card = band(name, -CARD_BAND_FAR, -CARD_BAND_NEAR);
    if (!strip || !card) return false;
    if ((strip.mean - card.mean) * inner.sign < CARD_EDGE_MIN_MEAN_STEP) {
      return false;
    }
    if (reference) {
      if (
        Math.abs(strip.mean - reference.outside) >=
        Math.abs(strip.mean - reference.inside)
      ) {
        return false;
      }
    } else if (strip.deviation > CARD_UNIFORM_STRIP_DEVIATION) {
      return false;
    }
    const outerLine = cardBorderLineInImage(side, outer);
    for (const neighbour of CARD_SIDE_NEIGHBOURS[name]) {
      if (
        cardBorderContinuesIntoStrip(
          gray,
          side,
          sides[neighbour],
          evaluation.imageLines[neighbour],
          evaluation.quad[cardCornerName(name, neighbour)],
          outerLine,
        )
      ) {
        return false;
      }
    }
    stripMeans.push(strip.mean);
  }
  return (
    reference !== null ||
    Math.max(...stripMeans) - Math.min(...stripMeans) <=
      CARD_UNIFORM_STRIP_SPREAD
  );
}

// Quadrilateral from one border line per side, checked against the uploaded
// crop, the ID-1 aspect and the minimum size. `reason` is null when it fits.
function evaluateCardQuad(lines, context) {
  const { sides, guide, output, gray, image, aspectRatio, borderGap } = context;
  const support = Object.fromEntries(
    Object.entries(lines).map(([name, line]) => [name, line.support]),
  );
  const imageLines = Object.fromEntries(
    Object.entries(lines).map(([name, line]) => [
      name,
      cardBorderLineInImage(sides[name], line),
    ]),
  );
  const quad = {
    topLeft: lineIntersection(imageLines.top, imageLines.left),
    topRight: lineIntersection(imageLines.top, imageLines.right),
    bottomRight: lineIntersection(imageLines.bottom, imageLines.right),
    bottomLeft: lineIntersection(imageLines.bottom, imageLines.left),
  };
  if (Object.values(quad).some((point) => !point)) {
    return { reason: 'geometry' };
  }
  try {
    assertQuad(quad);
  } catch {
    return { reason: 'geometry' };
  }
  const gapX = output.width * borderGap;
  const gapY = output.height * borderGap;
  const inside = QUAD_POINT_NAMES.every((name) => {
    const point = quad[name];
    return (
      point.x >= output.x + gapX &&
      point.x <= output.x + output.width - gapX &&
      point.y >= output.y + gapY &&
      point.y <= output.y + output.height - gapY
    );
  });
  const distance = (first, second) =>
    Math.hypot(first.x - second.x, first.y - second.y);
  const cardWidth =
    (distance(quad.topLeft, quad.topRight) +
      distance(quad.bottomLeft, quad.bottomRight)) /
    2;
  const cardHeight =
    (distance(quad.topLeft, quad.bottomLeft) +
      distance(quad.topRight, quad.bottomRight)) /
    2;
  const detectedAspect = cardWidth / Math.max(1, cardHeight);
  const metrics = {
    support,
    consistentPolarity: context.consistentPolarity,
    detectedAspect,
    widthShare: cardWidth / guide.width,
    quad: mapQuad(quad, (point) => ({
      x: (point.x / gray.width) * image.width,
      y: (point.y / gray.height) * image.height,
    })),
  };
  let reason = null;
  if (!inside) reason = 'outside-crop';
  else if (
    Math.abs(detectedAspect - aspectRatio) / aspectRatio >
    CARD_ASPECT_TOLERANCE
  ) {
    reason = 'aspect';
  } else if (cardWidth < guide.width * CARD_MIN_GUIDE_SHARE) {
    reason = 'too-small';
  }
  return { reason, metrics, quad, imageLines };
}

// A straight background edge just outside a complete card (shadow, desk or
// table edge, a mat or wallet under the card, a plank seam, the edge of a
// sheet of paper) can show the same brightness step as the card border and is
// then the outermost line on its side; the quadrilateral leaves the uploaded
// crop although the card does not. Tries the inner lines of the sides,
// outermost first, and keeps a quadrilateral only if it fits and every
// skipped strip is background (cardStripsAreBackground). A cut card keeps
// its outermost lines: its neighbouring borders run on into the strip.
// Every line of the new quadrilateral must be a clean straight border (most
// sub-segments, small residual); spurious lines through printed text are
// not. A side keeps its outermost line only if no supported line of either
// polarity lies further out: otherwise that line may be the real (cut) card
// border and the kept line printed content, so nothing can be trusted.
function cardQuadBehindBackgroundEdges(outermost, bordersBySide, context) {
  const { guide, output, borderGap, sides } = context;
  const names = Object.keys(outermost);
  const clean = (line) =>
    line.support >= CARD_RESCUE_MIN_SUPPORT &&
    line.residual <= CARD_RESCUE_MAX_RESIDUAL;
  const options = names.map((name) => {
    const line = outermost[name];
    const residualLimit = sides[name].span * CARD_LINE_RESIDUAL + 1.5;
    const trusted =
      clean(line) &&
      [...bordersBySide[name].values()].every(
        (other) => other.outwardness <= line.outwardness + residualLimit,
      );
    const limit = cardCropLimitOffset(name, guide, output, borderGap);
    const inner = (bordersBySide[name].get(line.sign)?.inner ?? [])
      .filter((candidate) => candidate.outwardness <= limit && clean(candidate))
      .slice(0, CARD_MAX_INNER_BORDERS);
    return trusted ? [line, ...inner] : [null, ...inner];
  });
  const combinations = [];
  const collect = (index, choice, depth) => {
    if (index === names.length) {
      if (depth > 0) combinations.push({ choice: [...choice], depth });
      return;
    }
    for (let option = 0; option < options[index].length; option += 1) {
      if (!options[index][option]) continue;
      choice.push(option);
      collect(index + 1, choice, depth + option);
      choice.pop();
    }
  };
  collect(0, [], 0);
  combinations.sort((left, right) => left.depth - right.depth);
  let checked = 0;
  for (const { choice } of combinations) {
    const chosen = Object.fromEntries(
      names.map((name, index) => [name, options[index][choice[index]]]),
    );
    const evaluation = evaluateCardQuad(chosen, context);
    if (evaluation.reason !== null) continue;
    checked += 1;
    if (checked > CARD_MAX_BACKGROUND_CHECKS) break;
    if (cardStripsAreBackground(chosen, outermost, evaluation, context)) {
      return {
        ...evaluation,
        metrics: {
          ...evaluation.metrics,
          backgroundEdges: names.filter(
            (name) => chosen[name] !== outermost[name],
          ),
        },
      };
    }
  }
  return null;
}

/**
 * Whole-card check for ID-1 card captures. `image` is the analysed region
 * (guide plus CARD_COMPLETENESS_ANALYSIS_MARGIN); `guideRect` and
 * `outputRect` (the uploaded crop) are given in its pixel coordinates.
 * The card is complete only if all four borders are found, their polarity is
 * consistent, the corner quadrilateral is plausible for an ID-1 card and lies
 * inside the uploaded crop with a small gap. This is a geometric check, not a
 * document-type check.
 */
export function analyzeCardCompleteness(
  image,
  {
    guideRect,
    outputRect,
    aspectRatio = ID_CARD_ASPECT_RATIO,
    borderGap = CARD_BORDER_GAP,
    analysisLongEdge = CARD_ANALYSIS_LONG_EDGE,
  } = {},
) {
  assertImageShape(image);
  assertRect(guideRect, 'Der Scanrahmen ist ungültig.');
  assertRect(outputRect, 'Der Bildausschnitt ist ungültig.');
  const gray = grayscaleGrid(image, analysisLongEdge);
  try {
    return cardCompletenessInGray(gray, image, {
      guideRect,
      outputRect,
      aspectRatio,
      borderGap,
    });
  } finally {
    gray.data.fill(0);
  }
}

// One border line per side for the given card polarity, checked as a
// quadrilateral (with the background-edge rescue). `failure` is set when the
// lines cannot form a card at all.
function cardPolarityEvaluation(
  cardSign,
  bordersBySide,
  context,
  { rescue = true } = {},
) {
  const lines = {};
  const support = {};
  for (const [name, borders] of Object.entries(bordersBySide)) {
    const line =
      borders.get(cardSign) ||
      [...borders.values()].sort(
        (left, right) => right.outwardness - left.outwardness,
      )[0];
    support[name] = line?.support ?? 0;
    if (line) lines[name] = line;
  }
  const missing = Object.keys(context.sides).filter((name) => !lines[name]);
  if (missing.length > 0) {
    return { support, failure: { reason: 'edge-missing', extra: { missing } } };
  }
  const signs = Object.values(lines).map((line) => line.sign);
  const consistentPolarity = Math.max(
    signs.filter((sign) => sign > 0).length,
    signs.filter((sign) => sign < 0).length,
  );
  if (consistentPolarity < 3) {
    return {
      support,
      failure: { reason: 'polarity', extra: { consistentPolarity } },
    };
  }
  const quadContext = { ...context, consistentPolarity };
  let evaluation = evaluateCardQuad(lines, quadContext);
  if (
    rescue &&
    (evaluation.reason === 'outside-crop' || evaluation.reason === 'aspect')
  ) {
    evaluation =
      cardQuadBehindBackgroundEdges(lines, bordersBySide, quadContext) ??
      evaluation;
  }
  return { support, lines, evaluation };
}

// Both polarities on every side, the outer one taken as the card border. A
// light card on a darker holder, wallet or mat on a lighter desk looks like
// a framed card: the outer lines are then the holder edge, which leaves the
// crop. The inner polarity is the card only if its own quadrilateral fits
// and the strip between the two polarities is one uniform surface that
// differs from the card (cardStripsAreBackground). A thin printed rim (no
// strip on any side) and a wide colour band flush with one edge (inner
// quadrilateral clearly off ID-1) keep the outer border. A plain print-free
// margin around a straight-edged panel can still pass when the card is too
// close; ID cards, residence permits, driving licences, health and bank
// cards are printed up to the edge, so only badge-like cards look like that.
// A tighter aspect rule was tried and refused complete cards on a holder at
// ordinary phone tilt.
function cardPolarityOnTie(outerSign, outer, bordersBySide, context) {
  const reason = outer.evaluation?.reason;
  if (reason !== 'outside-crop' && reason !== 'aspect') return outer;
  const inner = cardPolarityEvaluation(-outerSign, bordersBySide, context, {
    rescue: false,
  });
  if (inner.failure || inner.evaluation.reason !== null) return outer;
  const aspectError = ({ metrics }) =>
    Math.abs(metrics.detectedAspect - context.aspectRatio) /
    context.aspectRatio;
  if (aspectError(inner.evaluation) > CARD_TIE_MAX_ASPECT_ERROR) return outer;
  // A side whose inner-polarity line is already outermost (the holder ends
  // beyond the photo there) keeps it as a reference border.
  const outermost = Object.fromEntries(
    Object.entries(inner.lines).map(([name, line]) => {
      const other = outer.lines[name];
      const residualLimit = context.sides[name].span * CARD_LINE_RESIDUAL + 1.5;
      return [
        name,
        other && other.outwardness > line.outwardness + residualLimit
          ? other
          : line,
      ];
    }),
  );
  // At least one side must show the strip between the two polarities;
  // otherwise nothing tells a holder from a thin printed rim.
  if (
    Object.keys(outermost).every(
      (name) => outermost[name] === inner.lines[name],
    )
  ) {
    return outer;
  }
  const quadContext = {
    ...context,
    consistentPolarity: inner.evaluation.metrics.consistentPolarity,
  };
  return cardStripsAreBackground(
    inner.lines,
    outermost,
    inner.evaluation,
    quadContext,
  )
    ? inner
    : outer;
}

function cardCompletenessInGray(
  gray,
  image,
  { guideRect, outputRect, aspectRatio, borderGap },
) {
  const guide = normalizedRect(
    guideRect,
    image.width,
    image.height,
    gray.width,
    gray.height,
  );
  const output = normalizedRect(
    outputRect,
    image.width,
    image.height,
    gray.width,
    gray.height,
  );
  const sides = cardSideDefinitions(guide, gray);
  const bordersBySide = {};
  for (const [name, side] of Object.entries(sides)) {
    const candidates = [];
    for (let index = 0; index < CARD_SUBSEGMENTS; index += 1) {
      const from = 0.05 + (index / CARD_SUBSEGMENTS) * 0.9;
      const to = 0.05 + ((index + 1) / CARD_SUBSEGMENTS) * 0.9;
      candidates.push(
        ...subsegmentBorderCandidates(gray, side, index, from, to),
      );
    }
    const residualLimit = side.span * CARD_LINE_RESIDUAL + 1.5;
    bordersBySide[name] = outermostSupportedCardBorders(
      candidates,
      residualLimit,
    );
  }
  // Card polarity: the brightness step (background minus card) found on most
  // sides. A background object next to the card usually shows the opposite
  // step at its near edge and is ignored on that side; one with the same
  // step is handled by cardQuadBehindBackgroundEdges. On a tie (printed
  // content near every border, or a darker holder under a light card, shows
  // the other step too) the card border is the polarity that lies outermost
  // on more sides; see cardPolarityOnTie for the holder case.
  const sidesWithSign = (sign) =>
    Object.values(bordersBySide).filter((borders) => borders.has(sign)).length;
  const outermostSidesWithSign = (sign) =>
    Object.values(bordersBySide).filter(
      (borders) =>
        borders.has(sign) &&
        (!borders.has(-sign) ||
          borders.get(sign).outwardness > borders.get(-sign).outwardness),
    ).length;
  const tie = sidesWithSign(1) === sidesWithSign(-1);
  const [positive, negative] = tie
    ? [outermostSidesWithSign(1), outermostSidesWithSign(-1)]
    : [sidesWithSign(1), sidesWithSign(-1)];
  const context = {
    sides,
    guide,
    output,
    gray,
    image,
    aspectRatio,
    borderGap,
  };
  const outerSign = positive > negative ? 1 : -1;
  const outer = cardPolarityEvaluation(outerSign, bordersBySide, context);
  const { support, failure, evaluation } = tie
    ? cardPolarityOnTie(outerSign, outer, bordersBySide, context)
    : outer;
  const reject = (reason, extra = {}) => ({
    accepted: false,
    status: 'card-incomplete',
    reason,
    message: CARD_INCOMPLETE_MESSAGE,
    metrics: { support, ...extra },
  });
  if (failure) return reject(failure.reason, failure.extra);
  if (evaluation.reason === 'geometry') return reject('geometry');
  if (evaluation.reason === 'too-small') {
    return {
      ...reject('too-small', evaluation.metrics),
      message: CARD_TOO_SMALL_MESSAGE,
    };
  }
  if (evaluation.reason) return reject(evaluation.reason, evaluation.metrics);
  return {
    accepted: true,
    status: 'accepted',
    reason: null,
    message: 'Karte vollständig im Bild.',
    metrics: evaluation.metrics,
  };
}

function calculateQualityMetrics(image, grayscale) {
  const insetX = Math.max(1, Math.floor(grayscale.width * 0.02));
  const insetY = Math.max(1, Math.floor(grayscale.height * 0.02));
  const tileColumns = 12;
  const tileRows = 8;
  const tileSamples = new Uint32Array(tileColumns * tileRows);
  const tileClippedLight = new Uint32Array(tileColumns * tileRows);
  let samples = 0;
  let sum = 0;
  let squareSum = 0;
  let clippedDark = 0;
  let clippedLight = 0;

  for (let y = insetY; y < grayscale.height - insetY; y += 1) {
    for (let x = insetX; x < grayscale.width - insetX; x += 1) {
      const value = grayscale.data[y * grayscale.width + x];
      sum += value;
      squareSum += value * value;
      if (value <= 12) clippedDark += 1;
      if (value >= 250) clippedLight += 1;
      samples += 1;
      const tileX = Math.min(
        tileColumns - 1,
        Math.floor((x * tileColumns) / grayscale.width),
      );
      const tileY = Math.min(
        tileRows - 1,
        Math.floor((y * tileRows) / grayscale.height),
      );
      const tileIndex = tileY * tileColumns + tileX;
      tileSamples[tileIndex] += 1;
      if (value >= 250) tileClippedLight[tileIndex] += 1;
    }
  }

  const brightness = samples > 0 ? sum / samples : 0;
  const variance =
    samples > 0 ? squareSum / samples - brightness * brightness : 0;
  const contrast = Math.sqrt(Math.max(0, variance));
  let laplaceSamples = 0;
  let laplaceSum = 0;
  let laplaceSquareSum = 0;
  for (let y = 1; y < grayscale.height - 1; y += 1) {
    for (let x = 1; x < grayscale.width - 1; x += 1) {
      const index = y * grayscale.width + x;
      const laplace =
        grayscale.data[index - 1] +
        grayscale.data[index + 1] +
        grayscale.data[index - grayscale.width] +
        grayscale.data[index + grayscale.width] -
        grayscale.data[index] * 4;
      laplaceSum += laplace;
      laplaceSquareSum += laplace * laplace;
      laplaceSamples += 1;
    }
  }
  const laplaceMean = laplaceSamples > 0 ? laplaceSum / laplaceSamples : 0;
  const laplaceVariance =
    laplaceSamples > 0
      ? laplaceSquareSum / laplaceSamples - laplaceMean * laplaceMean
      : 0;
  let glare = 0;
  for (let index = 0; index < tileSamples.length; index += 1) {
    if (tileSamples[index] === 0) continue;
    glare = Math.max(glare, tileClippedLight[index] / tileSamples[index]);
  }
  return {
    width: image.width,
    height: image.height,
    longEdge: Math.max(image.width, image.height),
    shortEdge: Math.min(image.width, image.height),
    brightness,
    contrast,
    sharpness: Math.sqrt(Math.max(0, laplaceVariance)),
    clippedDark: samples > 0 ? clippedDark / samples : 1,
    clippedLight: samples > 0 ? clippedLight / samples : 1,
    glare,
  };
}

function resemblesLocalizedSecurityStrip(grayscale, clippedLightRatio) {
  if (
    clippedLightRatio <= MIN_GLOBAL_GLARE_SUPPORT ||
    clippedLightRatio > MAX_SECURITY_STRIP_GLARE_SUPPORT
  ) {
    return false;
  }
  const insetX = Math.max(1, Math.floor(grayscale.width * 0.02));
  const insetY = Math.max(1, Math.floor(grayscale.height * 0.02));
  const mask = new Uint8Array(grayscale.width * grayscale.height);
  let totalClippedLight = 0;
  for (let y = insetY; y < grayscale.height - insetY; y += 1) {
    for (let x = insetX; x < grayscale.width - insetX; x += 1) {
      const index = y * grayscale.width + x;
      if (grayscale.data[index] < 250) continue;
      mask[index] = 1;
      totalClippedLight += 1;
    }
  }
  if (totalClippedLight === 0) return false;

  const queue = new Int32Array(mask.length);
  let largest = null;
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== 1) continue;
    let read = 0;
    let write = 0;
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumYY = 0;
    let sumXY = 0;
    queue[write] = start;
    write += 1;
    mask[start] = 2;
    while (read < write) {
      const index = queue[read];
      read += 1;
      const y = Math.floor(index / grayscale.width);
      const x = index - y * grayscale.width;
      const normalizedX = (x + 0.5) / grayscale.width;
      const normalizedY = (y + 0.5) / grayscale.height;
      count += 1;
      sumX += normalizedX;
      sumY += normalizedY;
      sumXX += normalizedX * normalizedX;
      sumYY += normalizedY * normalizedY;
      sumXY += normalizedX * normalizedY;
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        const neighborY = y + offsetY;
        if (neighborY < insetY || neighborY >= grayscale.height - insetY) {
          continue;
        }
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          if (offsetX === 0 && offsetY === 0) continue;
          const neighborX = x + offsetX;
          if (neighborX < insetX || neighborX >= grayscale.width - insetX) {
            continue;
          }
          const neighborIndex = neighborY * grayscale.width + neighborX;
          if (mask[neighborIndex] !== 1) continue;
          mask[neighborIndex] = 2;
          queue[write] = neighborIndex;
          write += 1;
        }
      }
    }
    if (!largest || count > largest.count) {
      largest = { count, sumX, sumY, sumXX, sumYY, sumXY };
    }
  }
  mask.fill(0);
  if (!largest || largest.count < 2) return false;

  const meanX = largest.sumX / largest.count;
  const meanY = largest.sumY / largest.count;
  const varianceX = Math.max(0, largest.sumXX / largest.count - meanX * meanX);
  const varianceY = Math.max(0, largest.sumYY / largest.count - meanY * meanY);
  const covariance = largest.sumXY / largest.count - meanX * meanY;
  const halfTrace = (varianceX + varianceY) / 2;
  const eigenDistance = Math.sqrt(
    ((varianceX - varianceY) / 2) ** 2 + covariance ** 2,
  );
  const majorExtent = Math.sqrt(Math.max(0, halfTrace + eigenDistance) * 12);
  const minorExtent = Math.sqrt(Math.max(0, halfTrace - eigenDistance) * 12);
  const aspectRatio =
    majorExtent /
    Math.max(minorExtent, 1 / Math.max(grayscale.width, grayscale.height));
  return (
    largest.count / totalClippedLight >= MIN_SECURITY_STRIP_COMPONENT_SHARE &&
    aspectRatio >= MIN_SECURITY_STRIP_ASPECT_RATIO &&
    majorExtent >= MIN_SECURITY_STRIP_MAJOR_EXTENT &&
    minorExtent <= MAX_SECURITY_STRIP_MINOR_EXTENT
  );
}

function qualityResult(status, message, metrics) {
  return {
    accepted: status === 'accepted' || status === 'accepted-with-glare',
    status,
    message,
    metrics,
  };
}

/** Mirrors lib/mobile-id-capture-quality.ts for browser-side early rejection. */
export function analyzeCaptureQuality(
  image,
  {
    minimumLongEdge = CAPTURE_MIN_LONG_EDGE,
    minimumShortEdge = CAPTURE_MIN_SHORT_EDGE,
    minimumSharpness = MIN_LAPLACIAN_SHARPNESS,
    tolerateLocalizedSecurityReflection = false,
  } = {},
) {
  assertImageShape(image);
  const grayscale = grayscaleGrid(image);
  const metrics = calculateQualityMetrics(image, grayscale);
  const localizedGlare =
    metrics.clippedLight > MIN_GLOBAL_GLARE_SUPPORT &&
    metrics.glare > MAX_GLARE_TILE;
  const toleratedSecurityStrip =
    tolerateLocalizedSecurityReflection &&
    localizedGlare &&
    resemblesLocalizedSecurityStrip(grayscale, metrics.clippedLight);
  // The rear-side security foil creates fragmented torch highlights in real
  // captures. Geometry alone cannot tell those apart from hidden text. Keep
  // global washout blocking, but let bounded rear-side glare reach the human
  // preview with a warning instead of rejecting a readable document.
  const localizedGlareForReview =
    tolerateLocalizedSecurityReflection &&
    localizedGlare &&
    metrics.clippedLight <= MAX_CLIPPED_LIGHT;
  grayscale.data.fill(0);
  if (
    metrics.longEdge < minimumLongEdge ||
    metrics.shortEdge < minimumShortEdge
  ) {
    return qualityResult(
      'resolution',
      'Die Aufnahme ist zu klein. Bitte das Dokument etwas näher aufnehmen.',
      metrics,
    );
  }
  if (metrics.brightness < MIN_BRIGHTNESS) {
    return qualityResult(
      'lighting',
      'Die Aufnahme ist zu dunkel. Bitte gleichmäßiger beleuchten.',
      metrics,
    );
  }
  if (metrics.brightness > MAX_BRIGHTNESS) {
    return qualityResult(
      'lighting',
      'Die Aufnahme ist zu hell. Bitte direkte Beleuchtung vermeiden.',
      metrics,
    );
  }
  if (metrics.clippedDark > MAX_CLIPPED_DARK) {
    return qualityResult(
      'lighting',
      'Zu viele Bereiche sind schwarz. Bitte die Beleuchtung ändern.',
      metrics,
    );
  }
  if (
    metrics.clippedLight > MAX_CLIPPED_LIGHT ||
    (localizedGlare && !localizedGlareForReview)
  ) {
    return qualityResult(
      'glare',
      'Die Spiegelung verdeckt zu große Bereiche. Bitte den Winkel oder das Licht leicht ändern.',
      metrics,
    );
  }
  if (metrics.contrast < MIN_CONTRAST) {
    return qualityResult(
      'contrast',
      'Der Kontrast ist zu gering. Bitte Licht oder Untergrund ändern.',
      metrics,
    );
  }
  if (metrics.sharpness < minimumSharpness) {
    return qualityResult(
      'sharpness',
      'Die Aufnahme ist unscharf. Bitte ruhig halten und fokussieren.',
      metrics,
    );
  }
  if (localizedGlareForReview && !toleratedSecurityStrip) {
    return qualityResult(
      'accepted-with-glare',
      'Spiegelung erkannt. Bitte in der Vorschau prüfen, ob alle Angaben vollständig lesbar sind.',
      metrics,
    );
  }
  return qualityResult(
    'accepted',
    'Technische Qualitätsprüfung bestanden.',
    metrics,
  );
}

/**
 * A restrained scan-like tone adjustment. It only changes existing pixel
 * values; it performs no OCR, generative fill or reconstruction of text.
 */
export function enhanceScanPixels(image) {
  assertImageShape(image);
  if (image.data.length !== image.width * image.height * 4) {
    throw new TypeError('Die Scan-Optimierung benötigt RGBA-Pixel.');
  }
  for (let offset = 0; offset < image.data.length; offset += 4) {
    const red = image.data[offset];
    const green = image.data[offset + 1];
    const blue = image.data[offset + 2];
    const luma = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    for (let channel = 0; channel < 3; channel += 1) {
      const original = image.data[offset + channel];
      const softlyDesaturated = luma + (original - luma) * 0.94;
      image.data[offset + channel] = clamp(
        Math.round(128 + (softlyDesaturated - 128) * 1.06),
        0,
        255,
      );
    }
  }
  return image;
}

export function coverSourceRect(
  sourceWidth,
  sourceHeight,
  viewWidth,
  viewHeight,
) {
  if (
    ![sourceWidth, sourceHeight, viewWidth, viewHeight].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  ) {
    throw new TypeError('Die Kameraabmessungen sind ungültig.');
  }
  const sourceRatio = sourceWidth / sourceHeight;
  const viewRatio = viewWidth / viewHeight;
  if (sourceRatio > viewRatio) {
    const width = sourceHeight * viewRatio;
    return { x: (sourceWidth - width) / 2, y: 0, width, height: sourceHeight };
  }
  const height = sourceWidth / viewRatio;
  return { x: 0, y: (sourceHeight - height) / 2, width: sourceWidth, height };
}

/** Returns the uncropped camera image inside an object-fit: contain view. */
export function containViewRect(
  sourceWidth,
  sourceHeight,
  viewWidth,
  viewHeight,
) {
  if (
    ![sourceWidth, sourceHeight, viewWidth, viewHeight].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  ) {
    throw new TypeError('Die Kameraabmessungen sind ungültig.');
  }
  const sourceRatio = sourceWidth / sourceHeight;
  const viewRatio = viewWidth / viewHeight;
  if (sourceRatio > viewRatio) {
    const height = viewWidth / sourceRatio;
    return { x: 0, y: (viewHeight - height) / 2, width: viewWidth, height };
  }
  const width = viewHeight * sourceRatio;
  return { x: (viewWidth - width) / 2, y: 0, width, height: viewHeight };
}

/** Maps the fixed on-screen guide to the exact pixels visible behind it. */
export function guideCropInSource(
  guideRect,
  sourceWidth,
  sourceHeight,
  viewWidth,
  viewHeight,
) {
  if (
    !guideRect ||
    ![guideRect.x, guideRect.y, guideRect.width, guideRect.height].every(
      Number.isFinite,
    ) ||
    guideRect.width <= 0 ||
    guideRect.height <= 0
  ) {
    throw new TypeError('Der Scanrahmen ist ungültig.');
  }
  const cameraView = containViewRect(
    sourceWidth,
    sourceHeight,
    viewWidth,
    viewHeight,
  );
  const epsilon = 0.5;
  if (
    guideRect.x < cameraView.x - epsilon ||
    guideRect.y < cameraView.y - epsilon ||
    guideRect.x + guideRect.width > cameraView.x + cameraView.width + epsilon ||
    guideRect.y + guideRect.height > cameraView.y + cameraView.height + epsilon
  ) {
    throw new TypeError('Der Scanrahmen liegt außerhalb des Kamerabilds.');
  }
  return {
    x: ((guideRect.x - cameraView.x) / cameraView.width) * sourceWidth,
    y: ((guideRect.y - cameraView.y) / cameraView.height) * sourceHeight,
    width: (guideRect.width / cameraView.width) * sourceWidth,
    height: (guideRect.height / cameraView.height) * sourceHeight,
  };
}

/** Maps every visible guide corner to the corresponding camera-source pixel. */
export function guideQuadInSource(
  guideQuad,
  sourceWidth,
  sourceHeight,
  viewWidth,
  viewHeight,
) {
  assertQuad(guideQuad);
  const bounds = quadBounds(guideQuad);
  const cameraView = containViewRect(
    sourceWidth,
    sourceHeight,
    viewWidth,
    viewHeight,
  );
  const epsilon = 0.5;
  if (
    bounds.x < cameraView.x - epsilon ||
    bounds.y < cameraView.y - epsilon ||
    bounds.x + bounds.width > cameraView.x + cameraView.width + epsilon ||
    bounds.y + bounds.height > cameraView.y + cameraView.height + epsilon
  ) {
    throw new TypeError('Das Scanviereck liegt außerhalb des Kamerabilds.');
  }
  return mapQuad(guideQuad, (point) => ({
    x: ((point.x - cameraView.x) / cameraView.width) * sourceWidth,
    y: ((point.y - cameraView.y) / cameraView.height) * sourceHeight,
  }));
}

function positiveInteger(value, fallback, message) {
  const candidate = value === undefined ? fallback : value;
  if (!Number.isInteger(candidate) || candidate <= 0 || candidate > 64) {
    throw new TypeError(message);
  }
  return candidate;
}

/**
 * Builds a triangle mesh that maps a perspective source quadrilateral onto a
 * flat output rectangle. Keeping this part pure makes browser drawing easy to
 * test without a DOM or camera.
 */
export function perspectiveRectificationMesh(
  sourceQuad,
  outputWidth,
  outputHeight,
  options = {},
) {
  assertQuad(sourceQuad);
  if (
    !Number.isFinite(outputWidth) ||
    !Number.isFinite(outputHeight) ||
    outputWidth <= 0 ||
    outputHeight <= 0
  ) {
    throw new TypeError('Die Ausgabeabmessungen sind ungültig.');
  }
  const columns = positiveInteger(
    options.columns,
    12,
    'Die Spaltenzahl der Entzerrung ist ungültig.',
  );
  const rows = positiveInteger(
    options.rows,
    Math.max(1, Math.round((columns * outputHeight) / outputWidth)),
    'Die Zeilenzahl der Entzerrung ist ungültig.',
  );
  const projectiveMap = projectiveMapForQuad(sourceQuad);
  const triangles = [];
  for (let row = 0; row < rows; row += 1) {
    const verticalStart = row / rows;
    const verticalEnd = (row + 1) / rows;
    const outputTop = verticalStart * outputHeight;
    const outputBottom = verticalEnd * outputHeight;
    for (let column = 0; column < columns; column += 1) {
      const horizontalStart = column / columns;
      const horizontalEnd = (column + 1) / columns;
      const outputLeft = horizontalStart * outputWidth;
      const outputRight = horizontalEnd * outputWidth;
      const sourceTopLeft = mapProjectivePoint(
        projectiveMap,
        horizontalStart,
        verticalStart,
      );
      const sourceTopRight = mapProjectivePoint(
        projectiveMap,
        horizontalEnd,
        verticalStart,
      );
      const sourceBottomRight = mapProjectivePoint(
        projectiveMap,
        horizontalEnd,
        verticalEnd,
      );
      const sourceBottomLeft = mapProjectivePoint(
        projectiveMap,
        horizontalStart,
        verticalEnd,
      );
      const outputTopLeft = { x: outputLeft, y: outputTop };
      const outputTopRight = { x: outputRight, y: outputTop };
      const outputBottomRight = { x: outputRight, y: outputBottom };
      const outputBottomLeft = { x: outputLeft, y: outputBottom };
      triangles.push(
        {
          source: [sourceTopLeft, sourceTopRight, sourceBottomRight],
          destination: [outputTopLeft, outputTopRight, outputBottomRight],
        },
        {
          source: [sourceTopLeft, sourceBottomRight, sourceBottomLeft],
          destination: [outputTopLeft, outputBottomRight, outputBottomLeft],
        },
      );
    }
  }
  return { columns, rows, triangles };
}

function affineTransformBetweenTriangles(source, destination) {
  const [first, second, third] = source;
  const [mappedFirst, mappedSecond, mappedThird] = destination;
  const determinant =
    first.x * (second.y - third.y) +
    second.x * (third.y - first.y) +
    third.x * (first.y - second.y);
  if (Math.abs(determinant) <= 1e-10) {
    throw new TypeError('Das Scanviereck kann nicht entzerrt werden.');
  }
  const coefficients = (firstValue, secondValue, thirdValue) => ({
    x:
      (firstValue * (second.y - third.y) +
        secondValue * (third.y - first.y) +
        thirdValue * (first.y - second.y)) /
      determinant,
    y:
      (firstValue * (third.x - second.x) +
        secondValue * (first.x - third.x) +
        thirdValue * (second.x - first.x)) /
      determinant,
    offset:
      (firstValue * (second.x * third.y - third.x * second.y) +
        secondValue * (third.x * first.y - first.x * third.y) +
        thirdValue * (first.x * second.y - second.x * first.y)) /
      determinant,
  });
  const horizontal = coefficients(mappedFirst.x, mappedSecond.x, mappedThird.x);
  const vertical = coefficients(mappedFirst.y, mappedSecond.y, mappedThird.y);
  return [
    horizontal.x,
    vertical.x,
    horizontal.y,
    vertical.y,
    horizontal.offset,
    vertical.offset,
  ];
}

/**
 * Rectifies a perspective quadrilateral with the standard Canvas 2D API.
 * The destination context should belong to an output canvas of the requested
 * dimensions. A future portrait capture can continue to use the dedicated
 * rectangular helper instead.
 */
export function drawPerspectiveQuadAsRectangle(
  context,
  source,
  sourceQuad,
  outputWidth,
  outputHeight,
  options = {},
) {
  const requiredMethods = [
    'save',
    'restore',
    'beginPath',
    'moveTo',
    'lineTo',
    'closePath',
    'clip',
    'transform',
    'drawImage',
  ];
  if (
    !context ||
    !source ||
    requiredMethods.some((method) => typeof context[method] !== 'function')
  ) {
    throw new TypeError('Der Zeichenkontext für die Entzerrung ist ungültig.');
  }
  const mesh = perspectiveRectificationMesh(
    sourceQuad,
    outputWidth,
    outputHeight,
    options,
  );
  for (const triangle of mesh.triangles) {
    context.save();
    context.beginPath();
    context.moveTo(triangle.destination[0].x, triangle.destination[0].y);
    context.lineTo(triangle.destination[1].x, triangle.destination[1].y);
    context.lineTo(triangle.destination[2].x, triangle.destination[2].y);
    context.closePath();
    context.clip();
    context.transform(
      ...affineTransformBetweenTriangles(triangle.source, triangle.destination),
    );
    context.drawImage(source, 0, 0);
    context.restore();
  }
  return {
    columns: mesh.columns,
    rows: mesh.rows,
    triangleCount: mesh.triangles.length,
  };
}

/** Expands rather than shrinks so detected card edges are never cut away. */
export function normalizedIdCrop(
  box,
  frameWidth,
  frameHeight,
  margin = 0.018,
  orientation = 'landscape',
  landscapeAspectRatio = ID_CARD_ASPECT_RATIO,
) {
  if (orientation !== 'landscape' && orientation !== 'portrait') {
    throw new TypeError('Die Ausweisausrichtung ist ungültig.');
  }
  if (!Number.isFinite(landscapeAspectRatio) || landscapeAspectRatio <= 1) {
    throw new TypeError('Das Dokumentenformat ist ungültig.');
  }
  const targetAspect =
    orientation === 'portrait'
      ? 1 / landscapeAspectRatio
      : landscapeAspectRatio;
  let width = box.width * (1 + margin * 2);
  let height = box.height * (1 + margin * 2);
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  if (width / height > targetAspect) height = width / targetAspect;
  else width = height * targetAspect;
  const fitScale = Math.min(1, frameWidth / width, frameHeight / height);
  width *= fitScale;
  height *= fitScale;
  const x = clamp(centerX - width / 2, 0, frameWidth - width);
  const y = clamp(centerY - height / 2, 0, frameHeight - height);
  return { x, y, width, height };
}

/**
 * Geometry shared by the live gate and the frozen photo: `output` (the
 * upload) is the guide plus CARD_CAPTURE_OUTPUT_MARGIN at the same ID-1
 * aspect; `region` (the analysed area) is the guide plus
 * CARD_COMPLETENESS_ANALYSIS_MARGIN, clamped to the camera frame and always
 * containing `output`. It may reach beyond the visible camera stage.
 */
export function cardCompletenessLayout(
  guideInSource,
  sourceWidth,
  sourceHeight,
  aspectRatio = ID_CARD_ASPECT_RATIO,
) {
  assertRect(guideInSource, 'Der Scanrahmen ist ungültig.');
  if (
    !Number.isFinite(sourceWidth) ||
    !Number.isFinite(sourceHeight) ||
    sourceWidth <= 0 ||
    sourceHeight <= 0
  ) {
    throw new TypeError('Die Bildabmessungen sind ungültig.');
  }
  const output = normalizedIdCrop(
    guideInSource,
    sourceWidth,
    sourceHeight,
    CARD_CAPTURE_OUTPUT_MARGIN,
    'landscape',
    aspectRatio,
  );
  const marginX = guideInSource.width * CARD_COMPLETENESS_ANALYSIS_MARGIN;
  const marginY = guideInSource.height * CARD_COMPLETENESS_ANALYSIS_MARGIN;
  const left = Math.max(0, Math.min(output.x, guideInSource.x - marginX));
  const top = Math.max(0, Math.min(output.y, guideInSource.y - marginY));
  const right = Math.min(
    sourceWidth,
    Math.max(
      output.x + output.width,
      guideInSource.x + guideInSource.width + marginX,
    ),
  );
  const bottom = Math.min(
    sourceHeight,
    Math.max(
      output.y + output.height,
      guideInSource.y + guideInSource.height + marginY,
    ),
  );
  return {
    output,
    region: { x: left, y: top, width: right - left, height: bottom - top },
  };
}

export function portraitCaptureLayout(
  crop,
  maximumLongEdge = 2_400,
  landscapeAspectRatio = ID_CARD_ASPECT_RATIO,
) {
  if (
    !crop ||
    !Number.isFinite(crop.width) ||
    !Number.isFinite(crop.height) ||
    crop.width <= 0 ||
    crop.height <= 0 ||
    !Number.isFinite(maximumLongEdge) ||
    maximumLongEdge <= 0 ||
    !Number.isFinite(landscapeAspectRatio) ||
    landscapeAspectRatio <= 1
  ) {
    throw new TypeError('Der Hochkant-Ausschnitt ist ungültig.');
  }
  const width = Math.max(1, Math.floor(Math.min(maximumLongEdge, crop.height)));
  const height = Math.max(1, Math.floor(width / landscapeAspectRatio));
  return { width, height, clockwise: false };
}

export function drawPortraitCropAsLandscape(
  context,
  source,
  crop,
  outputWidth,
  outputHeight,
) {
  context.save();
  context.translate(0, outputHeight);
  context.rotate(-Math.PI / 2);
  context.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    outputHeight,
    outputWidth,
  );
  context.restore();
}
