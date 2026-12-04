import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';

import {
  analyzeCaptureQuality,
  automaticCaptureSlot,
  documentScanEdgeMinimums,
  fileUploadSlot,
  IDENTITY_CAPTURE_BACKGROUND,
  isCardShapedCapture,
  isSingleSidedIdentityCapture,
  relayPageBackground,
  relayPageLayout,
  analyzeCardCompleteness,
  analyzeDocumentPresence,
  analyzeFramePosition,
  canCompleteDocumentSession,
  CARD_CAPTURE_OUTPUT_MARGIN,
  CARD_INCOMPLETE_MESSAGE,
  CARD_TOO_SMALL_MESSAGE,
  cardCompletenessLayout,
  containViewRect,
  coverSourceRect,
  createIdentityDocumentSlot,
  identityDocumentAwaitsBack,
  identityDocumentPage,
  createRegistrationCertificateSlot,
  createHoldState,
  documentScanStatus,
  drawPerspectiveQuadAsRectangle,
  drawPortraitCropAsLandscape,
  enhanceScanPixels,
  guideCropInSource,
  guideQuadInRect,
  guideQuadInSource,
  ID_CARD_ASPECT_RATIO,
  ID_CARD_GUIDE_QUAD,
  ID_CARD_GUIDE_VIEWBOX,
  ID_CARD_PORTRAIT_ASPECT_RATIO,
  IDENTITY_ONLY_DOCUMENT_SET_VERSION,
  createQualificationCertificateSlot,
  documentAcceptsSlot,
  documentSlotsForDefinition,
  HIRING_DOCUMENT_SET_VERSION,
  HIRING_SCANNER_DOCUMENTS,
  isQualificationCertificateSlot,
  REPEATABLE_REGISTRATION_HIRING_DOCUMENT_SET_VERSION,
  REPEATABLE_REGISTRATION_HIRING_SCANNER_DOCUMENTS,
  PASS_PHOTO_HIRING_DOCUMENT_SET_VERSION,
  PASS_PHOTO_HIRING_SCANNER_DOCUMENTS,
  PREVIOUS_HIRING_DOCUMENT_SET_VERSION,
  PREVIOUS_HIRING_SCANNER_DOCUMENTS,
  isPlausibleSocialSecurityNumber,
  isPlausibleTaxId,
  isPlausibleTaxNumber,
  isWholeCardSlot,
  nextDocumentSlot,
  nextSelectedPlanStep,
  normalizedIdCrop,
  parseDiscoveredScannerBootstrap,
  parseScannerBootstrap,
  PASSPORT_ASPECT_RATIO,
  POLICE_CERTIFICATE_DOCUMENT_SET_VERSION,
  PRODUCTION_ID_CAPTURE_RELAY_ENDPOINT,
  perspectiveRectificationMesh,
  portraitCaptureLayout,
  projectPointInQuad,
  SCANNER_DOCUMENTS,
  scannerDocumentsForSession,
  scannerSupportsOriginalFileTransfer,
  scannerDocumentsForVersion,
  selectedDocumentPlanComplete,
  normalizeSocialSecurityNumber,
  normalizeTaxId,
  normalizeTaxNumber,
  updateHoldState,
} from './scanner-core.js';

test('QR scanner generation selects original files only for compatible desktops', () => {
  assert.equal(scannerSupportsOriginalFileTransfer('?scanner=40'), false);
  assert.equal(scannerSupportsOriginalFileTransfer('?scanner=47'), true);
  assert.equal(scannerSupportsOriginalFileTransfer('?scanner=48'), true);
  assert.equal(scannerSupportsOriginalFileTransfer('?scanner=40&seite=v48'), false);
  assert.equal(scannerSupportsOriginalFileTransfer('?seite=v48'), false);
  assert.equal(scannerSupportsOriginalFileTransfer('?scanner=unknown'), false);
});

function qrFragment(overrides = {}) {
  const values = {
    v: '1',
    s: '11111111-1111-4111-8111-111111111111',
    u: 'A'.repeat(43),
    k: 'B'.repeat(43),
    e: 'https://script.google.com/macros/s/AKfycbx_TEST-123/exec',
    ...overrides,
  };
  return `#${new URLSearchParams(values)}`;
}

function staticQrFragment(overrides = {}) {
  const values = {
    v: '3',
    d: 'a'.repeat(64),
    p: 'C'.repeat(43),
    e: 'https://script.google.com/macros/s/AKfycbx_TEST-123/exec',
    ...overrides,
  };
  return `#${new URLSearchParams(values)}`;
}

function frameFixture({
  width = 480,
  height = 640,
  card = { x: 35, y: 201, width: 410, height: 259 },
  backgroundValue = 34,
  cardValue = 210,
  textValue = 64,
} = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inside =
        x >= card.x &&
        x < card.x + card.width &&
        y >= card.y &&
        y < card.y + card.height;
      const text =
        inside &&
        y > card.y + 30 &&
        y < card.y + card.height - 25 &&
        ((y - card.y) % 31 < 4 ||
          ((x - card.x) % 47 < 4 && x < card.x + card.width * 0.63));
      const value = text ? textValue : inside ? cardValue : backgroundValue;
      const offset = (y * width + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  return { data, width, height };
}

function plausibleDocumentFixture({
  width = 480,
  height = 640,
  card = { x: 35, y: 201, width: 410, height: 259 },
  backgroundValue = 35,
  cardValue = 205,
  textValue = 48,
} = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const setPixel = (x, y, value) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const offset = (y * width + x) * 4;
    data[offset] = value;
    data[offset + 1] = value;
    data[offset + 2] = value;
    data[offset + 3] = 255;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inside =
        x >= card.x &&
        x < card.x + card.width &&
        y >= card.y &&
        y < card.y + card.height;
      setPixel(x, y, inside ? cardValue : backgroundValue);
    }
  }

  const portrait = {
    x: Math.round(card.x + card.width * 0.07),
    y: Math.round(card.y + card.height * 0.17),
    width: Math.round(card.width * 0.23),
    height: Math.round(card.height * 0.62),
  };
  for (let y = portrait.y; y < portrait.y + portrait.height; y += 1) {
    for (let x = portrait.x; x < portrait.x + portrait.width; x += 1) {
      const tone = 92 + ((x * 7 + y * 5) % 46);
      setPixel(x, y, tone);
    }
  }

  const glyphWidth = Math.max(5, Math.round(card.width * 0.013));
  const glyphHeight = Math.max(9, Math.round(card.height * 0.038));
  const lineStartX = Math.round(card.x + card.width * 0.38);
  const lineFractions = [0.13, 0.235, 0.37, 0.515, 0.655, 0.805];
  for (let line = 0; line < lineFractions.length; line += 1) {
    const y = Math.round(card.y + card.height * lineFractions[line]);
    const glyphs = 6 + (line % 4);
    let x = lineStartX + (line % 2) * glyphWidth;
    for (let glyph = 0; glyph < glyphs; glyph += 1) {
      const widthVariation = glyph % 3 === 0 ? 2 : 0;
      for (let py = y; py < y + glyphHeight; py += 1) {
        for (let px = x; px < x + glyphWidth + widthVariation; px += 1) {
          setPixel(px, py, textValue);
        }
      }
      x += Math.round(card.width * (glyph % 3 === 1 ? 0.066 : 0.049));
    }
  }
  return { data, width, height };
}

function keyboardFixture({
  width = 480,
  height = 640,
  keyboard = { x: 35, y: 201, width: 410, height: 259 },
  light = false,
} = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const background = light ? 158 : 32;
  const base = light ? 218 : 58;
  const key = light ? 238 : 102;
  const label = light ? 58 : 232;
  const setPixel = (x, y, value) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const offset = (y * width + x) * 4;
    data[offset] = value;
    data[offset + 1] = value;
    data[offset + 2] = value;
    data[offset + 3] = 255;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) setPixel(x, y, background);
  }
  for (let y = keyboard.y; y < keyboard.y + keyboard.height; y += 1) {
    for (let x = keyboard.x; x < keyboard.x + keyboard.width; x += 1)
      setPixel(x, y, base);
  }
  const columns = 10;
  const rows = 5;
  const gap = Math.max(4, Math.round(keyboard.width * 0.012));
  const keyWidth = Math.floor((keyboard.width - gap * (columns + 1)) / columns);
  const keyHeight = Math.floor((keyboard.height - gap * (rows + 1)) / rows);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = keyboard.x + gap + column * (keyWidth + gap);
      const y = keyboard.y + gap + row * (keyHeight + gap);
      for (let py = y; py < y + keyHeight; py += 1) {
        for (let px = x; px < x + keyWidth; px += 1) setPixel(px, py, key);
      }
      const labelX = x + Math.floor(keyWidth * 0.42);
      const labelY = y + Math.floor(keyHeight * 0.36);
      for (let py = labelY; py < labelY + Math.max(3, keyHeight / 5); py += 1) {
        for (let px = labelX; px < labelX + Math.max(2, keyWidth / 7); px += 1)
          setPixel(px, py, label);
      }
    }
  }
  return { data, width, height };
}

function staggeredKeyboardFixture({
  width = 480,
  height = 640,
  keyboard = { x: 35, y: 201, width: 410, height: 259 },
  light = true,
} = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const background = light ? 145 : 32;
  const base = light ? 205 : 58;
  const key = light ? 236 : 102;
  const label = light ? 50 : 232;
  const setPixel = (x, y, value) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const offset = (y * width + x) * 4;
    data[offset] = value;
    data[offset + 1] = value;
    data[offset + 2] = value;
    data[offset + 3] = 255;
  };
  const drawKey = (x, y, keyWidth, keyHeight) => {
    for (let py = y; py < y + keyHeight; py += 1) {
      for (let px = x; px < x + keyWidth; px += 1) setPixel(px, py, key);
    }
    const labelX = x + Math.floor(keyWidth * 0.42);
    const labelY = y + Math.floor(keyHeight * 0.35);
    for (let py = labelY; py < labelY + 8; py += 1) {
      for (let px = labelX; px < labelX + 4; px += 1) setPixel(px, py, label);
    }
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) setPixel(x, y, background);
  }
  for (let y = keyboard.y; y < keyboard.y + keyboard.height; y += 1) {
    for (let x = keyboard.x; x < keyboard.x + keyboard.width; x += 1)
      setPixel(x, y, base);
  }

  const rows = [
    { keys: 12, inset: 3 },
    { keys: 11, inset: 10 },
    { keys: 10, inset: 18 },
    { keys: 9, inset: 26 },
  ];
  const gap = 5;
  const keyHeight = 39;
  for (let row = 0; row < rows.length; row += 1) {
    const specification = rows[row];
    const y = keyboard.y + 8 + row * (keyHeight + 10);
    let x = keyboard.x + specification.inset;
    const keyWidth = Math.floor(
      (keyboard.width -
        specification.inset * 2 -
        gap * (specification.keys - 1)) /
        specification.keys,
    );
    for (let column = 0; column < specification.keys; column += 1) {
      drawKey(x, y, keyWidth, keyHeight);
      x += keyWidth + gap;
    }
  }

  const bottomY = keyboard.y + 8 + 4 * (keyHeight + 10);
  for (const [xOffset, keyWidth] of [
    [18, 34],
    [58, 34],
    [98, 180],
    [284, 45],
    [335, 38],
  ]) {
    drawKey(
      keyboard.x + xOffset,
      bottomY,
      keyWidth,
      Math.min(keyHeight, keyboard.y + keyboard.height - 6 - bottomY),
    );
  }
  return { data, width, height };
}

function perspectiveFrameFixture({
  width = 480,
  height = 640,
  guide = { x: 110, y: 65, width: 260, height: 412 },
  topInsetFraction = 0.08,
  rollDegrees = 0,
  backgroundValue = 34,
  cardValue = 210,
  textValue = 64,
  noiseAmplitude = 0,
} = {}) {
  const center = {
    x: guide.x + guide.width / 2,
    y: guide.y + guide.height / 2,
  };
  const radians = (rollDegrees * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const rotate = ({ x, y }) => {
    const relativeX = x - center.x;
    const relativeY = y - center.y;
    return {
      x: center.x + relativeX * cosine - relativeY * sine,
      y: center.y + relativeX * sine + relativeY * cosine,
    };
  };
  const inset = guide.width * topInsetFraction;
  const quad = [
    rotate({ x: guide.x + inset, y: guide.y }),
    rotate({ x: guide.x + guide.width - inset, y: guide.y }),
    rotate({ x: guide.x + guide.width, y: guide.y + guide.height }),
    rotate({ x: guide.x, y: guide.y + guide.height }),
  ];
  let noiseSeed = 0x45d9f3b;
  const insideQuad = (x, y) => {
    let sign = 0;
    for (let index = 0; index < quad.length; index += 1) {
      const start = quad[index];
      const end = quad[(index + 1) % quad.length];
      const cross =
        (end.x - start.x) * (y - start.y) - (end.y - start.y) * (x - start.x);
      if (Math.abs(cross) < 0.01) continue;
      const currentSign = Math.sign(cross);
      if (sign === 0) sign = currentSign;
      else if (currentSign !== sign) return false;
    }
    return true;
  };
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inside = insideQuad(x + 0.5, y + 0.5);
      const text =
        inside &&
        y > guide.y + 30 &&
        y < guide.y + guide.height - 25 &&
        ((y - guide.y) % 31 < 4 ||
          ((x - guide.x) % 47 < 4 && x < guide.x + guide.width * 0.63));
      const baseValue = text ? textValue : inside ? cardValue : backgroundValue;
      noiseSeed = (Math.imul(noiseSeed, 1_664_525) + 1_013_904_223) >>> 0;
      const noise =
        noiseAmplitude > 0
          ? ((noiseSeed >>> 24) / 255) * noiseAmplitude * 2 - noiseAmplitude
          : 0;
      const value = Math.max(0, Math.min(255, Math.round(baseValue + noise)));
      const offset = (y * width + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  return { data, width, height };
}

function quadrilateralFrameFixture({
  width = 480,
  height = 640,
  quad,
  backgroundValue = 34,
  cardValue = 210,
  textValue = 64,
} = {}) {
  const points = [
    quad.topLeft,
    quad.topRight,
    quad.bottomRight,
    quad.bottomLeft,
  ];
  const bounds = {
    x: Math.min(...points.map(({ x }) => x)),
    y: Math.min(...points.map(({ y }) => y)),
    right: Math.max(...points.map(({ x }) => x)),
    bottom: Math.max(...points.map(({ y }) => y)),
  };
  const insideQuad = (x, y) => {
    let sign = 0;
    for (let index = 0; index < points.length; index += 1) {
      const start = points[index];
      const end = points[(index + 1) % points.length];
      const cross =
        (end.x - start.x) * (y - start.y) - (end.y - start.y) * (x - start.x);
      if (Math.abs(cross) < 0.01) continue;
      const currentSign = Math.sign(cross);
      if (sign === 0) sign = currentSign;
      else if (currentSign !== sign) return false;
    }
    return true;
  };
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inside = insideQuad(x + 0.5, y + 0.5);
      const text =
        inside &&
        y > bounds.y + 24 &&
        y < bounds.bottom - 20 &&
        ((y - Math.floor(bounds.y)) % 27 < 4 ||
          ((x - Math.floor(bounds.x)) % 43 < 4 &&
            x < bounds.x + (bounds.right - bounds.x) * 0.66));
      const value = text ? textValue : inside ? cardValue : backgroundValue;
      const offset = (y * width + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  return { data, width, height };
}

function assertPointClose(actual, expected, epsilon = 1e-8) {
  assert.ok(
    Math.abs(actual.x - expected.x) <= epsilon,
    `${actual.x} != ${expected.x}`,
  );
  assert.ok(
    Math.abs(actual.y - expected.y) <= epsilon,
    `${actual.y} != ${expected.y}`,
  );
}

function sharpCapture(width = 1_400, height = 900) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const dark = y % 73 >= 48 && y % 73 <= 54;
      const stroke = x % 53 >= 8 && x % 53 <= 13;
      const value = dark || stroke ? 62 : 211;
      data[offset] = value;
      data[offset + 1] = value + 7;
      data[offset + 2] = value - 5;
      data[offset + 3] = 255;
    }
  }
  return { data, width, height };
}

