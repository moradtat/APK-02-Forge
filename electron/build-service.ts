import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseBuildErrors } from '../shared/error-parser';
import { readApkMetadata } from './apk-service';
import type {
  BuildProgress,
  BuildRecord,
  BuildRequest,
  BuildStartResult,
  DownloadResult
} from '../shared/types';
import {
  cancelWorkflowRun,
  createPrivateRepository,
  deleteRepository,
  deleteRunArtifacts,
  downloadApkArtifact,
  downloadJobLogs,
  findLatestDispatchedRun,
  getGitHubUser,
  getRepository,
  getWorkflowRun,
  listWorkflowJobs,
  pushProjectFiles,
  triggerWorkflow,
  uploadRepositorySecret
} from './github';
import { applyProjectMetadata, generateWorkflow, readProjectFiles, suggestedRepositoryName, safeExtractZip } from './project-service';

interface ActiveBuild {
  owner: string;
  repo: string;
  request: BuildRequest;
  logs: string;
}

const activeBuilds = new Map<number, ActiveBuild>();
let historyPath = path.join(os.tmpdir(), 'apk-cloud-builder-history.json');
let history: BuildRecord[] = [];
let historyLoaded = false;

export function initializeBuildService(userDataDir: string): void {
  historyPath = path.join(userDataDir, 'history.json');
  historyLoaded = false;
}

async function loadHistory(): Promise<void> {
  if (historyLoaded) return;
  try {
    history = JSON.parse(await fs.readFile(historyPath, 'utf8')) as BuildRecord[];
  } catch {
    history = [];
  }
  historyLoaded = true;
}

async function saveHistory(): Promise<void> {
  await fs.mkdir(path.dirname(historyPath), { recursive: true });
  await fs.writeFile(historyPath, JSON.stringify(history, null, 2), 'utf8');
}

async function updateRecord(record: BuildRecord): Promise<void> {
  await loadHistory();
  const index = history.findIndex((item) => item.id === record.id);
  if (index >= 0) history[index] = record;
  else history.push(record);
  await saveHistory();
}

function repositoryParts(record: BuildRecord): { owner: string; repo: string } {
  const [owner, repo] = record.repository.split('/');
  if (!owner || !repo) throw new Error('Build repository is invalid');
  return { owner, repo };
}

async function contextForRun(runId: number): Promise<{ owner: string; repo: string; record: BuildRecord }> {
  const active = activeBuilds.get(runId);
  if (active) {
    const record = history.find((item) => item.runId === runId);
    if (record) return { owner: active.owner, repo: active.repo, record };
  }
  await loadHistory();
  const record = history.find((item) => item.runId === runId);
  if (!record) throw new Error('Build not found');
  return { ...repositoryParts(record), record };
}

function statusFromRun(status: string, conclusion: string | null): BuildRecord['status'] {
  if (status === 'queued') return 'queued';
  if (status === 'in_progress') return 'in_progress';
  if (status === 'completed') {
    if (conclusion === 'success') return 'completed';
    if (conclusion === 'cancelled') return 'cancelled';
    return 'failed';
  }
  return 'in_progress';
}

async function waitForRun(owner: string, repo: string, branch: string) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const run = await findLatestDispatchedRun(owner, repo, branch);
    if (run) return run;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('The workflow was dispatched, but its run is not visible yet. Check the Actions tab.');
}

