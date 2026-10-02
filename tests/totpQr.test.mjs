import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import jsQR from 'jsqr';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true } });
try {
  const { TotpQrCode } = await vite.ssrLoadModule('/src/components/common/TotpQrCode.tsx');
  for (const uri of [
    'otpauth://totp/PAC%20Sign%20Portal:fixture?secret=JBSWY3DPEHPK3PXP&issuer=PAC%20Sign%20Portal&digits=6&period=30',
    'otpauth://totp/PAC%20Sign%20Portal:Nguy%E1%BB%85n%20Minh%20%C3%81nh?secret=JBSWY3DPEHPK3PXP&issuer=PAC%20Sign%20Portal&digits=6&period=30',
  ]) {
    const svg = renderToStaticMarkup(React.createElement(TotpQrCode, { uri }));
    const size = Number(svg.match(/viewBox="0 0 (\d+) /)[1]);
    const scale = 6;
    const width = size * scale;
    const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
    for (const match of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
      const x = Number(match[1]) * scale;
      const y = Number(match[2]) * scale;
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const offset = ((y + dy) * width + x + dx) * 4;
        pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 0;
      }
    }
    assert.equal(jsQR(pixels, width, width)?.data, uri, 'Rendered QR must decode to the exact local otpauth URI');
    assert.ok(!svg.includes('secret='), 'Secret must not be exposed as an image URL or accessible label');
  }
  console.log('PASS: actual QR SVG decodes correctly, including Vietnamese account labels');
} finally { await vite.close(); }