function addVerticalClippedReflection(image, widthRatio) {
  const reflectionWidth = Math.max(1, Math.round(image.width * widthRatio));
  const left = Math.floor(image.width * 0.25);
  const right = Math.min(image.width, left + reflectionWidth);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = left; x < right; x += 1) {
      const offset = (y * image.width + x) * 4;
      image.data[offset] = 255;
      image.data[offset + 1] = 255;
      image.data[offset + 2] = 255;
    }
  }
  return image;
}

function addHorizontalClippedReflection(image, heightRatio) {
  const reflectionHeight = Math.max(1, Math.round(image.height * heightRatio));
  const top = Math.floor(image.height * 0.25);
  const bottom = Math.min(image.height, top + reflectionHeight);
  for (let y = top; y < bottom; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const offset = (y * image.width + x) * 4;
      image.data[offset] = 255;
      image.data[offset + 1] = 255;
      image.data[offset + 2] = 255;
    }
  }
  return image;
}

function addClippedReflectionBox(
  image,
  { leftRatio, rightRatio, topRatio, bottomRatio },
) {
  const left = Math.floor(image.width * leftRatio);
  const right = Math.ceil(image.width * rightRatio);
  const top = Math.floor(image.height * topRatio);
  const bottom = Math.ceil(image.height * bottomRatio);
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const offset = (y * image.width + x) * 4;
      image.data[offset] = 255;
      image.data[offset + 1] = 255;
      image.data[offset + 2] = 255;
    }
  }
  return image;
}

function addFragmentedClippedReflection(image) {
  const segmentWidth = Math.max(1, Math.round(image.width * 0.09));
  const left = Math.floor(image.width * 0.27);
  const segmentHeight = Math.max(1, Math.round(image.height * 0.13));
  const gap = Math.max(1, Math.round(image.height * 0.035));
  const top = Math.floor(image.height * 0.08);
  for (let segment = 0; segment < 5; segment += 1) {
    const segmentTop = top + segment * (segmentHeight + gap);
    const segmentBottom = Math.min(image.height, segmentTop + segmentHeight);
    for (let y = segmentTop; y < segmentBottom; y += 1) {
      for (let x = left; x < left + segmentWidth; x += 1) {
        const offset = (y * image.width + x) * 4;
        image.data[offset] = 255;
        image.data[offset + 1] = 255;
        image.data[offset + 2] = 255;
      }
    }
  }
  return image;
}

test('parses one-use and exact static QR fragments only for the fixed Apps Script endpoint', () => {
  const parsed = parseScannerBootstrap(qrFragment());
  assert.equal(parsed.version, '1');
  assert.equal(parsed.sessionId, '11111111-1111-4111-8111-111111111111');
  assert.equal(parsed.uploadCapability, 'A'.repeat(43));
  assert.equal(parsed.keyBytes.length, 32);
  assert.equal(
    parsed.endpoint,
    'https://script.google.com/macros/s/AKfycbx_TEST-123/exec',
  );
  parsed.keyBytes.fill(0);

  const versionTwo = parseScannerBootstrap(qrFragment({ v: '2' }));
  assert.equal(versionTwo.version, '2');
  versionTwo.keyBytes.fill(0);

  const plainTransport = parseScannerBootstrap(
    qrFragment({ v: '2', t: 'plain-v1' }),
  );
  assert.equal(plainTransport.payloadTransport, 'plain-v1');
  plainTransport.keyBytes.fill(0);
  assert.throws(
    () => parseScannerBootstrap(qrFragment({ t: 'unknown-transport' })),
    /ungültig/,
  );

  const versionThree = parseScannerBootstrap(staticQrFragment());
  assert.equal(versionThree.version, '3');
  assert.equal(versionThree.stationId, 'a'.repeat(64));
  assert.equal(versionThree.pairingKeyBytes.length, 32);
  assert.equal(
    versionThree.endpoint,
    'https://script.google.com/macros/s/AKfycbx_TEST-123/exec',
  );
  versionThree.pairingKeyBytes.fill(0);

  const compactCode = Buffer.alloc(16, 0x5a);
  const compactFragment = compactCode.toString('base64url');
  const versionFour = parseScannerBootstrap(compactFragment);
  assert.equal(versionFour.version, '4');
  assert.deepEqual(Buffer.from(versionFour.compactCodeBytes), compactCode);
  assert.equal(versionFour.endpoint, PRODUCTION_ID_CAPTURE_RELAY_ENDPOINT);
  versionFour.compactCodeBytes.fill(0);

  assert.throws(
    () => parseScannerBootstrap(qrFragment({ v: '4' })),
    /ungültig/,
  );
  assert.throws(
    () => parseScannerBootstrap(`${compactFragment}&v=4`),
    /ungültig/,
  );
  assert.throws(
    () => parseScannerBootstrap(compactFragment.slice(0, -1)),
    /ungültig/,
  );
  assert.throws(
    () => parseScannerBootstrap(staticQrFragment({ d: 'a'.repeat(63) })),
    /ungültig/,
  );
  assert.throws(
    () => parseScannerBootstrap(`${staticQrFragment()}&s=unexpected`),
    /ungültig/,
  );
  assert.throws(
    () =>
      parseScannerBootstrap(qrFragment({ e: 'https://example.com/collect' })),
    /unvollständig oder ungültig/,
  );
  assert.throws(
    () =>
      parseScannerBootstrap(
        qrFragment({ e: 'https://script.google.com/macros/s/x/exec?leak=1' }),
      ),
    /unvollständig oder ungültig/,
  );
});

test('validates the decrypted static bootstrap as the discovered v2 session', () => {
  const endpoint = 'https://script.google.com/macros/s/AKfycbx_TEST-123/exec';
  const sessionId = '11111111-1111-4111-8111-111111111111';
  const payload = {
    v: '2',
    s: sessionId,
    u: 'A'.repeat(43),
    k: 'B'.repeat(43),
    e: endpoint,
  };
  const parsed = parseDiscoveredScannerBootstrap(payload, {
    sessionId,
    endpoint,
  });
  assert.equal(parsed.version, '2');
  assert.equal(parsed.sessionId, sessionId);
  assert.equal(parsed.uploadCapability, 'A'.repeat(43));
  assert.equal(parsed.keyBytes.length, 32);
  assert.equal(parsed.documentSetVersion, 2);
  parsed.keyBytes.fill(0);

  const versioned = parseDiscoveredScannerBootstrap(
    { ...payload, documentSetVersion: 3 },
    { sessionId, endpoint },
  );
  assert.equal(versioned.documentSetVersion, 3);
  versioned.keyBytes.fill(0);

  const plainTransport = parseDiscoveredScannerBootstrap(
    { ...payload, documentSetVersion: 3, t: 'plain-v1' },
    { sessionId, endpoint },
  );
  assert.equal(plainTransport.payloadTransport, 'plain-v1');
  plainTransport.keyBytes.fill(0);
  assert.throws(
    () =>
      parseDiscoveredScannerBootstrap(
        { ...payload, t: 'unknown-transport' },
        { sessionId, endpoint },
      ),
    /ungültig/,
  );

  const identityOnly = parseDiscoveredScannerBootstrap(
    { ...payload, documentSetVersion: IDENTITY_ONLY_DOCUMENT_SET_VERSION },
    { sessionId, endpoint },
  );
  assert.equal(
    identityOnly.documentSetVersion,
    IDENTITY_ONLY_DOCUMENT_SET_VERSION,
  );
  identityOnly.keyBytes.fill(0);

  // Set 6 (hiring set 4 + Führungszeugnis) is accepted additively.
  assert.equal(POLICE_CERTIFICATE_DOCUMENT_SET_VERSION, 6);
  const policeCertificate = parseDiscoveredScannerBootstrap(
    { ...payload, documentSetVersion: POLICE_CERTIFICATE_DOCUMENT_SET_VERSION },
    { sessionId, endpoint },
  );
  assert.equal(policeCertificate.documentSetVersion, 6);
  policeCertificate.keyBytes.fill(0);

  const hiring = parseDiscoveredScannerBootstrap(
    { ...payload, documentSetVersion: HIRING_DOCUMENT_SET_VERSION },
    { sessionId, endpoint },
  );
  assert.equal(hiring.documentSetVersion, 10);
  hiring.keyBytes.fill(0);

  const repeatableRegistrationHiring = parseDiscoveredScannerBootstrap(
    {
      ...payload,
      documentSetVersion: REPEATABLE_REGISTRATION_HIRING_DOCUMENT_SET_VERSION,
    },
    { sessionId, endpoint },
  );
  assert.equal(repeatableRegistrationHiring.documentSetVersion, 9);
  repeatableRegistrationHiring.keyBytes.fill(0);

  const passPhotoHiring = parseDiscoveredScannerBootstrap(
    {
      ...payload,
      documentSetVersion: PASS_PHOTO_HIRING_DOCUMENT_SET_VERSION,
    },
    { sessionId, endpoint },
  );
  assert.equal(passPhotoHiring.documentSetVersion, 8);
  passPhotoHiring.keyBytes.fill(0);

  const previousHiring = parseDiscoveredScannerBootstrap(
    { ...payload, documentSetVersion: PREVIOUS_HIRING_DOCUMENT_SET_VERSION },
    { sessionId, endpoint },
  );
  assert.equal(previousHiring.documentSetVersion, 7);
  previousHiring.keyBytes.fill(0);

  for (const documentSetVersion of [1, 2, 11, '10', null]) {
    assert.throws(
      () =>
        parseDiscoveredScannerBootstrap(
          { ...payload, documentSetVersion },
          { sessionId, endpoint },
        ),
      /ungültig/,
      String(documentSetVersion),
    );
  }

  assert.throws(
    () =>
      parseDiscoveredScannerBootstrap(
        { ...payload, s: '22222222-2222-4222-8222-222222222222' },
        { sessionId, endpoint },
      ),
    /ungültig/,
  );
  assert.throws(
    () =>
      parseDiscoveredScannerBootstrap(
        { ...payload, extra: 'not-allowed' },
        { sessionId, endpoint },
      ),
    /ungültig/,
  );
  assert.throws(
    () =>
      parseDiscoveredScannerBootstrap(payload, {
        sessionId,
        endpoint: 'https://script.google.com/macros/s/AKfycbx_DIFFERENT/exec',
      }),
    /ungültig/,
  );
});

test('document dashboard status requires complete documents and rejects half-finished ones', () => {
  const identityCard = SCANNER_DOCUMENTS.find(
    (documentDefinition) => documentDefinition.id === 'identity-card',
  );
  const passport = SCANNER_DOCUMENTS.find(
    (documentDefinition) => documentDefinition.id === 'passport',
  );
  const healthCard = SCANNER_DOCUMENTS.find(
    (documentDefinition) => documentDefinition.id === 'health-card',
  );
  const taxId = SCANNER_DOCUMENTS.find(
    (documentDefinition) => documentDefinition.id === 'tax-id',
  );
  assert.equal(documentScanStatus(identityCard, []), 'open');
  assert.equal(documentScanStatus(identityCard, ['id-front']), 'in-progress');
  assert.equal(
    documentScanStatus(identityCard, ['id-front', 'id-back']),
    'complete',
  );
  assert.equal(documentScanStatus(passport, ['id-front', 'id-back']), 'open');
  assert.equal(documentScanStatus(healthCard, ['id-front', 'id-back']), 'open');
  assert.equal(documentScanStatus(taxId, []), 'open');
  assert.equal(documentScanStatus(taxId, ['tax-id']), 'complete');
  const policeCertificate = SCANNER_DOCUMENTS.find(
    (documentDefinition) => documentDefinition.id === 'police-certificate',
  );
  assert.equal(documentScanStatus(policeCertificate, []), 'open');
  assert.equal(
    documentScanStatus(policeCertificate, ['police-certificate']),
    'complete',
  );
  assert.equal(nextDocumentSlot(policeCertificate, []), 'police-certificate');
  assert.equal(
    canCompleteDocumentSession(
      ['police-certificate'],
      POLICE_CERTIFICATE_DOCUMENT_SET_VERSION,
    ),
    true,
  );
  assert.equal(
    canCompleteDocumentSession(
      ['police-certificate', 'id-front'],
      POLICE_CERTIFICATE_DOCUMENT_SET_VERSION,
    ),
    false,
  );
  assert.equal(nextDocumentSlot(identityCard, []), 'id-front');
  assert.equal(nextDocumentSlot(identityCard, ['id-front']), 'id-back');
  assert.equal(nextDocumentSlot(identityCard, ['id-front', 'id-back']), null);
  assert.equal(canCompleteDocumentSession([]), false);
  assert.equal(canCompleteDocumentSession(['id-front']), false);
  assert.equal(canCompleteDocumentSession(['passport-data']), true);
  assert.equal(
    canCompleteDocumentSession(['passport-data', 'health-front']),
    false,
  );
  assert.equal(documentScanStatus(passport, ['passport-data']), 'complete');
});

