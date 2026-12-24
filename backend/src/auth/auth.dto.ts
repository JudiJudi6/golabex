import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';
import {
  EMAIL_MAX_LENGTH,
  PASSWORD_INPUT_MAX_LENGTH,
  SECOND_FACTOR_INPUT_MAX_LENGTH,
  SECOND_FACTOR_INPUT_PATTERN,
  TOKEN_PATTERN,
  TOTP_CODE_PATTERN,
} from './auth.constants.js';

const DISPLAY_NAME_PATTERN = /^[\p{L}\p{N} _.-]{3,40}$/u;

export class EmailDto {
  @IsEmail()
  @MaxLength(EMAIL_MAX_LENGTH)
  email!: string;
}

export class RegisterDto extends EmailDto {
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
