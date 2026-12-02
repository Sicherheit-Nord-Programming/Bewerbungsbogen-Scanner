import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { detectDocument } from './document-detector.js';
import {
  applyDocumentCornerOffsets,
  createDocumentAutoCaptureState,
  defaultDocumentGuideQuad,
  documentOutputSize,
  documentQuadIsConvex,
  documentQuadMatchesGuide,
  documentQuadsAreConsistent,
  moveDocumentQuadCorner,
  namedDocumentQuad,
  scaleDocumentQuad,
  updateDocumentAutoCaptureState,
} from './document-scanner-controller.js';

function syntheticDocument(
  width,
  height,
  corners,
  { background = [24, 31, 37], surface = [242, 239, 229], stripe = -34 } = {},
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const offset = pixel * 4;
    data[offset] = background[0];
    data[offset + 1] = background[1];
    data[offset + 2] = background[2];
    data[offset + 3] = 255;
  }
  const inside = (x, y) => {
    let contained = false;
    for (let index = 0, previous = 3; index < 4; previous = index++) {
      const first = corners[index];
      const second = corners[previous];
      if (
        first.y > y !== second.y > y &&
        x <
          ((second.x - first.x) * (y - first.y)) / (second.y - first.y) +
            first.x
      ) {
        contained = !contained;
      }
    }
    return contained;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!inside(x + 0.5, y + 0.5)) continue;
      const offset = (y * width + x) * 4;
      const stripeOffset = y % 41 < 3 ? stripe : 0;
      data[offset] = surface[0] + stripeOffset;
      data[offset + 1] = surface[1] + stripeOffset;
      data[offset + 2] = surface[2] + stripeOffset;
    }
  }
  return { data, width, height };
}

function assertCornersNear(actual, expected, tolerance = 9) {
  assert.equal(actual.length, 4);
  actual.forEach((point, index) => {
    assert.ok(
      Math.hypot(point.x - expected[index].x, point.y - expected[index].y) <=
        tolerance,
      `corner ${index} should match the document edge`,
    );
  });
}

test('detector finds a perspective paper sheet without a fixed guide', () => {
  const expected = [
    { x: 106, y: 58 },
    { x: 350, y: 82 },
    { x: 329, y: 589 },
    { x: 72, y: 557 },
  ];
  const image = syntheticDocument(420, 640, expected);
  const detection = detectDocument(image, {
    workSize: 280,
    refineSize: 420,
    minArea: 0.08,
  });
  assert.ok(detection);
  assert.ok(detection.confidence >= 0.75);
  assertCornersNear(detection.corners, expected);
});

test('detector accepts a long narrow receipt as an ordinary document', () => {
  const expected = [
    { x: 292, y: 68 },
    { x: 350, y: 75 },
    { x: 342, y: 731 },
    { x: 284, y: 720 },
  ];
  const receipt = syntheticDocument(640, 800, expected, {
    background: [49, 55, 59],
    surface: [248, 246, 238],
    stripe: -42,
  });
  const detection = detectDocument(receipt, {
    workSize: 360,
    refineSize: 640,
    minArea: 0.025,
  });
  assert.ok(detection);
  assert.ok(detection.confidence >= 0.7);
  assertCornersNear(detection.corners, expected, 12);

  const state = updateDocumentAutoCaptureState(
    createDocumentAutoCaptureState(),
    detection,
    0,
    { width: receipt.width, height: receipt.height },
  );
  assert.equal(state.visible, true);
});

