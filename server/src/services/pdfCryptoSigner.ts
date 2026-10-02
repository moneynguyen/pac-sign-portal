import { PDFDocument, rgb, StandardFonts, PDFName, PDFString, PDFHexString, PDFNumber } from 'pdf-lib';
import forge from 'node-forge';

export interface CryptoSignParams {
  pdfBuffer: Buffer;
  placement: {
    pageIndex: number;
    x: number;
    y: number;
    width: number;
    height: number;
  };
  signerInfo: {
    displayName: string;
    department: string;
    username: string;
  };
  signatureImageBase64?: string | null;
  pfxBuffer?: Buffer | null;
  pfxPassword?: string | null;
}

function removeVietnameseTones(str: string): string {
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

function decodeCertificateAttribute(value: unknown): string {
  const text = String(value ?? '');
  if ([...text].some((character) => character.charCodeAt(0) > 255)) return text;
  const decoded = Buffer.from(text, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? text : decoded;
}

function normalizePersonName(value: string): string {
  return removeVietnameseTones(value.normalize('NFC'))
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

export function certificateMatchesUser(certObj: any, displayName: string): boolean {
  const commonName = certObj.subject.attributes.find((attribute: any) =>
    attribute.shortName === 'CN' || attribute.name === 'commonName');
  return Boolean(commonName && normalizePersonName(decodeCertificateAttribute(commonName.value)) === normalizePersonName(displayName));
}

/**
 * Checks if PDF already contains digital signature fields/dictionaries
 */
export async function checkForExistingDigitalSignatures(pdfBuffer: Buffer): Promise<boolean> {
  const pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
  const form = pdfDoc.getForm();
  const fields = form.getFields();

  for (const field of fields) {
    if (field.constructor.name.includes('Signature') || field.acroField.getInheritableAttribute(PDFName.of('FT')) === PDFName.of('Sig')) {
      return true;
    }
  }

  // Also check raw object keys for /Type /Sig
  const pdfString = pdfBuffer.toString('latin1');
  if (pdfString.includes('/Type /Sig') || pdfString.includes('/SubFilter /adbe.pkcs7.detached')) {
    return true;
  }

  return false;
}

/**
 * Parses PFX file buffer and extracts certificate details + private key
 */
export function parsePfxCertificate(pfxBuffer: Buffer, pfxPassword: string) {
  try {
    const pfxDer = pfxBuffer.toString('binary');
    const pfxAsn1 = forge.asn1.fromDer(pfxDer);
    const pfx = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, pfxPassword);

    const certObjs: any[] = [];
    let keyObj: any = null;

    // Search bags for X.509 cert and Private Key
    for (const safeContents of pfx.safeContents) {
      for (const safeBag of safeContents.safeBags) {
        if (safeBag.type === forge.pki.oids.certBag && safeBag.cert) {
          certObjs.push(safeBag.cert);
        }
        if (safeBag.type === forge.pki.oids.pkcs8ShroudedKeyBag && safeBag.key) {
          keyObj = safeBag.key;
        }
        if (safeBag.type === forge.pki.oids.keyBag && safeBag.key) {
          keyObj = safeBag.key;
        }
      }
    }

    if (certObjs.length === 0) {
      throw new Error('Tệp PFX không chứa chứng thư X.509 hợp lệ.');
    }
    if (!keyObj) {
      throw new Error('Tệp PFX không chứa private key hợp lệ.');
    }

    const certObj = certObjs.find((certificate) => {
      const publicKey = certificate.publicKey as any;
      return publicKey?.n && keyObj?.n && publicKey.n.compareTo(keyObj.n) === 0;
    });
    if (!certObj) {
      throw new Error('Không tìm thấy chứng thư khớp với private key trong tệp PFX.');
    }

    const serialHex = certObj.serialNumber ? certObj.serialNumber.toUpperCase() : `PAC-${Date.now()}`;
    const subjectAttrs = certObj.subject.attributes.map((a: any) => `${a.shortName || a.name}=${decodeCertificateAttribute(a.value)}`).join(', ');
    const issuerAttrs = certObj.issuer.attributes.map((a: any) => `${a.shortName || a.name}=${decodeCertificateAttribute(a.value)}`).join(', ');

    const validFromStr = certObj.validity.notBefore.toISOString().split('T')[0];
    const validToStr = certObj.validity.notAfter.toISOString().split('T')[0];

    const now = new Date();
    const status = now < certObj.validity.notBefore
      ? 'not_yet_valid'
      : now > certObj.validity.notAfter ? 'expired' : 'valid';

    return {
      certObj,
      certificateChain: certObjs,
      keyObj,
      serial: serialHex,
      subject: subjectAttrs,
      issuer: issuerAttrs,
      validFrom: validFromStr,
      validTo: validToStr,
      status,
      hasPrivateKey: !!keyObj,
    };
  } catch (err: any) {
    throw new Error('Không thể giải mã tệp PFX: ' + (err.message || 'Mật khẩu PFX không chính xác.'));
  }
}

/**
 * Creates visual 4:3 signature stamp and generates digitally signed PDF
 */
export async function createCryptographicallySignedPdf(params: CryptoSignParams): Promise<{
  signedPdfBytes: Buffer;
  isRealCryptoSigned: boolean;
  signerCertificateSerial?: string;
}> {
  if (!params.pfxBuffer || !params.pfxPassword) {
    throw new Error('Cần chứng thư PFX kèm private key và mật khẩu để ký số PDF.');
  }
  const hasExistingSig = await checkForExistingDigitalSignatures(params.pdfBuffer);
  if (hasExistingSig) {
    throw new Error('Tài liệu PDF đã chứa chữ ký số. Hệ thống tạm thời chưa hỗ trợ ký nối tiếp trên tệp đã có chữ ký để bảo vệ toàn vẹn.');
  }

  const pdfDoc = await PDFDocument.load(params.pdfBuffer);
  const pages = pdfDoc.getPages();
  if (pages.length === 0 || pages.length > 100) {
    throw new Error('Tài liệu PDF phải có từ 1 đến 100 trang.');
  }
  const { pageIndex, x, y, width, height } = params.placement;
  if (
    !Number.isInteger(pageIndex) ||
    pageIndex < 0 ||
    pageIndex >= pages.length ||
    ![x, y, width, height].every(Number.isFinite) ||
    x < 0 ||
    y < 0 ||
    width <= 0 ||
    height <= 0 ||
    Math.abs(width / height - 4 / 3) > 0.01
  ) {
    throw new Error('Vị trí ký không hợp lệ hoặc không đúng tỷ lệ 4:3.');
  }
  const targetPage = pages[pageIndex];

  const pageRotation = (targetPage.getRotation().angle || 0) % 360;
  const cropBox = targetPage.getCropBox() || targetPage.getMediaBox() || { x: 0, y: 0, width: targetPage.getWidth(), height: targetPage.getHeight() };

  const cropX = cropBox.x || 0;
  const cropY = cropBox.y || 0;
  const cropW = cropBox.width;
  const cropH = cropBox.height;
  const displayWidth = pageRotation === 90 || pageRotation === 270 ? cropH : cropW;
  const displayHeight = pageRotation === 90 || pageRotation === 270 ? cropW : cropH;
  if (x + width > displayWidth || y + height > displayHeight) {
    throw new Error('Vùng ký nằm ngoài phạm vi trang PDF.');
  }

  let pdfX = params.placement.x;
  let pdfY = params.placement.y;
  let pdfW = params.placement.width;
  let pdfH = params.placement.height;

  if (pageRotation === 0) {
    pdfX = cropX + params.placement.x;
    pdfY = cropY + cropH - params.placement.y - params.placement.height;
  } else if (pageRotation === 90) {
    pdfX = cropX + params.placement.y;
    pdfY = cropY + params.placement.x;
    pdfW = params.placement.height;
    pdfH = params.placement.width;
  } else if (pageRotation === 180) {
    pdfX = cropX + cropW - params.placement.x - params.placement.width;
    pdfY = cropY + params.placement.y;
  } else if (pageRotation === 270) {
    pdfX = cropX + cropW - params.placement.y - params.placement.height;
    pdfY = cropY + cropH - params.placement.x - params.placement.width;
    pdfW = params.placement.height;
    pdfH = params.placement.width;
  }

  // Draw 4:3 background container rectangle
  targetPage.drawRectangle({
    x: pdfX,
    y: pdfY,
    width: pdfW,
    height: pdfH,
    color: rgb(0.97, 0.98, 0.97),
    borderColor: rgb(0.09, 0.40, 0.31),
    borderWidth: 1.5,
  });

  // Embed Cropped Signature Image if provided
  if (params.signatureImageBase64 && params.signatureImageBase64.startsWith('data:image/png')) {
    try {
      const imgBytes = Buffer.from(params.signatureImageBase64.replace(/^data:image\/png;base64,/, ''), 'base64');
      const image = await pdfDoc.embedPng(imgBytes);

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
    } catch (e) {
      console.warn('[PDF Signer] Could not embed signature image:', e);
    }
  }

  // Embed Helvetica Fonts
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const textX = pdfX + pdfW * 0.48;
  const fontSize = Math.max(7, Math.min(10, pdfH / 10));
  const dateStr = new Date().toLocaleDateString('vi-VN');

  const safeDisplayName = removeVietnameseTones(params.signerInfo.displayName);
  const safeDepartment = removeVietnameseTones(params.signerInfo.department || '');

  // Draw text metadata inside visual stamp
  targetPage.drawText('KY BOI:', {
    x: textX,
    y: pdfY + pdfH - fontSize - 6,
    size: fontSize - 1,
    font: fontBold,
    color: rgb(0.09, 0.40, 0.31),
  });

  targetPage.drawText(safeDisplayName, {
    x: textX,
    y: pdfY + pdfH - fontSize * 2 - 8,
    size: fontSize,
    font: fontBold,
    color: rgb(0.12, 0.20, 0.18),
  });

  if (safeDepartment) {
    targetPage.drawText(safeDepartment, {
      x: textX,
      y: pdfY + pdfH - fontSize * 3 - 10,
      size: fontSize - 1.5,
      font,
      color: rgb(0.35, 0.43, 0.41),
    });
  }

  targetPage.drawText(`Ngay ky: ${dateStr}`, {
    x: textX,
    y: pdfY + pdfH - fontSize * 4 - 12,
    size: fontSize - 1.5,
    font,
    color: rgb(0.35, 0.43, 0.41),
  });

  const pfxCertDetails = parsePfxCertificate(params.pfxBuffer, params.pfxPassword);
  if (pfxCertDetails.status !== 'valid' && pfxCertDetails.status !== 'expiring') {
    throw new Error(`Chứng thư PFX không có hiệu lực tại thời điểm ký (${pfxCertDetails.status}).`);
  }
  const serialStr = pfxCertDetails.serial;

  const displaySerial = serialStr.length > 20
    ? `${serialStr.slice(0, 8)}...${serialStr.slice(-8)}`
    : serialStr;
  targetPage.drawText(`Cert SN: ${displaySerial}`, {
    x: textX,
    y: pdfY + 6,
    size: fontSize - 2,
    font,
    color: rgb(0.55, 0.62, 0.60),
  });

  let isRealCryptoSigned = false;
  let finalPdfBuffer: Buffer;

  // Construct PDF Signature Dictionary (/Type /Sig) and AcroForm Widget Annotation if PFX is provided
  if (pfxCertDetails && pfxCertDetails.certObj && pfxCertDetails.keyObj) {
      const now = new Date();
      const pad = (n: number) => n.toString().padStart(2, '0');
      const dateString = `D:${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}+07'00'`;

      const byteRangePlaceholder = [0, 1000000000, 1000000000, 1000000000];
      const hexZerosPlaceholder = '0'.repeat(32768);

      const sigDict = pdfDoc.context.obj({
        Type: 'Sig',
        Filter: 'Adobe.PPKLite',
        SubFilter: 'adbe.pkcs7.detached',
        ByteRange: byteRangePlaceholder,
        Contents: PDFHexString.of(hexZerosPlaceholder),
        Reason: PDFString.of('Ky so noi bo PAC Sign Portal'),
        M: PDFString.of(dateString),
        Name: PDFString.of(safeDisplayName),
      });

      const sigDictRef = pdfDoc.context.register(sigDict);

      const sigWidget = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        Rect: [pdfX, pdfY, pdfX + pdfW, pdfY + pdfH],
        V: sigDictRef,
        T: PDFString.of(`Signature_${Date.now()}`),
        F: 4,
        P: targetPage.ref,
      });
      const sigWidgetRef = pdfDoc.context.register(sigWidget);

      targetPage.node.addAnnot(sigWidgetRef);

      let acroForm = pdfDoc.catalog.get(PDFName.of('AcroForm')) as any;
      if (!acroForm) {
        acroForm = pdfDoc.context.obj({
          Fields: [sigWidgetRef],
          SigFlags: 3,
        });
        pdfDoc.catalog.set(PDFName.of('AcroForm'), pdfDoc.context.register(acroForm));
      } else {
        acroForm.set(PDFName.of('SigFlags'), PDFNumber.of(3));
        const fields = acroForm.get(PDFName.of('Fields'));
        if (fields && typeof fields.push === 'function') {
          fields.push(sigWidgetRef);
        } else {
          acroForm.set(PDFName.of('Fields'), pdfDoc.context.obj([sigWidgetRef]));
        }
      }

      const pdfWithSigBytes = await pdfDoc.save({ useObjectStreams: false });
      let pdfBuf = Buffer.from(pdfWithSigBytes);

      const contentsToken = `<${hexZerosPlaceholder}>`;
      const contentsPos = pdfBuf.indexOf(Buffer.from(contentsToken));

      if (contentsPos !== -1) {
        const byteRangeStart = contentsPos;
        const byteRangeEnd = contentsPos + contentsToken.length;
        const byteRangeLength2 = pdfBuf.length - byteRangeEnd;

        const pdfText = pdfBuf.toString('latin1');
        const byteRangeMatch = /\/ByteRange\s*\[\s*0\s+1000000000\s+1000000000\s+1000000000\s*\]/.exec(pdfText);
        if (!byteRangeMatch || byteRangeMatch.index === undefined) {
          throw new Error('Không tìm thấy placeholder /ByteRange trong PDF.');
        }
        const byteRangeVal = `/ByteRange [ 0 ${byteRangeStart} ${byteRangeEnd} ${byteRangeLength2} ]`;
        if (byteRangeVal.length > byteRangeMatch[0].length) {
          throw new Error('Giá trị /ByteRange vượt quá vùng placeholder đã cấp phát.');
        }
        pdfBuf.write(byteRangeVal.padEnd(byteRangeMatch[0].length, ' '), byteRangeMatch.index, 'ascii');

        const part1 = pdfBuf.subarray(0, byteRangeStart);
        const part2 = pdfBuf.subarray(byteRangeEnd);
        const signedContent = Buffer.concat([part1, part2]);

        const p7 = forge.pkcs7.createSignedData();
        p7.content = forge.util.createBuffer(signedContent.toString('binary'));
        for (const certificate of pfxCertDetails.certificateChain) {
          p7.addCertificate(certificate);
        }
        p7.addSigner({
          key: pfxCertDetails.keyObj,
          certificate: pfxCertDetails.certObj,
          digestAlgorithm: forge.pki.oids.sha256,
          authenticatedAttributes: [
            { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
            { type: forge.pki.oids.messageDigest },
            { type: forge.pki.oids.signingTime, value: new Date().toISOString() },
          ],
        });
        p7.sign({ detached: true });

        const derP7 = forge.asn1.toDer(p7.toAsn1()).getBytes();
        const p7Hex = Buffer.from(derP7, 'binary').toString('hex').toUpperCase();

        if (p7Hex.length > hexZerosPlaceholder.length) {
          throw new Error('Chuỗi chứng thư và chữ ký CMS vượt quá vùng /Contents đã cấp phát.');
        }
        const paddedHex = p7Hex.padEnd(hexZerosPlaceholder.length, '0');
        const hexStartPos = contentsPos + 1;
        pdfBuf.write(paddedHex, hexStartPos, 'ascii');

        finalPdfBuffer = pdfBuf;
        isRealCryptoSigned = true;
      } else {
        throw new Error('Không tìm thấy vùng /Contents của chữ ký số trong PDF.');
      }
  } else {
    throw new Error('Chứng thư PFX thiếu chứng thư hoặc private key hợp lệ.');
  }

  return {
    signedPdfBytes: finalPdfBuffer,
    isRealCryptoSigned,
    signerCertificateSerial: isRealCryptoSigned ? pfxCertDetails?.serial : undefined,
  };
}

