import { spawn } from 'node:child_process';

export interface KeystoreGenerationOptions {
  outputPath: string;
  alias: string;
  keystorePassword: string;
  keyPassword: string;
  appName?: string;
}

export function validateKeystoreOptions(options: Omit<KeystoreGenerationOptions, 'outputPath'>): void {
  if (!options.alias.trim()) throw new Error('Key alias is required');
  if (options.keystorePassword.length < 6) throw new Error('Keystore password must contain at least 6 characters');
  if (options.keyPassword.length < 6) throw new Error('Key password must contain at least 6 characters');
}

export async function generateKeystore(options: KeystoreGenerationOptions): Promise<{ keystorePath: string; alias: string }> {
  validateKeystoreOptions(options);
  const alias = options.alias.trim();
  const commonName = (options.appName || 'APK Cloud Builder').replace(/["\\]/g, '_');
  await new Promise<void>((resolve, reject) => {
    const child = spawn('keytool', [
      '-genkeypair',
      '-v',
      '-keystore', options.outputPath,
      '-alias', alias,
      '-storetype', 'JKS',
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-dname', `CN=${commonName}`,
      '-storepass:env', 'APK_BUILDER_STORE_PASS',
      '-keypass:env', 'APK_BUILDER_KEY_PASS'
    ], {
      env: {
        ...process.env,
        APK_BUILDER_STORE_PASS: options.keystorePassword,
        APK_BUILDER_KEY_PASS: options.keyPassword
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.on('error', (error) => reject(new Error(`keytool is unavailable: ${error.message}`)));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(output || `keytool exited with code ${code}`));
    });
  });
  return { keystorePath: options.outputPath, alias };
}
