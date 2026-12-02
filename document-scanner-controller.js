const DEFAULT_HOLD_MS = 850;
const DEFAULT_MIN_STABLE_FRAMES = 3;
const DEFAULT_MAX_OBSERVATION_GAP_MS = 2_000;
const DEFAULT_MAX_MISSING_FRAMES = 2;
const DEFAULT_MAX_MOVEMENT = 0.024;
const DEFAULT_MIN_CONFIDENCE = 0.42;
// Long, narrow documents such as receipts occupy much less of a portrait
// camera frame than A4 sheets or cards. They are still valid documents as
// long as all four corners are visible and stable.
const DEFAULT_MIN_AREA_SHARE = 0.025;
const DEFAULT_MAX_AREA_SHARE = 0.94;
const DEFAULT_FRAME_MARGIN = 0.012;
const DEFAULT_GUIDE_MARGIN = 0.09;

function finitePoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function assertQuad(quad) {
  if (!Array.isArray(quad) || quad.length !== 4 || !quad.every(finitePoint)) {
    throw new TypeError('Das erkannte Dokumentviereck ist ungültig.');
  }
}

function assertFrame(width, height) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new TypeError('Die Kamerabildgröße ist ungültig.');
  }
}

function cloneQuad(quad) {
  return quad.map((point) => ({ ...point }));
}

export function documentQuadIsConvex(quad) {
  assertQuad(quad);
  let winding = 0;
  for (let index = 0; index < quad.length; index += 1) {
    const first = quad[index];
    const second = quad[(index + 1) % quad.length];
    const third = quad[(index + 2) % quad.length];
    const cross =
      (second.x - first.x) * (third.y - second.y) -
      (second.y - first.y) * (third.x - second.x);
    if (Math.abs(cross) <= 1e-6) return false;
    const direction = Math.sign(cross);
    if (winding && direction !== winding) return false;
    winding = direction;
  }
  return true;
}

function boundedDocumentPoint(point, width, height, frameMargin) {
  if (!finitePoint(point)) {
    throw new TypeError('Die verschobene Dokumentecke ist ungültig.');
  }
  const marginX = width * frameMargin;
  const marginY = height * frameMargin;
  return {
    x: Math.max(marginX, Math.min(width - marginX, point.x)),
    y: Math.max(marginY, Math.min(height - marginY, point.y)),
  };
}

function usableAdjustedQuad(quad, width, height) {
  return (
    documentQuadIsConvex(quad) &&
    documentQuadArea(quad) >= width * height * 0.025
  );
}

export function moveDocumentQuadCorner(
  quad,
  cornerIndex,
  point,
  width,
  height,
  { frameMargin = DEFAULT_FRAME_MARGIN } = {},
) {
  assertQuad(quad);
  assertFrame(width, height);
  if (!Number.isInteger(cornerIndex) || cornerIndex < 0 || cornerIndex > 3) {
    throw new TypeError('Die Nummer der Dokumentecke ist ungültig.');
  }
  const candidate = cloneQuad(quad);
  candidate[cornerIndex] = boundedDocumentPoint(
    point,
    width,
    height,
    frameMargin,
  );
  return usableAdjustedQuad(candidate, width, height)
    ? candidate
    : cloneQuad(quad);
}

export function applyDocumentCornerOffsets(
  quad,
  offsets,
  width,
  height,
  { frameMargin = DEFAULT_FRAME_MARGIN } = {},
) {
  assertQuad(quad);
  assertFrame(width, height);
  if (
    !Array.isArray(offsets) ||
    offsets.length !== 4 ||
    !offsets.every(finitePoint)
  ) {
    throw new TypeError('Die Korrektur der Dokumentecken ist ungültig.');
  }
  const candidate = quad.map((point, index) =>
    boundedDocumentPoint(
      {
        x: point.x + offsets[index].x * width,
        y: point.y + offsets[index].y * height,
      },
      width,
      height,
      frameMargin,
    ),
  );
  return usableAdjustedQuad(candidate, width, height)
    ? candidate
    : cloneQuad(quad);
}

export function documentQuadArea(quad) {
  assertQuad(quad);
  let twiceArea = 0;
  for (let index = 0; index < quad.length; index += 1) {
    const current = quad[index];
    const next = quad[(index + 1) % quad.length];
    twiceArea += current.x * next.y - next.x * current.y;
  }
  return Math.abs(twiceArea) / 2;
}

