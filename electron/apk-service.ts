import AdmZip from 'adm-zip';
import { parseApkMetadata, type ApkMetadata } from '../shared/apk-metadata';

export function readApkMetadata(apkPath: string): ApkMetadata {
  const zip = new AdmZip(apkPath);
  const manifest = zip.getEntry('AndroidManifest.xml');
  if (!manifest) return {};
  return parseApkMetadata(manifest.getData());
}
