import fs from 'fs';
import path from 'path';
import { createCryptographicallySignedPdf } from './src/services/pdfCryptoSigner.js';

async function generate() {
  const pdfPath = path.join(process.cwd(), '../sample/Weekly report week 27, 2026 - All Sales [2].pdf');
  const pfxPath = path.join(process.cwd(), '../sample/tiennguyen_cert.pfx');
  const outputPath = path.join(process.cwd(), '../sample/Signed_Sample_Weekly_Report_PKCS7.pdf');

  const pdfBuf = fs.readFileSync(pdfPath);
  const pfxBuf = fs.readFileSync(pfxPath);

  const result = await createCryptographicallySignedPdf({
    pdfBuffer: pdfBuf,
    placement: {
      pageIndex: 0,
      x: 100,
      y: 100,
      width: 160,
      height: 120,
    },
    signerInfo: {
      displayName: 'Nguyễn Minh Anh',
      department: 'Phòng Kế Toán',
      username: 'nmanh',
    },
    pfxBuffer: pfxBuf,
    pfxPassword: '123456',
  });

  fs.writeFileSync(outputPath, result.signedPdfBytes);
  console.log(`[GENERATED] File signed successfully with PKCS#7 certificate: ${outputPath}`);
  console.log(`[SIZE] Output size: ${result.signedPdfBytes.length} bytes`);
}

generate().catch(console.error);
