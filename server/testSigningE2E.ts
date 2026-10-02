import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import forge from 'node-forge';
import Database from 'better-sqlite3';
import { PDFDocument } from 'pdf-lib';

const port = 5188;
const baseUrl = `http://127.0.0.1:${port}/api`;
const testDbPath = path.join(process.cwd(), 'data', 'test-signing-e2e.sqlite');
const testPfxPassword = 'synthetic-e2e-password';
const vietnameseFileName = 'Bản khai đăng ký tên định danh PAC.pdf';
const testCertificateSerial = '340000003CB79657B4C881DE5800000000003C';
const testSignatureImage = 'iVBORw0KGgoAAAANSUhEUgAAAHgAAABaCAYAAABzAJLvAAABxklEQVR4nO3a0W3DIBQFULvqCIzTSTpgJ+k42aFVpFa10jgBDObZOuerHzUQLs9gJ9MEAAAAAAAAAAAAAAAAAHtL729f9/5mH3PPxtcCvXx8du2XPy9TJ6r1xAE/C1f4Bw5YeCcN+BrsvXCv++29PTfiQkg/Y4o4tlrzXoep6AeuFHx8wyo4t2ojT1R6ULFHr+a5R7itr+klFYYXeZE2r+BIQdVIFZW5ds4Y7dGY5hHhjl4c6cGE/I7jWZCjF/Pt+NbGUzzIFuGMPNCkwr6jBZ2zOJc2B1P7Afeu4lQ4MSXX57ZRK3dbqA64V8XtFXLaGG5OOzXtbe0rp7/qldvig+wRcGoUbm6bW9rNabu0j+GPND37SJ33+lZBtw51aY54++x1dxixBaz12TPUpeyT496HiB63z8vAg1Du49ft/2+VVcG9HwVaVduocJe2vAjpMcane/DIiWlxwr0Efw3ae3yhXi3Whhwt3Eh3lNfpwCJMYMm+O2JMwyehtoqjh3v6H921dBumcA8ccM33yb/Xqdz/wt7KSh43BHugCi4l3IMGnBOccE/6mCTYE1TwWpDCPamIP3YDAAAAAAAAAAAAAAAAAJjC+QaLsko08onU2wAAAABJRU5ErkJggg==';

function createSyntheticPfx(): Buffer {
  const keyPair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = keyPair.publicKey;
  certificate.serialNumber = testCertificateSerial;
  certificate.validity.notBefore = new Date(Date.now() - 60_000);
  certificate.validity.notAfter = new Date(Date.now() + 24 * 60 * 60 * 1000);
  certificate.setSubject([{ name: 'commonName', value: 'Nguyen Van Tien' }]);
  certificate.setIssuer(certificate.subject.attributes);
  certificate.setExtensions([{ name: 'basicConstraints', cA: false }, { name: 'keyUsage', digitalSignature: true }]);
  certificate.sign(keyPair.privateKey, forge.md.sha256.create());
  const asn1 = forge.pkcs12.toPkcs12Asn1(keyPair.privateKey, certificate, testPfxPassword);
  return Buffer.from(forge.asn1.toDer(asn1).getBytes(), 'binary');
}

async function createSyntheticPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  return Buffer.from(await document.save());
}
for (const suffix of ['', '-wal', '-shm']) {
  const candidate = `${testDbPath}${suffix}`;
  if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
}

const server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(port),
    DB_PATH: testDbPath,
    PFX_MASTER_KEY: Buffer.alloc(32, 9).toString('base64'),
    DOWNLOAD_TTL_MS: '10000',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`E2E server exited before health check. Output: ${serverOutput}`);
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`E2E server did not start in time. Output: ${serverOutput}`);
}

async function login(username: string, password: string): Promise<string> {
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await response.json() as { token?: string; error?: string };
  const setCookie = response.headers.get('set-cookie');
  if (!response.ok || !setCookie?.includes('pac_auth_token=')) throw new Error(`Login failed for ${username}: ${body.error || response.status}`);
  if (body.token) throw new Error('Login response must not expose the JWT to JavaScript.');
  return setCookie.split(';', 1)[0];
}

function session(cookie: string): Record<string, string> {
  return { Cookie: cookie };
}

