export interface ProjectMetadataValues {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: string;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function replaceGradleString(content: string, property: string, value: string): string {
  const expression = new RegExp(`(\\b${property}\\s*(?:=|\\s)\\s*)(["'])[^"']*\\2`, 'g');
  return content.replace(expression, (_match, prefix: string, quote: string) => `${prefix}${quote}${value}${quote}`);
}

export function updateGradleMetadata(content: string, values: ProjectMetadataValues): string {
  let updated = replaceGradleString(content, 'namespace', values.packageId);
  updated = replaceGradleString(updated, 'applicationId', values.packageId);
  updated = replaceGradleString(updated, 'versionName', values.versionName);
  updated = updated.replace(/(\bversionCode\s*(?:=|\s)\s*)\d+/g, `$1${values.versionCode}`);
  return updated;
}

export function updateManifestMetadata(content: string, values: ProjectMetadataValues): string {
  return content.replace(/<manifest\b[^>]*>/i, (tag) => {
    let updated = tag;
    if (/\bpackage\s*=/.test(updated)) {
      updated = updated.replace(/\bpackage\s*=\s*(["'])[^"']*\1/i, `package="${xmlEscape(values.packageId)}"`);
    } else {
      updated = updated.replace(/\s*(\/?)>$/, (_match, slash: string) => ` package="${xmlEscape(values.packageId)}"${slash}>`);
    }
    updated = updated.replace(/\bandroid:versionName\s*=\s*(["'])[^"']*\1/i, `android:versionName="${xmlEscape(values.versionName)}"`);
    updated = updated.replace(/\bandroid:versionCode\s*=\s*(["'])[^"']*\1/i, `android:versionCode="${xmlEscape(values.versionCode)}"`);
    return updated;
  });
}

export function updateStringsMetadata(content: string, appName: string): string {
  const value = xmlEscape(appName);
  if (/<string\s+name=["']app_name["'][^>]*>[\s\S]*?<\/string>/i.test(content)) {
    return content.replace(/<string\s+name=["']app_name["'][^>]*>[\s\S]*?<\/string>/i, `<string name="app_name">${value}</string>`);
  }
  return content.replace(/<\/resources>/i, `  <string name="app_name">${value}</string>\n</resources>`);
}

export function updatePubspecMetadata(content: string, values: ProjectMetadataValues): string {
  return content.replace(/^version:\s*[^\n#]+/m, `version: ${values.versionName}+${values.versionCode}`);
}

export function updateExpoMetadata(content: string, values: ProjectMetadataValues): string {
  try {
    const manifest = JSON.parse(content) as {
      expo?: {
        name?: string;
        version?: string;
        android?: { package?: string; versionCode?: number | string };
      };
    };
    if (!manifest.expo) return content;
    manifest.expo.name = values.appName;
    manifest.expo.version = values.versionName;
    manifest.expo.android = {
      ...manifest.expo.android,
      package: values.packageId,
      versionCode: /^\d+$/.test(values.versionCode) ? Number(values.versionCode) : values.versionCode
    };
    return `${JSON.stringify(manifest, null, 2)}\n`;
  } catch {
    return content;
  }
}

export function updateCapacitorMetadata(content: string, values: ProjectMetadataValues): string {
  let updated = content.replace(/(\bappId\s*:\s*)(["'])[^"']*\2/g, `$1"${values.packageId}"`);
  updated = updated.replace(/(\bappName\s*:\s*)(["'])[^"']*\2/g, `$1"${values.appName}"`);
  return updated;
}
