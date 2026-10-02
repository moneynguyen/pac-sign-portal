import { PDFDocument, PDFName } from 'pdf-lib';
import { parseCertificateMetadata } from './certificateMetadata.js';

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


export const parsePfxCertificate = parseCertificateMetadata;
