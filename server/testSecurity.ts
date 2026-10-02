import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import forge from 'node-forge';
import { PDFDocument } from 'pdf-lib';
import { decryptSecret, encryptSecret, isEncryptedSecret } from './src/services/secretStore.js';
import { parsePfxCertificate, checkForExistingDigitalSignatures } from './src/services/pdfCryptoSigner.js';

const testPfxPassword = '123456';
const detectionDocument = await PDFDocument.create();
detectionDocument.addPage();
detectionDocument.getForm().createTextField('ordinary-text');
if (await checkForExistingDigitalSignatures(Buffer.from(await detectionDocument.save()))) {
  throw new Error('An ordinary form text field must not be detected as a digital signature.');
}
const testCertificateSerial = '340000003CB79657B4C881DE5800000000003C';
function createSyntheticPfx(): Buffer {
  const pair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = pair.publicKey;
  certificate.serialNumber = testCertificateSerial;
  certificate.validity.notBefore = new Date(Date.now() - 60_000);
  certificate.validity.notAfter = new Date(Date.now() + 24 * 60 * 60_000);
  certificate.setSubject([{ name: 'commonName', value: 'Nguyen Van Tien' }]);
  certificate.setIssuer(certificate.subject.attributes);
  certificate.setExtensions([{ name: 'basicConstraints', cA: false }, { name: 'keyUsage', digitalSignature: true }]);
  certificate.sign(pair.privateKey, forge.md.sha256.create());
  return Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(pair.privateKey, certificate, testPfxPassword)).getBytes(), 'binary');
}

const encrypted = encryptSecret('private material');
if (!isEncryptedSecret(encrypted) || encrypted.includes('private material')) {
  throw new Error('Secret storage must not expose plaintext.');
}
if (decryptSecret(encrypted) !== 'private material') {
  throw new Error('Encrypted secret did not decrypt to its original value.');
}

