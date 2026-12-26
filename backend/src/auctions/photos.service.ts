import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AfterCommit } from '../common/after-commit.js';
import type { AuthUser } from '../common/auth/auth-user.js';
import { ApiError } from '../common/errors/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { lockingTransaction } from '../prisma/locking-transaction.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PHOTO_FIELD, PHOTO_LIMIT } from './auctions.constants.js';
import { lockEditableAuction } from './editable-auction.js';
import { toWebp } from './image.js';
import { StorageService } from './storage.service.js';

export type UploadedFile = { buffer: Buffer };

export type PhotoView = { id: string; url: string | null };

@Injectable()
export class PhotosService {
  private readonly logger = new Logger(PhotosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly afterCommit: AfterCommit,
  ) {}

  async add(user: AuthUser, auctionId: string, files: UploadedFile[]): Promise<PhotoView[]> {
    if (files.length === 0) {
      throw new ApiError('VALIDATION_FAILED', [{ field: PHOTO_FIELD, code: 'required' }]);
    }
    await lockingTransaction(this.prisma, (tx) => this.assertRoom(tx, auctionId, user.id, files.length));
    const images = await this.transcode(files);
    const storageKeys = await this.uploadAll(auctionId, images);
    try {
      await lockingTransaction(this.prisma, async (tx) => {
        const position = await this.assertRoom(tx, auctionId, user.id, storageKeys.length);
        const created = await Promise.all(
          storageKeys.map((storageKey, index) =>
            tx.auctionPhoto.create({ data: { auctionId, storageKey, position: position + index }, select: { id: true } }),
          ),
        );
        await tx.auctionRevision.create({
          data: { auctionId, actorId: user.id, changes: { photosAdded: created.map((photo) => photo.id) } },
        });
      });
    } catch (error) {
      await this.discard(storageKeys);
      throw error;
    }
    return this.list(auctionId);
  }

  async remove(user: AuthUser, auctionId: string, photoId: string): Promise<void> {
    const storageKey = await lockingTransaction(this.prisma, async (tx) => {
      await lockEditableAuction(tx, auctionId, user.id);
      const photo = await tx.auctionPhoto.findFirst({ where: { id: photoId, auctionId }, select: { storageKey: true } });
      if (photo === null) {
        throw new ApiError('NOT_FOUND');
      }
      await tx.auctionPhoto.delete({ where: { id: photoId } });
      await tx.auctionRevision.create({ data: { auctionId, actorId: user.id, changes: { photoRemoved: photoId } } });
      return photo.storageKey;
    });
    this.afterCommit.run('photo.remove', () => this.discard([storageKey]));
  }

  private async assertRoom(tx: Prisma.TransactionClient, auctionId: string, sellerId: string, adding: number): Promise<number> {
    await lockEditableAuction(tx, auctionId, sellerId);
    const existing = await tx.auctionPhoto.aggregate({ where: { auctionId }, _count: true, _max: { position: true } });
    if (existing._count + adding > PHOTO_LIMIT) {
      throw new ApiError('PHOTO_LIMIT', undefined, { limit: PHOTO_LIMIT, existing: existing._count });
    }
    return (existing._max.position ?? 0) + 1;
  }

  private async transcode(files: UploadedFile[]): Promise<Buffer[]> {
    const images: Buffer[] = [];
    for (const [index, file] of files.entries()) {
      const image = await toWebp(file.buffer);
      if (image === null) {
        throw new ApiError('UNSUPPORTED_IMAGE', [{ field: `${PHOTO_FIELD}[${index}]`, code: 'UNSUPPORTED_IMAGE' }]);
      }
      images.push(image);
    }
    return images;
  }

  private async uploadAll(auctionId: string, images: Buffer[]): Promise<string[]> {
    const storageKeys: string[] = [];
    try {
      for (const image of images) {
        const storageKey = `${auctionId}/${randomUUID()}.webp`;
        storageKeys.push(storageKey);
        await this.storage.upload(storageKey, image);
      }
    } catch (error) {
      await this.discard(storageKeys);
      throw error;
    }
    return storageKeys;
  }

  private async discard(storageKeys: string[]): Promise<void> {
    if (!(await this.storage.remove(storageKeys))) {
      this.logger.warn({ storageKeys }, 'Storage objects left behind');
    }
  }

  private async list(auctionId: string): Promise<PhotoView[]> {
    const photos = await this.prisma.auctionPhoto.findMany({
      where: { auctionId },
      select: { id: true, storageKey: true },
      orderBy: { position: 'asc' },
    });
    const urls = await this.storage.signedUrls(photos.map((photo) => photo.storageKey));
    return photos.map((photo) => ({ id: photo.id, url: urls.get(photo.storageKey) ?? null }));
  }
}
