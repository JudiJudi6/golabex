import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import type { RequestContext } from '../common/http/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type AttemptOutcome, LockoutService } from './lockout.service.js';
import { PasswordsService } from './passwords.service.js';
import { SessionsService } from './sessions.service.js';

export type StepUpUser = {
  id: string;
  email: string;
  passwordHash: string;
  mfaEnabled: boolean;
  mfaSecretEnc: Uint8Array<ArrayBuffer> | null;
  mfaPendingSecretEnc: Uint8Array<ArrayBuffer> | null;
};

@Injectable()
export class StepUpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly lockout: LockoutService,
  ) {}

  async confirmPassword(auth: AuthUser, password: string, context: RequestContext): Promise<StepUpUser> {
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

  async settle<T>(user: { id: string }, outcome: AttemptOutcome<T>): Promise<T> {
    if (outcome.status === 'passed') {
      return outcome.value;
    }
    if (outcome.status === 'failed' && outcome.locked) {
      await this.prisma.$transaction((tx) => this.sessions.revokeAll(user.id, 'lockout', tx));
    }
    throw new ApiError('INVALID_CREDENTIALS');
  }
}
