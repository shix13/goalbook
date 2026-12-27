"use strict";
/* Shrinks a picked photo and re-encodes it, which also drops GPS and other metadata. */
(root => {
  const SIDE = 1800;

  async function toJpeg(file) {
    let source;
    try {
      source = await createImageBitmap(file, {imageOrientation: "from-image"});
    } catch {
      // Some browsers decode more formats (HEIC in Safari) through an image element.
      const url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      source = new Image();
      await new Promise((resolve, reject) => { source.onload = resolve; source.onerror = reject; source.src = url; });
    }
    const scale = Math.min(1, SIDE / Math.max(source.width, source.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const paint = canvas.getContext("2d");
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .86));
    // Phones cap canvas memory, so let this one go before the next photo.
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("could not convert");
    return blob;
  }

  root.Images = {toJpeg};
})(globalThis);
