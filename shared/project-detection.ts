import type { DetectionResult, ProjectType } from './types';
import { normalizeRelativePath } from './path-utils';

function hasSuffix(files: Set<string>, suffix: string): boolean {
  return [...files].some((file) => file.endsWith(suffix));
}

function dependencyNames(packageJson?: string): Set<string> {
  if (!packageJson) return new Set();
  try {
    const manifest = JSON.parse(packageJson) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {})
    ]);
  } catch {
    return new Set();
  }
}

function hasDependency(dependencies: Set<string>, name: string): boolean {
  return [...dependencies].some((dependency) => dependency === name || dependency.startsWith(`${name}/`));
}

export function detectProject(inputFiles: string[], packageJson?: string): DetectionResult {
  const files = new Set(
    inputFiles
      .map(normalizeRelativePath)
      .filter((file) => file.length > 0)
  );
  const dependencies = dependencyNames(packageJson);
  const reasons: string[] = [];
  const hasPackageJson = hasSuffix(files, 'package.json') || Boolean(packageJson);

  if (hasSuffix(files, 'pubspec.yaml')) {
    reasons.push('pubspec.yaml indicates a Flutter project');
    return { type: 'flutter', confidence: 'high', reasons };
  }

  if (hasPackageJson) {
    reasons.push('package.json indicates a JavaScript project');
    if (hasDependency(dependencies, 'expo') || hasSuffix(files, 'app.json') || hasSuffix(files, 'app.config.js') || hasSuffix(files, 'app.config.ts')) {
      reasons.push('Expo dependency or app configuration found');
      return { type: 'expo', confidence: 'high', reasons };
    }
    if (hasDependency(dependencies, '@capacitor/core') || hasSuffix(files, 'capacitor.config.json') || hasSuffix(files, 'capacitor.config.ts') || hasSuffix(files, 'capacitor.config.js')) {
      reasons.push('Capacitor dependency or configuration found');
      return { type: 'capacitor', confidence: 'high', reasons };
    }
    if (hasDependency(dependencies, 'cordova') || hasDependency(dependencies, 'cordova-android') || hasSuffix(files, 'config.xml')) {
      reasons.push('Cordova dependency or config.xml found');
      return { type: 'cordova', confidence: 'high', reasons };
    }
    if (hasDependency(dependencies, 'react-native') || hasSuffix(files, 'android/app/src/main/AndroidManifest.xml') || hasSuffix(files, 'android/build.gradle')) {
      reasons.push('React Native dependency or Android container found');
      return { type: 'react-native', confidence: 'high', reasons };
    }
    if (hasSuffix(files, 'index.html')) {
      reasons.push('Web entry point found');
      return { type: 'web', confidence: 'medium', reasons };
    }
  }

  if (
    hasSuffix(files, 'settings.gradle') ||
    hasSuffix(files, 'settings.gradle.kts') ||
    hasSuffix(files, 'gradlew') ||
    hasSuffix(files, 'build.gradle') ||
    hasSuffix(files, 'android/app/build.gradle') ||
    hasSuffix(files, 'app/build.gradle')
  ) {
    reasons.push('Gradle Android project structure found');
    return { type: 'native-android', confidence: 'high', reasons };
  }

  if (hasSuffix(files, 'index.html')) {
    reasons.push('index.html found without a native project marker');
    return { type: 'web', confidence: 'low', reasons };
  }

  return {
    type: 'native-android',
    confidence: 'low',
    reasons: ['No project marker found; native Android is the fallback']
  };
}

export function isProjectType(value: string): value is ProjectType {
  return [
    'native-android',
    'flutter',
    'react-native',
    'expo',
    'capacitor',
    'cordova',
    'web'
  ].includes(value);
}
