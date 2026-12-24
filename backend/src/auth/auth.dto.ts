import { IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQueryDto } from '../common/http/pagination.js';
import { Trim } from '../common/http/trim.js';
import { SINGLE_LINE_TEXT_PATTERN } from '../common/security.constants.js';
import { UserRole, UserStatus } from '../generated/prisma/client.js';
import {
  DISPLAY_NAME_PATTERN,
  EMAIL_MAX_LENGTH,
  PASSWORD_INPUT_MAX_LENGTH,
  SECOND_FACTOR_INPUT_MAX_LENGTH,
  SECOND_FACTOR_INPUT_PATTERN,
  TOKEN_PATTERN,
  TOTP_CODE_PATTERN,
  USER_SEARCH_MAX_LENGTH,
} from './auth.constants.js';

export class EmailDto {
  @IsEmail()
  @MaxLength(EMAIL_MAX_LENGTH)
  email!: string;
}

export class RegisterDto extends EmailDto {
  @Trim()
  @IsString()
  @Matches(DISPLAY_NAME_PATTERN)
  displayName!: string;

  @IsString()
  @MaxLength(PASSWORD_INPUT_MAX_LENGTH)
  password!: string;
}

export class LoginDto extends EmailDto {
  @IsString()
  @MaxLength(PASSWORD_INPUT_MAX_LENGTH)
  password!: string;
}

export class TokenDto {
  @IsString()
  @Matches(TOKEN_PATTERN)
  token!: string;
}

export class ResetPasswordDto extends TokenDto {
  @IsString()
  @MaxLength(PASSWORD_INPUT_MAX_LENGTH)
  newPassword!: string;
}

export class CurrentPasswordDto {
  @IsString()
  @MaxLength(PASSWORD_INPUT_MAX_LENGTH)
  currentPassword!: string;
}

export class ProfileDto {
  @Trim()
  @IsString()
  @Matches(DISPLAY_NAME_PATTERN)
  displayName!: string;
}

export class PasswordChangeDto extends CurrentPasswordDto {
  @IsString()
  @MaxLength(PASSWORD_INPUT_MAX_LENGTH)
  newPassword!: string;
}

export class MfaEnableDto extends CurrentPasswordDto {
  @IsString()
  @Matches(TOTP_CODE_PATTERN)
  code!: string;
}

export class MfaDisableDto extends CurrentPasswordDto {
  @IsString()
  @MaxLength(SECOND_FACTOR_INPUT_MAX_LENGTH)
  @Matches(SECOND_FACTOR_INPUT_PATTERN)
  code!: string;
}

export class MfaVerifyDto {
  @IsString()
  @MaxLength(SECOND_FACTOR_INPUT_MAX_LENGTH)
  @Matches(SECOND_FACTOR_INPUT_PATTERN)
  code!: string;
}

export class UsersQueryDto extends PageQueryDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(USER_SEARCH_MAX_LENGTH)
  @Matches(SINGLE_LINE_TEXT_PATTERN)
  q?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}