const port = 5187;
const baseUrl = `http://127.0.0.1:${port}/api`;
const testDbPath = path.join(process.cwd(), 'data', 'test-security.sqlite');
for (const suffix of ['', '-wal', '-shm']) {
  const candidate = `${testDbPath}${suffix}`;
  if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
}
const server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(port), DB_PATH: testDbPath },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Backend did not start for the security test. Output: ${serverOutput}`);
}

async function expectStatus(path: string, expected: number) {
  const response = await fetch(`${baseUrl}${path}`);
  if (response.status !== expected) {
    throw new Error(`${path}: expected HTTP ${expected}, received ${response.status}`);
  }
}

try {
  await waitForServer();
  const healthResponse = await fetch(`${baseUrl}/health`);
  const expectedSecurityHeaders: Record<string, string> = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  };
  for (const [name, value] of Object.entries(expectedSecurityHeaders)) {
    if (healthResponse.headers.get(name) !== value) {
      throw new Error(`Security header ${name} must be ${value}.`);
    }
  }
  if (!healthResponse.headers.get('content-security-policy')?.includes("frame-ancestors 'none'")) {
    throw new Error('Content-Security-Policy must deny framing.');
  }
  await expectStatus('/signer/signing-logs', 401);
  await expectStatus('/signer/download/does-not-exist', 401);

  const loginResponse = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'nmanh', password: 'Password123!' }),
  });
  const login = await loginResponse.json() as { token?: string };
  if (login.token) throw new Error('Login response must not expose the JWT to JavaScript.');
  const sessionCookie = loginResponse.headers.get('set-cookie');
  if (!sessionCookie?.includes('pac_auth_token=') || !sessionCookie.includes('HttpOnly')) {
    throw new Error('Successful login must issue an HttpOnly session cookie.');
  }
  const cookieValue = sessionCookie.split(';', 1)[0];
  const cookieSession = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: cookieValue } });
  if (cookieSession.status !== 200) {
    throw new Error(`HttpOnly cookie must authenticate /auth/me; received HTTP ${cookieSession.status}.`);
  }

  const sampleDocument = await PDFDocument.create();
  sampleDocument.addPage([612, 792]);
  const samplePdf = Buffer.from(await sampleDocument.save());
  const form = new FormData();
  form.append('pdfFile', new Blob([samplePdf], { type: 'application/pdf' }), 'sample.pdf');
  form.append('placement', JSON.stringify({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108 }));
  const unsignedFallback = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST',
    headers: { Cookie: cookieValue },
    body: form,
  });
  if (unsignedFallback.status !== 403) {
    throw new Error(`Signing without stored PFX must be forbidden; received HTTP ${unsignedFallback.status}.`);
  }

  const adminLoginResponse = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'Admin123!' }),
  });
  const adminLogin = await adminLoginResponse.json() as { token?: string };
  if (adminLogin.token) throw new Error('Admin login response must not expose the JWT to JavaScript.');
  const adminSetCookie = adminLoginResponse.headers.get('set-cookie');
  if (!adminSetCookie?.includes('pac_auth_token=')) throw new Error('Could not obtain Admin HttpOnly session cookie.');
  const adminCookie = adminSetCookie.split(';', 1)[0];

  const missingTemporaryPasswordResponse = await fetch(`${baseUrl}/admin/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ username: 'no-temp-pass', displayName: 'No Temporary Password', roles: ['Signer'] }),
  });
  if (missingTemporaryPasswordResponse.status !== 400) {
    throw new Error(`Admin user creation must require an explicit temporary password; received HTTP ${missingTemporaryPasswordResponse.status}.`);
  }

  const pfxForm = new FormData();
  const pfxBytes = createSyntheticPfx();
  const mismatchedOwnerForm = new FormData();
  mismatchedOwnerForm.append('pfxFile', new Blob([pfxBytes], { type: 'application/x-pkcs12' }), 'tiennguyen_cert.pfx');
  mismatchedOwnerForm.append('password', testPfxPassword);
  const mismatchedOwnerResponse = await fetch(`${baseUrl}/admin/users/u-signer-01/certificate`, {
    method: 'POST', headers: { Cookie: adminCookie }, body: mismatchedOwnerForm,
  });
  if (mismatchedOwnerResponse.status !== 400) {
    throw new Error(`PFX with a different person's CN must not be assigned to nmanh; received HTTP ${mismatchedOwnerResponse.status}.`);
  }
  const matchingUserResponse = await fetch(`${baseUrl}/admin/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ username: 'tiennguyen', displayName: 'Nguyen Van Tien', roles: ['Signer'], initialPassword: 'TemporarySigner!2026' }),
  });
  const matchingUser = await matchingUserResponse.json() as { id?: string };
  if (matchingUserResponse.status !== 201 || !matchingUser.id) throw new Error('Could not create matching-certificate signer fixture.');
  const sourceCertificate = parsePfxCertificate(pfxBytes, testPfxPassword).certObj;
  const mismatchedKeyPair = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 });
  const mismatchedPfxBytes = Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(
    mismatchedKeyPair.privateKey,
    sourceCertificate,
    'mismatch-password',
    { algorithm: '3des' },
  )).getBytes(), 'binary');
  const mismatchedPfxForm = new FormData();
  mismatchedPfxForm.append('pfxFile', new Blob([mismatchedPfxBytes], { type: 'application/x-pkcs12' }), 'mismatched.pfx');
  mismatchedPfxForm.append('password', 'mismatch-password');
  const mismatchedImportResponse = await fetch(`${baseUrl}/admin/users/u-signer-02/certificate`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
    body: mismatchedPfxForm,
  });
  if (mismatchedImportResponse.status !== 400) {
    throw new Error(`Mismatched certificate/private key PFX import must return HTTP 400; received ${mismatchedImportResponse.status}.`);
  }

  pfxForm.append('pfxFile', new Blob([pfxBytes], { type: 'application/x-pkcs12' }), 'tiennguyen_cert.pfx');
  pfxForm.append('password', '123456');
  const importResponse = await fetch(`${baseUrl}/admin/users/${matchingUser.id}/certificate`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
    body: pfxForm,
  });
  const importedCertificate = await importResponse.json() as { serial?: string; readyForSigning?: boolean; error?: string };
  if (
    importResponse.status !== 200 ||
    importedCertificate.serial !== testCertificateSerial ||
    importedCertificate.readyForSigning !== true
  ) {
    throw new Error(`PFX import must expose the leaf signing certificate; received ${JSON.stringify(importedCertificate)}.`);
  }

  const adminAvatarResponse = await fetch(`${baseUrl}/admin/users/u-admin-01/avatar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      avatarBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7l3ZFAAAAEElEQVR4nGP4z8AARAwMjAAAOSwB/hE7WQAAAABJRU5ErkJggg==',
    }),
  });
  if (adminAvatarResponse.status !== 200) {
    throw new Error(`Could not prepare the Admin-only signing regression fixture; received HTTP ${adminAvatarResponse.status}.`);
  }

  const invalidAvatarResponse = await fetch(`${baseUrl}/admin/users/u-signer-02/avatar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ avatarBase64: 'data:image/png;base64,bm90LWFuLWltYWdl' }),
  });
  if (invalidAvatarResponse.status !== 400) {
    throw new Error(`Invalid PNG avatar must return HTTP 400; received ${invalidAvatarResponse.status}.`);
  }

  const adminPfxForm = new FormData();
  const adminIdentityDb = new Database(testDbPath);
  adminIdentityDb.prepare('UPDATE users SET displayName = ? WHERE id = ?').run('Nguyen Van Tien', 'u-admin-01');
  adminIdentityDb.close();
  adminPfxForm.append('pfxFile', new Blob([pfxBytes], { type: 'application/x-pkcs12' }), 'tiennguyen_cert.pfx');
  adminPfxForm.append('password', testPfxPassword);
  const adminImportResponse = await fetch(`${baseUrl}/admin/users/u-admin-01/certificate`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
    body: adminPfxForm,
  });
  if (adminImportResponse.status !== 200) {
    throw new Error(`Could not import the Admin-only regression PFX; received HTTP ${adminImportResponse.status}.`);
  }

  const staleAdminDb = new Database(testDbPath);
  staleAdminDb.prepare('UPDATE users SET signingEnabled = 1 WHERE id = ?').run('u-admin-01');
  staleAdminDb.close();

  const enableAdminSigningResponse = await fetch(`${baseUrl}/admin/users/u-admin-01/enable-signing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ desiredState: true }),
  });
  if (enableAdminSigningResponse.status !== 400) {
    throw new Error(`Admin-only account must not be enabled for signing; received HTTP ${enableAdminSigningResponse.status}.`);
  }
  const checkedAdminDb = new Database(testDbPath, { readonly: true });
  const adminSigningState = checkedAdminDb.prepare('SELECT signingEnabled FROM users WHERE id = ?').get('u-admin-01') as { signingEnabled: number };
  checkedAdminDb.close();
  if (adminSigningState.signingEnabled !== 0) {
    throw new Error('Rejected Admin-only enable request must repair stale signingEnabled state.');
  }

  const adminSignForm = new FormData();
  adminSignForm.append('pdfFile', new Blob([samplePdf], { type: 'application/pdf' }), 'sample.pdf');
  adminSignForm.append('placement', JSON.stringify({ pageIndex: 0, x: 100, y: 100, width: 144, height: 108 }));
  const adminSignResponse = await fetch(`${baseUrl}/signer/sign-pdf`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
    body: adminSignForm,
  });
  if (adminSignResponse.status !== 403) {
    throw new Error(`Admin-only account must not sign without the Signer role; received HTTP ${adminSignResponse.status}.`);
  }

  const selfLockResponse = await fetch(`${baseUrl}/admin/users/u-admin-01/lock`, {
    method: 'POST',
    headers: { Cookie: adminCookie },
  });
  if (selfLockResponse.status !== 400) {
    throw new Error(`Admin self-lock must be rejected; received HTTP ${selfLockResponse.status}.`);
  }

  const passwordGateDb = new Database(testDbPath);
  passwordGateDb.prepare('UPDATE users SET mustChangePassword = 1 WHERE id = ?').run('u-admin-01');
  passwordGateDb.close();
  const gatedAdminResponse = await fetch(`${baseUrl}/admin/users`, { headers: { Cookie: adminCookie } });
  if (gatedAdminResponse.status !== 403) {
    throw new Error(`Admin with a temporary password must be blocked from Admin APIs; received HTTP ${gatedAdminResponse.status}.`);
  }
  const changePasswordResponse = await fetch(`${baseUrl}/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ oldPassword: 'Admin123!', newPassword: 'ChangedAdminPassword!2026' }),
  });
  if (changePasswordResponse.status !== 200) {
    throw new Error(`Temporary-password Admin must be able to change password; received HTTP ${changePasswordResponse.status}.`);
  }
  const ungatedAdminResponse = await fetch(`${baseUrl}/admin/users`, { headers: { Cookie: adminCookie } });
  if (ungatedAdminResponse.status !== 200) {
    throw new Error(`Admin APIs must become available after password change; received HTTP ${ungatedAdminResponse.status}.`);
  }

  let finalLoginStatus = 0;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'does-not-exist', password: 'wrong-password' }),
    });
    finalLoginStatus = response.status;
  }
  if (finalLoginStatus !== 429) {
    throw new Error(`Repeated login attempts must be rate limited; final HTTP status was ${finalLoginStatus}.`);
  }
  console.log('Security regression tests passed.');
} finally {
  server.kill();
}
