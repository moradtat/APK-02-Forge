import type { Octokit } from 'octokit' with { 'resolution-mode': 'import' };
import sodium from 'libsodium-wrappers';
import { deleteGitHubToken, readGitHubToken, saveGitHubToken } from './secure-store';
import type { GitHubUser } from '../shared/types';
import { isSafeRelativePath } from '../shared/path-utils';

export interface PushFile {
  path: string;
  data: Buffer;
}

export interface RepositoryInfo {
  owner: string;
  name: string;
  defaultBranch: string;
  private: boolean;
}

let client: Octokit | null = null;

function toGitHubUser(data: { login: string; avatar_url: string }): GitHubUser {
  return { login: data.login, avatarUrl: data.avatar_url };
}

function statusOf(error: unknown): number {
  return typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status ?? 0)
    : 0;
}

async function makeClient(token: string): Promise<Octokit> {
  const { Octokit: OctokitConstructor } = await import('octokit');
  return new OctokitConstructor({ auth: token });
}

async function createClient(token: string): Promise<Octokit> {
  const octokit = await makeClient(token);
  const { data } = await octokit.rest.users.getAuthenticated();
  client = octokit;
  return octokit;
}

export async function authenticateWithPat(token: string): Promise<GitHubUser> {
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error('GitHub token is empty');
  const octokit = await makeClient(cleanToken);
  const { data } = await octokit.rest.users.getAuthenticated();
  client = octokit;
  await saveGitHubToken(cleanToken);
  return toGitHubUser(data);
}

export async function getGitHubUser(): Promise<GitHubUser | null> {
  try {
    const token = client ? null : await readGitHubToken();
    if (!client && !token) return null;
    const octokit = client ?? (await createClient(token as string));
    const { data } = await octokit.rest.users.getAuthenticated();
    return toGitHubUser(data);
  } catch {
    client = null;
    return null;
  }
}

export async function disconnectGitHub(): Promise<void> {
  client = null;
  await deleteGitHubToken();
}

function requireClient(): Octokit {
  if (!client) throw new Error('Connect to GitHub first');
  return client;
}

export async function startDeviceFlow(clientId: string): Promise<{
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}> {
  const response = await fetch('https://github.com/login/device/code', {
    method: 'POST',
    headers: { accept: 'application/json' },
    body: new URLSearchParams({ client_id: clientId.trim(), scope: 'repo workflow' })
  });
  const data = (await response.json()) as Record<string, string | number>;
  if (!response.ok) throw new Error(String(data.error_description ?? data.error ?? 'Device flow failed'));
  return {
    deviceCode: String(data.device_code),
    userCode: String(data.user_code),
    verificationUri: String(data.verification_uri),
    expiresIn: Number(data.expires_in),
    interval: Number(data.interval ?? 5)
  };
}

export async function pollDeviceFlow(clientId: string, deviceCode: string): Promise<GitHubUser | null> {
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json' },
    body: new URLSearchParams({
      client_id: clientId.trim(),
      device_code: deviceCode,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
    })
  });
  const data = (await response.json()) as Record<string, string>;
  if (data.error === 'authorization_pending') return null;
  if (data.error === 'slow_down') return null;
  if (data.error || !data.access_token) {
    throw new Error(data.error_description ?? data.error ?? 'Device authorization failed');
  }
  return authenticateWithPat(data.access_token);
}

export async function getRepository(owner: string, repo: string): Promise<RepositoryInfo> {
  const { data } = await requireClient().rest.repos.get({ owner, repo });
  return {
    owner: data.owner.login,
    name: data.name,
    defaultBranch: data.default_branch,
    private: data.private
  };
}

export async function createPrivateRepository(name: string): Promise<RepositoryInfo> {
  const safeName = name
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  if (!safeName) throw new Error('Repository name is empty');
  const { data } = await requireClient().rest.repos.createForAuthenticatedUser({
    name: safeName,
    private: true,
    auto_init: true,
    description: 'Android APK built with APK Cloud Builder'
  });
  return {
    owner: data.owner.login,
    name: data.name,
    defaultBranch: data.default_branch,
    private: data.private
  };
}

export async function pushProjectFiles(
  owner: string,
  repo: string,
  files: PushFile[],
  requestedBranch?: string
): Promise<{ branch: string; commit: string }> {
  const octokit = requireClient();
  const repository = await getRepository(owner, repo);
  const branch = requestedBranch ?? repository.defaultBranch;
  let baseCommit: string | null = null;
  let baseTree: string | undefined;
  let existingRef = false;

  try {
    const ref = await octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
    baseCommit = ref.data.object.sha;
    existingRef = true;
    const commit = await octokit.rest.git.getCommit({ owner, repo, commit_sha: baseCommit });
    baseTree = commit.data.tree.sha;
  } catch (error) {
    if (statusOf(error) !== 404) throw error;
  }

  const treeEntries: Array<{
    path: string;
    mode: '100644' | '100755';
    type: 'blob';
    sha: string;
  }> = [];

  for (const file of files) {
    if (!isSafeRelativePath(file.path)) throw new Error(`Unsafe project path: ${file.path}`);
    const binary = file.data.includes(0);
    const blob = await octokit.rest.git.createBlob({
      owner,
      repo,
      content: binary ? file.data.toString('base64') : file.data.toString('utf8'),
      encoding: binary ? 'base64' : 'utf-8'
    });
    const executable = /(^|\/)(gradlew|[^/]+\.sh)$/.test(file.path);
    treeEntries.push({
      path: file.path,
      mode: executable ? '100755' : '100644',
      type: 'blob',
      sha: blob.data.sha
    });
  }

  const tree = await octokit.rest.git.createTree({
    owner,
    repo,
    base_tree: baseTree,
    tree: treeEntries
  });
  const commit = await octokit.rest.git.createCommit({
    owner,
    repo,
    message: 'Update project from APK Cloud Builder',
    tree: tree.data.sha,
    parents: baseCommit ? [baseCommit] : []
  });

  if (existingRef && baseCommit) {
    await octokit.rest.git.updateRef({
      owner,
      repo,
      ref: `heads/${branch}`,
      sha: commit.data.sha,
      force: false
    });
  } else {
    await octokit.rest.git.createRef({
      owner,
      repo,
      ref: `refs/heads/${branch}`,
      sha: commit.data.sha
    });
  }

  return { branch, commit: commit.data.sha };
}

