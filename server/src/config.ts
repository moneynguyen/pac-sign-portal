import 'dotenv/config';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from './shared/passwordPolicy.js';

const isProduction = process.env.NODE_ENV === 'production';
const requiredInProduction = ['JWT_SECRET', 'PFX_MASTER_KEY', 'CORS_ORIGIN', 'BOOTSTRAP_ADMIN_PASSWORD'] as const;
const missingProductionSettings = requiredInProduction.filter((name) => !process.env[name]?.trim());

if (isProduction && missingProductionSettings.length > 0) {
  throw new Error(`Missing required production settings: ${missingProductionSettings.join(', ')}`);
}

if (isProduction && !isValidPassword(process.env.BOOTSTRAP_ADMIN_PASSWORD)) {
  throw new Error(`BOOTSTRAP_ADMIN_PASSWORD: ${PASSWORD_POLICY_MESSAGE}`);
}
if (isProduction && (process.env.JWT_SECRET?.trim().length || 0) < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters in production.');
}
if (isProduction && Buffer.from(process.env.PFX_MASTER_KEY?.trim() || '', 'base64').length !== 32) {
  throw new Error('PFX_MASTER_KEY must be exactly 32 bytes encoded as Base64 in production.');
}

export const JWT_SECRET = process.env.JWT_SECRET?.trim() || 'PAC_SIGN_PORTAL_DEV_ONLY_SECRET';
export const PFX_MASTER_KEY = process.env.PFX_MASTER_KEY?.trim() || '';
export const CORS_ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
if (isProduction && CORS_ORIGINS.some((origin) => {
  try {
    return new URL(origin).protocol !== 'https:';
  } catch {
    return true;
  }
})) {
  throw new Error('Every production CORS_ORIGIN must be a valid HTTPS origin.');
}
export const IS_PRODUCTION = isProduction;
export const BOOTSTRAP_ADMIN_USERNAME = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim() || 'admin';
export const BOOTSTRAP_ADMIN_PASSWORD = process.env.BOOTSTRAP_ADMIN_PASSWORD || 'Admin123!';