test('legacy sets stay compatible while hiring v9 repeats registration certificates', () => {
  assert.deepEqual(
    scannerDocumentsForVersion(2).map(({ id }) => id),
    ['identity-card', 'passport', 'health-card'],
  );
  assert.deepEqual(
    scannerDocumentsForVersion(3).map(({ id }) => id),
    ['identity-card', 'passport', 'health-card', 'tax-id'],
  );
  assert.deepEqual(
    scannerDocumentsForVersion(4).map(({ id }) => id),
    ['identity-card', 'passport', 'health-card', 'tax-id', 'resume'],
  );
  assert.deepEqual(
    scannerDocumentsForVersion(IDENTITY_ONLY_DOCUMENT_SET_VERSION).map(
      ({ id }) => id,
    ),
    ['identity-card', 'passport'],
  );
  // Set 6 = set 4 + the optional Führungszeugnis, placed before the CV.
  assert.deepEqual(
    scannerDocumentsForVersion(POLICE_CERTIFICATE_DOCUMENT_SET_VERSION).map(
      ({ id }) => id,
    ),
    [
      'identity-card',
      'passport',
      'health-card',
      'tax-id',
      'police-certificate',
      'resume',
    ],
  );
  assert.deepEqual(
    scannerDocumentsForSession(POLICE_CERTIFICATE_DOCUMENT_SET_VERSION, [
      'police-certificate',
    ]).map(({ id }) => id),
    [
      'identity-card',
      'passport',
      'health-card',
      'tax-id',
      'police-certificate',
      'resume',
    ],
  );
  assert.deepEqual(SCANNER_DOCUMENTS.find(({ id }) => id === 'tax-id').slots, [
    'tax-id',
  ]);
  assert.equal(
    SCANNER_DOCUMENTS.find(({ id }) => id === 'tax-id').title,
    'Steueridentifikationsnummer',
  );
  const policeCertificate = SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'police-certificate',
  );
  assert.deepEqual(policeCertificate.slots, ['police-certificate']);
  assert.equal(policeCertificate.title, 'Führungszeugnis');
  assert.equal(policeCertificate.documentSetVersion, 6);

  assert.equal(PREVIOUS_HIRING_DOCUMENT_SET_VERSION, 7);
  assert.deepEqual(
    scannerDocumentsForVersion(PREVIOUS_HIRING_DOCUMENT_SET_VERSION).map(
      ({ id }) => id,
    ),
    [
      'identity-document',
      'health-card',
      'bank-card',
      'registration-certificate',
      'social-security-number',
      'tax-number',
      'driving-license',
      'police-certificate',
    ],
  );
  assert.equal(
    scannerDocumentsForVersion(PREVIOUS_HIRING_DOCUMENT_SET_VERSION),
    PREVIOUS_HIRING_SCANNER_DOCUMENTS,
  );

  assert.equal(PASS_PHOTO_HIRING_DOCUMENT_SET_VERSION, 8);
  assert.equal(
    scannerDocumentsForVersion(PASS_PHOTO_HIRING_DOCUMENT_SET_VERSION),
    PASS_PHOTO_HIRING_SCANNER_DOCUMENTS,
  );
  assert.equal(REPEATABLE_REGISTRATION_HIRING_DOCUMENT_SET_VERSION, 9);
  assert.deepEqual(
    scannerDocumentsForVersion(
      REPEATABLE_REGISTRATION_HIRING_DOCUMENT_SET_VERSION,
    ).map(({ id }) => id),
    [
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
    ],
  );
  assert.equal(
    scannerDocumentsForVersion(9),
    REPEATABLE_REGISTRATION_HIRING_SCANNER_DOCUMENTS,
  );
  // Set 9 stays exactly as deployed: card-only health and bank steps.
  const setNine = scannerDocumentsForVersion(9);
  assert.deepEqual(
    setNine.map(({ id, title, description }) => [id, title, description]),
    [
      [
        'identity-document',
        'Ausweis',
        'Vorder- und Rückseite · mehrere Dokumente möglich',
      ],
      ['passport-photo', 'Passbild', 'Foto aufnehmen oder hochladen'],
      ['health-card', 'Krankenkassenkarte', 'Vorder- und Rückseite'],
      ['bank-card', 'Bankkarte', 'Vorderseite'],
      ['registration-certificate', 'Meldebescheinigung', 'Mehrere möglich'],
      [
        'social-security-number',
        'Sozialversicherungsnummer',
        'Eingeben, Dokument oder Foto',
      ],
      ['tax-number', 'Steuernummer', 'Eingeben, Dokument oder Foto'],
      ['driving-license', 'Führerschein', 'Vorder- und Rückseite'],
      ['police-certificate', 'Führungszeugnis', 'Dokument oder Foto'],
      ['resume', 'Lebenslauf', 'PDF oder Foto'],
    ],
  );
  assert.ok(setNine.every((definition) => !definition.alternativeSlots));

  assert.equal(HIRING_DOCUMENT_SET_VERSION, 10);
  assert.deepEqual(
    scannerDocumentsForVersion(HIRING_DOCUMENT_SET_VERSION).map(({ id }) => id),
    [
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
    ],
  );
  assert.equal(scannerDocumentsForVersion(10), HIRING_SCANNER_DOCUMENTS);
});

test('hiring v10 scans health and bank directly but resumes former document slots', () => {
  const health = HIRING_SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'health-card',
  );
  assert.equal(health.title, 'Krankenversicherung');
  assert.equal(health.description, 'Vorder- und Rückseite');
  assert.deepEqual(health.slots, ['health-front', 'health-back']);
  assert.deepEqual(health.alternativeSlots, ['health-insurance-document']);
  assert.equal(health.choice, undefined);
  const bank = HIRING_SCANNER_DOCUMENTS.find(({ id }) => id === 'bank-card');
  assert.equal(bank.title, 'Bankverbindung');
  assert.equal(bank.description, 'Name und IBAN');
  assert.deepEqual(bank.slots, ['bank-card']);
  assert.deepEqual(bank.alternativeSlots, ['bank-proof']);
  assert.equal(bank.choice, undefined);

  // Card mode is unchanged: front, then back.
  assert.equal(nextDocumentSlot(health, []), 'health-front');
  assert.equal(nextDocumentSlot(health, ['health-front']), 'health-back');
  assert.equal(documentScanStatus(health, ['health-front']), 'in-progress');
  assert.equal(
    documentScanStatus(health, ['health-front', 'health-back']),
    'complete',
  );
  // Document mode needs exactly one unpaired document.
  assert.equal(
    nextDocumentSlot(health, [], { alternative: true }),
    'health-insurance-document',
  );
  assert.equal(
    nextDocumentSlot(health, ['health-front'], { alternative: true }),
    'health-insurance-document',
  );
  for (const completed of [
    ['health-insurance-document'],
    ['health-front', 'health-insurance-document'],
  ]) {
    assert.equal(documentScanStatus(health, completed), 'complete');
    assert.equal(nextDocumentSlot(health, completed), null);
    assert.equal(
      nextDocumentSlot(health, completed, { alternative: true }),
      null,
    );
  }
  assert.deepEqual(
    documentSlotsForDefinition(health, [
      'health-front',
      'health-insurance-document',
    ]),
    ['health-insurance-document'],
  );
  assert.deepEqual(
    documentSlotsForDefinition(health, [
      'health-front',
      'health-back',
      'health-insurance-document',
    ]),
    ['health-front', 'health-back', 'health-insurance-document'],
  );
  assert.equal(nextDocumentSlot(bank, [], { alternative: true }), 'bank-proof');
  assert.equal(nextDocumentSlot(bank, []), 'bank-card');
  assert.equal(documentScanStatus(bank, ['bank-proof']), 'complete');
  assert.deepEqual(documentSlotsForDefinition(bank, ['bank-proof']), [
    'bank-proof',
  ]);
  for (const [definition, slot] of [
    [health, 'health-front'],
    [health, 'health-insurance-document'],
    [bank, 'bank-card'],
    [bank, 'bank-proof'],
  ]) {
    assert.equal(documentAcceptsSlot(definition, slot), true, slot);
  }
  assert.equal(documentAcceptsSlot(bank, 'health-insurance-document'), false);

  for (const completed of [
    [],
    ['health-insurance-document'],
    ['bank-proof'],
    ['health-front', 'health-back', 'bank-proof'],
  ]) {
    assert.equal(
      canCompleteDocumentSession(completed, HIRING_DOCUMENT_SET_VERSION),
      true,
      completed.join(),
    );
  }

  // Set 9 ignores the document mode and never offers the new slots.
  const setNineHealth = scannerDocumentsForVersion(9).find(
    ({ id }) => id === 'health-card',
  );
  assert.equal(
    nextDocumentSlot(setNineHealth, [], { alternative: true }),
    'health-front',
  );
  assert.equal(
    documentAcceptsSlot(setNineHealth, 'health-insurance-document'),
    false,
  );
  assert.equal(
    documentScanStatus(setNineHealth, ['health-insurance-document']),
    'open',
  );
  assert.equal(
    canCompleteDocumentSession(['health-insurance-document'], 9),
    false,
  );
});

test('hiring v10 repeats qualification certificates', () => {
  const qualification = HIRING_SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'qualification',
  );
  assert.equal(qualification.title, 'Qualifikationsnachweis');
  assert.equal(qualification.description, 'Sachkunde, GSSK, FKSS');
  assert.equal(qualification.repeatable, true);
  assert.equal(documentScanStatus(qualification, []), 'open');
  assert.equal(
    nextDocumentSlot(qualification, []),
    'qualification-certificate-000001',
  );
  assert.equal(
    documentScanStatus(qualification, ['qualification-certificate-000001']),
    'complete',
  );
  assert.equal(
    nextDocumentSlot(qualification, [
      'qualification-certificate-000001',
      'qualification-certificate-000004',
      'registration-certificate-000009',
    ]),
    'qualification-certificate-000005',
  );
  assert.deepEqual(
    documentSlotsForDefinition(qualification, [
      'qualification-certificate-000002',
      'registration-certificate-000001',
      'qualification-certificate-000001',
    ]),
    ['qualification-certificate-000001', 'qualification-certificate-000002'],
  );
  assert.equal(
    createQualificationCertificateSlot(999_999),
    'qualification-certificate-999999',
  );
  assert.throws(() => createQualificationCertificateSlot(0), TypeError);
  assert.equal(
    isQualificationCertificateSlot('qualification-certificate-000001'),
    true,
  );
  for (const slot of [
    'qualification-certificate-000000',
    'qualification-certificate-1',
    'qualification-certificate',
  ]) {
    assert.equal(isQualificationCertificateSlot(slot), false, slot);
  }
  assert.equal(
    canCompleteDocumentSession(
      ['qualification-certificate-000001'],
      HIRING_DOCUMENT_SET_VERSION,
    ),
    true,
  );
  assert.equal(
    canCompleteDocumentSession(['qualification-certificate-000001'], 9),
    false,
  );
});

test('identity documents start at odd numbers, also after a single-sided one', () => {
  const identity = HIRING_SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'identity-document',
  );
  const slot = (number) => createIdentityDocumentSlot(number);
  assert.deepEqual(identityDocumentPage(slot(1)), { document: 1, back: false });
  assert.deepEqual(identityDocumentPage(slot(2)), { document: 1, back: true });
  assert.deepEqual(identityDocumentPage(slot(3)), { document: 2, back: false });
  assert.deepEqual(identityDocumentPage(slot(4)), { document: 2, back: true });
  assert.equal(identityDocumentPage('id-front'), null);
  assert.equal(identityDocumentPage('identity-document-000000'), null);

  assert.equal(identityDocumentAwaitsBack([]), false);
  assert.equal(identityDocumentAwaitsBack(['id-front', 'health-front']), false);
  assert.equal(identityDocumentAwaitsBack([slot(1)]), true);
  assert.equal(identityDocumentAwaitsBack([slot(1), slot(2)]), false);
  assert.equal(identityDocumentAwaitsBack([slot(1), slot(3)]), true);
  assert.equal(identityDocumentAwaitsBack(new Set([slot(3), slot(1)])), true);

  const next = (slots, newDocument) =>
    nextDocumentSlot(identity, slots, { newDocument });
  // Without a choice the page after a front is its back (unchanged flow).
  assert.equal(next([], false), slot(1));
  assert.equal(next([], true), slot(1));
  assert.equal(next([slot(1)], false), slot(2));
  assert.equal(next([slot(1), slot(2)], false), slot(3));
  assert.equal(next([slot(1), slot(2)], true), slot(3));
  // Passport data page, then a residence permit card with front and back:
  // 000001 alone, 000003 + 000004 together.
  assert.equal(next([slot(1)], true), slot(3));
  assert.equal(next([slot(1), slot(3)], false), slot(4));
  assert.equal(next([slot(1), slot(3), slot(4)], false), slot(5));
  // Two passports in a row.
  assert.equal(next([slot(1), slot(3)], true), slot(5));
  // Older sequential pages keep counting on (front 3 → back 4).
  assert.equal(next([slot(1), slot(2), slot(3)], false), slot(4));
  // Other repeatable documents ignore the identity choice.
  const registration = HIRING_SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'registration-certificate',
  );
  assert.equal(
    nextDocumentSlot(registration, ['registration-certificate-000001'], {
      newDocument: true,
    }),
    'registration-certificate-000002',
  );
});

test('hiring v9 keeps Ausweis and Meldebescheinigung repeatable', () => {
  const identity = HIRING_SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'identity-document',
  );
  assert.equal(documentScanStatus(identity, []), 'open');
  assert.equal(nextDocumentSlot(identity, []), 'identity-document-000001');
  assert.equal(
    documentScanStatus(identity, ['identity-document-000001']),
    'complete',
  );
  assert.equal(
    nextDocumentSlot(identity, [
      'identity-document-000001',
      'identity-document-000002',
    ]),
    'identity-document-000003',
  );
  assert.equal(createIdentityDocumentSlot(999_999), 'identity-document-999999');
  const registration = HIRING_SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'registration-certificate',
  );
  assert.equal(documentScanStatus(registration, []), 'open');
  assert.equal(
    nextDocumentSlot(registration, []),
    'registration-certificate-000001',
  );
  assert.equal(
    documentScanStatus(registration, ['registration-certificate-000001']),
    'complete',
  );
  assert.equal(
    nextDocumentSlot(registration, [
      'registration-certificate-000001',
      'registration-certificate-000002',
    ]),
    'registration-certificate-000003',
  );
  assert.equal(
    createRegistrationCertificateSlot(999_999),
    'registration-certificate-999999',
  );
  assert.equal(
    canCompleteDocumentSession(
      ['identity-document-000001'],
      HIRING_DOCUMENT_SET_VERSION,
    ),
    true,
  );
  assert.equal(
    canCompleteDocumentSession(
      ['driving-license-front'],
      HIRING_DOCUMENT_SET_VERSION,
    ),
    true,
  );
  const drivingLicence = HIRING_SCANNER_DOCUMENTS.find(
    ({ id }) => id === 'driving-license',
  );
  assert.equal(
    documentScanStatus(drivingLicence, ['driving-license-front']),
    'in-progress',
  );
  assert.equal(
    nextDocumentSlot(drivingLicence, ['driving-license-front']),
    'driving-license-back',
  );
  assert.equal(
    canCompleteDocumentSession(['health-front'], HIRING_DOCUMENT_SET_VERSION),
    true,
  );
  assert.equal(canCompleteDocumentSession(['driving-license-front'], 9), false);
});

