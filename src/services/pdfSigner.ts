import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { SignaturePlacement, UserProfile, CertificateSummary } from '../types/portal';

export interface SignPdfParams {
  pdfFileBytes: Uint8Array;
  placement: SignaturePlacement;
  user: UserProfile;
  cert: CertificateSummary;
  signatureImageBase64?: string | null;
}

/**
 * Remove Vietnamese diacritics/accents for WinAnsi PDF font compatibility
 */
export function removeVietnameseTones(str: string): string {
  if (!str) return '';
  let result = str;
  result = result.replace(/à|á|ạ|ả|ã|â|ầ|ấ|ậ|ẩ|ẫ|ă|ằ|ắ|ặ|ẳ|ẵ/g, 'a');
  result = result.replace(/À|Á|Ạ|Ả|Ã|Â|Ầ|Ấ|Ậ|Ẩ|Ẫ|Ă|Ằ|Ắ|Ặ|Ẳ|Ẵ/g, 'A');
  result = result.replace(/è|é|ẹ|ẻ|ẽ|ê|ề|ế|ệ|ể|ễ/g, 'e');
  result = result.replace(/È|É|Ẹ|Ẻ|Ẽ|Ê|Ề|Ế|Ệ|Ể|Ễ/g, 'E');
  result = result.replace(/ì|í|ị|ỉ|ĩ/g, 'i');
  result = result.replace(/Ì|Í|Ị|Ỉ|Ĩ/g, 'I');
  result = result.replace(/ò|ó|ọ|ỏ|õ|ô|ồ|ố|ộ|ổ|ỗ|ơ|ờ|ớ|ợ|ở|ỡ/g, 'o');
  result = result.replace(/Ò|Ó|Ọ|Ỏ|Õ|Ô|Ồ|Ố|Ộ|Ổ|Ỗ|Ơ|Ờ|Ớ|Ợ|Ở|Ỡ/g, 'O');
  result = result.replace(/ù|ú|ụ|ủ|ũ|ư|ừ|ứ|ự|ử|ữ/g, 'u');
  result = result.replace(/Ù|Ú|Ụ|Ủ|Ũ|Ư|Ừ|Ứ|Ự|Ử|Ữ/g, 'U');
  result = result.replace(/ỳ|ý|ỵ|ỷ|ỹ/g, 'y');
  result = result.replace(/Ỳ|Ý|Ỵ|Ỷ|Ỹ/g, 'Y');
  result = result.replace(/đ/g, 'd');
  result = result.replace(/Đ/g, 'D');
  return result;
}

/**
 * Converts SVG data URL to PNG Data URL using HTML Canvas in browser
 */
async function convertSvgToPngDataUrl(svgDataUrl: string): Promise<string | null> {
  if (typeof window === 'undefined' || !svgDataUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width || 400;
        canvas.height = img.height || 300;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    
    if (svgDataUrl.includes('<svg') && !svgDataUrl.includes('base64,')) {
      try {
        const svgString = svgDataUrl.substring(svgDataUrl.indexOf('<svg'));
        const encodedSvg = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgString)));
        img.src = encodedSvg;
      } catch {
        img.src = svgDataUrl;
      }
    } else {
      img.src = svgDataUrl;
    }
  });
}

