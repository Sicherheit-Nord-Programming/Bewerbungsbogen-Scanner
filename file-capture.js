const MAX_FILE_BYTES = 6 * 1024 * 1024;
const IDENTITY_DOCUMENT_SLOT_PATTERN = /^identity-document-[0-9]{6}$/u;
const REGISTRATION_CERTIFICATE_SLOT_PATTERN =
  /^registration-certificate-[0-9]{6}$/u;
const QUALIFICATION_CERTIFICATE_SLOT_PATTERN =
  /^qualification-certificate-[0-9]{6}$/u;

// Keep uploads at the smallest dimensions accepted by the desktop relay. This
// matters on older phones: fewer pixels shorten both JPEG encoding and the
// following network transfer without sacrificing the required resolution.
const A4_OUTPUT_WIDTH = 1_200;
const CARD_OUTPUT_WIDTH = 1_400;
const FILE_JPEG_QUALITY = 0.88;
const ORIGINAL_FILE_MAX_BYTES = 30 * 1024 * 1024;
const ORIGINAL_MIME_BY_EXTENSION = Object.freeze({
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
});

// Full-page documents use a portrait canvas without any card crop (set 10
// adds the health insurance document, the online banking proof and the
// qualification certificates).
function usesA4Preview(slot) {
  return (
    slot === 'resume' ||
    slot === 'tax-id' ||
    slot === 'police-certificate' ||
    slot === 'registration-certificate' ||
    REGISTRATION_CERTIFICATE_SLOT_PATTERN.test(slot) ||
    slot === 'social-security-number' ||
    slot === 'tax-number' ||
    slot === 'health-insurance-document' ||
    slot === 'bank-proof' ||
    QUALIFICATION_CERTIFICATE_SLOT_PATTERN.test(slot)
  );
}

/** Slots whose PDF upload is transferred completely next to its preview. */
export function transfersCompletePdf(slot) {
  return (
    IDENTITY_DOCUMENT_SLOT_PATTERN.test(slot) ||
    slot === 'resume' ||
    slot === 'police-certificate' ||
    slot === 'registration-certificate' ||
    REGISTRATION_CERTIFICATE_SLOT_PATTERN.test(slot) ||
    slot === 'social-security-number' ||
    slot === 'tax-number' ||
    slot === 'health-insurance-document' ||
    slot === 'bank-proof' ||
    QUALIFICATION_CERTIFICATE_SLOT_PATTERN.test(slot)
  );
}

export function validatePhoneFile(
  file,
  { maxFileBytes = MAX_FILE_BYTES } = {},
) {
  if (!file || file.size < 1 || file.size > maxFileBytes) {
    throw new Error(
      `Bitte eine Datei bis ${Math.round(maxFileBytes / (1024 * 1024))} MB auswählen.`,
    );
  }
  if (
    ![
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ].includes(file.type) &&
    !/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(file.name)
  ) {
    throw new Error('Bitte eine PDF-Datei oder ein Foto auswählen.');
  }
}

/** Read the selected file without changing its bytes; previews are separate. */
export async function readOriginalPhoneFile(file) {
  validatePhoneFile(file, { maxFileBytes: ORIGINAL_FILE_MAX_BYTES });
  const extension = /\.([a-z0-9]+)$/iu.exec(file.name || '')?.[1]?.toLowerCase();
  const mime = [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
  ].includes(file.type)
    ? file.type
    : ORIGINAL_MIME_BY_EXTENSION[extension];
  if (!mime) throw new Error('Das Dateiformat konnte nicht erkannt werden.');
  const fallbackExtension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
  const fileName = (file.name || `aufnahme.${fallbackExtension}`).slice(0, 255);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length !== file.size) {
    bytes.fill(0);
    throw new Error('Die Originaldatei konnte nicht vollständig gelesen werden.');
  }
  return { bytes, mime, fileName };
}

// Chrome on Android adds a "Kamera" entry to every <input type="file"> that
// accepts images, and the page cannot remove it. The File System Access picker
// (showOpenFilePicker) instead opens the system document picker directly
// (Downloads, Bilder, Drive …) without camera or media chooser.
export const PHONE_FILE_PICKER_TYPES = Object.freeze([
  Object.freeze({
    description: 'PDF oder Foto',
    accept: Object.freeze({
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
      'image/heic': ['.heic'],
      'image/heif': ['.heif'],
    }),
  }),
]);