function validateSignedPdf(pdf: Buffer) {
  const text = pdf.toString('latin1');
  const rangeMatch = text.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/);
  const contentsMatch = text.match(/\/Contents\s*<([0-9A-Fa-f]+)>/);
  if (!rangeMatch || !contentsMatch) throw new Error('Downloaded PDF is missing ByteRange or CMS Contents.');
  const range = rangeMatch.slice(1).map(Number);
  if (range.includes(1000000000) || range[2] + range[3] > pdf.length) {
    throw new Error(`Downloaded PDF has invalid ByteRange: ${range.join(' ')}`);
  }

  const cmsHex = contentsMatch[1].replace(/(?:00)+$/, '');
  const cms = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.hexToBytes(cmsHex)));
  const leafSerial = testCertificateSerial;
  const leaf = (cms.certificates || []).find((certificate) => certificate.serialNumber.toUpperCase() === leafSerial);
  if (!leaf || (cms.certificates || []).length < 1) throw new Error('Downloaded PDF does not embed its signing certificate.');

  const signedContent = Buffer.concat([
    pdf.subarray(range[0], range[0] + range[1]),
    pdf.subarray(range[2], range[2] + range[3]),
  ]);
  const digest = forge.md.sha256.create();
  digest.update(signedContent.toString('binary'));
  const captured = cms.rawCapture as any;
  const digestAttribute = captured.authenticatedAttributes.find((attribute: any) =>
    forge.asn1.derToOid(attribute.value[0].value) === forge.pki.oids.messageDigest
  );
  if (!digestAttribute || digestAttribute.value[1].value[0].value !== digest.digest().getBytes()) {
    throw new Error('Downloaded PDF content digest does not match CMS.');
  }

  const attributes = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, captured.authenticatedAttributes);
  const attributesDigest = forge.md.sha256.create();
  attributesDigest.update(forge.asn1.toDer(attributes).getBytes());
  if (!leaf.publicKey.verify(attributesDigest.digest().getBytes(), captured.signature, 'RSASSA-PKCS1-V1_5')) {
    throw new Error('Downloaded PDF CMS signature is not valid for the embedded leaf certificate.');
  }
}

