import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readOriginalPhoneFile,
  renderPhoneFile,
  validatePhoneFile,
} from './file-capture.js';

function pngHeader(width, height) {
  const header = new Uint8Array(24);
  header.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(header.buffer).setUint32(8, 13);
  header.set(new TextEncoder().encode('IHDR'), 12);
  new DataView(header.buffer).setUint32(16, width);
  new DataView(header.buffer).setUint32(20, height);
  return header;
}

test('hiring file previews retain the complete source proportions without card padding', async () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalBitmap = Object.getOwnPropertyDescriptor(
    globalThis,
    'createImageBitmap',
  );
  const draws = [];
  let dimensions;
  try {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement(name) {
          assert.equal(name, 'canvas');
          const canvas = {
            width: 0,
            height: 0,
            getContext() {
              return {
                fillStyle: '',
                fillRect() {},
                drawImage(...args) {
                  draws.push(args);
                },
              };
            },
            toBlob(callback) {
              callback(
                new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], {
                  type: 'image/jpeg',
                }),
              );
            },
          };
          return canvas;
        },
      },
    });
    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      value: async (_file, { resizeWidth }) => {
        const width = Math.min(dimensions.width, resizeWidth);
        return {
          width,
          height: Math.round((width * dimensions.height) / dimensions.width),
          close() {},
        };
      },
    });

    for (const [sourceWidth, sourceHeight, expectedWidth, expectedHeight] of [
      [3000, 4000, 1350, 1800],
      [4000, 3000, 1800, 1350],
      [600, 800, 600, 800],
    ]) {
      dimensions = { width: sourceWidth, height: sourceHeight };
      const file = new File(
        [pngHeader(sourceWidth, sourceHeight)],
        'ausweis.png',
        { type: 'image/png' },
      );
      const capture = await renderPhoneFile(file, {
        slot: 'identity-document-000001',
        aspectRatio: 85.6 / 53.98,
        outputWidth: 1800,
        preserveSourceAspect: true,
        maxFileBytes: 30 * 1024 * 1024,
      });
      assert.deepEqual(
        [capture.width, capture.height],
        [expectedWidth, expectedHeight],
      );
      assert.deepEqual(draws.at(-1).slice(5), [
        0,
        0,
        expectedWidth,
        expectedHeight,
      ]);
      capture.bytes.fill(0);
    }
    assert.doesNotThrow(() =>
      validatePhoneFile(
        { name: 'ausweis.jpg', type: 'image/jpeg', size: 12 * 1024 * 1024 },
        { maxFileBytes: 30 * 1024 * 1024 },
      ),
    );
    assert.throws(() =>
      validatePhoneFile({
        name: 'ausweis.pdf',
        type: 'application/pdf',
        size: 12 * 1024 * 1024,
      }),
    );
  } finally {
    for (const [name, descriptor] of [
      ['document', originalDocument],
      ['createImageBitmap', originalBitmap],
    ]) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test('native camera File and uploaded PDF retain their exact original bytes', async () => {
  const cameraBytes = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe1, 0x00, 0x04, 0x45, 0x58, 0xff, 0xd9,
  ]);
  const cameraFile = new File([cameraBytes], 'kamera.jpg', {
    type: 'image/jpeg',
  });
  const cameraOriginal = await readOriginalPhoneFile(cameraFile);
  assert.equal(cameraOriginal.mime, 'image/jpeg');
  assert.equal(cameraOriginal.fileName, 'kamera.jpg');
  assert.deepEqual(cameraOriginal.bytes, cameraBytes);

  const pdfBytes = new TextEncoder().encode('%PDF-1.7\nTest\n%%EOF');
  const pdfFile = new File([pdfBytes], 'lebenslauf.pdf', {
    type: 'application/pdf',
  });
  const pdfOriginal = await readOriginalPhoneFile(pdfFile);
  assert.equal(pdfOriginal.mime, 'application/pdf');
  assert.deepEqual(pdfOriginal.bytes, pdfBytes);
  cameraOriginal.bytes.fill(0);
  pdfOriginal.bytes.fill(0);
  assert.deepEqual(new Uint8Array(await cameraFile.arrayBuffer()), cameraBytes);
  assert.deepEqual(new Uint8Array(await pdfFile.arrayBuffer()), pdfBytes);
});
