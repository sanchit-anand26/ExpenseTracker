// Shrinks a photo in the browser before upload: max ~1280px on the long side, JPEG, under ~500 KB.
async function loadBitmap(file) {
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file); } catch { /* fall back below */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that image")); };
    img.src = url;
  });
}

export async function compressImage(file, { maxSide = 1280, quality = 0.72, maxBytes = 500 * 1024 } = {}) {
  if (!file || !file.type.startsWith("image/")) throw new Error("Please choose an image file");
  const bmp = await loadBitmap(file);
  const w0 = bmp.width, h0 = bmp.height;
  if (!w0 || !h0) throw new Error("Couldn't read that image");

  let side = maxSide, q = quality;
  for (let i = 0; i < 6; i++) {
    const scale = Math.min(1, side / Math.max(w0, h0));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";                       // PNG screenshots with transparency would turn black otherwise
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", q);
    if ((dataUrl.length * 3) / 4 <= maxBytes) { if (bmp.close) bmp.close(); return dataUrl; }
    side = Math.round(side * 0.8); q = Math.max(0.45, q - 0.08);
  }
  if (bmp.close) bmp.close();
  throw new Error("Couldn't make that photo small enough. Try a different one.");
}