test('a receipt on a slightly lighter pad is not swapped for the pad', () => {
  const pad = [
    { x: 60, y: 40 },
    { x: 580, y: 40 },
    { x: 580, y: 760 },
    { x: 60, y: 760 },
  ];
  const expected = [
    { x: 220, y: 120 },
    { x: 420, y: 120 },
    { x: 420, y: 680 },
    { x: 220, y: 680 },
  ];
  const scene = syntheticDocument(640, 800, pad, {
    background: [185, 185, 185],
    surface: [195, 195, 195],
    stripe: 0,
  });
  // The receipt with printed lines lies inside a folder or tray that is
  // barely lighter than the desk. The outer-edge pass for weak receipt edges
  // must not replace the receipt with that much wider pad.
  for (let y = 120; y < 680; y += 1) {
    for (let x = 220; x < 420; x += 1) {
      const offset = (y * scene.width + x) * 4;
      const ink = y % 23 < 3 && x > 236 && x < 400 ? 150 : 245;
      scene.data[offset] = ink;
      scene.data[offset + 1] = ink;
      scene.data[offset + 2] = ink;
    }
  }
  const detection = detectDocument(scene, {
    workSize: 360,
    refineSize: 640,
    minArea: 0.025,
  });
  assert.ok(detection);
  assertCornersNear(detection.corners, expected, 14);
});

test('weak receipt edges win over a bright box on only half the paper', () => {
  const expected = [
    { x: 205, y: 35 },
    { x: 435, y: 35 },
    { x: 435, y: 765 },
    { x: 205, y: 765 },
  ];
  const receipt = syntheticDocument(640, 800, expected, {
    background: [185, 185, 185],
    surface: [195, 195, 195],
    stripe: 0,
  });
  // A high-contrast area on the lower half used to be mistaken for the
  // complete receipt when the actual paper/desk edge had little contrast.
  for (let y = 390; y <= 735; y += 1) {
    for (let x = 225; x <= 415; x += 1) {
      const offset = (y * receipt.width + x) * 4;
      receipt.data[offset] = 248;
      receipt.data[offset + 1] = 248;
      receipt.data[offset + 2] = 248;
    }
  }

  const detection = detectDocument(receipt, {
    workSize: 360,
    refineSize: 640,
    minArea: 0.025,
  });
  assert.ok(detection);
  assertCornersNear(detection.corners, expected, 12);
});

test('detector finds a landscape card and ignores an empty camera frame', () => {
  const expected = [
    { x: 75, y: 92 },
    { x: 560, y: 73 },
    { x: 583, y: 374 },
    { x: 91, y: 395 },
  ];
  const card = syntheticDocument(640, 480, expected);
  const detection = detectDocument(card, {
    workSize: 280,
    refineSize: 420,
    minArea: 0.08,
  });
  assert.ok(detection);
  assertCornersNear(detection.corners, expected);

  const darkCard = syntheticDocument(640, 480, expected, {
    background: [228, 225, 218],
    surface: [55, 62, 68],
    stripe: 35,
  });
  const darkDetection = detectDocument(darkCard, {
    workSize: 280,
    refineSize: 420,
    minArea: 0.08,
  });
  assert.ok(darkDetection);
  assertCornersNear(darkDetection.corners, expected);

  const empty = syntheticDocument(320, 480, [
    { x: -20, y: -20 },
    { x: -10, y: -20 },
    { x: -10, y: -10 },
    { x: -20, y: -10 },
  ]);
  assert.equal(detectDocument(empty, { workSize: 240 }), null);
});

test('classic worker bundle detects a document without module-worker support', async () => {
  const source = await readFile(
    new URL('./document-scanner-worker.js', import.meta.url),
    'utf8',
  );
  let onMessage = null;
  const replies = [];
  const self = {
    addEventListener(type, listener) {
      assert.equal(type, 'message');
      onMessage = listener;
    },
    postMessage(message) {
      replies.push(message);
    },
  };
  runInNewContext(
    source,
    {
      ArrayBuffer,
      Error,
      Float32Array,
      Int32Array,
      Map,
      Math,
      Number,
      TypeError,
      Uint8Array,
      Uint8ClampedArray,
      Uint32Array,
      self,
    },
    { timeout: 5_000 },
  );
  assert.equal(typeof onMessage, 'function');

  const image = syntheticDocument(320, 480, [
    { x: 64, y: 42 },
    { x: 268, y: 57 },
    { x: 254, y: 438 },
    { x: 47, y: 422 },
  ]);
  onMessage({
    data: {
      id: 17,
      width: image.width,
      height: image.height,
      buffer: image.data.buffer,
      workSize: 240,
      refineSize: 320,
      minArea: 0.08,
    },
  });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].id, 17);
  assert.equal(replies[0].error, undefined);
  assert.ok(replies[0].detection?.confidence >= 0.7);
  assertCornersNear(replies[0].detection.corners, [
    { x: 64, y: 42 },
    { x: 268, y: 57 },
    { x: 254, y: 438 },
    { x: 47, y: 422 },
  ]);
});

