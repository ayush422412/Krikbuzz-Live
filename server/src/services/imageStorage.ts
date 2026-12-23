import { randomUUID } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import sharp from 'sharp';
import type { MatchInput } from '../validators/matchValidator.ts';

export const directory = () => resolve(process.env.IMAGE_DIR || 'uploads');

export async function saveImage(body: Buffer, mime: string) {
  let bytes: Buffer;
  try {
    const input = sharp(body, { limitInputPixels: 16000000, failOn: 'warning' });
    const { format, pages } = await input.metadata();
    if (mime !== 'image/' + format || (pages && pages > 1)) return null;
    bytes = await input.rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).webp().toBuffer();
  } catch {
    return null;
  }
  const name = randomUUID() + '.webp';
  await mkdir(directory(), { recursive: true });
  await writeFile(join(directory(), name), bytes, { flag: 'wx' });
  return '/api/images/' + name;
}

export async function checkImages(input: MatchInput) {
  const paths = [input.teamA, input.teamB].flatMap(team =>
    [team.logoUrl, ...(team.players ?? []).map(player => player.imageUrl)]);
  await Promise.all(paths.map(async path => {
    if (!path?.startsWith('/api/images/')) return;
    try {
      await access(join(directory(), basename(path)));
    } catch {
      throw Object.assign(new Error('Missing image'), { status: 400 });
    }
  }));
}
