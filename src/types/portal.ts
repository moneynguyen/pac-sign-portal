export type AppRole = 'Signer' | 'Admin';
export interface SigningAccessRequestStatus {
  active: boolean; canRequest: boolean; pending: boolean;
  lastSentAt: string | null; nextAllowedAt: string | null;
}
export interface SigningAccessRequestResult extends SigningAccessRequestStatus {sent:boolean; message:string}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  email: string;
  department: string;
  roles: AppRole[];
  signingEnabled: boolean;
  isLocked: boolean;
  mustChangePassword?: boolean;
  avatarUrl?: string | null;
  hasCroppedAvatar: boolean;
  authSource?: 'local' | 'ldap';
  directoryEnabled?: boolean;
  mfaEnabled?: boolean;
  mfaRequired?: boolean;
  mustEnrollMfa?: boolean;
}

export interface MfaStatus {
  enrolled: boolean;
  required: boolean;
}

export interface PublicLdapSettings {
  configured: boolean;
  serverUrl: string;
  tlsMode: 'ldaps' | 'starttls';
  bindDn: string;
  baseDn: string;
  userFilter: string;
  usernameAttribute: string;
  idAttribute: string;
  displayNameAttribute: string;
  emailAttribute: string;
  departmentAttribute: string;
  enabled: boolean;
  bindPasswordConfigured: boolean;
  caCertificateConfigured: boolean;
  updatedAt: string | null;
}

export interface DirectorySyncStatus {
  lastRunAt: string | null;
  lastStatus: string | null;
  lastSummary: { created: number; updated: number; disabled: number; unchanged: number; conflicts: number } | null;
}

export type CertificateStatus = 'valid' | 'expiring' | 'not_yet_valid' | 'expired' | 'revoked' | 'invalid' | 'missing' | 'identity_mismatch';

export interface CertificateSummary {
  id: string;
  userId: string;
  subject: string;
  issuer: string;
  serial: string;
  validFrom: string;
  validTo: string;
  status: CertificateStatus;
  hasPrivateKey: boolean;
  readyForSigning?: boolean;
}

export interface SignaturePlacement {
  pageIndex: number; // 0-indexed
  x: number;         // PDF user space X (points)
  y: number;         // PDF user space Y (points)
  width: number;     // PDF width (points)
  height: number;    // PDF height (points, maintaining 4:3 ratio: width / height = 4 / 3)
  pageRotation: 0 | 90 | 180 | 270;
}

export type JobStatus = 'queued' | 'signing' | 'verifying' | 'completed' | 'failed';

export interface SigningJob {
  id: string;
  documentName: string;
  signerId: string;
  signerName: string;
  status: JobStatus;
  createdAt: string;
  completedAt?: string;
  errorCode?: string;
  signedPdfBlobUrl?: string;
}

export interface SigningLog {
  id: string;
  fileName: string;
  signerId: string;
  signerUsername: string;
  signerDisplayName: string;
  signedAt: string;
  signedAtUtc?: string;
  status: 'SUCCESS' | 'FAILED';
}

export interface AuditLog {
  id: string;
  actorUsername: string;
  action: string;
  targetUser: string;
  timestamp: string;
  details: string;
}

export interface MailSettings {
  configured: boolean;
  host: string;
  port: number;
  tlsMode: 'implicit' | 'starttls';
  username: string;
  fromName: string;
  fromEmail: string;
  credentialConfigured: boolean;
  updatedAt: string | null;
}

export interface NotificationPolicy {
  recipients: string[];
  events: {
    signSuccess: boolean;
    loginFailure: boolean;
    emailFailure: boolean;
    ldapFailure: boolean;
    mfaAdminReset: boolean;
  };
  loginFailureThreshold: number;
  loginWindowMinutes: number;
  cooldownMinutes: number;
  autoAttachSignedPdf: boolean;
  deliveryAllowedDomains: string[];
  updatedAt: string | null;
}

export interface EmailTemplateRecord {
  templateId: string;
  name: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  updatedAt: string;
  format?: 'text' | 'html';
}