/**
 * Opens the system document picker where the browser supports it.
 * Resolves to the chosen files, to [] when the applicant cancelled, or to null
 * when the caller must fall back to its <input type="file">.
 * Must be called directly from the button's click handler (user activation).
 */
let phoneFilePickerPending = false;

export async function pickPhoneFiles({
  multiple = false,
  windowObject = globalThis.window,
} = {}) {
  const picker = windowObject?.showOpenFilePicker;
  if (typeof picker !== 'function') return null;
  // A second tap while the system picker opens is ignored. Chrome would
  // reject it ("File picker already active") and the fallback input would
  // then bring back the chooser with "Kamera".
  if (phoneFilePickerPending) return [];
  phoneFilePickerPending = true;
  let handles;
  try {
    handles = await picker.call(windowObject, {
      multiple,
      excludeAcceptAllOption: true,
      types: PHONE_FILE_PICKER_TYPES,
    });
  } catch (error) {
    return error?.name === 'AbortError' ? [] : null;
  } finally {
    phoneFilePickerPending = false;
  }
  try {
    return await Promise.all(
      Array.from(handles || []).map((handle) => handle.getFile()),
    );
  } catch {
    throw new Error(
      'Die Datei konnte nicht geöffnet werden. Bitte erneut auswählen.',
    );
  }
}

const DEFAULT_MAX_IMAGE_PIXELS = 40_000_000;
// iOS Safari refuses canvases above about 16.7 million pixels; stay clearly
// below that so older phones do not run out of canvas memory.
const MAX_PDF_RENDER_PIXELS = 12_000_000;
const MARGIN_SAMPLE_EDGE = 480;
const MARGIN_CONTENT_LUMA = 228;
const IMAGE_HEADER_BYTES = 512 * 1024;

function unsigned16(bytes, offset) {
  return bytes[offset] * 256 + bytes[offset + 1];
}

function unsigned32(bytes, offset) {
  return (
    bytes[offset] * 0x1000000 +
    bytes[offset + 1] * 0x10000 +
    bytes[offset + 2] * 0x100 +
    bytes[offset + 3]
  );
}

/** Reads JPEG/PNG dimensions from a bounded prefix without decoding pixels. */
export function phoneImageDimensionsFromBytes(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (
    bytes.length >= 24 &&
    pngSignature.every((value, index) => bytes[index] === value) &&
    unsigned32(bytes, 8) === 13 &&
    String.fromCharCode(...bytes.subarray(12, 16)) === 'IHDR'
  ) {
    const width = unsigned32(bytes, 16);
    const height = unsigned32(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset];
    offset += 1;
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }
    if (offset + 2 > bytes.length) return null;
    const segmentLength = unsigned16(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      return null;
    }
    const startOfFrame =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (startOfFrame) {
      if (segmentLength < 7) return null;
      const height = unsigned16(bytes, offset + 3);
      const width = unsigned16(bytes, offset + 5);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (marker === 0xda) return null;
    offset += segmentLength;
  }
  return null;
}

async function phoneImageDimensions(file) {
  const prefix = new Uint8Array(
    await file.slice(0, Math.min(file.size, IMAGE_HEADER_BYTES)).arrayBuffer(),
  );
  try {
    return phoneImageDimensionsFromBytes(prefix);
  } finally {
    prefix.fill(0);
  }
}

/**
 * Bounding box of the non-white content of a decoded image or rendered page
 * (white or near-white paper around a scanned card), or null when there is
 * no meaningful margin to remove. Works on a small sample for speed.
 */
