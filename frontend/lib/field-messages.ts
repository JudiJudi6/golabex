const FIELD_MESSAGES: Readonly<Record<string, string>> = {
  passwordTooShort: 'Use at least 12 characters.',
  passwordTooLong: 'Use at most 128 characters.',
  passwordTooCommon: 'This password is too common. Choose another one.',
  passwordContainsEmail: 'Do not include your email address in the password.',
  isEmail: 'Enter a valid email address.',
  matches: 'Use 3-40 letters, digits, spaces, dots, dashes or underscores.',
};

export function fieldMessage(code: string): string {
  return FIELD_MESSAGES[code] ?? 'Check this field.';
}

export function fieldErrors(fields: { field: string; code: string }[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const { field, code } of fields) {
    errors[field] ??= fieldMessage(code);
  }
  return errors;
}
