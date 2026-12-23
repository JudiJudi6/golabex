import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';
import { PASSWORD_INPUT_MAX_LENGTH, TOKEN_PATTERN } from './auth.constants.js';

const EMAIL_MAX_LENGTH = 254;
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
