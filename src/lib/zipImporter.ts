import { unzip } from 'fflate';

export interface ExtractedZipContents {
  datumFiles: File[];
  icons: Array<{ name: string; blob: Blob }>;
  skippedCount: number;
}

function getBaseName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

function isIgnoredZipPath(path: string): boolean {
  return (
    path.endsWith('/') ||
    path.includes('__MACOSX/') ||
    path.includes('/node_modules/') ||
    path.includes('/.git/') ||
    getBaseName(path).startsWith('._')
  );
}

function looksLikeBlockIcon(path: string): boolean {
  const lower = path.toLowerCase();
  if (!lower.endsWith('.png')) return false;
  const base = getBaseName(lower);
  // Ignore obvious brand/favicon/marketing screenshots
  if (
    base.startsWith('favicon') ||
    base.startsWith('apple-touch') ||
    base.startsWith('android-chrome') ||
    base.startsWith('og-') ||
    base.includes('screenshot') ||
    base.includes('banner') ||
    base.includes('logo')
  ) {
    return false;
  }
  // Strongly prefer icons/, block/, item/ folders or any png in a flat icon pack
  if (
    lower.includes('/icons/') ||
    lower.startsWith('icons/') ||
    lower.includes('/block/') ||
    lower.includes('/item/')
  ) {
    return true;
  }
  // Skip deep unrelated doc/asset folders
  if (lower.includes('/docs/') || lower.includes('/brand/') || lower.includes('/screenshots/')) {
    return false;
  }
  return true;
}

function isDatumFile(path: string): boolean {
  const lower = path.toLowerCase();
  if (lower.endsWith('.litematic') || lower.endsWith('.schem') || lower.endsWith('.schematic')) {
    return true;
  }
  // Avoid grabbing package.json, tsconfig.json, site.webmanifest, etc.
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return true;
  if (lower.endsWith('.json')) {
    const base = getBaseName(lower);
    if (
      base === 'package.json' ||
      base === 'package-lock.json' ||
      base === 'tsconfig.json' ||
      base === 'metadata.json' ||
      base === 'manifest.json' ||
      base === 'firebase-applet-config.json' ||
      base.startsWith('icon')
    ) {
      return false;
    }
    return lower.includes('farm') || lower.includes('card') || lower.includes('sample');
  }
  if (lower.endsWith('.csv')) return true;
  if (lower.endsWith('.txt')) {
    const base = getBaseName(lower);
    if (base === 'license.txt' || base === 'notice.txt' || base === 'robots.txt') return false;
    return lower.includes('material') || lower.includes('list') || lower.includes('sample');
  }
  return false;
}

/** Extracts .litematic schematics, FarmCard YAML/JSON files, and Minecraft .png icons from a .zip in browser memory. */
export async function extractDatumZip(zipFile: File): Promise<ExtractedZipContents> {
  const bytes = new Uint8Array(await zipFile.arrayBuffer());

  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(bytes, (err, data) => {
      if (err) reject(new Error(`No se pudo descomprimir «${zipFile.name}»: ${err.message}`));
      else resolve(data);
    });
  });

  const datumFiles: File[] = [];
  const icons: Array<{ name: string; blob: Blob }> = [];
  let skippedCount = 0;

  for (const [path, content] of Object.entries(entries)) {
    if (isIgnoredZipPath(path)) continue;
    const base = getBaseName(path);

    if (looksLikeBlockIcon(path)) {
      const copy = new Uint8Array(content.byteLength);
      copy.set(content);
      icons.push({ name: base, blob: new Blob([copy], { type: 'image/png' }) });
    } else if (isDatumFile(path)) {
      const copy = new Uint8Array(content.byteLength);
      copy.set(content);
      datumFiles.push(new File([copy], base, { type: 'application/octet-stream' }));
    } else {
      skippedCount += 1;
    }
  }

  return { datumFiles, icons, skippedCount };
}
