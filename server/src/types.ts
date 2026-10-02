export type AppRole = 'Signer' | 'Admin';

export interface UserEntity {
  id: string;
  username: string;
  displayName: string;
  email: string;
  department: string;
  passwordHash: string;
  roles: string; // JSON array string e.g. '["Signer"]'
  signingEnabled: number; // 0 or 1
  isLocked: number; // 0 or 1
  mustChangePassword: number; // 0 or 1
  hasCroppedAvatar: number; // 0 or 1
  avatarUrl: string | null;
  authSource: 'local' | 'ldap';
  directoryConfigId: string | null;
  directoryId: string | null;
  directoryUserDn: string | null;
  directoryEnabled: number;
  mfaEnabled: number;
  mfaRequired: number;
  encryptedMfaSecret: string | null;
  lastTotpStep: number;
  sessionVersion?: number;
  createdAt: string;
}

export interface CertificateEntity {
  id: string;
  userId: string;
  subject: string;
  issuer: string;
  serial: string;
  validFrom: string;
  validTo: string;
  status: string; // 'valid' | 'expiring' | 'expired' | 'revoked'
  hasPrivateKey: number; // 0 or 1
  pfxFilePath: string | null;
  encryptedPfxPassword: string | null;
}

export interface SigningLogEntity {
  id: string;
  fileName: string;
  signerId: string;
  signerUsername: string;
  signerDisplayName: string;
  serialNumber: string;
  signedAtUtc: string;
  status: string; // 'SUCCESS' | 'FAILED'
}

export interface AuditLogEntity {
  id: string;
  actorUsername: string;
  action: string;
  targetUser: string;
  timestampUtc: string;
  details: string;
}

export interface AuthClaims {
  userId: string;
  username: string;
  displayName: string;
  roles: AppRole[];
  mfa?: boolean;
  sessionVersion?: number;
  jti?: string;
  exp?: number;
}
