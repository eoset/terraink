function createOpaqueCanvas(
  sourceCanvas: HTMLCanvasElement,
  backgroundColor: string,
): HTMLCanvasElement {
  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = sourceCanvas.width;
  outputCanvas.height = sourceCanvas.height;

  const ctx = outputCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to create JPEG export canvas.");
  }

  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
  ctx.drawImage(sourceCanvas, 0, 0);

  return outputCanvas;
}

function writeUint16BE(target: Uint8Array, offset: number, value: number) {
  target[offset] = (value >>> 8) & 0xff;
  target[offset + 1] = value & 0xff;
}

function createJfifSegment(dpi: number): Uint8Array {
  const density = Math.max(1, Math.min(65535, Math.round(dpi)));
  const segment = new Uint8Array(18);

  segment[0] = 0xff;
  segment[1] = 0xe0;
  writeUint16BE(segment, 2, 16);
  segment.set([0x4a, 0x46, 0x49, 0x46, 0x00], 4);
  segment[9] = 1;
  segment[10] = 1;
  segment[11] = 1;
  writeUint16BE(segment, 12, density);
  writeUint16BE(segment, 14, density);
  segment[16] = 0;
  segment[17] = 0;

  return segment;
}

function injectJpegDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }

  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) {
      break;
    }

    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) {
      break;
    }

    if (
      marker === 0xe0 &&
      length >= 14 &&
      bytes[offset + 4] === 0x4a &&
      bytes[offset + 5] === 0x46 &&
      bytes[offset + 6] === 0x49 &&
      bytes[offset + 7] === 0x46 &&
      bytes[offset + 8] === 0x00
    ) {
      const updated = bytes.slice();
      const density = Math.max(1, Math.min(65535, Math.round(dpi)));
      updated[offset + 11] = 1;
      writeUint16BE(updated, offset + 12, density);
      writeUint16BE(updated, offset + 14, density);
      return updated;
    }

    offset += 2 + length;
  }

  const jfifSegment = createJfifSegment(dpi);
  const output = new Uint8Array(bytes.length + jfifSegment.length);
  output.set(bytes.slice(0, 2), 0);
  output.set(jfifSegment, 2);
  output.set(bytes.slice(2), 2 + jfifSegment.length);
  return output;
}

export async function createJpegBlob(
  canvas: HTMLCanvasElement,
  backgroundColor: string = "#ffffff",
  quality: number = 1,
  dpi: number = 300,
): Promise<Blob> {
  const opaqueCanvas = createOpaqueCanvas(canvas, backgroundColor);

  const baseBlob = await new Promise<Blob>((resolve, reject) => {
    opaqueCanvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Failed to create JPG blob from canvas."));
        }
      },
      "image/jpeg",
      quality,
    );
  });

  const bytes = new Uint8Array(await baseBlob.arrayBuffer());
  const withDpi = injectJpegDpi(bytes, dpi);
  const output = new Uint8Array(withDpi.length);
  output.set(withDpi);
  return new Blob([output], { type: "image/jpeg" });
}
