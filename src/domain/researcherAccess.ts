import type { ApprovalStatus, UserRole } from '../types/coffee';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'pebriadriaantoprasetia@mail.ugm.ac.id';

export function isBootstrappedAdminEmail(email?: string | null, emailVerified = true): boolean {
  if (!emailVerified || !email) return false;
  return email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
}

export function resolveEffectiveCloudRole(params: {
  email?: string | null;
  emailVerified?: boolean;
  isInAdminsCollection: boolean;
}): UserRole {
  const emailVerified = Boolean(params.emailVerified);
  if (!emailVerified) return 'farmer_binaan';
  if (isBootstrappedAdminEmail(params.email, true) || params.isInAdminsCollection) {
    return 'researcher_admin';
  }
  return 'farmer_binaan';
}

export function canAccessResearcherMode(params: {
  isDemoMode: boolean;
  role?: UserRole | null;
  approvalStatus?: ApprovalStatus | null;
}): boolean {
  if (params.isDemoMode) return false;
  return params.role === 'researcher_admin' && params.approvalStatus === 'approved';
}

export function canManageMemberRole(params: {
  targetEmail?: string | null;
  targetUid: string;
  actorUid: string;
}): boolean {
  if (!params.targetUid || params.targetUid === params.actorUid) return false;
  if (isBootstrappedAdminEmail(params.targetEmail, true)) return false;
  return true;
}
