import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DENSITIES = [
  { folder: 'mipmap-mdpi', size: 48 },
  { folder: 'mipmap-hdpi', size: 72 },
  { folder: 'mipmap-xhdpi', size: 96 },
  { folder: 'mipmap-xxhdpi', size: 144 },
  { folder: 'mipmap-xxxhdpi', size: 192 }
];

export async function generateIconDensities(sourcePath: string, projectDir: string): Promise<string[]> {
  const resourceCandidates = ['android/app/src/main/res', 'app/src/main/res'];
  const resourceRoot = resourceCandidates.find((candidate) => existsSync(path.join(projectDir, candidate)))
    ?? resourceCandidates[0];
  const generated: string[] = [];

  for (const density of DENSITIES) {
    const directory = path.join(projectDir, resourceRoot, density.folder);
    await fs.mkdir(directory, { recursive: true });
    for (const fileName of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const target = path.join(directory, fileName);
      await sharp(sourcePath)
        .resize(density.size, density.size, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 }
        })
        .png()
        .toFile(target);
      generated.push(path.posix.join(resourceRoot, density.folder, fileName));
    }
  }
  return generated;
}
