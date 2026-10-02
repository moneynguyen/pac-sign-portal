import React, { useMemo } from 'react';
import QRCode from 'qrcode';

/** Encodes locally. Never send an otpauth URI to a remote QR service. */
export const TotpQrCode: React.FC<{ uri: string }> = ({ uri }) => {
  const matrix = useMemo(() => QRCode.create(uri, { errorCorrectionLevel: 'M' }).modules, [uri]);
  const size = matrix.size + 8;
  let path = '';
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) {
      if (matrix.get(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }
  return <svg role="img" aria-label="Mã QR thiết lập ứng dụng xác thực TOTP" viewBox={`0 0 ${size} ${size}`}
    width="280" height="280" shapeRendering="crispEdges" style={{ display: 'block', maxWidth: '100%', height: 'auto', margin: '16px auto' }}>
    <rect width={size} height={size} fill="white" /><path d={path} fill="black" />
  </svg>;
};