export function contentBoundsWithoutWhiteMargins(source, width, height) {
  const scale = Math.min(1, MARGIN_SAMPLE_EDGE / Math.max(width, height));
  const sampleWidth = Math.max(1, Math.round(width * scale));
  const sampleHeight = Math.max(1, Math.round(height * scale));
  const sample = document.createElement('canvas');
  sample.width = sampleWidth;
  sample.height = sampleHeight;
  try {
    const context = sample.getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, sampleWidth, sampleHeight);
    context.drawImage(source, 0, 0, sampleWidth, sampleHeight);
    const { data } = context.getImageData(0, 0, sampleWidth, sampleHeight);
    let minX = sampleWidth;
    let minY = sampleHeight;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < sampleHeight; y += 1) {
      for (let x = 0; x < sampleWidth; x += 1) {
        const offset = (y * sampleWidth + x) * 4;
        const luma =
          0.299 * data[offset] +
          0.587 * data[offset + 1] +
          0.114 * data[offset + 2];
        if (luma >= MARGIN_CONTENT_LUMA) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return null;
    const boxWidth = maxX - minX + 1;
    const boxHeight = maxY - minY + 1;
    // Ignore specks and keep the full picture when there is hardly any margin.
    if (boxWidth * boxHeight < sampleWidth * sampleHeight * 0.01) return null;
    if (boxWidth > sampleWidth * 0.92 && boxHeight > sampleHeight * 0.92) {
      return null;
    }
    // Keep only a hair of paper: white paper (luma >= 250) counts as clipped
    // highlight ("Spiegelung") in the desktop quality check.
    const pad = Math.ceil(Math.max(boxWidth, boxHeight) * 0.01) + 1;
    const x = Math.max(0, minX - pad);
    const y = Math.max(0, minY - pad);
    const right = Math.min(sampleWidth, maxX + 1 + pad);
    const bottom = Math.min(sampleHeight, maxY + 1 + pad);
    return {
      x: x / scale,
      y: y / scale,
      width: (right - x) / scale,
      height: (bottom - y) / scale,
    };
  } finally {
    sample.width = 0;
    sample.height = 0;
  }
}

function drawContained(context, canvas, source, crop) {
  const scale = Math.min(
    canvas.width / crop.width,
    canvas.height / crop.height,
  );
  const width = crop.width * scale;
  const height = crop.height * scale;
  context.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    (canvas.width - width) / 2,
    (canvas.height - height) / 2,
    width,
    height,
  );
}

let pdfRendererPromise = null;

/**
 * Starts loading the local PDF renderer before the applicant has selected a
 * file. The module is cached after the first call; a failed load can be
 * retried on the next upload attempt.
 */
export function preloadPhoneFileRenderer() {
  if (pdfRendererPromise) return pdfRendererPromise;
  pdfRendererPromise = import('./pdfjs/pdf.min.mjs')
    .then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        './pdfjs/pdf.worker.min.mjs',
        import.meta.url,
      ).href;
      return pdfjs;
    })
    .catch((error) => {
      pdfRendererPromise = null;
      throw error;
    });
  return pdfRendererPromise;
}

