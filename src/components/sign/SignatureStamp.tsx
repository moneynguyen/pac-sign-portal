import React, { useEffect, useState } from 'react';
import { transparentSignatureImage } from '../../services/signatureTransparency';

export const SignatureStamp: React.FC<{
  imageUrl?: string | null;
  displayName: string;
  template: 'O1' | 'O2' | 'O3';
}> = ({ imageUrl, displayName, template }) => {
  const [processed, setProcessed] = useState<{ source: string; url: string } | null>(null);
  useEffect(() => {
    if (!imageUrl) return;
    let active = true;
    transparentSignatureImage(imageUrl).then(url => {
      if (active) setProcessed({ source: imageUrl, url });
    }).catch(() => { /* Keep the source visible if browser decoding fails. */ });
    return () => { active = false; };
  }, [imageUrl]);
  const visibleImage = processed && processed.source === imageUrl ? processed.url : imageUrl;
  const now = new Date();
  const date = now.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })
    + ' ' + now.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
  const imageBottom = template === 'O3' ? 103.14 : template === 'O1' ? 84 : 70;
  return (
    <svg viewBox="0 0 144 108" width="100%" height="100%" role="img" aria-label={`Xem trước chữ ký ${template}`} style={{ display: 'block', pointerEvents: 'none' }}>
      {visibleImage && <image href={visibleImage} x="4.86" y="4.86" width="134.28" height={imageBottom - 4.86} preserveAspectRatio="xMidYMid meet" />}
      {template === 'O2' && <text x="72" y="76" dominantBaseline="hanging" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize={Math.min(9, 225 / Math.max(1, displayName.length))} fontWeight="bold" fill="#17674f">{displayName}</text>}
      {template !== 'O3' && <text x="72" y="94" dominantBaseline="hanging" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="7" fill="#263b35">Ký lúc: {date}</text>}
    </svg>
  );
};