export async function triggerWorkflow(input: {
  owner: string;
  repo: string;
  branch: string;
  buildType: string;
  projectType: string;
  settings: {
    appName: string;
    packageId: string;
    versionName: string;
    versionCode: string;
  };
}): Promise<void> {
  const inputs: Record<string, string> = {
    build_type: input.buildType,
    project_type: input.projectType,
    java_version: '17',
    flutter_version: '3.24.0',
    node_version: '20',
    app_name: input.settings.appName,
    package_id: input.settings.packageId,
    version_name: input.settings.versionName,
    version_code: input.settings.versionCode
  };
  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await requireClient().rest.actions.createWorkflowDispatch({
        owner: input.owner,
        repo: input.repo,
        workflow_id: 'build-apk.yml',
        ref: input.branch,
        inputs
      });
      return;
    } catch (error) {
      lastError = error;
      if (statusOf(error) !== 404 && statusOf(error) !== 422) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  throw lastError;
}

export async function getWorkflowRun(owner: string, repo: string, runId: number) {
  const { data } = await requireClient().rest.actions.getWorkflowRun({ owner, repo, run_id: runId });
  return data;
}

export async function findLatestDispatchedRun(
  owner: string,
  repo: string,
  branch: string
): Promise<{ id: number; html_url: string } | null> {
  const { data } = await requireClient().rest.actions.listWorkflowRunsForRepo({
    owner,
    repo,
    event: 'workflow_dispatch',
    per_page: 10
  });
  const run = data.workflow_runs.find((item: { head_branch: string | null }) => item.head_branch === branch);
  return run ? { id: run.id, html_url: run.html_url } : null;
}

export async function listWorkflowJobs(owner: string, repo: string, runId: number) {
  const { data } = await requireClient().rest.actions.listJobsForWorkflowRun({
    owner,
    repo,
    run_id: runId
  });
  return data.jobs;
}

export async function downloadJobLogs(owner: string, repo: string, jobId: number): Promise<string> {
  const response = await requireClient().request(
    'GET /repos/{owner}/{repo}/actions/jobs/{job_id}/logs',
    { owner, repo, job_id: jobId }
  );
  if (typeof response.data === 'string') return response.data;
  if (response.data instanceof ArrayBuffer) return Buffer.from(response.data).toString('utf8');
  return '';
}

export async function cancelWorkflowRun(owner: string, repo: string, runId: number): Promise<void> {
  await requireClient().rest.actions.cancelWorkflowRun({ owner, repo, run_id: runId });
}

export async function downloadApkArtifact(owner: string, repo: string, runId: number): Promise<Buffer> {
  const octokit = requireClient();
  const { data } = await octokit.rest.actions.listWorkflowRunArtifacts({ owner, repo, run_id: runId });
  const artifact =
    data.artifacts.find((item: { name: string }) => /apk/i.test(item.name) && !/logs/i.test(item.name)) ??
    data.artifacts.find((item: { name: string }) => !/logs/i.test(item.name));
  if (!artifact) throw new Error('No APK artifact was produced by this run');
  const response = await octokit.rest.actions.downloadArtifact({
    owner,
    repo,
    artifact_id: artifact.id,
    archive_format: 'zip'
  });
  return Buffer.from(response.data as ArrayBuffer);
}

export async function uploadRepositorySecret(
  owner: string,
  repo: string,
  secretName: string,
  value: string
): Promise<void> {
  const octokit = requireClient();
  const { data: publicKey } = await octokit.rest.actions.getRepoPublicKey({ owner, repo });
  await sodium.ready;
  const encrypted = sodium.crypto_box_seal(
    Buffer.from(value, 'utf8'),
    Buffer.from(publicKey.key, 'base64')
  );
  await octokit.rest.actions.createOrUpdateRepoSecret({
    owner,
    repo,
    secret_name: secretName,
    encrypted_value: Buffer.from(encrypted).toString('base64'),
    key_id: publicKey.key_id
  });
}

export async function deleteRepository(owner: string, repo: string): Promise<void> {
  await requireClient().rest.repos.delete({ owner, repo });
}

export async function deleteArtifact(owner: string, repo: string, artifactId: number): Promise<void> {
  await requireClient().rest.actions.deleteArtifact({ owner, repo, artifact_id: artifactId });
}

export async function deleteRunArtifacts(owner: string, repo: string, runId: number): Promise<void> {
  const octokit = requireClient();
  const { data } = await octokit.rest.actions.listWorkflowRunArtifacts({ owner, repo, run_id: runId });
  for (const artifact of data.artifacts as Array<{ id: number }>) {
    await deleteArtifact(owner, repo, artifact.id);
  }
}
