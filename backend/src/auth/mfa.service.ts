import { Injectable } from '@nestjs/common';
import { generateSecret, generateURI, verify } from 'otplib';
import { toDataURL } from 'qrcode';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import type { RequestContext } from '../common/http/request-context.js';
import { AppConfig } from '../config/app-config.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SecurityEventsService } from '../security-events/security-events.service.js';
import { MFA_ISSUER, MFA_SECRET_BYTES, TOTP_CODE_PATTERN, TOTP_EPOCH_TOLERANCE_SECONDS } from './auth.constants.js';
import type { CurrentPasswordDto, MfaDisableDto, MfaEnableDto } from './auth.dto.js';
import { type AttemptOutcome, LockoutService } from './lockout.service.js';
import {
  decryptSecret,
  deriveRecoveryCodeKey,
  encryptSecret,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  recoveryCodeHash,
} from './mfa.crypto.js';
import { PasswordsService } from './passwords.service.js';
import { SessionsService } from './sessions.service.js';

export type MfaSetupResponse = { otpauthUri: string; qrDataUrl: string; secret: string };

export type SecondFactor = 'totp' | 'recovery';

export type SecondFactorSubject = { id: string; mfaSecretEnc: Uint8Array | null };

type StepUpUser = {
  id: string;
  email: string;
  passwordHash: string;
  mfaEnabled: boolean;
  mfaSecretEnc: Uint8Array<ArrayBuffer> | null;
  mfaPendingSecretEnc: Uint8Array<ArrayBuffer> | null;
};

@Injectable()
export class MfaService {
  private readonly encryptionKey: Buffer;
  private readonly recoveryKey: Buffer;

  constructor(
    config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly lockout: LockoutService,
    private readonly events: SecurityEventsService,
    private readonly mail: MailService,
    private readonly afterCommit: AfterCommit,
  ) {
    this.encryptionKey = config.mfaEncryptionKey;
    this.recoveryKey = deriveRecoveryCodeKey(config.mfaEncryptionKey);
  }

