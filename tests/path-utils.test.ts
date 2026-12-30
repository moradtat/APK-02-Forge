import { describe, expect, it } from 'vitest';
import { isSafeRelativePath, looksLikeSecretPath, shouldIgnorePath } from '../shared/path-utils';

describe('path utilities', () => {
  it('accepts normal Unicode and spaced paths', () => {
    expect(isSafeRelativePath('My Projects/ Café/app file.gradle')).toBe(true);
  });

  it('rejects zip slip and absolute paths', () => {
    expect(isSafeRelativePath('../escape.txt')).toBe(false);
    expect(isSafeRelativePath('/etc/passwd')).toBe(false);
    expect(isSafeRelativePath('C:\\Windows\\system32')).toBe(false);
  });

  it('ignores generated and local files', () => {
    expect(shouldIgnorePath('node_modules/package/index.js')).toBe(true);
    expect(shouldIgnorePath('app/build/output.apk')).toBe(true);
    expect(shouldIgnorePath('local.properties')).toBe(true);
    expect(shouldIgnorePath('app/src/main/MainActivity.java')).toBe(false);
  });

  it('detects likely secret files', () => {
    expect(looksLikeSecretPath('.env')).toBe(true);
    expect(looksLikeSecretPath('signing/release.jks')).toBe(true);
    expect(looksLikeSecretPath('src/main/java/App.java')).toBe(false);
  });
});
