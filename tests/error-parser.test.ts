import { describe, expect, it } from 'vitest';
import { parseBuildErrors } from '../shared/error-parser';

describe('parseBuildErrors', () => {
  it('explains out of memory errors and offers a fix', () => {
    const diagnostics = parseBuildErrors('java.lang.OutOfMemoryError: Java heap space');
    expect(diagnostics.find((item) => item.id === 'gradle-oom')?.fixable).toBe(true);
  });

  it('detects AndroidX and namespace failures', () => {
    const diagnostics = parseBuildErrors('Namespace not specified. android.useAndroidX=true required');
    expect(diagnostics.map((item) => item.id)).toEqual(expect.arrayContaining(['androidx', 'namespace']));
  });

  it('returns no diagnostics for successful logs', () => {
    expect(parseBuildErrors('BUILD SUCCESSFUL')).toEqual([]);
  });
});
