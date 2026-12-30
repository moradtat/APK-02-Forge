const IGNORED_DIRECTORIES = new Set([
  '.git',
  'node_modules',
  'build',
  '.gradle',
  '.dart_tool',
  '.idea',
  '__MACOSX'
]);

const IGNORED_FILES = new Set(['local.properties', '.DS_Store', 'Thumbs.db']);

export function normalizeRelativePath(input: string): string {
  return input
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

export function isSafeRelativePath(input: string): boolean {
  if (!input || input.includes('\0')) return false;
  const normalized = normalizeRelativePath(input);
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) return false;
  return normalized.split('/').every((segment) => segment !== '..' && segment.length > 0);
}

export function shouldIgnorePath(input: string): boolean {
  const normalized = normalizeRelativePath(input);
  const segments = normalized.split('/');
  const fileName = segments[segments.length - 1];
  if (segments.some((segment) => IGNORED_DIRECTORIES.has(segment))) return true;
  if (IGNORED_FILES.has(fileName)) return true;
  return /\.apk$/i.test(fileName);
}

export function looksLikeSecretPath(input: string): boolean {
  const normalized = normalizeRelativePath(input).toLowerCase();
  const fileName = normalized.split('/').pop() ?? normalized;
  return (
    fileName === '.env' ||
    fileName.startsWith('.env.') ||
    /\.(jks|keystore|p12|pfx|pem|key)$/.test(fileName) ||
    fileName === 'id_rsa' ||
    fileName === 'id_dsa' ||
    fileName === 'credentials' ||
    fileName === 'secrets.properties' ||
    /^service-account.*\.json$/.test(fileName)
  );
}

export function baseName(input: string): string {
  const normalized = normalizeRelativePath(input);
  return normalized.split('/').pop() ?? normalized;
}
