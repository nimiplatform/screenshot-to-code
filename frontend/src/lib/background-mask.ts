// Apply the model's grayscale foreground matte to the original image. Preserve
// source RGB and existing transparency, including antialiased subject edges.
export function applyForegroundMask(source: Uint8ClampedArray, mask: Uint8ClampedArray) {
  let foreground = 0, background = 0, colored = 0;
  for (let i = 0; i < mask.length; i += 4) {
    const red = mask[i], green = mask[i + 1], blue = mask[i + 2], alpha = mask[i + 3];
    if (alpha < 245 || Math.max(red, green, blue) - Math.min(red, green, blue) > 20) colored++;
    if (red < 24) background++;
    if (red > 231) foreground++;
  }
  if (!foreground || !background || colored > mask.length / 4 * 0.01) {
    throw new Error("The image model did not return a usable black-and-white foreground mask.");
  }
  for (let i = 0; i < mask.length; i += 4) {
    source[i + 3] = Math.round(source[i + 3] * mask[i] / 255);
  }
}

export async function cutOutForeground(source: Blob, mask: Blob): Promise<Blob> {
  const original = await createImageBitmap(source);
  try {
    const matte = await createImageBitmap(mask);
    try {
      const { width, height } = original;
      if (Math.abs((matte.width / matte.height) / (width / height) - 1) > 0.01) {
        throw new Error("The model's mask does not match the source aspect ratio.");
      }
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d", {willReadFrequently:true})!;
      ctx.drawImage(matte, 0, 0, width, height);
      const maskPixels = ctx.getImageData(0, 0, width, height);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(original, 0, 0);
      const image = ctx.getImageData(0, 0, width, height);
      applyForegroundMask(image.data, maskPixels.data);
      ctx.putImageData(image, 0, 0);
      return await canvas.convertToBlob({type:"image/png"});
    } finally { matte.close(); }
  } finally { original.close(); }
}
