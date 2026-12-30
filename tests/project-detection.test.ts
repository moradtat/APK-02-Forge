import { describe, expect, it } from 'vitest';
import { detectProject } from '../shared/project-detection';

describe('detectProject', () => {
  it('detects native Android Gradle projects', () => {
    expect(detectProject(['settings.gradle', 'app/build.gradle', 'gradlew']).type).toBe('native-android');
  });

  it('detects Flutter projects', () => {
    expect(detectProject(['pubspec.yaml', 'android/app/build.gradle']).type).toBe('flutter');
  });

  it('detects React Native projects', () => {
    expect(detectProject(['package.json', 'android/app/src/main/AndroidManifest.xml']).type).toBe('react-native');
  });

  it('detects Expo projects', () => {
    expect(detectProject(['package.json', 'app.json', 'index.js']).type).toBe('expo');
  });

  it('detects Capacitor projects', () => {
    expect(detectProject(['package.json', 'capacitor.config.ts', 'www/index.html']).type).toBe('capacitor');
  });

  it('detects Cordova projects', () => {
    expect(detectProject(['package.json', 'config.xml']).type).toBe('cordova');
  });

  it('detects plain web projects', () => {
    expect(detectProject(['index.html', 'assets/app.js']).type).toBe('web');
  });

  it('uses package dependencies when marker folders are absent', () => {
    const manifest = JSON.stringify({ dependencies: { expo: '~52.0.0' } });
    expect(detectProject(['package.json', 'index.js'], manifest).type).toBe('expo');
    const capacitor = JSON.stringify({ dependencies: { '@capacitor/core': '^7.0.0' } });
    expect(detectProject(['package.json', 'src/index.ts'], capacitor).type).toBe('capacitor');
  });

  it('normalizes Windows paths', () => {
    expect(detectProject(['project\\settings.gradle', 'project\\app\\build.gradle']).type).toBe('native-android');
  });
});