export async function startBuild(request: BuildRequest): Promise<BuildStartResult> {
  const user = await getGitHubUser();
  if (!user) throw new Error('Connect to GitHub first');

  let owner: string;
  let repo: string;
  if (request.repository.mode === 'create') {
    const repository = await createPrivateRepository(
      request.repository.repoName || suggestedRepositoryName(request.project.projectName)
    );
    owner = repository.owner;
    repo = repository.name;
  } else {
    if (!request.repository.owner || !request.repository.repo) throw new Error('Repository owner and name are required');
    const repository = await getRepository(request.repository.owner, request.repository.repo);
    if (!repository.private) throw new Error('Select a private repository; public uploads are not allowed');
    owner = repository.owner;
    repo = repository.name;
  }

  const metadataChanges = request.applyMetadata
    ? await applyProjectMetadata(request.project.projectDir, request.settings)
    : [];
  const batch = await readProjectFiles(request.project.projectDir, request.excludeSecrets);
  const workflow = await generateWorkflow(request.projectType, request.settings);
  const files = batch.files.filter((file) => file.path !== '.github/workflows/build-apk.yml');
  files.push({ path: '.github/workflows/build-apk.yml', data: Buffer.from(workflow, 'utf8') });
  const pushed = await pushProjectFiles(owner, repo, files);

  if (request.signing?.keystorePath) {
    const keystore = await fs.readFile(request.signing.keystorePath);
    await uploadRepositorySecret(owner, repo, 'KEYSTORE_BASE64', keystore.toString('base64'));
    await uploadRepositorySecret(owner, repo, 'KEYSTORE_ALIAS', request.signing.alias);
    await uploadRepositorySecret(owner, repo, 'KEYSTORE_PASSWORD', request.signing.keystorePassword);
    await uploadRepositorySecret(owner, repo, 'KEY_PASSWORD', request.signing.keyPassword);
  }

  await triggerWorkflow({
    owner,
    repo,
    branch: pushed.branch,
    buildType: request.buildType,
    projectType: request.projectType,
    settings: request.settings
  });
  const run = await waitForRun(owner, repo, pushed.branch);
  const record: BuildRecord = {
    id: String(run.id),
    projectName: request.project.projectName,
    projectType: request.projectType,
    repository: `${owner}/${repo}`,
    branch: pushed.branch,
    runId: run.id,
    runUrl: run.html_url,
    status: 'queued',
    startedAt: new Date().toISOString()
  };
  activeBuilds.set(run.id, { owner, repo, request, logs: '' });
  await updateRecord(record);
  const warnings = [...batch.warnings];
  if (metadataChanges.length > 0) {
    warnings.push(`Updated project metadata: ${metadataChanges.join(', ')}`);
  }
  return { record, warnings };
}

export async function pollBuild(runId: number): Promise<BuildProgress | null> {
  const { owner, repo, record: existing } = await contextForRun(runId);
  const active = activeBuilds.get(runId);
  const run = await getWorkflowRun(owner, repo, runId);
  const jobs = await listWorkflowJobs(owner, repo, runId);
  const logParts = await Promise.all(
    jobs.slice(0, 5).map(async (job: { id: number }) => {
      try {
        return await downloadJobLogs(owner, repo, job.id);
      } catch {
        return '';
      }
    })
  );
  const logs = logParts.join('\n').slice(-20000);
  if (active) active.logs = logs;
  const status = statusFromRun(run.status ?? 'queued', run.conclusion ?? null);
  const record: BuildRecord = {
    ...existing,
    status,
    runUrl: run.html_url,
    finishedAt: status === 'completed' || status === 'failed' || status === 'cancelled'
      ? new Date().toISOString()
      : existing.finishedAt,
    error: status === 'failed' ? 'The GitHub Actions build failed' : undefined
  };
  await updateRecord(record);
  const started = Date.parse(run.run_started_at ?? record.startedAt);
  const end = status === 'in_progress' || status === 'queued' ? Date.now() : Date.parse(run.updated_at);
  return {
    record,
    jobs: jobs.map((job: { id: number; name: string; status: string; conclusion: string | null }) => ({
      id: job.id,
      name: job.name,
      status: job.status,
      conclusion: job.conclusion ?? undefined
    })),
    logs,
    elapsedSeconds: Number.isFinite(started) && Number.isFinite(end) ? Math.max(0, Math.round((end - started) / 1000)) : 0
  };
}

export async function cancelBuild(runId: number): Promise<void> {
  const { owner, repo, record } = await contextForRun(runId);
  await cancelWorkflowRun(owner, repo, runId);
  await updateRecord({ ...record, status: 'cancelled', finishedAt: new Date().toISOString() });
}

