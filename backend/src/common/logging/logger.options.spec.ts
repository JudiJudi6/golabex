import { type LoggerOptions, pino } from 'pino';
import { loggerOptions } from './logger.options.js';

describe('Log redaction', () => {
  function logged(entry: object): string {
    let output = '';
    const { redact } = loggerOptions.pinoHttp as LoggerOptions;
    pino({ redact }, { write: (line: string) => (output += line) }).info(entry);
    return output;
  }

  it.each(['password', 'currentPassword', 'newPassword', 'token', 'code', 'secret'])('V35 replaces %s in a logged object', (field) => {
    const output = logged({ body: { [field]: 'canary-value', email: 'kept@example.test' } });
    expect(output).not.toContain('canary-value');
    expect(output).toContain('[REDACTED]');
    expect(output).toContain('kept@example.test');
  });

  it.each([
    ['req', 'cookie'],
    ['req', 'authorization'],
    ['req', 'stripe-signature'],
    ['res', 'set-cookie'],
  ])('V35 replaces the %s header %s', (part, header) => {
    expect(logged({ [part]: { headers: { [header]: 'canary-value' } } })).not.toContain('canary-value');
  });
});
