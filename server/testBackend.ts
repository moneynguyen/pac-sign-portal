import { spawnSync } from 'node:child_process';
const result = spawnSync(process.execPath, ['--import', 'tsx', 'testSigningE2E.ts'], { stdio: 'inherit' });
process.exit(result.status ?? 1);