test('identity-only v5 locks the mobile choice and completes exactly one identity document', () => {
  assert.deepEqual(
    scannerDocumentsForSession(IDENTITY_ONLY_DOCUMENT_SET_VERSION, []).map(
      ({ id }) => id,
    ),
    ['identity-card', 'passport'],
  );
  assert.deepEqual(
    scannerDocumentsForSession(IDENTITY_ONLY_DOCUMENT_SET_VERSION, [
      'id-front',
    ]).map(({ id }) => id),
    ['identity-card'],
  );
  assert.deepEqual(
    scannerDocumentsForSession(IDENTITY_ONLY_DOCUMENT_SET_VERSION, [
      'passport-data',
    ]).map(({ id }) => id),
    ['passport'],
  );
  assert.equal(
    canCompleteDocumentSession(
      ['id-front', 'id-back'],
      IDENTITY_ONLY_DOCUMENT_SET_VERSION,
    ),
    true,
  );
  assert.equal(
    canCompleteDocumentSession(
      ['passport-data'],
      IDENTITY_ONLY_DOCUMENT_SET_VERSION,
    ),
    true,
  );
  for (const rejected of [
    ['id-front'],
    ['id-back'],
    ['health-front', 'health-back'],
    ['tax-id'],
    ['resume'],
    ['police-certificate'],
    ['id-front', 'id-back', 'passport-data'],
  ]) {
    assert.equal(
      canCompleteDocumentSession(rejected, IDENTITY_ONLY_DOCUMENT_SET_VERSION),
      false,
      rejected.join(','),
    );
  }
});

test('normalizes and checks German tax identification input without exposing a correction', () => {
  assert.equal(normalizeTaxId('86 095 742 719'), '86095742719');
  assert.equal(normalizeTaxId('86\u00a0095-742\u202f719'), '86095742719');
  assert.equal(normalizeTaxId('86/095/742/719'), null);
  assert.equal(isPlausibleTaxId('86 095 742 719'), true);
  assert.equal(isPlausibleTaxId('86095742718'), false);
  assert.equal(isPlausibleTaxId('06095742719'), false);
  assert.equal(isPlausibleTaxId('12345678903'), false);
  assert.equal(isPlausibleTaxId('11123456789'), false);
});

test('accepts the official social-security structure and common tax-number formats', () => {
  assert.equal(
    normalizeSocialSecurityNumber('65 010862 m 12 2'),
    '65010862M122',
  );
  assert.equal(isPlausibleSocialSecurityNumber('65 010862 M 12 2'), true);
  assert.equal(isPlausibleSocialSecurityNumber('65010862-122'), false);
  assert.equal(isPlausibleSocialSecurityNumber('65010862MM122'), false);

  assert.equal(normalizeTaxNumber('12 / 345 / 67890'), '12/345/67890');
  assert.equal(normalizeTaxNumber('1234-0123-12345'), '1234/0123/12345');
  assert.equal(isPlausibleTaxNumber('12/345/67890'), true);
  assert.equal(isPlausibleTaxNumber('1234 0123 12345'), true);
  assert.equal(isPlausibleTaxNumber('123456789'), false);
  assert.equal(isPlausibleTaxNumber('12//345/67890'), false);
});

test('selected scan plan completes only after every chosen document is complete', () => {
  assert.equal(selectedDocumentPlanComplete([], []), false);
  assert.equal(
    selectedDocumentPlanComplete(['passport'], ['passport-data']),
    true,
  );
  assert.equal(
    selectedDocumentPlanComplete(['identity-card'], ['id-front']),
    false,
  );
  assert.equal(
    selectedDocumentPlanComplete(['identity-card'], ['id-front', 'id-back']),
    true,
  );
  assert.equal(
    selectedDocumentPlanComplete(
      ['identity-card', 'passport'],
      ['id-front', 'id-back'],
    ),
    false,
  );
  assert.equal(
    selectedDocumentPlanComplete(
      ['identity-card', 'passport'],
      ['id-front', 'id-back', 'passport-data'],
    ),
    true,
  );
  assert.equal(
    selectedDocumentPlanComplete(['health-card'], ['health-front']),
    false,
  );
  assert.equal(
    selectedDocumentPlanComplete(['unknown'], ['passport-data']),
    false,
  );
});

test('selected scan plan advances within a document and always returns to the dashboard when it is complete', () => {
  assert.deepEqual(
    nextSelectedPlanStep(['identity-card'], ['id-front'], 'id-front'),
    {
      kind: 'capture',
      slot: 'id-back',
    },
  );
  assert.deepEqual(
    nextSelectedPlanStep(['identity-card'], ['id-front', 'id-back'], 'id-back'),
    {
      kind: 'dashboard',
    },
  );
  assert.deepEqual(
    nextSelectedPlanStep(
      ['identity-card', 'passport'],
      ['id-front', 'id-back'],
      'id-back',
    ),
    { kind: 'dashboard' },
  );
  assert.deepEqual(
    nextSelectedPlanStep(
      ['identity-card', 'passport'],
      ['id-front', 'id-back', 'passport-data'],
      'passport-data',
    ),
    { kind: 'dashboard' },
  );
  assert.deepEqual(
    nextSelectedPlanStep(['passport'], ['id-front'], 'id-front'),
    {
      kind: 'invalid',
    },
  );
});

test('maps the exact wide perspective guide and analyzes its asymmetric edges', () => {
  assert.deepEqual(ID_CARD_GUIDE_VIEWBOX, {
    x: 0,
    y: 0,
    width: 100,
    height: 63,
  });
  assert.deepEqual(ID_CARD_GUIDE_QUAD, {
    topLeft: { x: 14, y: 7 },
    topRight: { x: 86, y: 11 },
    bottomRight: { x: 98, y: 59 },
    bottomLeft: { x: 2, y: 55 },
  });

  const guide = { x: 10, y: 150, width: 460, height: 289.8 };
  const quad = guideQuadInRect(guide);
  assertPointClose(quad.topLeft, { x: 74.4, y: 182.2 });
  assertPointClose(quad.topRight, { x: 405.6, y: 200.6 });
  assertPointClose(quad.bottomRight, { x: 460.8, y: 421.4 });
  assertPointClose(quad.bottomLeft, { x: 19.2, y: 403 });

  const accepted = analyzeFramePosition(
    quadrilateralFrameFixture({ quad }),
    guide,
    quad,
  );
  assert.equal(accepted.positioned, true);
  assert.equal(accepted.strongEdges, 4);
  assert.match(accepted.reason, /Position passt/);
  assertPointClose(accepted.box, guide);
  assert.ok(Math.abs(accepted.box.width - guide.width) <= 1e-8);
  assert.ok(Math.abs(accepted.box.height - guide.height) <= 1e-8);
  assert.deepEqual(accepted.quad, quad);
});

test('maps an on-screen perspective guide to the uncropped camera pixels', () => {
  const viewGuide = guideQuadInRect({
    x: 20,
    y: 280,
    width: 360,
    height: 200,
  });
  const sourceGuide = guideQuadInSource(viewGuide, 4_000, 3_000, 400, 800);
  const cameraView = containViewRect(4_000, 3_000, 400, 800);
  for (const name of ['topLeft', 'topRight', 'bottomRight', 'bottomLeft']) {
    assertPointClose(sourceGuide[name], {
      x: ((viewGuide[name].x - cameraView.x) / cameraView.width) * 4_000,
      y: ((viewGuide[name].y - cameraView.y) / cameraView.height) * 3_000,
    });
  }
});

test('builds and draws a projective rectification mesh whose affine patches land exactly', () => {
  const sourceQuad = {
    topLeft: { x: 140, y: 70 },
    topRight: { x: 860, y: 110 },
    bottomRight: { x: 980, y: 590 },
    bottomLeft: { x: 20, y: 550 },
  };
  assertPointClose(projectPointInQuad(sourceQuad, 0, 0), sourceQuad.topLeft);
  assertPointClose(projectPointInQuad(sourceQuad, 1, 0), sourceQuad.topRight);
  assertPointClose(
    projectPointInQuad(sourceQuad, 1, 1),
    sourceQuad.bottomRight,
  );
  assertPointClose(projectPointInQuad(sourceQuad, 0, 1), sourceQuad.bottomLeft);

  const mesh = perspectiveRectificationMesh(sourceQuad, 856, 540, {
    columns: 3,
    rows: 2,
  });
  assert.equal(mesh.columns, 3);
  assert.equal(mesh.rows, 2);
  assert.equal(mesh.triangles.length, 12);
  assertPointClose(mesh.triangles[0].source[0], sourceQuad.topLeft);
  assertPointClose(mesh.triangles.at(-1).source[1], sourceQuad.bottomRight);
  assertPointClose(mesh.triangles[0].destination[0], { x: 0, y: 0 });
  assertPointClose(mesh.triangles.at(-1).destination[1], {
    x: 856,
    y: 540,
  });

  const transforms = [];
  let drawCalls = 0;
  let clips = 0;
  const context = {
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    clip() {
      clips += 1;
    },
    transform(...values) {
      transforms.push(values);
    },
    drawImage() {
      drawCalls += 1;
    },
  };
  const source = {};
  const result = drawPerspectiveQuadAsRectangle(
    context,
    source,
    sourceQuad,
    856,
    540,
    {
      columns: 3,
      rows: 2,
    },
  );
  assert.deepEqual(result, { columns: 3, rows: 2, triangleCount: 12 });
  assert.equal(clips, 12);
  assert.equal(drawCalls, 12);
  assert.equal(transforms.length, 12);

  for (let index = 0; index < mesh.triangles.length; index += 1) {
    const [a, b, c, d, e, f] = transforms[index];
    for (let point = 0; point < 3; point += 1) {
      const sourcePoint = mesh.triangles[index].source[point];
      assertPointClose(
        {
          x: a * sourcePoint.x + c * sourcePoint.y + e,
          y: b * sourcePoint.x + d * sourcePoint.y + f,
        },
        mesh.triangles[index].destination[point],
        1e-6,
      );
    }
  }
});

test('rejects malformed perspective geometry before analysis or drawing', () => {
  const crossedQuad = {
    topLeft: { x: 0, y: 0 },
    topRight: { x: 100, y: 100 },
    bottomRight: { x: 100, y: 0 },
    bottomLeft: { x: 0, y: 100 },
  };
  assert.throws(
    () => guideQuadInRect({ x: 0, y: 0, width: 100, height: 63 }, crossedQuad),
    /ungültig/,
  );
  assert.throws(
    () => perspectiveRectificationMesh(crossedQuad, 856, 540),
    /ungültig/,
  );
});

test('finds a detailed ID-1 card without rejecting ordinary placement variation', () => {
  const guide = { x: 35, y: 201, width: 410, height: 259 };
  const accepted = analyzeFramePosition(frameFixture(), guide);
  assert.equal(accepted.positioned, true);
  assert.equal(accepted.strongEdges, 4);
  assert.match(accepted.reason, /Position passt/);

  const ordinaryVariation = analyzeFramePosition(
    frameFixture({ card: { x: 132, y: 201, width: 340, height: 214 } }),
    guide,
  );
  assert.equal(ordinaryVariation.positioned, true);
});

test('accepts a low-contrast ID-1 card and anchors the hold to the visible guide', () => {
  const guide = { x: 110, y: 65, width: 260, height: 412 };
  const accepted = analyzeFramePosition(
    frameFixture({
      card: guide,
      backgroundValue: 160,
      cardValue: 190,
      textValue: 150,
    }),
    guide,
  );
  assert.equal(accepted.positioned, true);
  assert.equal(accepted.strongEdges, 4);
  assert.ok(accepted.box.height > accepted.box.width);
  assert.deepEqual(accepted.box, guide);

  const emptyGuide = analyzeFramePosition(
    frameFixture({
      card: guide,
      backgroundValue: 160,
      cardValue: 160,
      textValue: 160,
    }),
    guide,
  );
  assert.equal(emptyGuide.positioned, false);
});

test('accepts a mildly perspective ID card and ordinary sideways roll', () => {
  const guide = { x: 110, y: 65, width: 260, height: 412 };
  for (const topInsetFraction of [0.08, 0.14]) {
    const accepted = analyzeFramePosition(
      perspectiveFrameFixture({ guide, topInsetFraction }),
      guide,
    );
    assert.equal(
      accepted.positioned,
      true,
      `top inset ${topInsetFraction} should be accepted`,
    );
    assert.ok(accepted.strongEdges >= 3);
  }

  for (const rollDegrees of [-6, 6]) {
    const accepted = analyzeFramePosition(
      perspectiveFrameFixture({ guide, topInsetFraction: 0.08, rollDegrees }),
      guide,
    );
    assert.equal(
      accepted.positioned,
      true,
      `${rollDegrees} degrees of roll should be accepted`,
    );
  }

  const noisyCameraFrame = analyzeFramePosition(
    perspectiveFrameFixture({
      guide,
      topInsetFraction: 0.08,
      rollDegrees: 3,
      noiseAmplitude: 20,
    }),
    guide,
  );
  assert.equal(
    noisyCameraFrame.positioned,
    true,
    'ordinary low-light camera noise must not block the green guide',
  );
});

test('strict live gate accepts a printed document surface and rejects keyboards', () => {
  const guide = { x: 35, y: 201, width: 410, height: 259 };
  const document = analyzeFramePosition(
    plausibleDocumentFixture(),
    guide,
    null,
    {
      requireDocumentPresence: true,
      slot: 'id-front',
    },
  );
  assert.equal(document.positioned, true, JSON.stringify(document));
  assert.equal(document.documentPresent, true);
  assert.ok(document.documentEdges >= 3);
  assert.ok(document.texture.textComponents >= 8);
  assert.ok(document.texture.textBands >= 2);
  assert.equal(document.texture.gridLike, false);

  for (const light of [true, false]) {
    const keyboard = analyzeFramePosition(
      keyboardFixture({ light }),
      guide,
      null,
      {
        requireDocumentPresence: true,
        slot: 'id-front',
      },
    );
    assert.equal(
      keyboard.positioned,
      false,
      `${light ? 'light' : 'dark'} keyboard must be rejected: ${JSON.stringify(keyboard)}`,
    );
    assert.equal(keyboard.documentPresent, false);
    assert.match(keyboard.reason, /Kein Dokument erkannt|vollständig/);
  }
});

test('a live-qualified softly focused ID survives only the automatic-capture presence gate', () => {
  const guide = { x: 35, y: 201, width: 410, height: 259 };
  const card = { x: 76, y: 227, width: 328, height: 207 };
  const softDocument = plausibleDocumentFixture({
    card,
    backgroundValue: 132,
    cardValue: 170,
    textValue: 160,
  });
  const live = analyzeFramePosition(softDocument, guide, null, {
    requireDocumentPresence: true,
    slot: 'id-front',
  });
  assert.equal(live.positioned, true, JSON.stringify(live));
  assert.equal(live.documentPresent, true);
  assert.equal(live.texture.liveAccepted, true);
  assert.ok(live.texture.textComponents >= 3);
  assert.equal(live.texture.strongKeyboardPattern, false);
  assert.match(live.reason, /Position passt/);

  const frozen = analyzeDocumentPresence(softDocument, {
    regionRect: card,
    slot: 'id-front',
  });
  assert.equal(
    frozen.accepted,
    false,
    'the strict reusable document gate must remain unchanged',
  );

  const automaticCapture = analyzeDocumentPresence(softDocument, {
    // The real automatic capture rechecks the frozen guide crop, not the
    // tighter edge box found by the live detector.
    regionRect: guide,
    slot: 'id-front',
    liveQualified: true,
  });
  assert.equal(
    automaticCapture.accepted,
    true,
    'a frame that already sustained the green live gate must not fail a stricter duplicate texture gate',
  );
  assert.equal(automaticCapture.metrics.accepted, false);
  assert.equal(
    automaticCapture.metrics.liveAccepted,
    false,
    'the frozen crop may score differently; the attestation comes from the sustained live gate',
  );
});

