import { describe, expect, it } from 'vitest';
import { validateKeystoreOptions } from '../electron/keystore-service';

describe('validateKeystoreOptions', () => {
  it('requires an alias and passwords of at least six characters', () => {
    expect(() => validateKeystoreOptions({ alias: '', keystorePassword: '123456', keyPassword: '123456' })).toThrow('alias');
    expect(() => validateKeystoreOptions({ alias: 'release', keystorePassword: '123', keyPassword: '123456' })).toThrow('6 characters');
    expect(() => validateKeystoreOptions({ alias: 'release', keystorePassword: '123456', keyPassword: '123' })).toThrow('6 characters');
  });

  it('accepts valid options', () => {
    expect(() => validateKeystoreOptions({ alias: 'release', keystorePassword: '123456', keyPassword: '654321' })).not.toThrow();
  });
});
