import type { ErrorDiagnostic } from './types';

const RULES: Array<{
  id: string;
  pattern: RegExp;
  title: string;
  explanation: string;
  fixable: boolean;
}> = [
  {
    id: 'jdk-version',
    pattern: /Unsupported class file major version|Could not determine java version|JAVA_HOME/i,
    title: 'Java version mismatch',
    explanation: 'The build is using a Java version that this Android Gradle plugin does not support. Use Temurin Java 17.',
    fixable: false
  },
  {
    id: 'android-sdk',
    pattern: /SDK location not found|compileSdkVersion|build-tools|platform android-|Could not target platform/i,
    title: 'Android SDK component missing',
    explanation: 'The required Android SDK platform or build-tools package is missing. Let the workflow accept licenses and install the requested SDK packages.',
    fixable: false
  },
  {
    id: 'gradle-version',
    pattern: /Minimum supported Gradle version|Current Gradle version is too old|Could not create service of type/i,
    title: 'Gradle version mismatch',
    explanation: 'The Gradle wrapper is older than the Android Gradle plugin requires. Update the wrapper to the version requested by the plugin.',
    fixable: false
  },
  {
    id: 'gradle-oom',
    pattern: /OutOfMemoryError|Java heap space|GC overhead limit exceeded/i,
    title: 'Gradle ran out of memory',
    explanation: 'Gradle needs a larger Java heap. Add org.gradle.jvmargs with a 4 GB or larger maximum heap to gradle.properties.',
    fixable: true
  },
  {
    id: 'androidx',
    pattern: /AndroidX|Jetifier|android\.useAndroidX/i,
    title: 'AndroidX migration required',
    explanation: 'The project uses support libraries that must be migrated to AndroidX. Enable AndroidX and Jetifier in gradle.properties.',
    fixable: true
  },
  {
    id: 'namespace',
    pattern: /Namespace not specified|namespace not specified|requires a namespace/i,
    title: 'Missing Android namespace',
    explanation: 'Android Gradle Plugin 8 and newer require a namespace in the app module build file.',
    fixable: false
  },
  {
    id: 'min-sdk',
    pattern: /minSdkVersion|minSdk version|uses-sdk:minSdk/i,
    title: 'Minimum SDK conflict',
    explanation: 'A dependency requires a higher minSdk than the app declares. Raise minSdk in the app module.',
    fixable: false
  },
  {
    id: 'dependency',
    pattern: /Could not resolve|Failed to resolve|Could not find [a-zA-Z0-9_.-]+:/i,
    title: 'Dependency resolution failed',
    explanation: 'A Maven or npm dependency could not be resolved. Check repositories, versions, and lockfiles.',
    fixable: false
  },
  {
    id: 'flutter-version',
    pattern: /Flutter version|flutter pub get|No version of flutter/i,
    title: 'Flutter toolchain mismatch',
    explanation: 'The selected Flutter version is incompatible with the project or its dependencies.',
    fixable: false
  },
  {
    id: 'node-version',
    pattern: /Node\.js version|npm ci|ERESOLVE|Unsupported engine/i,
    title: 'Node toolchain mismatch',
    explanation: 'The Node version or dependency tree is incompatible with this project.',
    fixable: false
  }
];

export function parseBuildErrors(logs: string): ErrorDiagnostic[] {
  const found = new Map<string, ErrorDiagnostic>();
  for (const rule of RULES) {
    if (rule.pattern.test(logs)) {
      found.set(rule.id, {
        id: rule.id,
        title: rule.title,
        explanation: rule.explanation,
        fixable: rule.fixable
      });
    }
  }
  return [...found.values()];
}
