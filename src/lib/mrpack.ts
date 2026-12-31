import { strToU8, zipSync } from 'fflate';
import type { CanaryCheckResult, CanaryModEntry, ModEnvSupport, ModLoader } from './modrinth';

export interface MrpackExportOptions {
  packName: string;
  versionId: string;
  summary: string;
  mcVersion: string;
  loader: ModLoader;
  loaderVersion: string;
  includeOptional: boolean;
  serverOnly: boolean;
}

export interface MrpackIndexFile {
  path: string;
  hashes: {
    sha1: string;
    sha512: string;
  };
  env?: {
    client: ModEnvSupport;
    server: ModEnvSupport;
  };
  downloads: string[];
  fileSize: number;
}

export interface MrpackIndex {
  formatVersion: 1;
  game: 'minecraft';
  versionId: string;
  name: string;
  summary?: string;
  files: MrpackIndexFile[];
  dependencies: Record<string, string>;
}

const LOADER_DEP_KEY: Record<ModLoader, string> = {
  fabric: 'fabric-loader',
  neoforge: 'neoforge',
  forge: 'forge',
  quilt: 'quilt-loader',
};

function sanitizeModFilename(raw: string): string {
  const base = raw
    .replace(/\\/g, '/')
    .split('/')
    .pop() ?? 'mod.jar';
  const cleaned = base
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._+\-()]/g, '_')
    .replace(/^_+/, '');
  if (!cleaned) return 'mod.jar';
  return cleaned.endsWith('.jar') ? cleaned : `${cleaned}.jar`;
}

export function buildMrpackIndex(
  mods: CanaryModEntry[],
  results: Record<string, CanaryCheckResult>,
  options: MrpackExportOptions
): { index: MrpackIndex; skippedCount: number } {
  const files: MrpackIndexFile[] = [];
  const usedPaths = new Set<string>();
  let skippedCount = 0;

  for (const mod of mods) {
    if (!options.includeOptional && !mod.required) continue;
    const res = results[mod.id];
    if (!res || (res.status !== 'compatible' && res.status !== 'prerelease')) {
      skippedCount += 1;
      continue;
    }
    if (!res.file?.sha1 || !res.file?.sha512 || !res.file?.url) {
      skippedCount += 1;
      continue;
    }
    if (options.serverOnly && res.serverSide === 'unsupported') {
      continue;
    }

    const filename = sanitizeModFilename(res.file.filename);
    let path = `mods/${filename}`;
    let counter = 2;
    while (usedPaths.has(path.toLowerCase())) {
      path = `mods/${filename.replace(/\.jar$/i, '')}-${counter}.jar`;
      counter += 1;
    }
    usedPaths.add(path.toLowerCase());

    files.push({
      path,
      hashes: {
        sha1: res.file.sha1,
        sha512: res.file.sha512,
      },
      env: {
        client: res.clientSide ?? 'required',
        server: res.serverSide ?? 'required',
      },
      downloads: [res.file.url],
      fileSize: res.file.size,
    });
  }

  const dependencies: Record<string, string> = {
    minecraft: options.mcVersion,
  };
  const trimmedLoaderVersion = options.loaderVersion.trim();
  if (trimmedLoaderVersion) {
    dependencies[LOADER_DEP_KEY[options.loader]] = trimmedLoaderVersion;
  }

  const index: MrpackIndex = {
    formatVersion: 1,
    game: 'minecraft',
    versionId: options.versionId.trim() || '1.0.0',
    name: options.packName.trim() || `Datum Pack ${options.mcVersion}`,
    summary: options.summary.trim() || undefined,
    files,
    dependencies,
  };

  return { index, skippedCount };
}

export function downloadMrpackArchive(
  mods: CanaryModEntry[],
  results: Record<string, CanaryCheckResult>,
  options: MrpackExportOptions
): { fileCount: number; skippedCount: number; filename: string } {
  const { index, skippedCount } = buildMrpackIndex(mods, results, options);
  const jsonBytes = strToU8(JSON.stringify(index, null, 2));
  const archiveBytes = zipSync({
    'modrinth.index.json': jsonBytes,
  });

  const slugName = (options.packName || 'datum-pack')
    .toLowerCase()
    .replace(/[^a-z0-9\-]+/g, '-')
    .replace(/^-|-$/g, '') || 'datum-pack';
  const filename = `${slugName}-${options.mcVersion}-${options.loader}.mrpack`;

  const arrayBuffer = archiveBytes.buffer.slice(
    archiveBytes.byteOffset,
    archiveBytes.byteOffset + archiveBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], {
    type: 'application/x-modrinth-modpack+zip',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { fileCount: index.files.length, skippedCount, filename };
}