  async setup(auth: AuthUser, dto: CurrentPasswordDto, context: RequestContext): Promise<MfaSetupResponse> {
    const user = await this.stepUp(auth, dto.currentPassword, context);
    if (user.mfaEnabled) {
      throw new ApiError('MFA_ALREADY_ENABLED');
    }
    const secret = generateSecret({ length: MFA_SECRET_BYTES });
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaPendingSecretEnc: encryptSecret(this.encryptionKey, secret) },
    });
    const otpauthUri = generateURI({ issuer: MFA_ISSUER, label: user.email, secret });
    return { otpauthUri, qrDataUrl: await toDataURL(otpauthUri), secret };
  }

  async enable(auth: AuthUser, dto: MfaEnableDto, context: RequestContext): Promise<{ recoveryCodes: string[] }> {
    const user = await this.stepUp(auth, dto.currentPassword, context);
    if (user.mfaEnabled) {
      throw new ApiError('MFA_ALREADY_ENABLED');
    }
    if (user.mfaPendingSecretEnc === null) {
      throw new ApiError('MFA_SETUP_REQUIRED');
    }
    const pending = user.mfaPendingSecretEnc;
    const timeStep = await this.settle(
      user,
      await this.lockout.attempt(user, context, { type: 'MFA_FAILED', reason: 'enable' }, () =>
        this.matchTotp(pending, dto.code),
      ),
    );
    const recoveryCodes = generateRecoveryCodes();
    const enabled = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.user.updateMany({
        where: { id: user.id, mfaEnabled: false, mfaPendingSecretEnc: { equals: pending } },
        data: {
          mfaEnabled: true,
          mfaSecretEnc: pending,
          mfaPendingSecretEnc: null,
          mfaLastStep: BigInt(timeStep),
        },
      });
      if (moved.count === 0) {
        return false;
      }
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          userId: user.id,
          codeHash: recoveryCodeHash(this.recoveryKey, code.replaceAll('-', '')),
        })),
      });
      await this.sessions.revokeOthers(user.id, auth.sessionId, 'mfa_enabled', tx);
      await this.sessions.setMfa(auth.sessionId, true, tx);
      await this.events.record({ type: 'MFA_ENABLED', severity: 'INFO', userId: user.id, context }, tx);
      return true;
    });
    if (!enabled) {
      const current = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { mfaEnabled: true } });
      throw new ApiError(current.mfaEnabled ? 'MFA_ALREADY_ENABLED' : 'MFA_SETUP_REQUIRED');
    }
    this.afterCommit.run('mfa-enabled-email', () => this.mail.send({ to: user.email, template: 'mfa-enabled', data: {} }));
    return { recoveryCodes };
  }

  async disable(auth: AuthUser, dto: MfaDisableDto, context: RequestContext): Promise<void> {
    if (auth.role === 'ADMIN') {
      throw new ApiError('FORBIDDEN');
    }
    const user = await this.stepUp(auth, dto.currentPassword, context);
    if (!user.mfaEnabled) {
      throw new ApiError('MFA_NOT_ENABLED');
    }
    const outcome = await this.lockout.attempt(user, context, { type: 'MFA_FAILED', reason: 'disable' }, async (tx) => {
      const factor = await this.consumeSecondFactor(tx, user, dto.code);
      if (factor === null) {
        return null;
      }
      const cleared = await tx.user.updateMany({
        where: { id: user.id, mfaEnabled: true },
        data: { mfaEnabled: false, mfaSecretEnc: null, mfaPendingSecretEnc: null, mfaLastStep: null },
      });
      if (cleared.count === 0) {
        throw new ApiError('MFA_NOT_ENABLED');
      }
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await this.sessions.revokeOthers(user.id, auth.sessionId, 'mfa_disabled', tx);
      await this.sessions.setMfa(auth.sessionId, false, tx);
      if (factor === 'recovery') {
        await this.events.record({ type: 'MFA_RECOVERY_CODE_USED', severity: 'WARN', userId: user.id, context }, tx);
      }
      await this.events.record({ type: 'MFA_DISABLED', severity: 'WARN', userId: user.id, context }, tx);
      return factor;
    });
    await this.settle(user, outcome);
    this.afterCommit.run('mfa-disabled-email', () => this.mail.send({ to: user.email, template: 'mfa-disabled', data: {} }));
  }

  async consumeSecondFactor(
    tx: Prisma.TransactionClient,
    user: SecondFactorSubject,
    code: string,
  ): Promise<SecondFactor | null> {
    if (TOTP_CODE_PATTERN.test(code)) {
      return user.mfaSecretEnc !== null && (await this.consumeTotp(tx, user.id, user.mfaSecretEnc, code)) ? 'totp' : null;
    }
    const normalized = normalizeRecoveryCode(code);
    if (normalized === null) {
      return null;
    }
    const used = await tx.mfaRecoveryCode.updateMany({
      where: { userId: user.id, codeHash: recoveryCodeHash(this.recoveryKey, normalized), usedAt: null },
      data: { usedAt: new Date() },
    });
    return used.count === 1 ? 'recovery' : null;
  }

  private async consumeTotp(tx: Prisma.TransactionClient, userId: string, secretEnc: Uint8Array, code: string): Promise<boolean> {
    const timeStep = await this.matchTotp(secretEnc, code);
    if (timeStep === null) {
      return false;
    }
    const step = BigInt(timeStep);
    const updated = await tx.$executeRaw`
      UPDATE users SET mfa_last_step = ${step}
      WHERE id = ${userId}::uuid AND (mfa_last_step IS NULL OR mfa_last_step < ${step})`;
    return updated === 1;
  }

  private async matchTotp(secretEnc: Uint8Array, code: string): Promise<number | null> {
    const result = await verify({
      secret: decryptSecret(this.encryptionKey, secretEnc),
      token: code,
      epochTolerance: TOTP_EPOCH_TOLERANCE_SECONDS,
    });
    return result.valid && 'timeStep' in result ? result.timeStep : null;
  }

  private async stepUp(auth: AuthUser, password: string, context: RequestContext): Promise<StepUpUser> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.id },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        mfaEnabled: true,
        mfaSecretEnc: true,
        mfaPendingSecretEnc: true,
      },
    });
    const valid = await this.passwords.verify(user.passwordHash, password);
    await this.settle(
      user,
      await this.lockout.attempt(user, context, { type: 'LOGIN_FAILED', reason: 'step_up' }, () =>
        Promise.resolve(valid ? true : null),
      ),
    );
    return user;
  }

  private async settle<T>(user: { id: string }, outcome: AttemptOutcome<T>): Promise<T> {
    if (outcome.status === 'passed') {
      return outcome.value;
    }
    if (outcome.status === 'failed' && outcome.locked) {
      await this.prisma.$transaction((tx) => this.sessions.revokeAll(user.id, 'lockout', tx));
    }
    throw new ApiError('INVALID_CREDENTIALS');
  }
}