// PDF rendering stays on the phone; the relay receives the prepared container.
export async function renderPhoneFile(
  file,
  {
    slot,
    aspectRatio,
    pageNumber = 1,
    outputWidth,
    maxFileBytes,
    maxImagePixels = DEFAULT_MAX_IMAGE_PIXELS,
    maxPreviewBytes = null,
    background = '#ffffff',
    trimWhiteMargins = false,
    // Current hiring uploads keep the photo or PDF page's full proportions.
    // `outputWidth` is the maximum long edge when this option is enabled.
    preserveSourceAspect = false,
    // [minimum, maximum] width/height ratio: the preview keeps the shape of
    // the source within this range instead of `aspectRatio` (tall phone
    // screenshots of the online banking proof).
    sourceAspectRange = null,
  },
) {
  validatePhoneFile(file, { maxFileBytes });
  const canvas = document.createElement('canvas');
  canvas.width =
    outputWidth ?? (usesA4Preview(slot) ? A4_OUTPUT_WIDTH : CARD_OUTPUT_WIDTH);
  canvas.height = Math.round(canvas.width / aspectRatio);
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const fitCanvasToSource = (sourceWidth, sourceHeight) => {
    if (!(sourceWidth > 0) || !(sourceHeight > 0)) {
      return;
    }
    if (preserveSourceAspect) {
      const longEdge = outputWidth ?? canvas.width;
      const scale = Math.min(1, longEdge / Math.max(sourceWidth, sourceHeight));
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    } else if (sourceAspectRange) {
      const [minimum, maximum] = sourceAspectRange;
      const ratio = Math.min(
        maximum,
        Math.max(minimum, sourceWidth / sourceHeight),
      );
      canvas.height = Math.round(canvas.width / ratio);
    } else {
      return;
    }
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  };
  let pageCanvas = null;
  let previewScaleCanvas = null;
  let pdfBytes = null;
  let sourceBytes = null;
  let pdf = null;
  let loading = null;
  let image = null;
  let imageBitmap = null;
  let imageUrl = '';
  let pageCount = 1;
  try {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (isPdf) {
      // Import/parse the renderer and read the selected file concurrently.
      // Usually the renderer is already warm because the upload control starts
      // this work while the native picker is open.
      const [pdfjs, sourceBuffer] = await Promise.all([
        preloadPhoneFileRenderer(),
        file.arrayBuffer(),
      ]);
      sourceBytes = new Uint8Array(sourceBuffer);
      if (new TextDecoder().decode(sourceBytes.subarray(0, 5)) !== '%PDF-')
        throw new Error('Die Datei ist keine lesbare PDF.');
      loading = pdfjs.getDocument({
        data: sourceBytes.slice(),
        isEvalSupported: false,
        useWasm: false,
        useSystemFonts: true,
      });
      loading.onPassword = (_updatePassword, _reason) => {
        void loading.destroy();
      };
      pdf = await loading.promise;
      if (pdf.numPages < 1 || pdf.numPages > 20)
        throw new Error('Bitte eine PDF mit 1 bis 20 Seiten wählen.');
      pageCount = pdf.numPages;
      const page = await pdf.getPage(Math.min(pageNumber, pdf.numPages));
      const size = page.getViewport({ scale: 1 });
      fitCanvasToSource(size.width, size.height);
      if (trimWhiteMargins) {
        // Render the whole page large enough that a small card on an A4 scan
        // keeps its detail, then cut away the empty paper around it.
        const pageScale = Math.min(
          Math.sqrt(MAX_PDF_RENDER_PIXELS / (size.width * size.height)),
          Math.max(canvas.width / size.width, canvas.height / size.height) * 3,
        );
        const viewport = page.getViewport({ scale: pageScale });
        pageCanvas = document.createElement('canvas');
        pageCanvas.width = Math.max(1, Math.floor(viewport.width));
        pageCanvas.height = Math.max(1, Math.floor(viewport.height));
        const pageContext = pageCanvas.getContext('2d', { alpha: false });
        pageContext.fillStyle = '#ffffff';
        pageContext.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        await page.render({
          canvasContext: pageContext,
          canvas: pageCanvas,
          viewport,
        }).promise;
        const crop = contentBoundsWithoutWhiteMargins(
          pageCanvas,
          pageCanvas.width,
          pageCanvas.height,
        ) ?? {
          x: 0,
          y: 0,
          width: pageCanvas.width,
          height: pageCanvas.height,
        };
        drawContained(context, canvas, pageCanvas, crop);
      } else {
        const scale = Math.min(
          canvas.width / size.width,
          canvas.height / size.height,
        );
        const viewport = page.getViewport({ scale });
        await page.render({
          canvasContext: context,
          canvas,
          viewport,
          transform: [
            1,
            0,
            0,
            1,
            (canvas.width - viewport.width) / 2,
            (canvas.height - viewport.height) / 2,
          ],
        }).promise;
      }
      // Multi-page documents transfer the complete PDF next to the first-page
      // preview; card slots send only their rendered preview.
      if (transfersCompletePdf(slot)) {
        pdfBytes = sourceBytes;
        sourceBytes = null;
      }
    } else {
      const dimensions = await phoneImageDimensions(file);
      if (dimensions && dimensions.width * dimensions.height > maxImagePixels) {
        throw new Error(
          'Das Foto hat eine zu hohe Auflösung. Bitte mit der normalen Kamera-Einstellung fotografieren.',
        );
      }
      if (dimensions && typeof globalThis.createImageBitmap === 'function') {
        try {
          imageBitmap = await globalThis.createImageBitmap(file, {
            imageOrientation: 'from-image',
            resizeWidth: Math.min(dimensions.width, canvas.width),
            resizeQuality: 'high',
          });
        } catch {
          imageBitmap?.close?.();
          imageBitmap = null;
        }
      }
      if (!imageBitmap) {
        imageUrl = URL.createObjectURL(file);
        image = new Image();
        image.src = imageUrl;
        try {
          await image.decode();
        } catch {
          // Android browsers often cannot decode HEIC photos. The raw browser
          // error ("EncodingError …") would not tell the applicant what to do.
          throw new Error(
            'Dieses Foto kann auf diesem Handy nicht geöffnet werden. Bitte ein JPG- oder PNG-Foto oder eine PDF wählen.',
          );
        }
      }
      const source = imageBitmap || image;
      const sourceWidth = imageBitmap?.width ?? image?.naturalWidth ?? 0;
      const sourceHeight = imageBitmap?.height ?? image?.naturalHeight ?? 0;
      if (!sourceWidth || !sourceHeight)
        throw new Error(
          'Das Foto ist nicht lesbar. Bitte ein JPG- oder PNG-Foto oder eine PDF wählen.',
        );
      if (!dimensions && sourceWidth * sourceHeight > maxImagePixels)
        throw new Error(
          'Das Foto hat eine zu hohe Auflösung. Bitte mit der normalen Kamera-Einstellung fotografieren.',
        );
      fitCanvasToSource(sourceWidth, sourceHeight);
      const crop = (trimWhiteMargins &&
        contentBoundsWithoutWhiteMargins(
          source,
          sourceWidth,
          sourceHeight,
        )) || {
        x: 0,
        y: 0,
        width: sourceWidth,
        height: sourceHeight,
      };
      drawContained(context, canvas, source, crop);
    }
    const qualities = maxPreviewBytes
      ? [FILE_JPEG_QUALITY, 0.78, 0.68, 0.55, 0.4]
      : [FILE_JPEG_QUALITY];
    let previewCanvas = canvas;
    let blob;
    while (true) {
      for (const quality of qualities) {
        blob = await new Promise((resolve, reject) =>
          previewCanvas.toBlob(
            (value) =>
              value
                ? resolve(value)
                : reject(new Error('Die Vorschau konnte nicht erstellt werden.')),
            'image/jpeg',
            quality,
          ),
        );
        if (!maxPreviewBytes || blob.size <= maxPreviewBytes) break;
      }
      if (!maxPreviewBytes || blob.size <= maxPreviewBytes) break;
      if (previewCanvas.width <= 1 && previewCanvas.height <= 1) {
        throw new Error('Die Vorschau konnte nicht erstellt werden.');
      }
      const smaller = document.createElement('canvas');
      smaller.width = Math.max(1, Math.floor(previewCanvas.width * 0.75));
      smaller.height = Math.max(1, Math.floor(previewCanvas.height * 0.75));
      const smallerContext = smaller.getContext('2d', { alpha: false });
      if (!smallerContext) {
        throw new Error('Die Vorschau konnte nicht erstellt werden.');
      }
      smallerContext.drawImage(
        previewCanvas,
        0,
        0,
        smaller.width,
        smaller.height,
      );
      if (previewScaleCanvas) {
        previewScaleCanvas.width = 0;
        previewScaleCanvas.height = 0;
      }
      previewScaleCanvas = smaller;
      previewCanvas = smaller;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return {
      blob,
      bytes,
      pdfBytes,
      width: previewCanvas.width,
      height: previewCanvas.height,
      pageCount,
      quality: { accepted: true, status: 'accepted' },
      fromFile: true,
    };
  } catch (error) {
    pdfBytes?.fill(0);
    throw new Error(
      error?.message ||
        'Die Datei konnte nicht geöffnet werden. Bitte eine unverschlüsselte PDF, JPEG oder PNG wählen.',
    );
  } finally {
    sourceBytes?.fill(0);
    imageBitmap?.close?.();
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    if (image) image.src = '';
    if (pageCanvas) {
      pageCanvas.width = 0;
      pageCanvas.height = 0;
    }
    if (previewScaleCanvas) {
      previewScaleCanvas.width = 0;
      previewScaleCanvas.height = 0;
    }
    try {
      if (pdf) await pdf.destroy();
      else if (loading) await loading.destroy();
    } catch {
      /* Already destroyed on a password request. */
    }
    canvas.width = 0;
    canvas.height = 0;
  }
}