test('frozen-frame document gate rejects a keyboard before feedback or review', () => {
  const document = analyzeDocumentPresence(plausibleDocumentFixture(), {
    regionRect: { x: 35, y: 201, width: 410, height: 259 },
    slot: 'id-front',
  });
  assert.equal(document.accepted, true, JSON.stringify(document));

  for (const light of [false, true]) {
    const keyboard = analyzeDocumentPresence(keyboardFixture({ light }), {
      regionRect: { x: 35, y: 201, width: 410, height: 259 },
      slot: 'id-front',
    });
    assert.equal(
      keyboard.accepted,
      false,
      `${light ? 'light' : 'dark'} keyboard must fail frozen-frame validation`,
    );
    assert.equal(keyboard.status, 'document');
  }

  for (const light of [true, false]) {
    const staggered = analyzeDocumentPresence(
      staggeredKeyboardFixture({ light }),
      {
        regionRect: { x: 35, y: 201, width: 410, height: 259 },
        slot: 'id-front',
      },
    );
    assert.equal(
      staggered.accepted,
      false,
      `${light ? 'light' : 'dark'} staggered keyboard must fail frozen-frame validation`,
    );
    if (light) assert.equal(staggered.metrics.staggeredKeyGridLike, true);
  }
});

test('strict live gate rejects staggered laptop keys and a wide space bar', () => {
  const guide = { x: 35, y: 201, width: 410, height: 259 };
  for (const light of [true, false]) {
    const keyboard = analyzeFramePosition(
      staggeredKeyboardFixture({ light }),
      guide,
      null,
      {
        requireDocumentPresence: true,
        slot: 'id-front',
      },
    );
    assert.equal(
      keyboard.positioned,
      false,
      `${light ? 'light' : 'dark'} staggered keyboard must not start the countdown`,
    );
    assert.equal(keyboard.documentPresent, false);
    if (light) assert.equal(keyboard.texture.staggeredKeyGridLike, true);
  }
});

test('document presence rejects an empty card-shaped surface', () => {
  const empty = analyzeDocumentPresence(
    frameFixture({
      card: { x: 35, y: 201, width: 410, height: 259 },
      backgroundValue: 35,
      cardValue: 205,
      textValue: 205,
    }),
    {
      regionRect: { x: 35, y: 201, width: 410, height: 259 },
      slot: 'id-front',
    },
  );
  assert.equal(empty.accepted, false);
  assert.equal(empty.metrics.textComponents, 0);

  const guide = { x: 35, y: 201, width: 410, height: 259 };
  const liveEmpty = analyzeFramePosition(
    frameFixture({
      card: guide,
      backgroundValue: 35,
      cardValue: 205,
      textValue: 205,
    }),
    guide,
    null,
    { requireDocumentPresence: true, slot: 'id-front' },
  );
  assert.equal(liveEmpty.positioned, false);
  assert.equal(liveEmpty.documentPresent, false);
});

test('requires three real seconds of stable positioning and tolerates brief jitter', () => {
  const frameSize = { width: 480, height: 640 };
  const box = { x: 35, y: 201, width: 410, height: 259 };
  const valid = { positioned: true, box };
  const invalid = { positioned: false, box: null };
  let state = updateHoldState(createHoldState(), valid, 10_000, frameSize);
  assert.equal(state.countdown, 3);
  state = updateHoldState(state, valid, 11_001, frameSize);
  assert.equal(state.countdown, 2);
  state = updateHoldState(state, invalid, 11_200, frameSize);
  assert.equal(
    state.holding,
    true,
    'short invalid frames use the grace window',
  );
  state = updateHoldState(state, valid, 12_001, frameSize);
  assert.equal(state.countdown, 1);
  state = updateHoldState(state, valid, 13_000, frameSize);
  assert.equal(state.ready, true);
  assert.equal(state.countdown, 0);

  const readyGrace = updateHoldState(state, invalid, 13_150, frameSize);
  assert.equal(
    readyGrace.ready,
    true,
    'a noisy frame at the trigger boundary keeps the completed hold ready',
  );

  const autofocusGrace = updateHoldState(state, invalid, 13_500, frameSize);
  assert.equal(autofocusGrace.holding, true);
  assert.equal(autofocusGrace.ready, true);

  const reset = updateHoldState(state, invalid, 13_700, frameSize);
  assert.equal(reset.holding, false);
  assert.equal(reset.ready, false);
  assert.equal(reset.countdown, 3);
});

test('large movement restarts the countdown instead of capturing a moving card', () => {
  const frameSize = { width: 480, height: 640 };
  const first = updateHoldState(
    createHoldState(),
    {
      positioned: true,
      box: { x: 35, y: 201, width: 410, height: 259 },
    },
    1_000,
    frameSize,
  );
  const moved = updateHoldState(
    first,
    {
      positioned: true,
      box: { x: 58, y: 201, width: 410, height: 259 },
    },
    2_500,
    frameSize,
  );
  assert.equal(moved.stableSince, 2_500);
  assert.equal(moved.countdown, 3);
});

test('browser quality gate matches desktop resolution and sharpness thresholds', () => {
  const accepted = analyzeCaptureQuality(sharpCapture());
  assert.equal(accepted.accepted, true);
  assert.ok(accepted.metrics.contrast > 22);
  assert.ok(accepted.metrics.sharpness > 9);

  const tooSmall = analyzeCaptureQuality(sharpCapture(900, 600));
  assert.equal(tooSmall.accepted, false);
  assert.equal(tooSmall.status, 'resolution');

  const smooth = new Float32Array(1_400 * 900);
  for (let index = 0; index < smooth.length; index += 1) {
    const x = index % 1_400;
    const y = Math.floor(index / 1_400);
    smooth[index] = 132 + 54 * Math.sin(x / 70) + 26 * Math.sin(y / 58);
  }
  const blurry = analyzeCaptureQuality({
    data: smooth,
    width: 1_400,
    height: 900,
  });
  assert.equal(blurry.accepted, false);
  assert.equal(blurry.status, 'sharpness');
});

test('ID back sends bounded glare to readability review but still rejects broad washout', () => {
  const securityStrip = addVerticalClippedReflection(sharpCapture(), 0.1);
  const strictResult = analyzeCaptureQuality(securityStrip);
  assert.equal(strictResult.status, 'glare');
  assert.ok(strictResult.metrics.clippedLight < 0.16);

  const backResult = analyzeCaptureQuality(securityStrip, {
    tolerateLocalizedSecurityReflection: true,
  });
  assert.equal(backResult.accepted, true);

  const horizontalStrip = analyzeCaptureQuality(
    addHorizontalClippedReflection(sharpCapture(), 0.1),
    { tolerateLocalizedSecurityReflection: true },
  );
  assert.equal(horizontalStrip.accepted, true);

  const moderatelyWideGlare = analyzeCaptureQuality(
    addVerticalClippedReflection(sharpCapture(), 0.13),
    { tolerateLocalizedSecurityReflection: true },
  );
  assert.equal(moderatelyWideGlare.accepted, true);
  assert.equal(moderatelyWideGlare.status, 'accepted-with-glare');
  assert.match(moderatelyWideGlare.message, /Vorschau/);
  assert.ok(moderatelyWideGlare.metrics.clippedLight < 0.16);

  const wideLongGlare = analyzeCaptureQuality(
    addClippedReflectionBox(sharpCapture(), {
      leftRatio: 0.2,
      rightRatio: 0.35,
      topRatio: 0.15,
      bottomRatio: 0.85,
    }),
    { tolerateLocalizedSecurityReflection: true },
  );
  assert.equal(wideLongGlare.accepted, true);
  assert.equal(wideLongGlare.status, 'accepted-with-glare');
  assert.ok(wideLongGlare.metrics.clippedLight < 0.16);

  const broadGlare = analyzeCaptureQuality(
    addVerticalClippedReflection(sharpCapture(), 0.18),
    { tolerateLocalizedSecurityReflection: true },
  );
  assert.equal(broadGlare.status, 'glare');
  assert.ok(broadGlare.metrics.clippedLight > 0.16);

  const compactGlare = analyzeCaptureQuality(
    addClippedReflectionBox(sharpCapture(), {
      leftRatio: 0.18,
      rightRatio: 0.42,
      topRatio: 0.18,
      bottomRatio: 0.42,
    }),
    { tolerateLocalizedSecurityReflection: true },
  );
  assert.equal(compactGlare.accepted, true);
  assert.equal(compactGlare.status, 'accepted-with-glare');
  assert.ok(compactGlare.metrics.clippedLight < 0.16);

  const fragmentedFoilGlare = analyzeCaptureQuality(
    addFragmentedClippedReflection(sharpCapture()),
    { tolerateLocalizedSecurityReflection: true },
  );
  assert.equal(fragmentedFoilGlare.accepted, true);
  assert.equal(fragmentedFoilGlare.status, 'accepted-with-glare');

  const sameFragmentedGlareOnAnotherSide = analyzeCaptureQuality(
    addFragmentedClippedReflection(sharpCapture()),
  );
  assert.equal(sameFragmentedGlareOnAnotherSide.accepted, false);
  assert.equal(sameFragmentedGlareOnAnotherSide.status, 'glare');
});

test('sharp 720p guide crops may pass native preflight before final upscale', () => {
  const fallbackCrop = sharpCapture(700, 440);
  assert.equal(analyzeCaptureQuality(fallbackCrop).status, 'resolution');
  const nativePreflight = analyzeCaptureQuality(fallbackCrop, {
    minimumLongEdge: 640,
    minimumShortEdge: 400,
    minimumSharpness: 12,
  });
  assert.equal(nativePreflight.accepted, true);
  assert.ok(nativePreflight.metrics.sharpness >= 12);
});

test('scan enhancement remains conservative and never changes alpha', () => {
  const image = {
    width: 2,
    height: 1,
    data: new Uint8ClampedArray([100, 120, 140, 77, 220, 200, 180, 91]),
  };
  const before = Uint8ClampedArray.from(image.data);
  enhanceScanPixels(image);
  assert.equal(image.data[3], 77);
  assert.equal(image.data[7], 91);
  assert.ok(Math.abs(image.data[0] - before[0]) < 16);
  assert.ok(Math.abs(image.data[5] - before[5]) < 16);
});

test('cover and contain mappings preserve their intended camera geometry', () => {
  assert.deepEqual(coverSourceRect(4_000, 3_000, 400, 800), {
    x: 1_250,
    y: 0,
    width: 1_500,
    height: 3_000,
  });
  assert.deepEqual(containViewRect(4_000, 3_000, 400, 800), {
    x: 0,
    y: 250,
    width: 400,
    height: 300,
  });
  const crop = normalizedIdCrop(
    { x: 100, y: 200, width: 800, height: 520 },
    1_000,
    1_000,
  );
  assert.ok(Math.abs(crop.width / crop.height - 85.6 / 53.98) < 1e-10);
  assert.ok(crop.x <= 100);
  assert.ok(crop.y <= 200);
  assert.ok(crop.x + crop.width >= 900);
  assert.ok(crop.y + crop.height >= 720);
});

test('fixed guide maps to the exact uncropped camera pixels', () => {
  const crop = guideCropInSource(
    { x: 50, y: 275, width: 300, height: 200 },
    4_000,
    3_000,
    400,
    800,
  );
  assert.deepEqual(crop, {
    x: 500,
    y: 250,
    width: 3_000,
    height: 2_000,
  });
  assert.throws(
    () =>
      guideCropInSource(
        { x: 50, y: 100, width: 300, height: 200 },
        4_000,
        3_000,
        400,
        800,
      ),
    /außerhalb des Kamerabilds/,
  );
});

test('portrait crop preserves the complete card before counterclockwise landscape rotation', () => {
  const box = { x: 110, y: 65, width: 260, height: 412 };
  const crop = normalizedIdCrop(box, 480, 640, 0.018, 'portrait');
  assert.ok(
    Math.abs(crop.width / crop.height - ID_CARD_PORTRAIT_ASPECT_RATIO) < 1e-10,
  );
  assert.ok(crop.x <= box.x);
  assert.ok(crop.y <= box.y);
  assert.ok(crop.x + crop.width >= box.x + box.width);
  assert.ok(crop.y + crop.height >= box.y + box.height);
  assert.ok(crop.x >= 0 && crop.y >= 0);
  assert.ok(crop.x + crop.width <= 480);
  assert.ok(crop.y + crop.height <= 640);

  const layout = portraitCaptureLayout({ width: 1_514, height: 2_400 });
  assert.deepEqual(layout, {
    width: 2_400,
    height: Math.floor(2_400 / ID_CARD_ASPECT_RATIO),
    clockwise: false,
  });

  const calls = [];
  const context = {
    save: () => calls.push(['save']),
    translate: (...values) => calls.push(['translate', ...values]),
    rotate: (...values) => calls.push(['rotate', ...values]),
    drawImage: (...values) => calls.push(['drawImage', ...values]),
    restore: () => calls.push(['restore']),
  };
  const source = {};
  drawPortraitCropAsLandscape(context, source, crop, 2_400, layout.height);
  assert.deepEqual(calls, [
    ['save'],
    ['translate', 0, layout.height],
    ['rotate', -Math.PI / 2],
    [
      'drawImage',
      source,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      layout.height,
      2_400,
    ],
    ['restore'],
  ]);
});

test('passport landscape capture uses its wider 125 by 88 document ratio', () => {
  const box = { x: 70, y: 120, width: 398, height: 280 };
  const crop = normalizedIdCrop(
    box,
    640,
    520,
    0.018,
    'landscape',
    PASSPORT_ASPECT_RATIO,
  );
  assert.ok(Math.abs(crop.width / crop.height - PASSPORT_ASPECT_RATIO) < 1e-10);
  assert.ok(crop.x <= box.x);
  assert.ok(crop.y <= box.y);
  assert.ok(crop.x + crop.width >= box.x + box.width);
  assert.ok(crop.y + crop.height >= box.y + box.height);
  const outputWidth = Math.floor(Math.min(2_400, crop.width));
  const outputHeight = Math.floor(outputWidth / PASSPORT_ASPECT_RATIO);
  assert.ok(outputWidth > outputHeight);
  assert.ok(
    Math.abs(outputWidth / outputHeight - PASSPORT_ASPECT_RATIO) < 0.002,
  );
});