export function documentQuadBounds(quad) {
  assertQuad(quad);
  const xs = quad.map(({ x }) => x);
  const ys = quad.map(({ y }) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function defaultDocumentGuideQuad(
  width,
  height,
  aspectRatio,
  { frameMargin = DEFAULT_GUIDE_MARGIN } = {},
) {
  assertFrame(width, height);
  if (
    !Number.isFinite(aspectRatio) ||
    aspectRatio < 0.2 ||
    aspectRatio > 5 ||
    !Number.isFinite(frameMargin) ||
    frameMargin < 0.02 ||
    frameMargin >= 0.3
  ) {
    throw new TypeError('Der sichtbare Dokumentrahmen ist ungültig.');
  }
  const availableWidth = width * (1 - frameMargin * 2);
  const availableHeight = height * (1 - frameMargin * 2);
  let guideWidth = availableWidth;
  let guideHeight = guideWidth / aspectRatio;
  if (guideHeight > availableHeight) {
    guideHeight = availableHeight;
    guideWidth = guideHeight * aspectRatio;
  }
  const left = (width - guideWidth) / 2;
  const top = (height - guideHeight) / 2;
  return [
    { x: left, y: top },
    { x: left + guideWidth, y: top },
    { x: left + guideWidth, y: top + guideHeight },
    { x: left, y: top + guideHeight },
  ];
}

function quadCenter(quad) {
  return quad.reduce(
    (center, point) => ({
      x: center.x + point.x / quad.length,
      y: center.y + point.y / quad.length,
    }),
    { x: 0, y: 0 },
  );
}

function boundsIntersectionArea(first, second) {
  const left = Math.max(first.x, second.x);
  const top = Math.max(first.y, second.y);
  const right = Math.min(first.x + first.width, second.x + second.width);
  const bottom = Math.min(first.y + first.height, second.y + second.height);
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}

export function documentQuadMatchesGuide(
  quad,
  guide,
  width,
  height,
  {
    minimumAreaRatio = 0.45,
    maximumAreaRatio = 1.4,
    minimumOverlap = 0.62,
    maximumCenterDistance = 0.18,
  } = {},
) {
  assertQuad(quad);
  assertQuad(guide);
  assertFrame(width, height);
  if (!documentQuadIsConvex(quad) || !documentQuadIsConvex(guide)) {
    return false;
  }
  const quadArea = documentQuadArea(quad);
  const guideArea = documentQuadArea(guide);
  const areaRatio = quadArea / Math.max(1, guideArea);
  if (areaRatio < minimumAreaRatio || areaRatio > maximumAreaRatio) {
    return false;
  }
  const quadBounds = documentQuadBounds(quad);
  const guideBounds = documentQuadBounds(guide);
  const overlap =
    boundsIntersectionArea(quadBounds, guideBounds) /
    Math.max(
      1,
      Math.min(
        quadBounds.width * quadBounds.height,
        guideBounds.width * guideBounds.height,
      ),
    );
  if (overlap < minimumOverlap) return false;
  const quadMiddle = quadCenter(quad);
  const guideMiddle = quadCenter(guide);
  return (
    Math.hypot(quadMiddle.x - guideMiddle.x, quadMiddle.y - guideMiddle.y) /
      Math.hypot(width, height) <=
    maximumCenterDistance
  );
}

export function documentQuadsAreConsistent(
  first,
  second,
  width,
  height,
  { maximumMovement = 0.12, minimumAreaRatio = 0.6 } = {},
) {
  assertQuad(first);
  assertQuad(second);
  assertFrame(width, height);
  const firstArea = documentQuadArea(first);
  const secondArea = documentQuadArea(second);
  const areaRatio =
    Math.min(firstArea, secondArea) / Math.max(1, firstArea, secondArea);
  return (
    areaRatio >= minimumAreaRatio &&
    documentQuadMovement(first, second, width, height) <= maximumMovement
  );
}

export function scaleDocumentQuad(
  quad,
  fromWidth,
  fromHeight,
  toWidth,
  toHeight,
) {
  assertQuad(quad);
  assertFrame(fromWidth, fromHeight);
  assertFrame(toWidth, toHeight);
  return quad.map((point) => ({
    x: (point.x / fromWidth) * toWidth,
    y: (point.y / fromHeight) * toHeight,
  }));
}

export function namedDocumentQuad(quad) {
  assertQuad(quad);
  return {
    topLeft: { ...quad[0] },
    topRight: { ...quad[1] },
    bottomRight: { ...quad[2] },
    bottomLeft: { ...quad[3] },
  };
}

export function documentQuadFitsFrame(
  quad,
  width,
  height,
  {
    frameMargin = DEFAULT_FRAME_MARGIN,
    minAreaShare = DEFAULT_MIN_AREA_SHARE,
    maxAreaShare = DEFAULT_MAX_AREA_SHARE,
  } = {},
) {
  assertQuad(quad);
  assertFrame(width, height);
  const areaShare = documentQuadArea(quad) / (width * height);
  const marginX = width * frameMargin;
  const marginY = height * frameMargin;
  const fullyVisible = quad.every(
    ({ x, y }) =>
      x >= marginX &&
      x <= width - marginX &&
      y >= marginY &&
      y <= height - marginY,
  );
  return {
    accepted:
      fullyVisible && areaShare >= minAreaShare && areaShare <= maxAreaShare,
    areaShare,
    fullyVisible,
  };
}

export function documentQuadMovement(
  previous,
  current,
  frameWidth,
  frameHeight,
) {
  assertQuad(previous);
  assertQuad(current);
  assertFrame(frameWidth, frameHeight);
  const diagonal = Math.hypot(frameWidth, frameHeight);
  return Math.max(
    ...previous.map(
      (point, index) =>
        Math.hypot(point.x - current[index].x, point.y - current[index].y) /
        diagonal,
    ),
  );
}

function smoothQuad(previous, current, currentWeight = 0.36) {
  if (!previous) return current.map((point) => ({ ...point }));
  return current.map((point, index) => ({
    x: previous[index].x * (1 - currentWeight) + point.x * currentWeight,
    y: previous[index].y * (1 - currentWeight) + point.y * currentWeight,
  }));
}

export function createDocumentAutoCaptureState() {
  return {
    corners: null,
    confidence: 0,
    stableFrames: 0,
    stableSince: null,
    lastSeenAt: null,
    movement: null,
    missingFrames: 0,
    progress: 0,
    ready: false,
    visible: false,
  };
}

export function updateDocumentAutoCaptureState(
  state,
  detection,
  timestamp,
  frameSize,
  {
    holdMs = DEFAULT_HOLD_MS,
    minStableFrames = DEFAULT_MIN_STABLE_FRAMES,
    maxObservationGapMs = DEFAULT_MAX_OBSERVATION_GAP_MS,
    maxMissingFrames = DEFAULT_MAX_MISSING_FRAMES,
    maxMovement = DEFAULT_MAX_MOVEMENT,
    minConfidence = DEFAULT_MIN_CONFIDENCE,
  } = {},
) {
  const current = state || createDocumentAutoCaptureState();
  assertFrame(frameSize?.width, frameSize?.height);
  if (!Number.isFinite(timestamp)) {
    throw new TypeError('Der Aufnahmezeitpunkt ist ungültig.');
  }
  if (!detection?.corners) {
    const withinGap =
      current.visible &&
      current.lastSeenAt !== null &&
      timestamp - current.lastSeenAt <= maxObservationGapMs;
    if (withinGap && current.missingFrames < maxMissingFrames) {
      return {
        ...current,
        missingFrames: current.missingFrames + 1,
        ready: false,
      };
    }
    return createDocumentAutoCaptureState();
  }
  assertQuad(detection.corners);
  const confidence = Number(detection.confidence) || 0;
  const fit = documentQuadFitsFrame(
    detection.corners,
    frameSize.width,
    frameSize.height,
  );
  // A weak one-frame guess may be a table edge, screen or picture frame.
  // Keep the permanent placement guide visible until the detector has the
  // same confidence that is required for automatic capture.
  const visible = confidence >= minConfidence && fit.accepted;
  if (!visible) return createDocumentAutoCaptureState();

  const movement = current.corners
    ? documentQuadMovement(
        current.corners,
        detection.corners,
        frameSize.width,
        frameSize.height,
      )
    : null;
  const consecutive =
    current.visible &&
    current.lastSeenAt !== null &&
    timestamp - current.lastSeenAt <= Math.max(holdMs, maxObservationGapMs) &&
    movement !== null &&
    movement <= maxMovement &&
    confidence >= minConfidence &&
    fit.accepted;
  const stableSince = consecutive ? current.stableSince : timestamp;
  const stableFrames = consecutive ? current.stableFrames + 1 : 1;
  const progress =
    confidence >= minConfidence && fit.accepted
      ? Math.max(0, Math.min(1, (timestamp - stableSince) / holdMs))
      : 0;
  const ready = stableFrames >= minStableFrames && progress >= 1;

  return {
    corners: smoothQuad(current.corners, detection.corners),
    confidence,
    stableFrames,
    stableSince,
    lastSeenAt: timestamp,
    movement,
    missingFrames: 0,
    progress,
    ready,
    visible: true,
  };
}

export function documentOutputSize(
  quad,
  detectedAspect,
  { maximumLongEdge = 2_000, minimumLongEdge = 1_200 } = {},
) {
  assertQuad(quad);
  if (
    !Number.isFinite(maximumLongEdge) ||
    !Number.isFinite(minimumLongEdge) ||
    maximumLongEdge <= 0 ||
    minimumLongEdge <= 0 ||
    minimumLongEdge > maximumLongEdge
  ) {
    throw new TypeError('Die Ausgabegröße des Scans ist ungültig.');
  }
  const distance = (first, second) =>
    Math.hypot(first.x - second.x, first.y - second.y);
  const measuredWidth = Math.max(
    distance(quad[0], quad[1]),
    distance(quad[3], quad[2]),
  );
  const measuredHeight = Math.max(
    distance(quad[0], quad[3]),
    distance(quad[1], quad[2]),
  );
  const fallbackAspect = measuredWidth / Math.max(1, measuredHeight);
  const aspect =
    Number.isFinite(detectedAspect) &&
    detectedAspect >= 0.2 &&
    detectedAspect <= 5
      ? detectedAspect
      : fallbackAspect;
  const measuredLongEdge = Math.max(measuredWidth, measuredHeight);
  const longEdge = Math.max(
    minimumLongEdge,
    Math.min(maximumLongEdge, Math.round(measuredLongEdge)),
  );
  if (aspect >= 1) {
    return {
      width: longEdge,
      height: Math.max(1, Math.round(longEdge / aspect)),
      aspect,
    };
  }
  return {
    width: Math.max(1, Math.round(longEdge * aspect)),
    height: longEdge,
    aspect,
  };
}
