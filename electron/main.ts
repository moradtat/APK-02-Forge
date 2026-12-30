import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'node:child_process';
import path from 'node:path';
import {
  authenticateWithPat,
  disconnectGitHub,
  getGitHubUser,
  pollDeviceFlow,
  startDeviceFlow
} from './github';
import { importFolder, importZip } from './project-service';
import {
  autoFixBuild,
  cancelBuild,
  deleteBuildArtifacts,
  deleteBuildRepository,
  downloadApk,
  getHistory,
  initializeBuildService,
  pollBuild,
  startBuild
} from './build-service';
import { getSettings, initializeSettings, saveSettings } from './settings';
import { generateIconDensities } from './icon-service';
import { generateKeystore, validateKeystoreOptions } from './keystore-service';
import type { KeystoreGenerationRequest } from '../shared/types';

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 900,
    minHeight: 650,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://localhost:5173') && !url.startsWith('file://')) {
      event.preventDefault();
    }
  });
  if (process.env.NODE_ENV === 'development') {
    void window.loadURL('http://localhost:5173');
  } else {
    void window.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
}

app.whenReady().then(() => {
  initializeBuildService(app.getPath('userData'));
  initializeSettings(app.getPath('userData'));

  ipcMain.handle('dialog:zip', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'ZIP archives', extensions: ['zip'] }]
    });
    return result.filePaths[0] ?? null;
  });
  ipcMain.handle('dialog:folder', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    return result.filePaths[0] ?? null;
  });
  ipcMain.handle('project:importZip', async (_event, zipPath: string) => importZip(zipPath));
  ipcMain.handle('project:importFolder', async (_event, folderPath: string) => importFolder(folderPath));
  ipcMain.handle('github:pat', async (_event, token: string) => authenticateWithPat(token));
  ipcMain.handle('github:device-start', async (_event, clientId: string) => startDeviceFlow(clientId));
  ipcMain.handle('github:device-poll', async (_event, clientId: string, deviceCode: string) =>
    pollDeviceFlow(clientId, deviceCode)
  );
  ipcMain.handle('github:status', async () => getGitHubUser());
  ipcMain.handle('github:disconnect', async () => disconnectGitHub());
  ipcMain.handle('build:start', async (_event, request) => startBuild(request));
  ipcMain.handle('build:poll', async (_event, runId: number) => pollBuild(runId));
  ipcMain.handle('build:cancel', async (_event, runId: number) => cancelBuild(runId));
  ipcMain.handle('build:download', async (_event, runId: number) => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory'],
      title: 'Choose a folder for the APK'
    });
    const outputFolder = result.filePaths[0];
    if (!outputFolder) throw new Error('Download canceled');
    return downloadApk(runId, outputFolder);
  });
  ipcMain.handle('build:history', async () => getHistory());
  ipcMain.handle('build:autoFix', async (_event, runId: number) => autoFixBuild(runId));
  ipcMain.handle('adb:install', async (_event, apkPath: string) => {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('adb', ['install', '-r', apkPath], { stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
      child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
      child.on('error', (error) => reject(new Error(`ADB is unavailable: ${error.message}`)));
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(output || `ADB exited with code ${code}`));
      });
    });
  });
  ipcMain.handle('build:deleteArtifacts', async (_event, runId: number) => deleteBuildArtifacts(runId));
  ipcMain.handle('build:deleteRepository', async (_event, repository: string) => deleteBuildRepository(repository));
  ipcMain.handle('icons:generate', async (_event, sourcePath: string, projectDir: string) =>
    generateIconDensities(sourcePath, projectDir)
  );
  ipcMain.handle('keystore:generate', async (_event, request: KeystoreGenerationRequest) => {
    validateKeystoreOptions(request);
    const safeAlias = request.alias.replace(/[^a-zA-Z0-9_-]/g, '_') || 'release';
    const result = await dialog.showSaveDialog({
      title: 'Generate a release keystore',
      defaultPath: path.join(app.getPath('home'), `${safeAlias}.jks`),
      filters: [{ name: 'Java keystore', extensions: ['jks', 'keystore'] }]
    });
    if (!result.filePath) throw new Error('Keystore generation canceled');
    return generateKeystore({ ...request, outputPath: result.filePath });
  });
  ipcMain.handle('settings:get', async () => getSettings());
  ipcMain.handle('settings:save', async (_event, settings) => saveSettings(settings));
  ipcMain.handle('shell:external', async (_event, url: string) => {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') throw new Error('Only HTTPS links can be opened');
    await shell.openExternal(parsed.toString());
  });
  ipcMain.handle('shell:openPath', async (_event, targetPath: string) => shell.openPath(targetPath));
  ipcMain.handle('shell:showItem', async (_event, targetPath: string) => shell.showItemInFolder(targetPath));

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