test('simplified identity capture asks for front, then back, and supports single-sided documents', async () => {
  const {
    identityCaptureStateFromSlots,
    identityCaptureUploadSlots,
    nextIdentityCaptureSide,
    IDENTITY_CAPTURE_OUTPUT_WIDTH,
    canCompleteDocumentSession,
    IDENTITY_ONLY_DOCUMENT_SET_VERSION,
  } = await import('./scanner-core.js');

  assert.equal(nextIdentityCaptureSide({}), 'front');
  assert.equal(nextIdentityCaptureSide({ hasFront: true }), 'back');
  assert.equal(
    nextIdentityCaptureSide({ hasFront: true, hasBack: true }),
    null,
  );
  assert.equal(
    nextIdentityCaptureSide({ hasFront: true, singleSided: true }),
    null,
  );
  // The back alone never completes the document.
  assert.equal(nextIdentityCaptureSide({ hasBack: true }), 'front');

  // The upload slots are exactly the two alternatives that the relay and both
  // desktop generations accept for set 5.
  for (const singleSided of [false, true]) {
    assert.equal(
      canCompleteDocumentSession(
        identityCaptureUploadSlots({ singleSided }),
        IDENTITY_ONLY_DOCUMENT_SET_VERSION,
      ),
      true,
    );
  }
  assert.deepEqual(identityCaptureUploadSlots(), ['id-front', 'id-back']);
  assert.deepEqual(identityCaptureUploadSlots({ singleSided: true }), [
    'passport-data',
  ]);

  assert.deepEqual(identityCaptureStateFromSlots([]), {
    singleSided: false,
    frontDone: false,
    backDone: false,
  });
  assert.deepEqual(identityCaptureStateFromSlots(['id-front']), {
    singleSided: false,
    frontDone: true,
    backDone: false,
  });
  assert.deepEqual(identityCaptureStateFromSlots(['passport-data']), {
    singleSided: true,
    frontDone: true,
    backDone: true,
  });

  // The desktop relay requires at least 1200 x 700 pixels for card slots.
  assert.equal(IDENTITY_CAPTURE_OUTPUT_WIDTH, 1_800);
  assert.ok(IDENTITY_CAPTURE_OUTPUT_WIDTH / (85.6 / 53.98) >= 700);
  assert.ok(IDENTITY_CAPTURE_OUTPUT_WIDTH / (125 / 88) >= 700);
});

test('identity-only set 5 announced by the relay corrects the v4 bootstrap of older laptops, never the other way', async () => {
  const { reconcileDiscoveredDocumentSetVersion } =
    await import('./scanner-core.js');
  // Desktop <= 1.0.371 encrypted set 4 into the identity-only bootstrap.
  assert.equal(reconcileDiscoveredDocumentSetVersion(4, 5), 5);
  // Correct laptops and hiring sessions stay untouched.
  assert.equal(reconcileDiscoveredDocumentSetVersion(5, 5), 5);
  assert.equal(reconcileDiscoveredDocumentSetVersion(4, 4), 4);
  assert.equal(reconcileDiscoveredDocumentSetVersion(3, 3), 3);
  assert.equal(reconcileDiscoveredDocumentSetVersion(4, undefined), 4);
  // Never a downgrade and never a jump from other sets.
  assert.equal(reconcileDiscoveredDocumentSetVersion(5, 4), 5);
  assert.equal(reconcileDiscoveredDocumentSetVersion(5, 3), 5);
  assert.equal(reconcileDiscoveredDocumentSetVersion(3, 5), 3);
  assert.equal(reconcileDiscoveredDocumentSetVersion(2, 5), 2);
  // Set 6 is never reconciled: a 4/6 mismatch must fail at the claim check.
  assert.equal(reconcileDiscoveredDocumentSetVersion(6, 6), 6);
  assert.equal(reconcileDiscoveredDocumentSetVersion(6, undefined), 6);
  assert.equal(reconcileDiscoveredDocumentSetVersion(4, 6), 4);
  assert.equal(reconcileDiscoveredDocumentSetVersion(6, 5), 6);
  assert.equal(reconcileDiscoveredDocumentSetVersion(6, 4), 6);
});

// Synthetic, privacy-free card for the whole-card check: a light ID-1
// rectangle (optionally any convex quad) with a portrait block, text lines and
// a header band, on a plain desk. Nothing here resembles real personal data.
function projectiveFromUnitSquare({
  topLeft,
  topRight,
  bottomRight,
  bottomLeft,
}) {
  const dx1 = topRight.x - bottomRight.x;
  const dx2 = bottomLeft.x - bottomRight.x;
  const dx3 = topLeft.x - topRight.x + bottomRight.x - bottomLeft.x;
  const dy1 = topRight.y - bottomRight.y;
  const dy2 = bottomLeft.y - bottomRight.y;
  const dy3 = topLeft.y - topRight.y + bottomRight.y - bottomLeft.y;
  let g = 0;
  let h = 0;
  if (Math.abs(dx3) > 1e-10 || Math.abs(dy3) > 1e-10) {
    const determinant = dx1 * dy2 - dx2 * dy1;
    g = (dx3 * dy2 - dx2 * dy3) / determinant;
    h = (dx1 * dy3 - dx3 * dy1) / determinant;
  }
  return [
    topRight.x - topLeft.x + g * topRight.x,
    bottomLeft.x - topLeft.x + h * bottomLeft.x,
    topLeft.x,
    topRight.y - topLeft.y + g * topRight.y,
    bottomLeft.y - topLeft.y + h * bottomLeft.y,
    topLeft.y,
    g,
    h,
    1,
  ];
}

function invert3([a, b, c, d, e, f, g, h, i]) {
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const determinant = a * A + b * B + c * C;
  return [
    A / determinant,
    -(b * i - c * h) / determinant,
    (b * f - c * e) / determinant,
    B / determinant,
    (a * i - c * g) / determinant,
    -(a * f - c * d) / determinant,
    C / determinant,
    -(a * h - b * g) / determinant,
    (a * e - b * d) / determinant,
  ];
}

function cardQuad(card, rollDegrees = 0, topInset = 0) {
  const center = { x: card.x + card.width / 2, y: card.y + card.height / 2 };
  const radians = (rollDegrees * Math.PI) / 180;
  const rotate = ({ x, y }) => ({
    x:
      center.x +
      (x - center.x) * Math.cos(radians) -
      (y - center.y) * Math.sin(radians),
    y:
      center.y +
      (x - center.x) * Math.sin(radians) +
      (y - center.y) * Math.cos(radians),
  });
  const inset = card.width * topInset;
  return {
    topLeft: rotate({ x: card.x + inset, y: card.y }),
    topRight: rotate({ x: card.x + card.width - inset, y: card.y }),
    bottomRight: rotate({ x: card.x + card.width, y: card.y + card.height }),
    bottomLeft: rotate({ x: card.x, y: card.y + card.height }),
  };
}

function wholeCardFixture({
  width,
  height,
  quad,
  backgroundValue = 35,
  cardValue = 205,
  textValue = 48,
  noiseAmplitude = 0,
  cornerRadius = 0.037,
  clutter = [],
  blobs = [],
  print = null,
}) {
  const values = new Float32Array(width * height).fill(backgroundValue);
  for (const block of clutter) {
    for (
      let y = Math.max(0, Math.floor(block.y));
      y < Math.min(height, block.y + block.height);
      y += 1
    ) {
      for (
        let x = Math.max(0, Math.floor(block.x));
        x < Math.min(width, block.x + block.width);
        x += 1
      ) {
        values[y * width + x] = block.value;
      }
    }
  }
  const inverse = invert3(projectiveFromUnitSquare(quad));
  const points = Object.values(quad);
  const minimumX = Math.max(
    0,
    Math.floor(Math.min(...points.map(({ x }) => x))),
  );
  const maximumX = Math.min(
    width - 1,
    Math.ceil(Math.max(...points.map(({ x }) => x))),
  );
  const minimumY = Math.max(
    0,
    Math.floor(Math.min(...points.map(({ y }) => y))),
  );
  const maximumY = Math.min(
    height - 1,
    Math.ceil(Math.max(...points.map(({ y }) => y))),
  );
  const textLines = [0.13, 0.235, 0.37, 0.515, 0.655, 0.805];
  for (let y = minimumY; y <= maximumY; y += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const w = inverse[6] * px + inverse[7] * py + inverse[8];
      const u = (inverse[0] * px + inverse[1] * py + inverse[2]) / w;
      const v = (inverse[3] * px + inverse[4] * py + inverse[5]) / w;
      if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) continue;
      const ru = cornerRadius;
      const rv = cornerRadius * ID_CARD_ASPECT_RATIO;
      const du = u < ru ? ru - u : u > 1 - ru ? u - (1 - ru) : 0;
      const dv = v < rv ? rv - v : v > 1 - rv ? v - (1 - rv) : 0;
      if (du > 0 && dv > 0 && (du / ru) ** 2 + (dv / rv) ** 2 > 1) continue;
      let value = cardValue;
      if (u >= 0.055 && u <= 0.33 && v >= 0.2 && v <= 0.88) {
        value =
          110 +
          (((Math.floor(u * 400) * 7 + Math.floor(v * 300) * 5) % 40) - 20);
      } else if (u >= 0.38 && u <= 0.95) {
        for (const [line, top] of textLines.entries()) {
          const glyph = Math.floor((u - 0.38) / 0.024);
          if (
            v >= top &&
            v <= top + 0.045 &&
            glyph % 3 !== 2 &&
            glyph < 14 + (line % 4) * 2
          ) {
            value = textValue;
          }
        }
      }
      if (v > 0.03 && v < 0.07 && u > 0.05 && u < 0.95) {
        if (Math.floor((u - 0.05) / 0.02) % 4 !== 3) value = textValue + 20;
      }
      values[y * width + x] = print?.(u, v) ?? value;
    }
  }
  for (const blob of blobs) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (
          ((x - blob.cx) / blob.rx) ** 2 + ((y - blob.cy) / blob.ry) ** 2 <=
          1
        ) {
          values[y * width + x] = blob.value;
        }
      }
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  let seed = 0x45d9f3b;
  for (let index = 0; index < values.length; index += 1) {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    const noise =
      noiseAmplitude > 0
        ? ((seed >>> 24) / 255) * noiseAmplitude * 2 - noiseAmplitude
        : 0;
    const value = Math.max(0, Math.min(255, Math.round(values[index] + noise)));
    data[index * 4] = value;
    data[index * 4 + 1] = value;
    data[index * 4 + 2] = value;
    data[index * 4 + 3] = 255;
  }
  return { data, width, height };
}

// Post-capture geometry: the analysed image is the guide plus 20 %, the
// upload is the guide plus CARD_CAPTURE_OUTPUT_MARGIN. The live frame uses
// width 480 analysed at 360, the frozen photo 960 analysed at 480.
function wholeCardGeometry(width = 640, analysisLongEdge) {
  const guideWidth = width / 1.4;
  const guideHeight = guideWidth / ID_CARD_ASPECT_RATIO;
  const height = Math.round(guideHeight * 1.4);
  const guide = {
    x: (width - guideWidth) / 2,
    y: (height - guideHeight) / 2,
    width: guideWidth,
    height: guideHeight,
  };
  const { output } = cardCompletenessLayout(guide, width, height);
  const cardAt = (scale, shiftX = 0, shiftY = 0) => {
    const cardWidth = guide.width * scale;
    const cardHeight = guide.height * scale;
    return {
      x: guide.x + (guide.width - cardWidth) / 2 + shiftX * guide.width,
      y: guide.y + (guide.height - cardHeight) / 2 + shiftY * guide.height,
      width: cardWidth,
      height: cardHeight,
    };
  };
  const check = (options) =>
    analyzeCardCompleteness(wholeCardFixture({ width, height, ...options }), {
      guideRect: guide,
      outputRect: output,
      ...(analysisLongEdge ? { analysisLongEdge } : {}),
    });
  return { width, height, guide, output, cardAt, check };
}

test('whole-card layout keeps the ID-1 aspect and analyses beyond the upload', () => {
  const layout = cardCompletenessLayout(
    { x: 709.5, y: 316.5, width: 2421, height: 1527 },
    3840,
    2160,
  );
  assert.ok(
    Math.abs(
      layout.output.width / layout.output.height - ID_CARD_ASPECT_RATIO,
    ) < 1e-9,
  );
  assert.ok(
    Math.abs(
      layout.output.width - 2421 * (1 + 2 * CARD_CAPTURE_OUTPUT_MARGIN),
    ) < 2,
  );
  assert.ok(layout.output.x <= 709.5 && layout.output.y <= 316.5);
  assert.ok(Math.abs(layout.region.width - 2421 * 1.4) < 1);
  assert.ok(Math.abs(layout.region.height - 1527 * 1.4) < 1);
  assert.ok(Math.abs(layout.region.y - (316.5 - 1527 * 0.2)) < 1e-6);
  assert.ok(layout.region.x <= layout.output.x);
  assert.ok(layout.region.y <= layout.output.y);
  assert.ok(
    layout.region.x + layout.region.width >=
      layout.output.x + layout.output.width,
  );
  assert.ok(
    layout.region.y + layout.region.height >=
      layout.output.y + layout.output.height,
  );

  // 1080p frame with a guide close to the frame border: everything is clamped
  // to the camera frame and the upload still contains the whole guide.
  const clamped = cardCompletenessLayout(
    { x: 160, y: 40, width: 1600, height: 1009 },
    1920,
    1080,
  );
  assert.ok(clamped.region.x >= 0 && clamped.region.y >= 0);
  assert.ok(clamped.region.x + clamped.region.width <= 1920);
  assert.ok(clamped.region.y + clamped.region.height <= 1080);
  assert.ok(clamped.output.y >= 0);
  assert.ok(clamped.output.y + clamped.output.height <= 1080 + 1e-9);
  assert.throws(() => cardCompletenessLayout(null, 100, 100), TypeError);
});

test('only ID-1 card slots get the whole-card check', () => {
  for (const slot of [
    'identity-document-000001',
    'identity-document-000002',
    'identity-document-000003',
    'front',
    'back',
    'id-front',
    'id-back',
    'health-front',
    'health-back',
    'bank-card',
    'driving-license-front',
    'driving-license-back',
  ]) {
    assert.equal(isWholeCardSlot(slot), true, slot);
  }
  for (const slot of [
    'passport-data',
    'passport-photo',
    'tax-id',
    'resume',
    'police-certificate',
    'registration-certificate',
    'registration-certificate-000001',
    'social-security-number',
    'tax-number',
    'health-insurance-document',
    'bank-proof',
    'qualification-certificate-000001',
    'identity-document-000000',
    undefined,
  ]) {
    assert.equal(isWholeCardSlot(slot), false, String(slot));
  }
});

