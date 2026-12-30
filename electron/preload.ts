import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AppSettings, BuildRequest, KeystoreGenerationRequest } from '../shared/types';

contextBridge.exposeInMainWorld('api', {
  browseZip: () => ipcRenderer.invoke('dialog:zip'),
  browseFolder: () => ipcRenderer.invoke('dialog:folder'),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  importZip: (zipPath: string) => ipcRenderer.invoke('project:importZip', zipPath),
  importFolder: (folderPath: string) => ipcRenderer.invoke('project:importFolder', folderPath),
  authenticatePat: (token: string) => ipcRenderer.invoke('github:pat', token),
  startDeviceFlow: (clientId: string) => ipcRenderer.invoke('github:device-start', clientId),
  pollDeviceFlow: (clientId: string, deviceCode: string) =>
    ipcRenderer.invoke('github:device-poll', clientId, deviceCode),
  githubStatus: () => ipcRenderer.invoke('github:status'),
  disconnect: () => ipcRenderer.invoke('github:disconnect'),
  startBuild: (request: BuildRequest) => ipcRenderer.invoke('build:start', request),
  pollBuild: (runId: number) => ipcRenderer.invoke('build:poll', runId),
  cancelBuild: (runId: number) => ipcRenderer.invoke('build:cancel', runId),
  downloadApk: (runId: number) => ipcRenderer.invoke('build:download', runId),
  getHistory: () => ipcRenderer.invoke('build:history'),
  autoFix: (runId: number) => ipcRenderer.invoke('build:autoFix', runId),
  installAdb: (apkPath: string) => ipcRenderer.invoke('adb:install', apkPath),
  generateIcons: (sourcePath: string, projectDir: string) => ipcRenderer.invoke('icons:generate', sourcePath, projectDir),
  generateKeystore: (request: KeystoreGenerationRequest) => ipcRenderer.invoke('keystore:generate', request),
  deleteBuildArtifacts: (runId: number) => ipcRenderer.invoke('build:deleteArtifacts', runId),
  deleteBuildRepository: (repository: string) => ipcRenderer.invoke('build:deleteRepository', repository),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: AppSettings) => ipcRenderer.invoke('settings:save', settings),
  openExternal: (url: string) => ipcRenderer.invoke('shell:external', url),
  openPath: (path: string) => ipcRenderer.invoke('shell:openPath', path),
  showItemInFolder: (path: string) => ipcRenderer.invoke('shell:showItem', path)
});
