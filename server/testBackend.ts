import fs from 'fs';
import path from 'path';
import forge from 'node-forge';
import { PDFDocument, degrees } from 'pdf-lib';
import { parsePfxCertificate, createCryptographicallySignedPdf } from './src/services/pdfCryptoSigner.js';

async function runBackendVerification() {
  console.log('=== RUNNING BACKEND INTEGRATION & CRYPTO VERIFICATION ===');

  // 1. Verify Sample PDF and PFX loading
  const samplePdfPath = path.join(process.cwd(), '../sample/Weekly report week 27, 2026 - All Sales [2].pdf');
  const samplePfxPath = path.join(process.cwd(), '../sample/tiennguyen_cert.pfx');

  if (!fs.existsSync(samplePdfPath)) {
    console.error('FAILED: Sample PDF not found at', samplePdfPath);
    process.exit(1);
  }
  if (!fs.existsSync(samplePfxPath)) {
    console.error('FAILED: Sample PFX not found at', samplePfxPath);
    process.exit(1);
  }

  const pdfBuf = fs.readFileSync(samplePdfPath);
  const pfxBuf = fs.readFileSync(samplePfxPath);

  console.log('✓ PASS: Sample PDF and PFX files loaded successfully.');

  // 2. Verify PFX Certificate Parsing & Expiration check
  const parsedCert = parsePfxCertificate(pfxBuf, '123456');
  if (!parsedCert.certObj.publicKey.n || parsedCert.certObj.publicKey.n.compareTo(parsedCert.keyObj.n) !== 0) {
    throw new Error('Selected signing certificate does not match the PFX private key.');
  }
  if (!parsedCert.subject.includes('Nguyễn Văn Tiền')) {
    throw new Error(`Certificate subject must preserve Vietnamese text; received ${parsedCert.subject}.`);
  }
  console.log(`✓ PASS: PFX Certificate parsed. Serial: ${parsedCert.serial}, Status: ${parsedCert.status}, HasKey: ${parsedCert.hasPrivateKey}`);

  const mismatchedKeyPair = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 });
  const mismatchedPfxAsn1 = forge.pkcs12.toPkcs12Asn1(
    mismatchedKeyPair.privateKey,
    parsedCert.certObj,
    'mismatch-password',
    { algorithm: '3des' },
  );
  const mismatchedPfx = Buffer.from(forge.asn1.toDer(mismatchedPfxAsn1).getBytes(), 'binary');
  let rejectedMismatchedPfx = false;
  try {
    parsePfxCertificate(mismatchedPfx, 'mismatch-password');
  } catch (error) {
    rejectedMismatchedPfx = error instanceof Error && error.message.includes('khớp với private key');
  }
  if (!rejectedMismatchedPfx) {
    throw new Error('PFX containing a certificate that does not match its private key must be rejected.');
  }
  console.log('✓ PASS: Mismatched PFX certificate/private key is rejected.');

  const validityKeyPair = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 });
  const createDatedPfx = (notBefore: Date, notAfter: Date) => {
    const certificate = forge.pki.createCertificate();
    certificate.publicKey = validityKeyPair.publicKey;
    certificate.serialNumber = '01';
    certificate.validity.notBefore = notBefore;
    certificate.validity.notAfter = notAfter;
    certificate.setSubject([{ name: 'commonName', value: 'Validity test signer' }]);
    certificate.setIssuer([{ name: 'commonName', value: 'Validity test signer' }]);
    certificate.sign(validityKeyPair.privateKey, forge.md.sha256.create());
    const pfx = forge.pkcs12.toPkcs12Asn1(validityKeyPair.privateKey, certificate, 'test-password');
    return Buffer.from(forge.asn1.toDer(pfx).getBytes(), 'binary');
  };
  const now = Date.now();
  const futurePfx = createDatedPfx(new Date(now + 24 * 60 * 60 * 1000), new Date(now + 365 * 24 * 60 * 60 * 1000));
  const expiredPfx = createDatedPfx(new Date(now - 365 * 24 * 60 * 60 * 1000), new Date(now - 24 * 60 * 60 * 1000));
  if (parsePfxCertificate(futurePfx, 'test-password').status !== 'not_yet_valid') {
    throw new Error('A certificate whose notBefore date is in the future must not be marked valid.');
  }
  for (const [label, invalidPfx] of [['future', futurePfx], ['expired', expiredPfx]] as const) {
    let rejected = false;
    try {
      await createCryptographicallySignedPdf({
        pdfBuffer: pdfBuf,
        placement: { pageIndex: 0, x: 100, y: 100, width: 144, height: 108 },
        signerInfo: { displayName: 'Validity test signer', department: '', username: 'validity-test' },
        pfxBuffer: invalidPfx,
        pfxPassword: 'test-password',
      });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error(`Signing must reject a ${label} certificate at signing time.`);
  }
  console.log('✓ PASS: Future and expired certificates cannot sign.');

  let rejectedInvalidPlacement = false;
  try {
    await createCryptographicallySignedPdf({
      pdfBuffer: pdfBuf,
      placement: { pageIndex: 0, x: -1, y: 100, width: 145, height: 108 },
      signerInfo: { displayName: 'Invalid', department: '', username: 'invalid' },
      pfxBuffer: pfxBuf,
      pfxPassword: '123456',
    });
  } catch {
    rejectedInvalidPlacement = true;
  }
  if (!rejectedInvalidPlacement) throw new Error('Signer must reject invalid or non-4:3 placement.');

  // 3. Verify Real Cryptographic PDF Signing Execution
  const signResult = await createCryptographicallySignedPdf({
    pdfBuffer: pdfBuf,
    placement: {
      pageIndex: 0,
      x: 100,
      y: 100,
      width: 144,
      height: 108,
    },
    signerInfo: {
      displayName: 'Nguyễn Minh Anh',
      department: 'Phòng Kế Toán',
      username: 'nmanh',
    },
    pfxBuffer: pfxBuf,
    pfxPassword: '123456',
  });

  console.log(`✓ PASS: Real Cryptographic PDF Signing executed. Signed PDF size: ${signResult.signedPdfBytes.length} bytes. Crypto Signed: ${signResult.isRealCryptoSigned}`);

  if (!signResult.isRealCryptoSigned) {
    throw new Error('Signer did not report a cryptographic signature.');
  }
  if (signResult.signerCertificateSerial !== parsedCert.serial) {
    throw new Error(`Signer must report the leaf certificate serial; received ${signResult.signerCertificateSerial || 'none'}.`);
  }

  const signedPdfText = signResult.signedPdfBytes.toString('latin1');
  const byteRangeMatch = signedPdfText.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/);
  if (!byteRangeMatch) throw new Error('Signed PDF does not contain a valid /ByteRange array.');
  const byteRange = byteRangeMatch.slice(1).map(Number);
  if (byteRange[0] !== 0 || byteRange.includes(1000000000) || byteRange[2] + byteRange[3] !== signResult.signedPdfBytes.length) {
    throw new Error(`Signed PDF contains an unresolved or inconsistent /ByteRange: ${byteRange.join(' ')}`);
  }

  const contentsMatch = signedPdfText.match(/\/Contents\s*<([0-9A-Fa-f]+)>/);
  if (!contentsMatch) throw new Error('Signed PDF does not contain a CMS signature value.');
  const cmsHex = contentsMatch[1].replace(/(?:00)+$/, '');
  const cms = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.hexToBytes(cmsHex)));
  const embeddedSerials = (cms.certificates || []).map((certificate) => certificate.serialNumber.toUpperCase());
  if (!embeddedSerials.includes(parsedCert.serial) || embeddedSerials.length < 2) {
    throw new Error(`CMS must embed the signer certificate and its chain; found serials: ${embeddedSerials.join(', ')}`);
  }

  const signedContent = Buffer.concat([
    signResult.signedPdfBytes.subarray(byteRange[0], byteRange[0] + byteRange[1]),
    signResult.signedPdfBytes.subarray(byteRange[2], byteRange[2] + byteRange[3]),
  ]);
  const contentDigest = forge.md.sha256.create();
  contentDigest.update(signedContent.toString('binary'));
  const expectedDigest = contentDigest.digest().getBytes();
  const captured = cms.rawCapture as any;
  const messageDigestAttribute = captured.authenticatedAttributes.find((attribute: any) =>
    forge.asn1.derToOid(attribute.value[0].value) === forge.pki.oids.messageDigest
  );
  if (!messageDigestAttribute || messageDigestAttribute.value[1].value[0].value !== expectedDigest) {
    throw new Error('CMS messageDigest does not match the PDF /ByteRange content.');
  }

  const authenticatedAttributeSet = forge.asn1.create(
    forge.asn1.Class.UNIVERSAL,
    forge.asn1.Type.SET,
    true,
    captured.authenticatedAttributes,
  );
  const authenticatedDigest = forge.md.sha256.create();
  authenticatedDigest.update(forge.asn1.toDer(authenticatedAttributeSet).getBytes());
  const signerCertificate = (cms.certificates || []).find((certificate) => certificate.serialNumber.toUpperCase() === parsedCert.serial);
  if (!signerCertificate?.publicKey.verify(authenticatedDigest.digest().getBytes(), captured.signature, 'RSASSA-PKCS1-V1_5')) {
    throw new Error('CMS RSA signature cannot be verified with the embedded signer certificate.');
  }

  const rotatedRectangles: Array<[number, number, number, number, number]> = [
    [0, 40, 172, 184, 280],
    [90, 50, 50, 158, 194],
    [180, 236, 60, 380, 168],
    [270, 262, 146, 370, 290],
  ];
  for (const [rotation, left, bottom, right, top] of rotatedRectangles) {
    const source = await PDFDocument.create();
    const page = source.addPage([500, 400]);
    page.setCropBox(10, 20, 400, 300);
    page.setRotation(degrees(rotation));
    const rotatedSigned = await createCryptographicallySignedPdf({
      pdfBuffer: Buffer.from(await source.save()),
      placement: { pageIndex: 0, x: 30, y: 40, width: 144, height: 108 },
      signerInfo: { displayName: 'Nguyễn Văn Tiền', department: '', username: 'rotation-test' },
      pfxBuffer: pfxBuf,
      pfxPassword: '123456',
    });
    const rectangle = rotatedSigned.signedPdfBytes.toString('latin1').match(
      /\/Rect\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/,
    )?.slice(1).map(Number);
    if (JSON.stringify(rectangle) !== JSON.stringify([left, bottom, right, top])) {
      throw new Error(`Rotation ${rotation} signature rectangle is ${JSON.stringify(rectangle)}, expected ${[left, bottom, right, top].join(',')}.`);
    }
  }
  console.log('✓ PASS: CropBox and rotations 0/90/180/270 map placement to the correct PDF signature rectangle.');

  console.log('=== ALL BACKEND INTEGRATION VERIFICATION TESTS PASSED ===');
}

runBackendVerification().catch((e) => {
  console.error('VERIFICATION ERROR:', e);
  process.exit(1);
});