try {
  await waitForServer();
  const adminToken = await login('admin', 'Admin123!');
  const createSigner = await fetch(`${baseUrl}/admin/users`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({ username: 'tiennguyen', displayName: 'Nguyễn Văn Tiền', roles: ['Signer'], initialPassword: 'TemporarySigner!2026' }),
  });
  const signerUser = await createSigner.json() as { id?: string };
  if (createSigner.status !== 201 || !signerUser.id) throw new Error('Matching signer fixture creation failed.');
  const signerId = signerUser.id;

  const avatarResponse = await fetch(`${baseUrl}/admin/users/${signerId}/avatar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({
      avatarBase64: `data:image/png;base64,${testSignatureImage}`,
    }),
  });
  if (!avatarResponse.ok) throw new Error(`Avatar setup failed: ${await avatarResponse.text()}`);

  const pfxForm = new FormData();
  const sourcePfxBytes = createSyntheticPfx();
  pfxForm.append('pfxFile', new Blob([sourcePfxBytes]), 'synthetic-test.pfx');
  pfxForm.append('password', testPfxPassword);
  const importResponse = await fetch(`${baseUrl}/admin/users/${signerId}/certificate`, {
    method: 'POST',
    headers: session(adminToken),
    body: pfxForm,
  });
  if (!importResponse.ok) throw new Error(`PFX import failed: ${await importResponse.text()}`);

  const enableResponse = await fetch(`${baseUrl}/admin/users/${signerId}/enable-signing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({ desiredState: true }),
  });
  if (!enableResponse.ok) throw new Error(`Enable signing failed: ${await enableResponse.text()}`);

  const signerToken = await login('tiennguyen', 'TemporarySigner!2026');
  const mailAccessDenied = await fetch(`${baseUrl}/admin/mail/settings`, { headers: session(signerToken) });
  if (mailAccessDenied.status !== 403) throw new Error(`Non-admin SMTP settings access must return 403; received ${mailAccessDenied.status}.`);
  const saveMailSettings = await fetch(`${baseUrl}/admin/mail/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({
      host: 'smtp.example.test', port: 587, tlsMode: 'starttls', username: 'mail@example.test',
      password: 'E2E-SMTP-SECRET-SENTINEL', fromName: 'PAC Sign Portal', fromEmail: 'mail@example.test',
    }),
  });
  if (!saveMailSettings.ok) throw new Error(`Admin SMTP settings save failed: ${await saveMailSettings.text()}`);
  const publicMailSettings = await (await fetch(`${baseUrl}/admin/mail/settings`, { headers: session(adminToken) })).json() as Record<string, unknown>;
  if (publicMailSettings.credentialConfigured !== true || JSON.stringify(publicMailSettings).includes('E2E-SMTP-SECRET-SENTINEL')) {
    throw new Error('SMTP settings response exposed a secret or omitted configured status.');
  }
  const saveNotificationPolicy = await fetch(`${baseUrl}/admin/notifications`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({
      recipients: ['security@example.test'],
      events: { signSuccess: false, loginFailure: true, emailFailure: false, ldapFailure: false, mfaAdminReset: false },
      loginFailureThreshold: 5, loginWindowMinutes: 15, cooldownMinutes: 30, autoAttachSignedPdf: false, deliveryAllowedDomains: ['example.test'],
    }),
  });
  if (!saveNotificationPolicy.ok) throw new Error(`Admin notification policy save failed: ${await saveNotificationPolicy.text()}`);
  const publicNotifications = await (await fetch(`${baseUrl}/admin/notifications`, { headers: session(adminToken) })).json() as {
    policy: { autoAttachSignedPdf: boolean }; templates: Array<{ templateId: string }>;
  };
  if (publicNotifications.policy.autoAttachSignedPdf || !publicNotifications.templates.some((template) => template.templateId === 'signedDocumentDelivery')) {
    throw new Error('Notification settings did not preserve secure defaults or seed delivery template.');
  }
  const invalidTemplate = await fetch(`${baseUrl}/admin/email-templates/signSuccess`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({ subject: '{{unknown}}', text: '', html: '' }),
  });
  if (invalidTemplate.status !== 400) throw new Error(`Unknown email template variables must return 400; received ${invalidTemplate.status}.`);
  const invalidMailTest = await fetch(`${baseUrl}/admin/mail/test`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({ recipient: 'not-an-email' }),
  });
  if (invalidMailTest.status !== 400) throw new Error(`Invalid mail recipient must return 400; received ${invalidMailTest.status}.`);

  const changePasswordResponse = await fetch(`${baseUrl}/auth/change-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...session(signerToken) },
    body: JSON.stringify({ oldPassword: 'TemporarySigner!2026', newPassword: 'SignerPassword!2026' }),
  });
  if (!changePasswordResponse.ok) throw new Error(`Signer password change failed: ${await changePasswordResponse.text()}`);
  const otherUserToken = await login('ttlinh', 'Password123!');
  const inputPdf = await createSyntheticPdf();

  const fakeTokenResponse = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: 'pac_auth_token=not-a-valid-jwt' } });
  if (fakeTokenResponse.status !== 401) throw new Error(`Forged JWT cookie must return 401; received ${fakeTokenResponse.status}.`);

  const malformedPlacementForm = new FormData();
  malformedPlacementForm.append('pdfFile', new Blob([inputPdf], { type: 'application/pdf' }), 'weekly-report.pdf');
  malformedPlacementForm.append('placement', '{not-json');
  const malformedPlacementResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST', headers: session(signerToken), body: malformedPlacementForm,
  });
  if (malformedPlacementResponse.status !== 400) {
    throw new Error(`Malformed placement must return 400; received ${malformedPlacementResponse.status}.`);
  }

  const wrongMimeForm = new FormData();
  wrongMimeForm.append('pdfFile', new Blob([inputPdf], { type: 'application/octet-stream' }), 'weekly-report.pdf');
  wrongMimeForm.append('placement', JSON.stringify({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108 }));
  const wrongMimeResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST', headers: session(signerToken), body: wrongMimeForm,
  });
  if (wrongMimeResponse.status !== 400) throw new Error(`Non-PDF MIME type must return 400; received ${wrongMimeResponse.status}.`);

  const fakePdfForm = new FormData();
  fakePdfForm.append('pdfFile', new Blob([Buffer.from('not a pdf')], { type: 'application/pdf' }), 'fake.pdf');
  fakePdfForm.append('placement', JSON.stringify({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108 }));
  const fakePdfResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST', headers: session(signerToken), body: fakePdfForm,
  });
  if (fakePdfResponse.status !== 400) throw new Error(`Fake PDF magic bytes must return 400; received ${fakePdfResponse.status}.`);

  const pdfForm = new FormData();
  pdfForm.append('pdfFile', new Blob([inputPdf], { type: 'application/pdf' }), vietnameseFileName);
  pdfForm.append('placement', JSON.stringify({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108 }));
  pdfForm.append('template', 'O2');
  const signResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST',
    headers: session(signerToken),
    body: pdfForm,
  });
  const signResult = await signResponse.json() as { downloadToken?: string; fileName?: string; isRealCryptoSigned?: boolean; error?: string };
  if (!signResponse.ok || !signResult.downloadToken || signResult.isRealCryptoSigned !== true) {
    throw new Error(`Signing failed: ${JSON.stringify(signResult)}`);
  }
  if (signResult.fileName !== vietnameseFileName) throw new Error(`Vietnamese upload filename was corrupted: ${signResult.fileName}`);

  const downloadPath = `/signer/download/${signResult.downloadToken}`;
  if ((await fetch(`${baseUrl}${downloadPath}`)).status !== 401) throw new Error('Download without JWT must return 401.');
  if ((await fetch(`${baseUrl}${downloadPath}`, { headers: session(otherUserToken) })).status !== 403) {
    throw new Error('Download by another user must return 403.');
  }
  const deniedDelivery = await fetch(`${baseUrl}/signer/deliver/${signResult.downloadToken}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...session(signerToken) },
    body: JSON.stringify({ recipients: ['outside@not-allowed.test'] }),
  });
  if (deniedDelivery.status !== 400) throw new Error(`Disallowed recipient domain must return 400; received ${deniedDelivery.status}.`);
  const ownerDownload = await fetch(`${baseUrl}${downloadPath}`, { headers: session(signerToken) });
  if (!ownerDownload.ok) throw new Error(`Owner download failed with HTTP ${ownerDownload.status}.`);
  const firstSignedPdf = Buffer.from(await ownerDownload.arrayBuffer());
  validateSignedPdf(firstSignedPdf);

  const secondPdfForm = new FormData();
  secondPdfForm.append('pdfFile', new Blob([firstSignedPdf], { type: 'application/pdf' }), 'weekly-report.pdf');
  secondPdfForm.append('placement', JSON.stringify({ pageIndex: 0, x: 280, y: 100, width: 144, height: 108 }));
  secondPdfForm.append('template', 'O3');
  const secondSignResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST', headers: session(signerToken), body: secondPdfForm,
  });
  const secondSignResult = await secondSignResponse.json() as { downloadToken?: string; error?: string };
  if (!secondSignResponse.ok || !secondSignResult.downloadToken) {
    throw new Error(`Appending a second API signature failed: ${JSON.stringify(secondSignResult)}`);
  }
  const secondSignedResponse = await fetch(`${baseUrl}/signer/download/${secondSignResult.downloadToken}`, {
    headers: session(signerToken),
  });
  if (!secondSignedResponse.ok) throw new Error(`Second signed PDF download failed with HTTP ${secondSignedResponse.status}.`);
  const secondSignedPdf = Buffer.from(await secondSignedResponse.arrayBuffer());
  validateSignedPdf(secondSignedPdf);

  const logsResponse = await fetch(`${baseUrl}/signer/signing-logs`, { headers: session(signerToken) });
  const logs = await logsResponse.json() as Array<{ fileName: string; serialNumber: string }>;
  if (logs.length !== 2 || !logs.some((log) => log.fileName === vietnameseFileName) || !logs.some((log) => log.fileName === 'weekly-report.pdf') || logs.some((log) => log.serialNumber !== testCertificateSerial)) {
    throw new Error(`Signing log does not contain the actual leaf serial: ${JSON.stringify(logs)}`);
  }

  // Simulate a legacy/misbound account after a valid PFX was already enabled.
  const identityDb = new Database(testDbPath);
  identityDb.prepare('UPDATE users SET displayName = ?, signingEnabled = 1 WHERE id = ?').run('Nguyễn Minh Anh', signerId);
  identityDb.close();
  const mismatchedCertificateResponse = await fetch(`${baseUrl}/signer/certificate`, { headers: session(signerToken) });
  const mismatchedCertificate = await mismatchedCertificateResponse.json() as { status: string; readyForSigning: boolean };
  if (mismatchedCertificate.status !== 'identity_mismatch' || mismatchedCertificate.readyForSigning) {
    throw new Error(`Previously enabled PFX bound to another user must become unusable: ${JSON.stringify(mismatchedCertificate)}`);
  }
  const mismatchedSignForm = new FormData();
  mismatchedSignForm.append('pdfFile', new Blob([inputPdf], { type: 'application/pdf' }), 'wrong-owner.pdf');
  mismatchedSignForm.append('placement', JSON.stringify({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108 }));
  const mismatchedSignResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST', headers: session(signerToken), body: mismatchedSignForm,
  });
  if (mismatchedSignResponse.status !== 403) {
    throw new Error(`Previously enabled PFX bound to another user must not sign; received HTTP ${mismatchedSignResponse.status}.`);
  }
  const restoreIdentityDb = new Database(testDbPath);
  restoreIdentityDb.prepare('UPDATE users SET displayName = ? WHERE id = ?').run('Nguyễn Văn Tiền', signerId);
  restoreIdentityDb.close();
  const reenableResponse = await fetch(`${baseUrl}/admin/users/${signerId}/enable-signing`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...session(adminToken) },
    body: JSON.stringify({ desiredState: true }),
  });
  if (!reenableResponse.ok) throw new Error(`Could not re-enable matching signer after mismatch test: ${await reenableResponse.text()}`);

  const sourcePfx = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer(sourcePfxBytes.toString('binary')),
    testPfxPassword,
  );
  const sourceBags = sourcePfx.safeContents.flatMap((content) => content.safeBags);
  const sourceKey = sourceBags.find((bag) => bag.key)?.key;
  const sourceLeaf = sourceBags.find((bag) => bag.cert?.serialNumber.toUpperCase() === '340000003CB79657B4C881DE5800000000003C')?.cert;
  if (!sourceKey || !sourceLeaf) throw new Error('Could not build expired PFX regression fixture.');
  const expiredCertificate = forge.pki.createCertificate();
  expiredCertificate.publicKey = sourceLeaf.publicKey;
  expiredCertificate.serialNumber = '02';
  expiredCertificate.validity.notBefore = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  expiredCertificate.validity.notAfter = new Date(Date.now() - 24 * 60 * 60 * 1000);
  expiredCertificate.setSubject([{ name: 'commonName', value: 'Nguyen Van Tien' }]);
  expiredCertificate.setIssuer([{ name: 'commonName', value: 'Expired signer' }]);
  expiredCertificate.sign(sourceKey, forge.md.sha256.create());
  const expiredPfx = Buffer.from(forge.asn1.toDer(
    forge.pkcs12.toPkcs12Asn1(sourceKey, expiredCertificate, 'expired-password'),
  ).getBytes(), 'binary');
  const expiredForm = new FormData();
  expiredForm.append('pfxFile', new Blob([expiredPfx], { type: 'application/x-pkcs12' }), 'expired.pfx');
  expiredForm.append('password', 'expired-password');
  const expiredImport = await fetch(`${baseUrl}/admin/users/${signerId}/certificate`, {
    method: 'POST', headers: session(adminToken), body: expiredForm,
  });
  if (!expiredImport.ok) throw new Error(`Expired fixture import failed: ${await expiredImport.text()}`);
  const staleDb = new Database(testDbPath);
  staleDb.prepare("UPDATE certificates SET status = 'valid' WHERE userId = ?").run(signerId);
  staleDb.close();
  const refreshedCertificateResponse = await fetch(`${baseUrl}/signer/certificate`, { headers: session(signerToken) });
  const refreshedCertificate = await refreshedCertificateResponse.json() as { status: string; readyForSigning: boolean };
  if (refreshedCertificate.status !== 'expired' || refreshedCertificate.readyForSigning) {
    throw new Error(`Certificate endpoint must refresh stale validity: ${JSON.stringify(refreshedCertificate)}`);
  }
  const refreshedUsers = await (await fetch(`${baseUrl}/admin/users`, { headers: session(adminToken) })).json() as Array<{
    id: string; signingEnabled: boolean;
  }>;
  if (refreshedUsers.find((user) => user.id === signerId)?.signingEnabled !== false) {
    throw new Error('Expired PFX must revoke the stale signingEnabled state in Admin user list.');
  }
  const expiredSignForm = new FormData();
  expiredSignForm.append('pdfFile', new Blob([inputPdf], { type: 'application/pdf' }), 'expired.pdf');
  expiredSignForm.append('placement', JSON.stringify({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108 }));
  const expiredSignResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST', headers: session(signerToken), body: expiredSignForm,
  });
  if (expiredSignResponse.status !== 403) {
    throw new Error(`Expired PFX must block signing even when stored status was valid; received ${expiredSignResponse.status}.`);
  }

  await new Promise((resolve) => setTimeout(resolve, 10_100));
  const expiredDownload = await fetch(`${baseUrl}${downloadPath}`, { headers: session(signerToken) });
  if (expiredDownload.status !== 410) throw new Error(`Expired download must return 410; received ${expiredDownload.status}.`);

  console.log('Signing API end-to-end test passed.');
} finally {
  server.kill();
}
