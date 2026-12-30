import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { detectProject } from '../shared/project-detection';
import {
  updateCapacitorMetadata,
  updateExpoMetadata,
  updateGradleMetadata,
  updateManifestMetadata,
  updatePubspecMetadata,
  updateStringsMetadata,
  type ProjectMetadataValues
} from '../shared/project-metadata';
import {
  baseName,
  isSafeRelativePath,
  looksLikeSecretPath,
  normalizeRelativePath,
  shouldIgnorePath
} from '../shared/path-utils';
import type { AppSettings, ProjectImportResult, ProjectType } from '../shared/types';
import type { PushFile } from './github';

export interface ProjectFileBatch {
  files: PushFile[];
  warnings: string[];
}

const MAX_FILE_SIZE = 100 * 1024 * 1024;

function temporaryDirectory(): string {
  return path.join(os.tmpdir(), `apk-cloud-builder-${randomUUID()}`);
}

function safeDestination(destination: string, entryName: string): string {
  const normalized = normalizeRelativePath(entryName);
  if (!isSafeRelativePath(normalized)) throw new Error(`Unsafe ZIP entry: ${entryName}`);
  const target = path.resolve(destination, normalized);
  const root = path.resolve(destination);
  if (!target.startsWith(`${root}${path.sep}`) && target !== root) {
    throw new Error(`ZIP entry escapes extraction folder: ${entryName}`);
  }
  return target;
}

export async function safeExtractZip(zipPath: string, destination: string): Promise<void> {
  const zip = new AdmZip(zipPath);
  await fs.mkdir(destination, { recursive: true });
  for (const entry of zip.getEntries()) {
    const target = safeDestination(destination, entry.entryName);
    const mode = (entry.attr >> 16) & 0o170000;
    if (mode === 0o120000) throw new Error(`Symbolic links are not allowed in ZIP files: ${entry.entryName}`);
    if (entry.isDirectory) {
      await fs.mkdir(target, { recursive: true });
      continue;
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, entry.getData());
  }
}

async function copyFolder(source: string, destination: string, relative = ''): Promise<void> {
  const sourcePath = path.join(source, relative);
  const targetPath = path.join(destination, relative);
  const entries = await fs.readdir(sourcePath, { withFileTypes: true });
  await fs.mkdir(targetPath, { recursive: true });
  for (const entry of entries) {
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (shouldIgnorePath(childRelative)) continue;
    const childSource = path.join(source, childRelative);
    const stat = await fs.lstat(childSource);
    if (stat.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      await copyFolder(source, destination, childRelative);
    } else if (entry.isFile()) {
      await fs.copyFile(childSource, path.join(destination, childRelative));
      await fs.chmod(path.join(destination, childRelative), stat.mode);
    }
  }
}

async function resolveProjectRoot(directory: string): Promise<string> {
  const entries = (await fs.readdir(directory, { withFileTypes: true })).filter(
    (entry) => entry.name !== '.DS_Store' && entry.name !== '__MACOSX'
  );
  if (entries.length === 1 && entries[0].isDirectory()) {
    return resolveProjectRoot(path.join(directory, entries[0].name));
  }
  return directory;
}

async function listFiles(root: string, relative = ''): Promise<string[]> {
  const directory = path.join(root, relative);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (shouldIgnorePath(childRelative)) continue;
    const fullPath = path.join(root, childRelative);
    const stat = await fs.lstat(fullPath);
    if (stat.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(root, childRelative)));
    } else if (entry.isFile()) {
      files.push(normalizeRelativePath(childRelative));
    }
  }
  return files.sort();
}

async function inspectProject(
  id: string,
  projectDir: string,
  projectName: string
): Promise<ProjectImportResult> {
  const files = await listFiles(projectDir);
  let packageJson: string | undefined;
  try {
    packageJson = await fs.readFile(path.join(projectDir, 'package.json'), 'utf8');
  } catch {
    packageJson = undefined;
  }
  const warnings: string[] = [];
  const potentialSecrets = files.filter(looksLikeSecretPath);
  if (potentialSecrets.length > 0) {
    warnings.push(`Potential secrets detected: ${potentialSecrets.join(', ')}`);
  }
  return {
    id,
    projectDir,
    projectName,
    files,
    detected: detectProject(files, packageJson),
    warnings,
    potentialSecrets
  };
}

