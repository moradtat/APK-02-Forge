export const PROJECT_TYPES = [
  'native-android',
  'flutter',
  'react-native',
  'expo',
  'capacitor',
  'cordova',
  'web'
] as const;

export type ProjectType = (typeof PROJECT_TYPES)[number];
export type BuildType = 'debug' | 'release';
export type Language = 'en' | 'fr' | 'ar';
export type Theme = 'light' | 'dark';

export interface DetectionResult {
  type: ProjectType;
  confidence: 'high' | 'medium' | 'low';
  reasons: string[];
}

export interface ProjectImportResult {
  id: string;
  projectDir: string;
  projectName: string;
  files: string[];
  detected: DetectionResult;
  warnings: string[];
  potentialSecrets: string[];
}

export interface AppSettings {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: string;
  language: Language;
  theme: Theme;
}

export interface RepositoryRequest {
  mode: 'create' | 'existing';
  repoName?: string;
  owner?: string;
  repo?: string;
}

export interface SigningRequest {
  keystorePath?: string;
  alias: string;
  keystorePassword: string;
  keyPassword: string;
}

export interface KeystoreGenerationRequest {
  alias: string;
  keystorePassword: string;
  keyPassword: string;
  appName?: string;
}

export interface GeneratedKeystore {
  keystorePath: string;
  alias: string;
}

export interface BuildRequest {
  project: ProjectImportResult;
  projectType: ProjectType;
  buildType: BuildType;
  repository: RepositoryRequest;
  settings: AppSettings;
  excludeSecrets: boolean;
  applyMetadata?: boolean;
  autoDeleteRepository?: boolean;
  signing?: SigningRequest;
}

export interface BuildRecord {
  id: string;
  projectName: string;
  projectType: ProjectType;
  repository: string;
  branch: string;
  runId?: number;
  runUrl?: string;
  status: 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  startedAt: string;
  finishedAt?: string;
  apkPath?: string;
  repositoryDeleted?: boolean;
  packageName?: string;
  versionName?: string;
  versionCode?: string;
  error?: string;
}

export interface JobProgress {
  id: number;
  name: string;
  status: string;
  conclusion?: string;
}

export interface BuildProgress {
  record: BuildRecord;
  jobs: JobProgress[];
  logs: string;
  elapsedSeconds: number;
}

export interface ErrorDiagnostic {
  id: string;
  title: string;
  explanation: string;
  fixable: boolean;
}

export interface GitHubUser {
  login: string;
  avatarUrl: string;
}

export interface DeviceFlowStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export interface BuildStartResult {
  record: BuildRecord;
  warnings: string[];
}

export interface DownloadResult {
  apkPath: string;
  sizeBytes: number;
  fileName: string;
  packageName?: string;
  versionName?: string;
  versionCode?: string;
  repositoryDeleted?: boolean;
  cleanupWarning?: string;
}

export interface Api {
  browseZip(): Promise<string | null>;
  browseFolder(): Promise<string | null>;
  getPathForFile(file: File): Promise<string>;
  importZip(zipPath: string): Promise<ProjectImportResult>;
  importFolder(folderPath: string): Promise<ProjectImportResult>;
  authenticatePat(token: string): Promise<GitHubUser>;
  startDeviceFlow(clientId: string): Promise<DeviceFlowStart>;
  pollDeviceFlow(clientId: string, deviceCode: string): Promise<GitHubUser | null>;
  githubStatus(): Promise<GitHubUser | null>;
  disconnect(): Promise<void>;
  startBuild(request: BuildRequest): Promise<BuildStartResult>;
  pollBuild(runId: number): Promise<BuildProgress | null>;
  cancelBuild(runId: number): Promise<void>;
  downloadApk(runId: number): Promise<DownloadResult>;
  getHistory(): Promise<BuildRecord[]>;
  autoFix(runId: number): Promise<BuildStartResult>;
  installAdb(apkPath: string): Promise<void>;
  generateIcons(sourcePath: string, projectDir: string): Promise<string[]>;
  generateKeystore(request: KeystoreGenerationRequest): Promise<GeneratedKeystore>;
  deleteBuildArtifacts(runId: number): Promise<void>;
  deleteBuildRepository(repository: string): Promise<void>;
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<void>;
  openExternal(url: string): Promise<void>;
  openPath(path: string): Promise<void>;
  showItemInFolder(path: string): Promise<void>;
}

declare global {
  interface Window {
    api: Api;
  }
}
