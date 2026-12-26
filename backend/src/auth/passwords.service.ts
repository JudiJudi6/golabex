import { randomBytes } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { hash, needsRehash, verify } from 'argon2';
import { Semaphore } from '../common/semaphore.js';
import { ARGON2_MAX_CONCURRENCY, ARGON2_MAX_QUEUE, ARGON2_OPTIONS } from './auth.constants.js';

@Injectable()
export class PasswordsService implements OnModuleInit {
  private readonly semaphore = new Semaphore(ARGON2_MAX_CONCURRENCY, ARGON2_MAX_QUEUE);
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS);
  }

  hash(password: string): Promise<string> {
    return this.semaphore.run(() => hash(password, ARGON2_OPTIONS));
  }

  verify(passwordHash: string, password: string): Promise<boolean> {
    return this.semaphore.run(() => verify(passwordHash, password));
  }

  async verifyAgainstDummy(password: string): Promise<void> {
    await this.verify(this.dummyHash, password);
  }

  needsRehash(passwordHash: string): boolean {
    return needsRehash(passwordHash, ARGON2_OPTIONS);
  }
}
