/** Remove only neutral white/near-white pixels; retain colored and dark ink. */
export function removeWhiteSignatureBackground(pixels: Uint8ClampedArray): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const low = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    const high = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (low >= 240 && high - low <= 12) {
      pixels[i + 3] = Math.round(pixels[i + 3] * Math.max(0, (245 - low) / 5));
    }
  }
}

export function transparentSignatureImage(source: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        if (image.width * image.height > 12_000_000) throw new Error('Ảnh chữ ký quá lớn.');
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Không thể xử lý ảnh chữ ký.');
        context.drawImage(image, 0, 0);
        const data = context.getImageData(0, 0, canvas.width, canvas.height);
        removeWhiteSignatureBackground(data.data);
        context.putImageData(data, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (error) { reject(error); }
    };
    image.onerror = () => reject(new Error('Không thể nạp ảnh chữ ký.'));
    image.src = source;
  });
}
