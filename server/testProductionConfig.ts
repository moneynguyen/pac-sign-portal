import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const testDbPath = path.join(process.cwd(), 'data', 'test-production-config.sqlite');
for (const suffix of ['', '-wal', '-shm']) {
  const candidate = `${testDbPath}${suffix}`;
  if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
}

const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '5189',
    DB_PATH: testDbPath,
    JWT_SECRET: '',
    PFX_MASTER_KEY: '',
    CORS_ORIGIN: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
child.stdout.on('data', (chunk) => { output += chunk.toString(); });
child.stderr.on('data', (chunk) => { output += chunk.toString(); });

const result = await Promise.race([
  new Promise<{ exited: true; code: number | null }>((resolve) => child.once('exit', (code) => resolve({ exited: true, code }))),
  // Cold Node/tsx startup takes about five seconds in the Windows runtime used by CI.
  new Promise<{ exited: false }>((resolve) => setTimeout(() => resolve({ exited: false }), 10_000)),
]);

if (!result.exited) {
  child.kill();
  throw new Error('Production server must fail fast when required secrets and CORS origin are missing.');
}
if (result.code === 0 || !output.includes('JWT_SECRET') || !output.includes('BOOTSTRAP_ADMIN_PASSWORD')) {
  throw new Error(`Production configuration failure must identify missing settings. Output: ${output}`);
}

const weakChild = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '5192',
    DB_PATH: testDbPath,
    JWT_SECRET: 'too-short',
    PFX_MASTER_KEY: 'not-a-32-byte-base64-key',
    CORS_ORIGIN: 'http://sign.example.test',
    BOOTSTRAP_ADMIN_PASSWORD: 'OneTimeAdminPassword!2026',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let weakOutput = '';
weakChild.stdout.on('data', (chunk) => { weakOutput += chunk.toString(); });
weakChild.stderr.on('data', (chunk) => { weakOutput += chunk.toString(); });
const weakResult = await new Promise<{ code: number | null }>((resolve) => weakChild.once('exit', (code) => resolve({ code })));
if (weakResult.code === 0 || !weakOutput.includes('JWT_SECRET must contain at least 32 characters')) {
  throw new Error(`Production must reject weak secret settings. Output: ${weakOutput}`);
}

const validDbPath = path.join(process.cwd(), 'data', 'test-production-bootstrap.sqlite');
for (const suffix of ['', '-wal', '-shm']) {
  const candidate = `${validDbPath}${suffix}`;
  if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
}
const validChild = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '5190',
    DB_PATH: validDbPath,
    JWT_SECRET: 'production-test-jwt-secret-at-least-32-characters',
    PFX_MASTER_KEY: Buffer.alloc(32, 7).toString('base64'),
    CORS_ORIGIN: 'https://sign.example.test',
    BOOTSTRAP_ADMIN_PASSWORD: 'OneTimeAdminPassword!2026',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let ready = false;
for (let attempt = 0; attempt < 100; attempt += 1) {
  try {
    const health = await fetch('http://127.0.0.1:5190/api/health');
    if (health.ok) {
      ready = true;
      break;
    }
  } catch {
    // Production fixture is still starting.
  }
  await new Promise((resolve) => setTimeout(resolve, 100));
}
validChild.kill();
if (!ready) throw new Error('Production server did not start with complete secure settings.');

const { default: Database } = await import('better-sqlite3');
const productionDb = new Database(validDbPath);
const accounts = productionDb.prepare('SELECT username, roles, mustChangePassword FROM users').all() as Array<{
  username: string;
  roles: string;
  mustChangePassword: number;
}>;
productionDb.close();
if (accounts.length !== 1 || accounts[0].username !== 'admin' || accounts[0].roles !== '["Admin"]' || accounts[0].mustChangePassword !== 1) {
  throw new Error(`Production bootstrap must create only one forced-change Admin account; received ${JSON.stringify(accounts)}.`);
}

console.log('Production configuration and bootstrap tests passed.');