function cleanProjectName(input: string): string {
  const cleaned = baseName(input)
    .replace(/\.zip$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'android-project';
}

export async function importZip(zipPath: string): Promise<ProjectImportResult> {
  const staging = temporaryDirectory();
  const extraction = path.join(staging, 'extracted');
  await safeExtractZip(zipPath, extraction);
  const projectDir = await resolveProjectRoot(extraction);
  return inspectProject(randomUUID(), projectDir, cleanProjectName(zipPath));
}

export async function importFolder(folderPath: string): Promise<ProjectImportResult> {
  const stat = await fs.stat(folderPath);
  if (!stat.isDirectory()) throw new Error('Selected folder is not a directory');
  const staging = temporaryDirectory();
  const extraction = path.join(staging, 'project');
  await copyFolder(folderPath, extraction);
  const projectDir = await resolveProjectRoot(extraction);
  return inspectProject(randomUUID(), projectDir, cleanProjectName(folderPath));
}

export async function readProjectFiles(
  projectDir: string,
  excludeSecrets = false
): Promise<ProjectFileBatch> {
  const files: PushFile[] = [];
  const warnings: string[] = [];
  for (const relative of await listFiles(projectDir)) {
    if (excludeSecrets && looksLikeSecretPath(relative)) continue;
    const fullPath = path.join(projectDir, relative);
    const stat = await fs.stat(fullPath);
    if (stat.size > MAX_FILE_SIZE) {
      warnings.push(`Skipped ${relative}: files larger than 100 MB are not supported by GitHub`);
      continue;
    }
    files.push({ path: relative, data: await fs.readFile(fullPath) });
  }
  return { files, warnings };
}

export async function applyProjectMetadata(
  projectDir: string,
  values: ProjectMetadataValues
): Promise<string[]> {
  const changed: string[] = [];
  for (const relative of await listFiles(projectDir)) {
    const fileName = baseName(relative);
    let update: ((content: string) => string) | undefined;
    if (/\.gradle(\.kts)?$/.test(fileName)) {
      update = (content) => updateGradleMetadata(content, values);
    } else if (fileName === 'AndroidManifest.xml') {
      update = (content) => updateManifestMetadata(content, values);
    } else if (fileName === 'strings.xml') {
      update = (content) => updateStringsMetadata(content, values.appName);
    } else if (fileName === 'pubspec.yaml') {
      update = (content) => updatePubspecMetadata(content, values);
    } else if (fileName === 'app.json') {
      update = (content) => updateExpoMetadata(content, values);
    } else if (/^capacitor\.config\.(ts|js|json)$/.test(fileName)) {
      update = (content) => updateCapacitorMetadata(content, values);
    }
    if (!update) continue;
    const fullPath = path.join(projectDir, relative);
    const original = await fs.readFile(fullPath, 'utf8');
    const updated = update(original);
    if (updated !== original) {
      await fs.writeFile(fullPath, updated, 'utf8');
      changed.push(relative);
    }
  }
  return changed;
}

function workflowsDirectory(): string {
  const candidates = [
    process.env.APK_BUILDER_WORKFLOWS_DIR,
    (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
      ? path.join((process as NodeJS.Process & { resourcesPath: string }).resourcesPath, 'workflows')
      : undefined,
    path.resolve(__dirname, '../../workflows'),
    path.resolve(process.cwd(), 'workflows')
  ].filter((candidate): candidate is string => Boolean(candidate));
  const match = candidates.find((candidate) => existsSync(candidate));
  if (!match) throw new Error('Workflow templates are missing from the installation');
  return match;
}

const TEMPLATE_FILES: Record<ProjectType, string> = {
  'native-android': 'native-android.yml',
  flutter: 'flutter.yml',
  'react-native': 'react-native.yml',
  expo: 'expo.yml',
  capacitor: 'capacitor.yml',
  cordova: 'cordova.yml',
  web: 'web.yml'
};

export async function generateWorkflow(projectType: ProjectType, settings: AppSettings): Promise<string> {
  const templatePath = path.join(workflowsDirectory(), TEMPLATE_FILES[projectType]);
  let workflow = await fs.readFile(templatePath, 'utf8');
  const replacements: Record<string, string> = {
    __APP_NAME__: settings.appName,
    __PACKAGE_ID__: settings.packageId,
    __VERSION_NAME__: settings.versionName,
    __VERSION_CODE__: settings.versionCode
  };
  for (const [placeholder, value] of Object.entries(replacements)) {
    workflow = workflow.split(placeholder).join(value);
  }
  return workflow;
}

export function suggestedRepositoryName(projectName: string): string {
  const safe = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'project';
  return `apk-build-${safe}-${Date.now().toString(36)}`;
}