test('whole-card check accepts complete cards on dark, mid and light desks', () => {
  const { cardAt, check } = wholeCardGeometry();
  for (const backgroundValue of [35, 128, 232]) {
    for (const scale of [0.7, 0.85, 1, 1.06]) {
      const result = check({ quad: cardQuad(cardAt(scale)), backgroundValue });
      assert.equal(
        result.accepted,
        true,
        `${backgroundValue}/${scale}: ${result.reason}`,
      );
      assert.equal(result.status, 'accepted');
    }
    for (const [roll, inset] of [
      [-5, 0],
      [5, 0],
      [0, 0.08],
      [4, 0.06],
    ]) {
      const result = check({
        quad: cardQuad(cardAt(0.95), roll, inset),
        backgroundValue,
        noiseAmplitude: 12,
      });
      assert.equal(
        result.accepted,
        true,
        `${backgroundValue}/${roll}/${inset}`,
      );
    }
  }
});

test('whole-card check rejects a card that overflows or leaves the upload', () => {
  const { cardAt, check } = wholeCardGeometry();
  const placements = [
    ...[1.1, 1.16, 1.25, 1.4].map((scale) => [scale, 0, 0]),
    ...[0.1, -0.1, 0.16, -0.16, 0.22, -0.22, 0.28, -0.28].map((shift) => [
      1,
      shift,
      0,
    ]),
    ...[0.08, -0.08, 0.15, -0.15].map((shift) => [1, 0, shift]),
    [0.98, 0.07, 0.07],
  ];
  for (const backgroundValue of [35, 232]) {
    for (const [scale, shiftX, shiftY] of placements) {
      const result = check({
        quad: cardQuad(cardAt(scale, shiftX, shiftY)),
        backgroundValue,
      });
      assert.equal(
        result.accepted,
        false,
        `${backgroundValue}/${scale}/${shiftX}/${shiftY}`,
      );
      assert.equal(result.status, 'card-incomplete');
      assert.match(result.message, /allen vier Ecken/);
      assert.equal(result.message, CARD_INCOMPLETE_MESSAGE);
    }
  }
});

test('printed content never replaces a cut-off card edge', () => {
  const { cardAt, check } = wholeCardGeometry(960);
  // Light desk: the portrait block would be the strongest left "edge".
  assert.equal(
    check({ quad: cardQuad(cardAt(1, -0.09)), backgroundValue: 232 }).accepted,
    false,
  );
  // Mid desk: the header band would be the strongest top "edge".
  assert.equal(
    check({ quad: cardQuad(cardAt(1, 0, -0.09)), backgroundValue: 128 })
      .accepted,
    false,
  );
  // The left card edge lies beyond the analysed region.
  assert.equal(
    check({ quad: cardQuad(cardAt(1, -0.24)), backgroundValue: 232 }).accepted,
    false,
  );
  assert.equal(
    check({ quad: cardQuad(cardAt(1, 0, -0.3)), backgroundValue: 128 })
      .accepted,
    false,
  );
});

test('fingers and a nearby paper edge do not block a complete card', () => {
  const { guide, height, cardAt, check } = wholeCardGeometry(960);
  const thumb = check({
    quad: cardQuad(cardAt(0.95)),
    backgroundValue: 70,
    blobs: [
      {
        cx: guide.x + guide.width * 0.3,
        cy: guide.y + guide.height,
        rx: guide.width * 0.09,
        ry: guide.height * 0.16,
        value: 150,
      },
    ],
  });
  assert.equal(thumb.accepted, true, thumb.reason);
  const fingers = check({
    quad: cardQuad(cardAt(0.95)),
    backgroundValue: 70,
    blobs: [0.35, 0.62].map((share) => ({
      cx: guide.x,
      cy: guide.y + guide.height * share,
      rx: guide.width * 0.06,
      ry: guide.height * 0.1,
      value: 150,
    })),
  });
  assert.equal(fingers.accepted, true, fingers.reason);
  const paper = check({
    quad: cardQuad(cardAt(0.9)),
    clutter: [
      {
        x: 0,
        y: 0,
        width: guide.x + guide.width * 0.05 - guide.width * 0.08,
        height,
        value: 240,
      },
    ],
  });
  assert.equal(paper.accepted, true, paper.reason);
});

test('no visible card is never accepted and a distant card asks to come closer', () => {
  const { cardAt, check } = wholeCardGeometry();
  const empty = check({
    quad: cardQuad({ x: -10, y: -10, width: 1, height: 1 }),
  });
  assert.equal(empty.accepted, false);
  assert.equal(empty.reason, 'edge-missing');
  const invisible = check({
    quad: cardQuad(cardAt(0.95)),
    backgroundValue: 214,
  });
  assert.equal(invisible.accepted, false);
  assert.equal(invisible.reason, 'edge-missing');
  const distant = check({ quad: cardQuad(cardAt(0.55)) });
  assert.equal(distant.accepted, false);
  assert.equal(distant.reason, 'too-small');
  assert.equal(distant.message, CARD_TOO_SMALL_MESSAGE);
  assert.throws(
    () => analyzeCardCompleteness({ width: 2, height: 2, data: [] }, {}),
    TypeError,
  );
});

test('regression: a green live frame no longer uploads a cut card', () => {
  const { width, height, guide, output, cardAt } = wholeCardGeometry();
  // A card about 10 % larger than the guide on a dark desk: the old live gate
  // still reports it as positioned, the whole-card check refuses it.
  const image = wholeCardFixture({
    width,
    height,
    quad: cardQuad(cardAt(1.1)),
    noiseAmplitude: 4,
  });
  const live = analyzeFramePosition(image, guide, null, {
    requireDocumentPresence: true,
    slot: 'identity-document-000001',
  });
  assert.equal(live.positioned, true);
  const complete = analyzeCardCompleteness(image, {
    guideRect: guide,
    outputRect: output,
  });
  assert.equal(complete.accepted, false);
  assert.equal(complete.reason, 'outside-crop');

  // Compact sweep: no cut card is ever accepted.
  const { check } = wholeCardGeometry();
  let falseAccepts = 0;
  let cases = 0;
  for (const backgroundValue of [35, 128, 232]) {
    for (const scale of [1.1, 1.2, 1.3]) {
      for (const [shiftX, shiftY] of [
        [0, 0],
        [0.12, 0],
        [-0.12, 0],
        [0, 0.1],
        [0, -0.1],
      ]) {
        const quad = cardQuad(cardAt(scale, shiftX, shiftY));
        const corners = Object.values(quad);
        const inside = corners.every(
          ({ x, y }) =>
            x >= output.x &&
            x <= output.x + output.width &&
            y >= output.y &&
            y <= output.y + output.height,
        );
        if (inside) continue;
        cases += 1;
        if (check({ quad, backgroundValue, noiseAmplitude: 8 }).accepted) {
          falseAccepts += 1;
        }
      }
    }
  }
  assert.ok(cases >= 40);
  assert.equal(falseAccepts, 0);
});

// Straight background edges with the same brightness step as the card border:
// a darker floor or desk edge, a sheet of paper beside a dark card, a plank
// seam, a mat or wallet under the card. Each lies in the analysed ring outside
// the upload and used to replace the card border on its side.
function backgroundEdgeScenes({ width, height, guide }, card) {
  const below = (gap) => card.y + card.height + gap * guide.height;
  const right = (gap) => card.x + card.width + gap * guide.width;
  const left = (gap) => card.x - gap * guide.width;
  return [
    {
      name: 'darker floor below a light card',
      sides: ['bottom'],
      options: {
        backgroundValue: 128,
        noiseAmplitude: 8,
        clutter: [{ x: 0, y: below(0.12), width, height, value: 45 }],
      },
    },
    {
      name: 'darker area right of a light card',
      sides: ['right'],
      options: {
        backgroundValue: 128,
        noiseAmplitude: 8,
        clutter: [{ x: right(0.1), y: 0, width, height, value: 45 }],
      },
    },
    {
      name: 'white paper left of a dark card',
      sides: ['left'],
      options: {
        backgroundValue: 128,
        cardValue: 50,
        textValue: 200,
        noiseAmplitude: 8,
        clutter: [{ x: 0, y: 0, width: left(0.1), height, value: 240 }],
      },
    },
    {
      name: 'plank seam below',
      sides: ['bottom'],
      options: {
        backgroundValue: 160,
        cardValue: 215,
        noiseAmplitude: 6,
        clutter: [
          {
            x: 0,
            y: below(0.1),
            width,
            height: guide.height * 0.02,
            value: 80,
          },
        ],
      },
    },
    {
      name: 'mid-grey mat under a light card on a dark desk',
      sides: ['left', 'right', 'top', 'bottom'],
      options: {
        backgroundValue: 40,
        cardValue: 215,
        noiseAmplitude: 6,
        clutter: [
          {
            x: left(0.12),
            y: card.y - 0.12 * guide.height,
            width: card.width + 0.24 * guide.width,
            height: card.height + 0.24 * guide.height,
            value: 140,
          },
        ],
      },
    },
  ];
}

test('a straight background edge outside a complete card no longer refuses it', () => {
  for (const [width, analysisLongEdge] of [
    [640, undefined],
    [960, 480],
    [480, 360],
  ]) {
    const geometry = wholeCardGeometry(width, analysisLongEdge);
    const card = geometry.cardAt(0.95);
    for (const scene of backgroundEdgeScenes(geometry, card)) {
      const result = geometry.check({
        quad: cardQuad(card),
        ...scene.options,
      });
      assert.equal(
        result.accepted,
        true,
        `${width}/${scene.name}: ${result.reason}`,
      );
      assert.deepEqual(
        result.metrics.backgroundEdges,
        scene.sides,
        `${width}/${scene.name}`,
      );
      // The detected quad is the card, not the background edge.
      assert.ok(
        Math.abs(result.metrics.widthShare - 0.95) < 0.04,
        `${width}/${scene.name}: ${result.metrics.widthShare}`,
      );
    }
  }
  // Without the background edge nothing is skipped.
  const { cardAt, check } = wholeCardGeometry();
  const plain = check({ quad: cardQuad(cardAt(0.95)), backgroundValue: 128 });
  assert.equal(plain.accepted, true);
  assert.equal(plain.metrics.backgroundEdges, undefined);
});

test('a cut card stays refused next to a straight background edge', () => {
  const geometry = wholeCardGeometry();
  const { output, cardAt, check } = geometry;
  const placements = [
    [1.1, 0, 0],
    [1.16, 0, 0],
    [1, -0.1, 0],
    [1, 0.1, 0],
    [1, 0, 0.09],
    [1, 0, -0.09],
    [0.98, 0.07, 0.07],
  ];
  let cases = 0;
  for (const [scale, shiftX, shiftY] of placements) {
    const card = cardAt(scale, shiftX, shiftY);
    const corners = Object.values(cardQuad(card));
    assert.ok(
      corners.some(
        ({ x, y }) =>
          x < output.x + output.width * 0.012 ||
          x > output.x + output.width * 0.988 ||
          y < output.y + output.height * 0.012 ||
          y > output.y + output.height * 0.988,
      ),
    );
    for (const scene of backgroundEdgeScenes(geometry, card)) {
      cases += 1;
      const result = check({ quad: cardQuad(card), ...scene.options });
      assert.equal(
        result.accepted,
        false,
        `${scale}/${shiftX}/${shiftY}/${scene.name}`,
      );
      assert.equal(result.message, CARD_INCOMPLETE_MESSAGE);
    }
  }
  assert.equal(cases, placements.length * 5);
});

test('printed lines inside a cut card never stand in for its border', () => {
  const { width, height, guide, cardAt, check } = wholeCardGeometry();
  const floorBelow = (card, value) => ({
    x: 0,
    y: card.y + card.height + 0.1 * guide.height,
    width,
    height,
    value,
  });
  const scenes = [
    // Dark colour band near the left border, card cut on the left.
    {
      card: cardAt(1, -0.1),
      print: (u) => (u >= 0.04 && u <= 0.14 ? 60 : null),
    },
    // Magnetic stripe near the top border, card cut at the top.
    {
      card: cardAt(1, 0, -0.09),
      print: (u, v) => (v >= 0.08 && v <= 0.27 ? 40 : null),
    },
    // Table lines across the card (driving licence back), cut at the top.
    {
      card: cardAt(1, 0, -0.1),
      print: (u, v) =>
        u > 0.03 &&
        u < 0.97 &&
        [0.12, 0.2, 0.28, 0.36, 0.44].some((line) => Math.abs(v - line) < 0.006)
          ? 70
          : null,
    },
  ];
  for (const [index, scene] of scenes.entries()) {
    for (const clutter of [[], [floorBelow(scene.card, 250)]]) {
      const result = check({
        quad: cardQuad(scene.card),
        backgroundValue: 232,
        noiseAmplitude: 6,
        print: scene.print,
        clutter,
      });
      assert.equal(result.accepted, false, `${index}/${clutter.length}`);
    }
  }
  // A card larger than the analysed region shows only printed lines on one
  // side; they must not be combined into a card-sized quadrilateral.
  for (const [width, analysisLongEdge, shiftX] of [
    [640, undefined, 0.05],
    [640, undefined, 0.22],
    [960, 480, 0.05],
    [480, 360, 0.1],
  ]) {
    const large = wholeCardGeometry(width, analysisLongEdge);
    for (const backgroundValue of [35, 128, 232]) {
      const result = large.check({
        quad: cardQuad(large.cardAt(1.25, shiftX)),
        backgroundValue,
        noiseAmplitude: 12,
      });
      assert.equal(
        result.accepted,
        false,
        `${width}/${shiftX}/${backgroundValue}`,
      );
    }
  }
});

test('a printed frame inside a card that is too close is not taken for its border', () => {
  // Dark frame line 3 % inside the card border on a light desk: both
  // polarities show a line on every side, the card border is the outer one.
  const frame = (u, v) => {
    const insetV = 0.03 * ID_CARD_ASPECT_RATIO;
    const thicknessV = 0.006 * ID_CARD_ASPECT_RATIO;
    const outer = u >= 0.03 && u <= 0.97 && v >= insetV && v <= 1 - insetV;
    const inner =
      u >= 0.036 &&
      u <= 0.964 &&
      v >= insetV + thicknessV &&
      v <= 1 - insetV - thicknessV;
    return outer && !inner ? 60 : null;
  };
  for (const [width, analysisLongEdge] of [
    [640, undefined],
    [960, 480],
  ]) {
    const { cardAt, check } = wholeCardGeometry(width, analysisLongEdge);
    for (const [scale, shiftX, shiftY] of [
      [1.12, 0, 0],
      [1.16, 0, 0],
      [1, -0.08, 0],
      [1, 0, -0.08],
      [1, 0, 0.1],
      [1.04, 0.05, -0.05],
    ]) {
      const cut = check({
        quad: cardQuad(cardAt(scale, shiftX, shiftY)),
        backgroundValue: 232,
        noiseAmplitude: 6,
        print: frame,
      });
      assert.equal(
        cut.accepted,
        false,
        `${width}/${scale}/${shiftX}/${shiftY}`,
      );
    }
    const complete = check({
      quad: cardQuad(cardAt(0.95)),
      backgroundValue: 232,
      noiseAmplitude: 6,
      print: frame,
    });
    assert.equal(complete.accepted, true, `${width}: ${complete.reason}`);
    assert.ok(Math.abs(complete.metrics.widthShare - 0.95) < 0.02);
  }
});

