import keytar from 'keytar';

const SERVICE = 'apk-cloud-builder';
const ACCOUNT = 'github-token';

export async function saveGitHubToken(token: string): Promise<void> {
  await keytar.setPassword(SERVICE, ACCOUNT, token);
}

export async function readGitHubToken(): Promise<string | null> {
  return keytar.getPassword(SERVICE, ACCOUNT);
}

export async function deleteGitHubToken(): Promise<void> {
  await keytar.deletePassword(SERVICE, ACCOUNT);
}