export async function signPdfDocument({
  pdfFileBytes,
  placement,
  user,
  cert,
  signatureImageBase64
}: SignPdfParams): Promise<Uint8Array> {
  // Load original PDF document safely from Uint8Array slice
  const pdfDoc = await PDFDocument.load(pdfFileBytes.slice());
  const pages = pdfDoc.getPages();
  const pageIndex = Math.min(placement.pageIndex, pages.length - 1);
  const targetPage = pages[pageIndex];
  
  const pageRotation = (targetPage.getRotation().angle || 0) % 360;
  const cropBox = targetPage.getCropBox() || targetPage.getMediaBox() || { x: 0, y: 0, width: targetPage.getWidth(), height: targetPage.getHeight() };
  
  const cropX = cropBox.x || 0;
  const cropY = cropBox.y || 0;
  const cropW = cropBox.width;
  const cropH = cropBox.height;

  let pdfX = placement.x;
  let pdfY = placement.y;
  let pdfW = placement.width;
  let pdfH = placement.height;

  if (pageRotation === 0) {
    pdfX = cropX + placement.x;
    pdfY = cropY + cropH - placement.y - placement.height;
  } else if (pageRotation === 90) {
    pdfX = cropX + placement.y;
    pdfY = cropY + placement.x;
    pdfW = placement.height;
    pdfH = placement.width;
  } else if (pageRotation === 180) {
    pdfX = cropX + cropW - placement.x - placement.width;
    pdfY = cropY + placement.y;
  } else if (pageRotation === 270) {
    pdfX = cropX + cropW - placement.y - placement.height;
    pdfY = cropY + cropH - placement.x - placement.width;
    pdfW = placement.height;
    pdfH = placement.width;
  }

  // Draw background & subtle 4:3 container border
  targetPage.drawRectangle({
    x: pdfX,
    y: pdfY,
    width: pdfW,
    height: pdfH,
    color: rgb(0.97, 0.98, 0.97),
    borderColor: rgb(0.09, 0.40, 0.31), // #17674F primary
    borderWidth: 1.5,
  });

  // If user has signature image, convert SVG if needed and embed PNG/JPEG
  let processedImgBase64 = signatureImageBase64;
  if (processedImgBase64 && processedImgBase64.startsWith('data:image/svg+xml')) {
    processedImgBase64 = await convertSvgToPngDataUrl(processedImgBase64);
  }

  if (processedImgBase64 && typeof processedImgBase64 === 'string') {
    try {
      let image;
      if (processedImgBase64.startsWith('data:image/png')) {
        image = await pdfDoc.embedPng(processedImgBase64);
      } else if (processedImgBase64.startsWith('data:image/jpeg') || processedImgBase64.startsWith('data:image/jpg')) {
        image = await pdfDoc.embedJpg(processedImgBase64);
      }
      
      if (image) {
        const imgDims = image.scale(1);
        const maxImgW = pdfW * 0.45;
        const maxImgH = pdfH - 10;
        const scale = Math.min(maxImgW / imgDims.width, maxImgH / imgDims.height);
        const renderW = imgDims.width * scale;
        const renderH = imgDims.height * scale;

        targetPage.drawImage(image, {
          x: pdfX + 5 + (maxImgW - renderW) / 2,
          y: pdfY + (pdfH - renderH) / 2,
          width: renderW,
          height: renderH,
        });
      }
    } catch (e) {
      console.warn('Could not embed signature image:', e);
    }
  }

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Draw signature metadata text on right side (sanitize diacritics for WinAnsi Helvetica)
  const textX = processedImgBase64 ? pdfX + pdfW * 0.48 : pdfX + 8;
  const fontSize = Math.max(7, Math.min(10, pdfH / 10));

  const now = new Date();
  const dateStr = now.toLocaleDateString('vi-VN');

  const safeDisplayName = removeVietnameseTones(user.displayName);
  const safeDepartment = removeVietnameseTones(user.department || '');

  // Header line
  targetPage.drawText('KY BOI:', {
    x: textX,
    y: pdfY + pdfH - fontSize - 6,
    size: fontSize - 1,
    font: fontBold,
    color: rgb(0.09, 0.40, 0.31),
  });

  // Signer Name
  targetPage.drawText(safeDisplayName, {
    x: textX,
    y: pdfY + pdfH - (fontSize * 2) - 8,
    size: fontSize,
    font: fontBold,
    color: rgb(0.12, 0.20, 0.18),
  });

  // Department
  if (safeDepartment) {
    targetPage.drawText(safeDepartment, {
      x: textX,
      y: pdfY + pdfH - (fontSize * 3) - 10,
      size: fontSize - 1.5,
      font: font,
      color: rgb(0.35, 0.43, 0.41),
    });
  }

  // Date
  targetPage.drawText(`Ngay ky: ${dateStr}`, {
    x: textX,
    y: pdfY + pdfH - (fontSize * 4) - 12,
    size: fontSize - 1.5,
    font: font,
    color: rgb(0.35, 0.43, 0.41),
  });

  // Cert Serial
  targetPage.drawText(`Cert SN: ${cert.serial}`, {
    x: textX,
    y: pdfY + 6,
    size: fontSize - 2,
    font: font,
    color: rgb(0.55, 0.62, 0.60),
  });

  // Save signed PDF bytes
  const signedPdfBytes = await pdfDoc.save();
  return signedPdfBytes;
}