test('automatic capture waits for stable, fully visible corners', () => {
  const frame = { width: 300, height: 500 };
  const detection = {
    confidence: 0.92,
    corners: [
      { x: 42, y: 48 },
      { x: 258, y: 55 },
      { x: 250, y: 451 },
      { x: 35, y: 443 },
    ],
  };
  let state = createDocumentAutoCaptureState();
  state = updateDocumentAutoCaptureState(state, detection, 0, frame);
  assert.equal(state.ready, false);
  state = updateDocumentAutoCaptureState(state, detection, 450, frame);
  assert.equal(state.ready, false);
  state = updateDocumentAutoCaptureState(state, detection, 900, frame);
  assert.equal(state.ready, true);
  assert.equal(state.progress, 1);

  const moved = {
    ...detection,
    corners: detection.corners.map(({ x, y }) => ({ x: x + 18, y })),
  };
  state = updateDocumentAutoCaptureState(state, moved, 1_050, frame);
  assert.equal(state.ready, false);
  assert.equal(state.stableFrames, 1);

  const clipped = {
    ...detection,
    corners: detection.corners.map((point, index) =>
      index === 0 ? { x: 0, y: point.y } : point,
    ),
  };
  state = updateDocumentAutoCaptureState(state, clipped, 1_300, frame);
  assert.equal(state.visible, false);
  assert.equal(state.ready, false);

  // Old phones may need roughly a second for one worker observation. Three
  // unchanged observations must still complete instead of restarting forever.
  let slowState = createDocumentAutoCaptureState();
  slowState = updateDocumentAutoCaptureState(slowState, detection, 0, frame);
  slowState = updateDocumentAutoCaptureState(
    slowState,
    detection,
    1_000,
    frame,
  );
  slowState = updateDocumentAutoCaptureState(
    slowState,
    detection,
    2_000,
    frame,
  );
  assert.equal(slowState.ready, true);

  let intermittent = createDocumentAutoCaptureState();
  intermittent = updateDocumentAutoCaptureState(
    intermittent,
    detection,
    0,
    frame,
  );
  intermittent = updateDocumentAutoCaptureState(intermittent, null, 250, frame);
  assert.equal(intermittent.visible, true);
  assert.equal(intermittent.ready, false);
  intermittent = updateDocumentAutoCaptureState(
    intermittent,
    detection,
    900,
    frame,
  );
  assert.equal(intermittent.stableFrames, 2);
  intermittent = updateDocumentAutoCaptureState(
    intermittent,
    detection,
    1_100,
    frame,
  );
  assert.equal(intermittent.ready, true);

  const weak = updateDocumentAutoCaptureState(
    createDocumentAutoCaptureState(),
    { ...detection, confidence: 0.4 },
    0,
    frame,
  );
  assert.equal(weak.visible, false);
  assert.equal(weak.ready, false);
});

