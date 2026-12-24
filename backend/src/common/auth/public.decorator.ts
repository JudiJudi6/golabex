import { applyDecorators, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
export const OPTIONAL_SESSION = 'optionalSession';

export const Public = () => SetMetadata(IS_PUBLIC, true);
export const OptionalSession = () => applyDecorators(SetMetadata(IS_PUBLIC, true), SetMetadata(OPTIONAL_SESSION, true));
