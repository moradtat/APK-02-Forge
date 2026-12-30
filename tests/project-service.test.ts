import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterEach, describe, expect, it } from 'vitest';
import { importFolder, safeExtractZip } from '../electron/project-service';

const temporaryFolders: string[] = [];

async function temporaryFolder(): Promise<string> {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'apk-builder-test-'));
  temporaryFolders.push(folder);
  return folder;
}

afterEach(async () => {
  await Promise.all(temporaryFolders.splice(0).map((folder) => fs.rm(folder, { recursive: true, force: true })));
});

describe('project service', () => {
  it('extracts ZIP files without allowing zip slip', async () => {
    const folder = await temporaryFolder();
    const zipPath = path.join(folder, 'project.zip');
    const zip = new AdmZip();
    zip.addFile('safe/file.txt', Buffer.from('safe'));
    const unsafeEntry = zip.addFile('escape.txt', Buffer.from('unsafe'));
    unsafeEntry.entryName = '../escape.txt';
    zip.writeZip(zipPath);
    await expect(safeExtractZip(zipPath, path.join(folder, 'out'))).rejects.toThrow('Unsafe ZIP entry');
  });

  it('imports a nested folder and ignores generated files', async () => {
    const folder = await temporaryFolder();
    const source = path.join(folder, 'source');
    await fs.mkdir(path.join(source, 'wrapper', 'app'), { recursive: true });
    await fs.mkdir(path.join(source, 'wrapper', 'node_modules'), { recursive: true });
    await fs.writeFile(path.join(source, 'wrapper', 'settings.gradle'), 'rootProject.name="demo"');
    await fs.writeFile(path.join(source, 'wrapper', 'app', 'build.gradle'), 'plugins { id "com.android.application" }');
    await fs.writeFile(path.join(source, 'wrapper', 'node_modules', 'junk.js'), 'junk');
    const result = await importFolder(source);
    expect(result.projectName).toBe('source');
    expect(result.files).toEqual(['app/build.gradle', 'settings.gradle']);
    expect(result.detected.type).toBe('native-android');
  });
});
