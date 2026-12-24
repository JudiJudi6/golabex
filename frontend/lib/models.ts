export type Role = 'BUYER' | 'BREEDER' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'PENDING_VERIFICATION' | 'BLOCKED';
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  BUYER: 'Buyer',
  BREEDER: 'Breeder',
  ADMIN: 'Administrator',
};

export const USER_STATUS_LABELS: Readonly<Record<UserStatus, string>> = {
  ACTIVE: 'Active',
  PENDING_VERIFICATION: 'Pending verification',
  BLOCKED: 'Blocked',
};

export const APPLICATION_STATUS_LABELS: Readonly<Record<ApplicationStatus, string>> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export type Application = {
  id: string;
  farmName: string;
  registryNumber: string;
  region: string;
  motivation: string;
  status: ApplicationStatus;
  decisionReason: string | null;
  createdAt: string;
};

export type AdminApplication = Application & { applicant: { id: string; email: string; displayName: string } };

export type AdminUser = {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  status: UserStatus;
  mfaEnabled: boolean;
  createdAt: string;
};
