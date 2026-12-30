import { describe, expect, it } from 'vitest';
import {
  updateCapacitorMetadata,
  updateExpoMetadata,
  updateGradleMetadata,
  updateManifestMetadata,
  updatePubspecMetadata,
  updateStringsMetadata
} from '../shared/project-metadata';

const values = {
  appName: 'Demo & App',
  packageId: 'com.example.updated',
  versionName: '2.0.0',
  versionCode: '20'
};

describe('project metadata updates', () => {
  it('updates Groovy and Kotlin Gradle properties', () => {
    const groovy = 'android { namespace "com.old" defaultConfig { applicationId "com.old" versionName "1.0" versionCode 1 } }';
    const kotlin = 'android { namespace = "com.old" defaultConfig { applicationId = "com.old" versionName = "1.0" versionCode = 1 } }';
    expect(updateGradleMetadata(groovy, values)).toContain('namespace "com.example.updated"');
    expect(updateGradleMetadata(groovy, values)).toContain('versionCode 20');
    expect(updateGradleMetadata(kotlin, values)).toContain('applicationId = "com.example.updated"');
    expect(updateGradleMetadata(kotlin, values)).toContain('versionCode = 20');
  });

  it('updates manifest and app name resources', () => {
    const manifest = '<manifest package="com.old" android:versionName="1.0" android:versionCode="1"><application /></manifest>';
    const updated = updateManifestMetadata(manifest, values);
    expect(updated).toContain('package="com.example.updated"');
    expect(updated).toContain('android:versionName="2.0.0"');
    expect(updated).toContain('android:versionCode="20"');
    expect(updateStringsMetadata('<resources><string name="app_name">Old</string></resources>', values.appName)).toContain('Demo &amp; App');
  });

  it('adds a package to manifests that do not declare one', () => {
    expect(updateManifestMetadata('<manifest android:versionCode="1"></manifest>', values)).toContain('package="com.example.updated"');
    expect(updateManifestMetadata('<manifest/>', values)).toContain('package="com.example.updated"/>');
  });

  it('updates Flutter, Expo, and Capacitor configuration', () => {
    expect(updatePubspecMetadata('version: 1.0.0+1\n', values)).toContain('version: 2.0.0+20');
    const expo = updateExpoMetadata(JSON.stringify({ expo: { name: 'Old', android: { package: 'com.old' } } }), values);
    expect(JSON.parse(expo).expo.android.package).toBe('com.example.updated');
    expect(JSON.parse(expo).expo.android.versionCode).toBe(20);
    expect(updateCapacitorMetadata('const config = { appId: "com.old", appName: "Old" };', values)).toContain('appId: "com.example.updated"');
  });
});