async function findApk(directory: string): Promise<string | null> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = await findApk(fullPath);
      if (nested) return nested;
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.apk')) {
      return fullPath;
    }
  }
  return null;
}

export async function downloadApk(runId: number, outputFolder: string): Promise<DownloadResult> {
  const { owner, repo } = await contextForRun(runId);
  const archive = await downloadApkArtifact(owner, repo, runId);
  const temp = path.join(os.tmpdir(), `apk-cloud-builder-artifact-${randomUUID()}`);
  const zipPath = path.join(temp, 'artifact.zip');
  await fs.mkdir(temp, { recursive: true });
  await fs.writeFile(zipPath, archive);
  const extraction = path.join(temp, 'extracted');
  await safeExtractZip(zipPath, extraction);
  const apk = await findApk(extraction);
  if (!apk) throw new Error('The artifact does not contain an APK');
  const fileName = path.basename(apk);
  const target = path.join(outputFolder, fileName);
  await fs.copyFile(apk, target);
  const stat = await fs.stat(target);
  let metadata: ReturnType<typeof readApkMetadata> = {};
  try {
    metadata = readApkMetadata(target);
  } catch {
    metadata = {};
  }
  const record = history.find((item) => item.runId === runId);
  let repositoryDeleted = false;
  let cleanupWarning: string | undefined;
  if (activeBuilds.get(runId)?.request.autoDeleteRepository) {
    try {
      await deleteRepository(owner, repo);
      activeBuilds.delete(runId);
      repositoryDeleted = true;
    } catch (error) {
      cleanupWarning = error instanceof Error ? error.message : String(error);
    }
  }
  if (record) {
    await updateRecord({
      ...record,
      apkPath: target,
      repositoryDeleted,
      packageName: metadata.packageName,
      versionName: metadata.versionName,
      versionCode: metadata.versionCode
    });
  }
  return { apkPath: target, sizeBytes: stat.size, fileName, ...metadata, repositoryDeleted, cleanupWarning };
}

export async function getHistory(): Promise<BuildRecord[]> {
  await loadHistory();
  return [...history].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function deleteBuildArtifacts(runId: number): Promise<void> {
  const { owner, repo } = await contextForRun(runId);
  await deleteRunArtifacts(owner, repo, runId);
}

export async function deleteBuildRepository(repository: string): Promise<void> {
  const [owner, repo] = repository.split('/');
  if (!owner || !repo) throw new Error('Repository is invalid');
  await deleteRepository(owner, repo);
}

export async function autoFixBuild(runId: number): Promise<BuildStartResult> {
  const active = activeBuilds.get(runId);
  if (!active) throw new Error('The original project is no longer available for auto-fix');
  if (!active.logs) await pollBuild(runId);
  const diagnostics = parseBuildErrors(active.logs);
  const fix = diagnostics.find((diagnostic) => diagnostic.fixable);
  if (!fix) throw new Error('No safe automatic fix is available for these errors');
  const gradleProperties = path.join(active.request.project.projectDir, 'gradle.properties');
  let content = '';
  try {
    content = await fs.readFile(gradleProperties, 'utf8');
  } catch {
    content = '';
  }
  if (fix.id === 'gradle-oom' && !content.includes('org.gradle.jvmargs')) {
    content += `${content.endsWith('\n') || !content ? '' : '\n'}org.gradle.jvmargs=-Xmx4g -Dfile.encoding=UTF-8\n`;
  }
  if (fix.id === 'androidx') {
    if (!content.includes('android.useAndroidX=true')) content += `${content.endsWith('\n') || !content ? '' : '\n'}android.useAndroidX=true\n`;
    if (!content.includes('android.enableJetifier=true')) content += `android.enableJetifier=true\n`;
  }
  await fs.writeFile(gradleProperties, content, 'utf8');
  return startBuild({
    ...active.request,
    repository: { mode: 'existing', owner: active.owner, repo: active.repo }
  });
}