test('a light card on a darker holder on a lighter desk is complete', () => {
  // The holder edge (lighter desk outside) and the card border (darker
  // holder outside) show opposite steps on every side; the holder edge lies
  // outermost but leaves the crop, the card does not.
  for (const [width, analysisLongEdge] of [
    [640, undefined],
    [960, 480],
    [480, 360],
  ]) {
    const { guide, cardAt, check } = wholeCardGeometry(width, analysisLongEdge);
    for (const [cardValue, holder, desk] of [
      [215, 60, 232],
      [215, 50, 140],
      [170, 70, 180],
    ]) {
      for (const margin of [0.08, 0.12]) {
        for (const openTop of [false, true]) {
          const holderAround = (card) => ({
            x: card.x - margin * guide.width,
            y: openTop ? 0 : card.y - margin * guide.height,
            width: card.width + 2 * margin * guide.width,
            height:
              card.height +
              margin * guide.height +
              (openTop ? card.y : margin * guide.height),
            value: holder,
          });
          const scene = (scale, shiftX = 0, shiftY = 0) => {
            const card = cardAt(scale, shiftX, shiftY);
            return check({
              quad: cardQuad(card),
              backgroundValue: desk,
              cardValue,
              noiseAmplitude: 6,
              clutter: [holderAround(card)],
            });
          };
          const label = `${width}/${cardValue}/${holder}/${desk}/${margin}/${openTop}`;
          const complete = scene(0.95);
          assert.equal(complete.accepted, true, `${label}: ${complete.reason}`);
          assert.ok(
            Math.abs(complete.metrics.widthShare - 0.95) < 0.02,
            `${label}: ${complete.metrics.widthShare}`,
          );
          for (const [scale, shiftX, shiftY] of [
            [1.14, 0, 0],
            [1, 0.1, 0],
            [1, 0, 0.12],
          ]) {
            const cut = scene(scale, shiftX, shiftY);
            assert.equal(
              cut.accepted,
              false,
              `${label} cut ${scale}/${shiftX}/${shiftY}`,
            );
          }
        }
      }
    }
  }
});

test('flush bands and thin rims of a cut card never pass as a holder', () => {
  // Distance of (u, v) from the nearest card edge in card-width units.
  const edgeDistance = (u, v) => {
    const height = 1 / ID_CARD_ASPECT_RATIO;
    const y = v * height;
    return Math.min(u, 1 - u, y, height - y);
  };
  const rim = (width, cardValue, designValue) => (u, v) =>
    edgeDistance(u, v) < width ? cardValue : designValue;
  for (const [width, analysisLongEdge] of [
    [640, undefined],
    [960, 480],
    [480, 360],
  ]) {
    const { guide, cardAt, check } = wholeCardGeometry(width, analysisLongEdge);
    for (const [desk, cardValue, designValue] of [
      [35, 210, 70],
      [232, 45, 190],
    ]) {
      const cut = check({
        quad: cardQuad(cardAt(1.04, 0, 0.05)),
        backgroundValue: desk,
        cardValue,
        textValue: cardValue > 128 ? 48 : 200,
        noiseAmplitude: 6,
        print: rim(0.015, cardValue, designValue),
      });
      assert.equal(cut.accepted, false, `${width} thin rim ${cardValue}`);
    }
    // A dark band flush with the top edge merges with an equally dark holder.
    const card = cardAt(1, 0, -0.15);
    const flush = check({
      quad: cardQuad(card),
      backgroundValue: 232,
      cardValue: 215,
      noiseAmplitude: 6,
      print: (u, v) => (v / ID_CARD_ASPECT_RATIO <= 0.08 ? 60 : null),
      clutter: [
        {
          x: card.x - 0.08 * guide.width,
          y: card.y - 0.08 * guide.height,
          width: card.width + 0.16 * guide.width,
          height: card.height + 0.16 * guide.height,
          value: 60,
        },
      ],
    });
    assert.equal(flush.accepted, false, `${width} flush band on holder`);
  }
});

test('a complete card on a holder stays complete with the phone tilted', () => {
  // Pitch shortens the card's height and narrows its far edge; a holder with
  // the same physical margin on every side is less elongated than ID-1. The
  // card is still the inner polarity and must not be refused.
  for (const [width, analysisLongEdge] of [
    [640, undefined],
    [960, 480],
    [480, 360],
  ]) {
    const { guide, cardAt, check } = wholeCardGeometry(width, analysisLongEdge);
    for (const [narrow, shorten] of [
      [0.03, 0.93],
      [0.05, 0.9],
    ]) {
      const base = cardAt(0.9);
      const height = base.height * shorten;
      const top = base.y + (base.height - height) / 2;
      const inset = base.width * narrow;
      const quad = {
        topLeft: { x: base.x + inset, y: top },
        topRight: { x: base.x + base.width - inset, y: top },
        bottomRight: { x: base.x + base.width, y: top + height },
        bottomLeft: { x: base.x, y: top + height },
      };
      const margin = 0.08 * guide.width;
      const result = check({
        quad,
        backgroundValue: 232,
        cardValue: 215,
        noiseAmplitude: 6,
        clutter: [
          {
            x: base.x - margin,
            y: top - margin,
            width: base.width + 2 * margin,
            height: height + 2 * margin,
            value: 60,
          },
        ],
      });
      assert.equal(
        result.accepted,
        true,
        `${width} ${narrow}/${shorten}: ${result.reason}`,
      );
    }
  }
});

// Mirror of inspectRelayJpeg (electron/phone-id-capture-relay.ts): a camera
// scan in any shape must reach the laptop as a page it accepts.
function laptopAcceptsPage(slot, width, height) {
  if (width < 1_200 || height < 700) return false;
  if (width > 12_000 || height > 12_000 || width * height > 30_000_000)
    return false;
  const ratio = width / height;
  if (slot === 'bank-proof') return ratio >= 0.38 && ratio <= 1.05;
  const fullPage =
    [
      'tax-id',
      'resume',
      'police-certificate',
      'registration-certificate',
      'social-security-number',
      'tax-number',
      'health-insurance-document',
    ].includes(slot) ||
    /^(registration|qualification)-certificate-\d{6}$/u.test(slot);
  const expected =
    slot === 'passport-photo'
      ? 35 / 45
      : fullPage
        ? 210 / 297
        : slot === 'passport-data'
          ? 125 / 88
          : 85.6 / 53.98;
  const tolerance =
    fullPage || slot === 'passport-photo' || slot === 'passport-data'
      ? 0.06
      : 0.04;
  return (
    slot === 'resume' || Math.abs(ratio - expected) / expected <= tolerance
  );
}

test('every scanned shape is placed on a page the laptop accepts', () => {
  const slots = [
    'identity-document-000001',
    'identity-document-000002',
    'id-front',
    'id-back',
    'passport-data',
    'health-front',
    'health-back',
    'health-insurance-document',
    'bank-card',
    'bank-proof',
    'driving-license-front',
    'registration-certificate',
    'registration-certificate-000002',
    'qualification-certificate-000001',
    'police-certificate',
    'social-security-number',
    'tax-number',
    'tax-id',
    'resume',
  ];
  // Card, A4 portrait/landscape, square, receipts down to 1:8, tiny scans.
  const shapes = [
    [2_000, 1_261],
    [1_200, 757],
    [1_414, 2_000],
    [2_000, 1_414],
    [1_500, 1_500],
    [480, 1_200],
    [400, 2_000],
    [250, 2_000],
    [2_000, 250],
    [640, 360],
    [300, 800],
  ];
  for (const slot of slots) {
    for (const [width, height] of shapes) {
      const page = relayPageLayout(slot, width, height);
      const label = `${slot} ${width}x${height}`;
      assert.ok(
        laptopAcceptsPage(slot, page.width, page.height),
        `${label} → ${page.width}x${page.height}`,
      );
      // Centred, complete, undistorted and never scaled down.
      assert.ok(page.x >= 0 && page.y >= 0, label);
      assert.ok(page.x + page.drawWidth <= page.width, label);
      assert.ok(page.y + page.drawHeight <= page.height, label);
      assert.ok(page.drawWidth >= width - 1, label);
      assert.ok(page.drawHeight >= height - 1, label);
      assert.ok(
        Math.abs(page.drawWidth / page.drawHeight - width / height) <
          (width / height) * 0.01,
        label,
      );
    }
  }
});

test('a scan that already has the page shape is not padded', () => {
  assert.deepEqual(relayPageLayout('bank-proof', 1_414, 2_000), {
    width: 1_414,
    height: 2_000,
    x: 0,
    y: 0,
    drawWidth: 1_414,
    drawHeight: 2_000,
  });
  const card = relayPageLayout('health-front', 2_000, 1_261);
  assert.equal(card.width, 2_000);
  assert.ok(Math.abs(card.height - 1_261) <= 1);
  assert.equal(
    relayPageBackground('qualification-certificate-000001'),
    '#ffffff',
  );
  assert.equal(relayPageBackground('bank-proof'), '#ffffff');
  assert.equal(
    relayPageBackground('identity-document-000001'),
    IDENTITY_CAPTURE_BACKGROUND,
  );
});

test('narrow document scans are not rejected as too small', () => {
  assert.deepEqual(
    documentScanEdgeMinimums(310, 1_542, {
      minimumLongEdge: 640,
      minimumShortEdge: 400,
    }),
    { minimumLongEdge: 640, minimumShortEdge: 154 },
  );
  // The strict defaults (1280/720) no longer fail a 1200 px receipt scan.
  assert.deepEqual(documentScanEdgeMinimums(240, 1_200), {
    minimumLongEdge: 1_200,
    minimumShortEdge: 120,
  });
  // Cards and pages keep a floor well below their real size.
  assert.deepEqual(documentScanEdgeMinimums(2_000, 1_261), {
    minimumLongEdge: 1_200,
    minimumShortEdge: 200,
  });
});

test('set 10 health and bank scans are stored as card or document by shape', () => {
  const health = HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'health-card',
  );
  const bank = HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'bank-card',
  );
  const identity = HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'identity-document',
  );
  const card = { width: 2_000, height: 1_261 };
  const tiltedCard = { width: 2_000, height: 1_330 };
  const letter = { width: 1_414, height: 2_000 };
  const landscapeLetter = { width: 2_000, height: 1_414 };
  const receipt = { width: 400, height: 2_000 };

  assert.equal(isCardShapedCapture(card.width, card.height), true);
  assert.equal(isCardShapedCapture(tiltedCard.width, tiltedCard.height), true);
  assert.equal(
    isCardShapedCapture(landscapeLetter.width, landscapeLetter.height),
    false,
  );
  assert.equal(isCardShapedCapture(0, 0), false);

  assert.equal(
    automaticCaptureSlot(health, [], 'health-front', card),
    'health-front',
  );
  assert.equal(
    automaticCaptureSlot(health, [], 'health-front', letter),
    'health-insurance-document',
  );
  assert.equal(
    automaticCaptureSlot(health, [], 'health-front', receipt),
    'health-insurance-document',
  );
  assert.equal(
    automaticCaptureSlot(health, [], 'health-front', landscapeLetter),
    'health-insurance-document',
  );
  // After the card front every scan completes the card: a back held at an
  // angle (2000×1150, 2000×1360) or upright must never replace the front.
  for (const back of [
    card,
    letter,
    { width: 2_000, height: 1_150 },
    { width: 2_000, height: 1_360 },
    { width: 757, height: 1_200 },
  ]) {
    assert.equal(
      automaticCaptureSlot(health, ['health-front'], 'health-back', back),
      'health-back',
    );
  }
  // A card in either orientation is a card; pages, receipts and phone
  // screenshots are documents.
  assert.equal(
    automaticCaptureSlot(health, [], 'health-front', {
      width: 757,
      height: 1_200,
    }),
    'health-front',
  );
  assert.equal(isCardShapedCapture(2_000, 1_150), true);
  assert.equal(isCardShapedCapture(1_080, 2_340), false);
  assert.equal(isCardShapedCapture(1_414, 2_000), false);
  // A retake that started on the document slot is decided again.
  assert.equal(
    automaticCaptureSlot(health, [], 'health-insurance-document', card),
    'health-front',
  );
  assert.equal(automaticCaptureSlot(bank, [], 'bank-card', card), 'bank-card');
  assert.equal(
    automaticCaptureSlot(bank, [], 'bank-card', letter),
    'bank-proof',
  );
  // Everything without a document alternative keeps the camera slot.
  assert.equal(
    automaticCaptureSlot(identity, [], 'identity-document-000001', letter),
    'identity-document-000001',
  );
  assert.equal(automaticCaptureSlot(null, [], 'id-front', letter), 'id-front');
  // Set 9 has no document alternative: the card slots stay.
  const setNineHealth = REPEATABLE_REGISTRATION_HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'health-card',
  );
  assert.equal(
    automaticCaptureSlot(setNineHealth, [], 'health-front', letter),
    'health-front',
  );
});

test('picked files are documents unless they complete a started card', () => {
  const health = HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'health-card',
  );
  const bank = HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'bank-card',
  );
  assert.equal(fileUploadSlot(health, []), 'health-insurance-document');
  assert.equal(fileUploadSlot(health, ['health-front']), 'health-back');
  assert.equal(fileUploadSlot(bank, []), 'bank-proof');
  assert.equal(fileUploadSlot(null, []), null);
  const setNineHealth = REPEATABLE_REGISTRATION_HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'health-card',
  );
  assert.equal(fileUploadSlot(setNineHealth, []), 'health-front');
  const resume = HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'resume',
  );
  assert.equal(fileUploadSlot(resume, []), 'resume');
});

test('an Ausweis page that is clearly no card starts a further document', () => {
  // Passport data page (ID-3) and sheets in either orientation: no back.
  assert.equal(isSingleSidedIdentityCapture(2_000, 1_408), true);
  assert.equal(isSingleSidedIdentityCapture(1_414, 2_000), true);
  assert.equal(isSingleSidedIdentityCapture(400, 2_000), true);
  // Cards, also held at an angle, and unclear shapes keep front then back.
  assert.equal(isSingleSidedIdentityCapture(2_000, 1_261), false);
  assert.equal(isSingleSidedIdentityCapture(757, 1_200), false);
  assert.equal(isSingleSidedIdentityCapture(2_000, 1_365), false);
  assert.equal(isSingleSidedIdentityCapture(0, 0), false);
  const identity = HIRING_SCANNER_DOCUMENTS.find(
    (entry) => entry.id === 'identity-document',
  );
  // The wizard passes newDocument after such a page; files follow suit.
  assert.equal(
    fileUploadSlot(identity, ['identity-document-000001'], {
      newDocument: true,
    }),
    'identity-document-000003',
  );
  assert.equal(
    fileUploadSlot(identity, ['identity-document-000001']),
    'identity-document-000002',
  );
});
