import { useEffect, useState, type DragEvent } from 'react';
import {
  PROJECT_TYPES,
  type AppSettings,
  type BuildProgress,
  type BuildRecord,
  type BuildRequest,
  type BuildType,
  type DeviceFlowStart,
  type DownloadResult,
  type ErrorDiagnostic,
  type GitHubUser,
  type ProjectImportResult,
  type ProjectType
} from '../shared/types';
import { parseBuildErrors } from '../shared/error-parser';
import { translations } from './i18n';

const DEFAULT_SETTINGS: AppSettings = {
  appName: 'My App',
  packageId: 'com.example.app',
  versionName: '1.0.0',
  versionCode: '1',
  language: 'en',
  theme: 'dark'
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [pat, setPat] = useState('');
  const [clientId, setClientId] = useState('');
  const [device, setDevice] = useState<DeviceFlowStart | null>(null);
  const [project, setProject] = useState<ProjectImportResult | null>(null);
  const [projectType, setProjectType] = useState<ProjectType>('native-android');
  const [repoMode, setRepoMode] = useState<'create' | 'existing'>('create');
  const [repoName, setRepoName] = useState('');
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('');
  const [buildType, setBuildType] = useState<BuildType>('debug');
  const [excludeSecrets, setExcludeSecrets] = useState(true);
  const [applyMetadata, setApplyMetadata] = useState(false);
  const [autoDeleteRepository, setAutoDeleteRepository] = useState(false);
  const [signingEnabled, setSigningEnabled] = useState(false);
  const [keystorePath, setKeystorePath] = useState('');
  const [iconPath, setIconPath] = useState('');
  const [alias, setAlias] = useState('');
  const [keystorePassword, setKeystorePassword] = useState('');
  const [keyPassword, setKeyPassword] = useState('');
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [history, setHistory] = useState<BuildRecord[]>([]);
  const [download, setDownload] = useState<DownloadResult | null>(null);
  const [diagnostics, setDiagnostics] = useState<ErrorDiagnostic[]>([]);
  const [buildWarnings, setBuildWarnings] = useState<string[]>([]);

  const t = (key: string): string =>
    translations[settings.language][key] ?? translations.en[key] ?? key;

  useEffect(() => {
    void Promise.all([window.api.githubStatus(), window.api.getSettings(), window.api.getHistory()])
      .then(([currentUser, currentSettings, currentHistory]) => {
        setUser(currentUser);
        setSettings(currentSettings);
        setHistory(currentHistory);
      })
      .catch((reason: unknown) => setError(messageOf(reason)));
  }, []);

  useEffect(() => {
    document.documentElement.lang = settings.language;
    document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.language, settings.theme]);

  useEffect(() => {
    if (!device) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      void window.api
        .pollDeviceFlow(clientId, device.deviceCode)
        .then((currentUser) => {
          if (currentUser && !cancelled) {
            setUser(currentUser);
            setDevice(null);
            setError('');
          }
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(messageOf(reason));
        });
    }, Math.max(2, device.interval) * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [clientId, device]);

  const runId = progress?.record.runId;
  const runStatus = progress?.record.status;

  useEffect(() => {
    if (!runId || (runStatus !== 'queued' && runStatus !== 'in_progress')) return;
    const timer = window.setInterval(() => {
      void window.api.pollBuild(runId).then((next) => {
        if (!next) return;
        setProgress(next);
        setDiagnostics(next.record.status === 'failed' ? parseBuildErrors(next.logs) : []);
        void window.api.getHistory().then(setHistory);
      }).catch((reason: unknown) => setError(messageOf(reason)));
    }, 3000);
    return () => window.clearInterval(timer);
  }, [runId, runStatus]);

  function updateSettings(patch: Partial<AppSettings>): void {
    setSettings((current) => {
      const next = { ...current, ...patch };
      void window.api.saveSettings(next);
      return next;
    });
  }

  async function applyImport(loader: () => Promise<ProjectImportResult>): Promise<void> {
    setBusy('import');
    setError('');
    try {
      const result = await loader();
      setProject(result);
      setProjectType(result.detected.type);
      setProgress(null);
      setDownload(null);
      setDiagnostics([]);
      setBuildWarnings([]);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function browseZip(): Promise<void> {
    const selected = await window.api.browseZip();
    if (selected) await applyImport(() => window.api.importZip(selected));
  }

  async function browseFolder(): Promise<void> {
    const selected = await window.api.browseFolder();
    if (selected) await applyImport(() => window.api.importFolder(selected));
  }

  async function dropFile(event: DragEvent<HTMLDivElement>): Promise<void> {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (!file) return;
    const filePath = await window.api.getPathForFile(file);
    if (file.name.toLowerCase().endsWith('.zip')) {
      await applyImport(() => window.api.importZip(filePath));
    } else {
      await applyImport(() => window.api.importFolder(filePath));
    }
  }

  async function connectPat(): Promise<void> {
    setBusy('auth');
    setError('');
    try {
      setUser(await window.api.authenticatePat(pat));
      setPat('');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function beginDeviceFlow(): Promise<void> {
    setBusy('auth');
    setError('');
    try {
      setDevice(await window.api.startDeviceFlow(clientId));
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(): Promise<void> {
    await window.api.disconnect();
    setUser(null);
    setDevice(null);
  }

  async function handleStartBuild(): Promise<void> {
    if (!project) return;
    setBusy('build');
    setError('');
    setDownload(null);
    setDiagnostics([]);
    setBuildWarnings([]);
    try {
      if (signingEnabled && buildType === 'release' && !keystorePath) {
        throw new Error('Choose a keystore file for release signing');
      }
      const request: BuildRequest = {
        project,
        projectType,
        buildType,
        repository: repoMode === 'create'
          ? { mode: 'create', repoName: repoName || undefined }
          : { mode: 'existing', owner, repo },
        settings,
        excludeSecrets,
        applyMetadata,
        autoDeleteRepository,
        signing: signingEnabled && buildType === 'release'
          ? { keystorePath, alias, keystorePassword, keyPassword }
          : undefined
      };
      const result = await window.api.startBuild(request);
      setProgress({ record: result.record, jobs: [], logs: '', elapsedSeconds: 0 });
      setBuildWarnings(result.warnings);
      setHistory(await window.api.getHistory());
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel(): Promise<void> {
    if (!runId) return;
    setBusy('cancel');
    try {
      await window.api.cancelBuild(runId);
      if (progress) setProgress({ ...progress, record: { ...progress.record, status: 'cancelled' } });
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleDownload(): Promise<void> {
    if (!runId) return;
    setBusy('download');
    setError('');
    try {
      const result = await window.api.downloadApk(runId);
      setDownload(result);
      if (progress) {
        setProgress({ ...progress, record: { ...progress.record, apkPath: result.apkPath } });
      }
    } catch (reason) {
      setError(messageOf(reason) === 'Download canceled' ? t('cancelDownload') : messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleAdb(): Promise<void> {
    if (!download) return;
    setBusy('adb');
    setError('');
    try {
      await window.api.installAdb(download.apkPath);
      setInfo(t('adbDone'));
      setError('');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerateIcons(): Promise<void> {
    if (!project || !iconPath) return;
    setBusy('icons');
    setError('');
    try {
      const files = await window.api.generateIcons(iconPath, project.projectDir);
      setInfo(`${t('iconsGenerated')}: ${files.length}`);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleGenerateKeystore(): Promise<void> {
    setBusy('keystore');
    setError('');
    try {
      const result = await window.api.generateKeystore({
        alias,
        keystorePassword,
        keyPassword,
        appName: settings.appName
      });
      setKeystorePath(result.keystorePath);
      setAlias(result.alias);
      setInfo(t('keystoreBackupWarning'));
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteArtifacts(record: BuildRecord): Promise<void> {
    if (!record.runId || !window.confirm(t('confirmDelete'))) return;
    setBusy('cleanup');
    try {
      await window.api.deleteBuildArtifacts(record.runId);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteRepository(record: BuildRecord): Promise<void> {
    if (!window.confirm(t('confirmDelete'))) return;
    setBusy('cleanup');
    try {
      await window.api.deleteBuildRepository(record.repository);
      setHistory((current) => current.filter((item) => item.id !== record.id));
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  async function handleAutoFix(): Promise<void> {
    if (!runId) return;
    setBusy('fix');
    setError('');
    try {
      const result = await window.api.autoFix(runId);
      setProgress({ record: result.record, jobs: [], logs: '', elapsedSeconds: 0 });
      setDiagnostics([]);
      setBuildWarnings(result.warnings);
      setHistory(await window.api.getHistory());
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(null);
    }
  }

  const active = runStatus === 'queued' || runStatus === 'in_progress';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>{t('appName')}</h1>
          <p>{t('tagline')}</p>
        </div>
        <div className="topbar-controls">
          <select aria-label={t('language')} value={settings.language} onChange={(event) => updateSettings({ language: event.target.value as AppSettings['language'] })}>
            <option value="en">English</option>
            <option value="fr">Français</option>
            <option value="ar">العربية</option>
          </select>
          <select aria-label={t('theme')} value={settings.theme} onChange={(event) => updateSettings({ theme: event.target.value as AppSettings['theme'] })}>
            <option value="dark">{t('dark')}</option>
            <option value="light">{t('light')}</option>
          </select>
          {user ? (
            <div className="account">
              <span>{t('connectedAs')} <strong>{user.login}</strong></span>
              <button className="secondary" onClick={() => void disconnect()}>{t('disconnect')}</button>
            </div>
          ) : null}
        </div>
      </header>

      {!noticeAccepted ? (
        <div className="notice">
          <span>{t('securityNotice')}</span>
          <button onClick={() => setNoticeAccepted(true)}>{t('acceptNotice')}</button>
        </div>
      ) : null}

      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      {info ? <div className="success-banner" role="status">{info}</div> : null}

      <div className="layout">
        <main>
          <section className="card">
            <h2>{t('connectGitHub')}</h2>
            {user ? (
              <p className="success">{t('connectedAs')} {user.login}</p>
            ) : (
              <div className="auth-grid">
                <label>
                  {t('personalToken')}
                  <input type="password" value={pat} onChange={(event) => setPat(event.target.value)} autoComplete="off" />
                </label>
                <button className="secondary" disabled={!pat || busy !== null} onClick={() => void connectPat()}>{t('connectGitHub')}</button>
                <div className="divider"><span>{t('deviceFlow')}</span></div>
                <label>
                  {t('oauthClientId')}
                  <input value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder="Iv1..." />
                </label>
                <button className="secondary" disabled={!clientId || busy !== null} onClick={() => void beginDeviceFlow()}>{t('startDeviceFlow')}</button>
                {device ? (
                  <div className="device-code">
                    <strong>{device.userCode}</strong>
                    <span>{t('enterCode')}</span>
                    <button className="link" onClick={() => void window.api.openExternal(device.verificationUri)}>{device.verificationUri}</button>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <section className="card">
            <h2>{t('importProject')}</h2>
            <div className="drop-zone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => void dropFile(event)}>
              <p>{t('dropZone')}</p>
              <div className="button-row">
                <button className="secondary" onClick={() => void browseZip()}>{t('browseZip')}</button>
                <button className="secondary" onClick={() => void browseFolder()}>{t('browseFolder')}</button>
              </div>
            </div>
            {busy === 'import' ? <p>Importing...</p> : null}
            {project ? (
              <div className="project-summary">
                <p><strong>{project.projectName}</strong> · {project.files.length} files</p>
                <p>{t('detectedType')}: <strong>{project.detected.type}</strong> ({project.detected.confidence})</p>
                <label>
                  {t('overrideType')}
                  <select value={projectType} onChange={(event) => setProjectType(event.target.value as ProjectType)}>
                    {PROJECT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </label>
                {project.warnings.length > 0 ? (
                  <ul className="warning-list">
                    {project.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                ) : null}
              </div>
            ) : <p className="muted">{t('noProject')}</p>}
          </section>

          {project ? (
            <section className="card">
              <h2>{t('repository')}</h2>
              <div className="button-row">
                <label className="radio"><input type="radio" checked={repoMode === 'create'} onChange={() => setRepoMode('create')} />{t('createPrivate')}</label>
                <label className="radio"><input type="radio" checked={repoMode === 'existing'} onChange={() => setRepoMode('existing')} />{t('useExisting')}</label>
              </div>
              {repoMode === 'create' ? (
                <label>{t('repoName')}<input value={repoName} onChange={(event) => setRepoName(event.target.value)} placeholder="apk-build-my-app" /></label>
              ) : (
                <div className="form-grid">
                  <label>{t('owner')}<input value={owner} onChange={(event) => setOwner(event.target.value)} /></label>
                  <label>{t('repo')}<input value={repo} onChange={(event) => setRepo(event.target.value)} /></label>
                </div>
              )}
              <div className="form-grid">
                <label>{t('buildType')}
                  <select value={buildType} onChange={(event) => setBuildType(event.target.value as BuildType)}>
                    <option value="debug">{t('debug')}</option>
                    <option value="release">{t('release')}</option>
                  </select>
                </label>
                <label className="checkbox"><input type="checkbox" checked={excludeSecrets} onChange={(event) => setExcludeSecrets(event.target.checked)} />{t('excludeSecrets')}</label>
              </div>
              <label className="checkbox"><input type="checkbox" checked={applyMetadata} onChange={(event) => setApplyMetadata(event.target.checked)} />{t('applyMetadata')}</label>
              <label className="checkbox"><input type="checkbox" checked={autoDeleteRepository} onChange={(event) => setAutoDeleteRepository(event.target.checked)} />{t('autoDeleteRepository')}</label>

              <h3>{t('appSettings')}</h3>
              <div className="form-grid">
                <label>{t('appNameField')}<input value={settings.appName} onChange={(event) => updateSettings({ appName: event.target.value })} /></label>
                <label>{t('packageId')}<input value={settings.packageId} onChange={(event) => updateSettings({ packageId: event.target.value })} /></label>
                <label>{t('versionName')}<input value={settings.versionName} onChange={(event) => updateSettings({ versionName: event.target.value })} /></label>
                <label>{t('versionCode')}<input value={settings.versionCode} onChange={(event) => updateSettings({ versionCode: event.target.value })} /></label>
              </div>
              <label>{t('iconImage')}<input type="file" accept="image/*" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void window.api.getPathForFile(file).then(setIconPath);
              }} /></label>
              <button className="secondary" disabled={!iconPath || busy !== null} onClick={() => void handleGenerateIcons()}>{t('generateIcons')}</button>

              <label className="checkbox"><input type="checkbox" checked={signingEnabled} onChange={(event) => setSigningEnabled(event.target.checked)} />{t('signing')}</label>
              {signingEnabled ? (
                <div className="form-grid">
                  <label>{t('keystore')}<input type="file" onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void window.api.getPathForFile(file).then(setKeystorePath);
                  }} /></label>
                  <button className="secondary" disabled={busy !== null} onClick={() => void handleGenerateKeystore()}>{t('generateKeystore')}</button>
                  <label>{t('alias')}<input value={alias} onChange={(event) => setAlias(event.target.value)} /></label>
                  <label>{t('keystorePassword')}<input type="password" value={keystorePassword} onChange={(event) => setKeystorePassword(event.target.value)} /></label>
                  <label>{t('keyPassword')}<input type="password" value={keyPassword} onChange={(event) => setKeyPassword(event.target.value)} /></label>
                </div>
              ) : null}

              <button className="primary large" disabled={!noticeAccepted || busy !== null || (repoMode === 'existing' && (!owner || !repo))} onClick={() => void handleStartBuild()}>
                {t('startBuild')}
              </button>
            </section>
          ) : null}

          {progress ? (
            <section className="card">
              <div className="section-heading">
                <h2>{t('building')}</h2>
                <span className={`status ${progress.record.status}`}>{progress.record.status} · {progress.elapsedSeconds}s</span>
              </div>
              <p>{progress.record.repository} · {progress.record.runUrl ? <button className="link" onClick={() => void window.api.openExternal(progress.record.runUrl ?? '')}>GitHub Actions</button> : null}</p>
              {buildWarnings.length > 0 ? (
                <ul className="warning-list">
                  {buildWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              ) : null}
              <div className="button-row">
                {active ? <button className="danger" onClick={() => void handleCancel()}>{t('cancel')}</button> : null}
                {progress.record.status === 'completed' ? <button className="primary" onClick={() => void handleDownload()}>{t('downloadApk')}</button> : null}
              </div>
              {jobsList(progress)}
              <h3>{t('logs')}</h3>
              <pre className="logs">{progress.logs || 'Waiting for logs...'}</pre>
              {diagnostics.length > 0 ? (
                <div className="diagnostics">
                  {diagnostics.map((diagnostic) => (
                    <div key={diagnostic.id} className="diagnostic">
                      <strong>{diagnostic.title}</strong>
                      <p>{diagnostic.explanation}</p>
                      {diagnostic.fixable ? <button className="secondary" onClick={() => void handleAutoFix()}>{t('autoFix')}</button> : null}
                    </div>
                  ))}
                </div>
              ) : null}
              {download ? (
                <div className="download-result">
                  <strong>{t('downloadReady')}: {download.fileName} ({formatBytes(download.sizeBytes)})</strong>
                  {download.packageName || download.versionName || download.versionCode ? (
                    <p>
                      {download.packageName ? <span><strong>{t('packageId')}:</strong> {download.packageName}<br /></span> : null}
                      {download.versionName ? <span><strong>{t('versionName')}:</strong> {download.versionName}<br /></span> : null}
                      {download.versionCode ? <span><strong>{t('versionCode')}:</strong> {download.versionCode}</span> : null}
                    </p>
                  ) : null}
                  {download.repositoryDeleted ? <p className="success">{t('repositoryDeleted')}</p> : null}
                  {download.cleanupWarning ? <p className="warning-list">{t('repositoryCleanupFailed')}: {download.cleanupWarning}</p> : null}
                  <div className="button-row">
                    <button className="secondary" onClick={() => void window.api.showItemInFolder(download.apkPath)}>{t('openFolder')}</button>
                    <button className="secondary" onClick={() => void navigator.clipboard.writeText(download.apkPath)}>{t('copyPath')}</button>
                    <button className="secondary" disabled={busy !== null} onClick={() => void handleAdb()}>{t('installAdb')}</button>
                  </div>
                  <code>{download.apkPath}</code>
                </div>
              ) : null}
            </section>
          ) : null}
        </main>

        <aside className="card history">
          <h2>{t('history')}</h2>
          {history.length === 0 ? <p className="muted">{t('noHistory')}</p> : (
            <ul>
              {history.map((record) => (
                <li key={record.id}>
                  <div>
                    <strong>{record.projectName}</strong>
                    <span>{record.projectType} · {new Date(record.startedAt).toLocaleString()}</span>
                    {record.packageName ? <span>{record.packageName}{record.versionName ? ` · ${record.versionName}` : ''}{record.versionCode ? ` (${record.versionCode})` : ''}</span> : null}
                    <span className={`status ${record.status}`}>{record.status}</span>
                  </div>
                  {record.runUrl ? <button className="link" onClick={() => void window.api.openExternal(record.runUrl ?? '')}>Actions</button> : null}
                  {record.status === 'completed' && record.runId ? <button className="link" onClick={() => {
                    setProgress({ record, jobs: [], logs: '', elapsedSeconds: 0 });
                  }}>APK</button> : null}
                  <div className="button-row">
                    {record.runId ? <button className="link" disabled={busy !== null} onClick={() => void handleDeleteArtifacts(record)}>{t('deleteArtifacts')}</button> : null}
                    {!record.repositoryDeleted ? <button className="link" disabled={busy !== null} onClick={() => void handleDeleteRepository(record)}>{t('deleteRepository')}</button> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

function jobsList(progress: BuildProgress) {
  if (progress.jobs.length === 0) return null;
  return (
    <ul className="jobs">
      {progress.jobs.map((job) => <li key={job.id}>{job.name}: {job.status} {job.conclusion ?? ''}</li>)}
    </ul>
  );
}