test('permanent guide frames the expected paper and rejects unrelated rectangles', () => {
  const frame = { width: 360, height: 640 };
  const guide = defaultDocumentGuideQuad(frame.width, frame.height, 210 / 297);
  assert.equal(documentQuadIsConvex(guide), true);
  const guideWidth = guide[1].x - guide[0].x;
  const guideHeight = guide[3].y - guide[0].y;
  assert.ok(Math.abs(guideWidth / guideHeight - 210 / 297) < 0.001);
  assert.ok(guide.every(({ x, y }) => x > 0 && y > 0));
  assert.ok(guide.every(({ x, y }) => x < frame.width && y < frame.height));

  const paper = guide.map((point, index) => ({
    x: point.x + (index === 0 || index === 3 ? 5 : -7),
    y: point.y + (index < 2 ? 8 : -6),
  }));
  assert.equal(
    documentQuadMatchesGuide(paper, guide, frame.width, frame.height),
    true,
  );

  const pictureAtTheSide = paper.map(({ x, y }) => ({ x: x - 130, y }));
  assert.equal(
    documentQuadMatchesGuide(
      pictureAtTheSide,
      guide,
      frame.width,
      frame.height,
    ),
    false,
  );
  const smallPrintedBox = defaultDocumentGuideQuad(
    frame.width,
    frame.height,
    210 / 297,
    { frameMargin: 0.27 },
  );
  assert.equal(
    documentQuadMatchesGuide(smallPrintedBox, guide, frame.width, frame.height),
    false,
  );
});

test('sharp still pass may refine the visible outline but never replace it', () => {
  const frame = { width: 1_200, height: 1_800 };
  const visible = defaultDocumentGuideQuad(
    frame.width,
    frame.height,
    210 / 297,
  );
  const refined = visible.map((point, index) => ({
    x: point.x + (index === 0 || index === 3 ? -12 : 10),
    y: point.y + (index < 2 ? -14 : 16),
  }));
  assert.equal(
    documentQuadsAreConsistent(visible, refined, frame.width, frame.height),
    true,
  );
  const monitor = [
    { x: 30, y: 90 },
    { x: 1_170, y: 80 },
    { x: 1_160, y: 750 },
    { x: 40, y: 760 },
  ];
  assert.equal(
    documentQuadsAreConsistent(visible, monitor, frame.width, frame.height),
    false,
  );
});

test('touch correction moves normalized corners without creating a crossed crop', () => {
  const frame = { width: 300, height: 500 };
  const quad = [
    { x: 40, y: 45 },
    { x: 260, y: 50 },
    { x: 255, y: 455 },
    { x: 35, y: 450 },
  ];
  const moved = moveDocumentQuadCorner(
    quad,
    0,
    { x: 22, y: 30 },
    frame.width,
    frame.height,
  );
  assert.deepEqual(moved[0], { x: 22, y: 30 });
  assert.equal(documentQuadIsConvex(moved), true);

  const crossed = moveDocumentQuadCorner(
    moved,
    0,
    { x: 280, y: 470 },
    frame.width,
    frame.height,
  );
  assert.deepEqual(crossed, moved);

  const adjusted = applyDocumentCornerOffsets(
    quad,
    [
      { x: -0.02, y: -0.01 },
      { x: 0.01, y: -0.02 },
      { x: 0.02, y: 0.01 },
      { x: -0.01, y: 0.02 },
    ],
    frame.width,
    frame.height,
  );
  assert.deepEqual(adjusted, [
    { x: 34, y: 40 },
    { x: 263, y: 40 },
    { x: 261, y: 460 },
    { x: 32, y: 460 },
  ]);
});

test('scan geometry preserves orientation and produces bounded output', () => {
  const portrait = [
    { x: 10, y: 20 },
    { x: 610, y: 30 },
    { x: 600, y: 930 },
    { x: 20, y: 920 },
  ];
  assert.deepEqual(namedDocumentQuad(portrait), {
    topLeft: portrait[0],
    topRight: portrait[1],
    bottomRight: portrait[2],
    bottomLeft: portrait[3],
  });
  assert.deepEqual(scaleDocumentQuad(portrait, 620, 950, 1_240, 1_900)[0], {
    x: 20,
    y: 40,
  });
  const portraitOutput = documentOutputSize(portrait, 2 / 3);
  assert.equal(portraitOutput.height, 1_200);
  assert.equal(portraitOutput.width, 800);

  const landscapeOutput = documentOutputSize(portrait, 1.6);
  assert.equal(landscapeOutput.width, 1_200);
  assert.equal(landscapeOutput.height, 750);
});
