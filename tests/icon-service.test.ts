import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { generateIconDensities } from '../electron/icon-service';

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => fs.rm(folder, { recursive: true, force: true })));
});

describe('generateIconDensities', () => {
  it('generates launcher icons for every Android density', async () => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'apk-icons-test-'));
    folders.push(folder);
    const source = path.join(folder, 'source.png');
    await sharp({ create: { width: 512, height: 512, channels: 4, background: '#3366ff' } })
      .png()
      .toFile(source);
    const project = path.join(folder, 'project');
    await fs.mkdir(path.join(project, 'android/app/src/main/res'), { recursive: true });
    const generated = await generateIconDensities(source, project);
    expect(generated).toHaveLength(10);
    const mdpi = path.join(project, 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png');
    const metadata = await sharp(mdpi).metadata();
    expect(metadata.width).toBe(48);
    expect(metadata.height).toBe(48);
  });
});
