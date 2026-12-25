import { SetMetadata } from '@nestjs/common';

export const SKIP_ORIGIN_CHECK = 'skipOriginCheck';

export const SkipOriginCheck = (): MethodDecorator => SetMetadata(SKIP_ORIGIN_CHECK, true);
