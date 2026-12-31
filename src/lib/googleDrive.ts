import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.readonly'];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

// Keep the OAuth access token strictly in memory (never in localStorage/sessionStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export class DriveAuthError extends Error {
  constructor(message = 'Tu sesión de Google Drive expiró. Vuelve a iniciar sesión.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
  iconLink?: string;
  thumbnailLink?: string;
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';

export function resolveDriveTargetId(item: DriveItem): string {
  if (item.mimeType === SHORTCUT_MIME && item.shortcutDetails?.targetId) {
    return item.shortcutDetails.targetId;
  }
  return item.id;
}

export function isFolder(item: DriveItem): boolean {
  return (
    item.mimeType === FOLDER_MIME ||
    (item.mimeType === SHORTCUT_MIME && item.shortcutDetails?.targetMimeType === FOLDER_MIME)
  );
}

async function parseDriveErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    if (json?.error?.message) return json.error.message;
  } catch {
    // ignore json parse failure
  }
  return `${fallback} (HTTP ${res.status})`;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function isSupportedDatumFile(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.endsWith('.litematic') ||
    lower.endsWith('.schem') ||
    lower.endsWith('.schematic') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.yaml') ||
    lower.endsWith('.yml') ||
    lower.endsWith('.json') ||
    lower.endsWith('.zip') ||
    lower.endsWith('.png')
  );
}

export function getDatumFileKind(
  item: DriveItem
): 'folder' | 'litematic' | 'farmcard' | 'list' | 'zip' | 'icon' | 'other' {
  if (isFolder(item)) return 'folder';
  const lower = item.name.toLowerCase();
  if (lower.endsWith('.litematic') || lower.endsWith('.schem') || lower.endsWith('.schematic')) {
    return 'litematic';
  }
  if (lower.endsWith('.yaml') || lower.endsWith('.yml') || lower.endsWith('.json')) {
    return 'farmcard';
  }
  if (lower.endsWith('.txt') || lower.endsWith('.csv')) return 'list';
  if (lower.endsWith('.zip')) return 'zip';
  if (lower.endsWith('.png')) return 'icon';
  return 'other';
}

export function clearCachedToken(): void {
  cachedAccessToken = null;
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No se pudo obtener el permiso de lectura de Google Drive.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function getAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export async function logoutGoogle(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export type DriveFilterMode = 'all' | 'schematics' | 'farmcards' | 'zips' | 'icons';

export interface ListDriveOptions {
  accessToken: string;
  folderId?: string | null;
  search?: string;
  sharedWithMe?: boolean;
  filter?: DriveFilterMode;
  pageToken?: string;
}

export interface ListDriveResponse {
  files: DriveItem[];
  nextPageToken?: string;
}

export async function listDriveItems(opts: ListDriveOptions): Promise<ListDriveResponse> {
  const { accessToken, folderId, search, sharedWithMe, filter = 'all', pageToken } = opts;

  const clauses: string[] = ['trashed = false'];
  const trimmedSearch = search?.trim() ?? '';

  if (trimmedSearch) {
    clauses.push(`name contains '${escapeDriveQueryValue(trimmedSearch)}'`);
  } else if (sharedWithMe && (!folderId || folderId === 'root')) {
    clauses.push('sharedWithMe = true');
  } else if (folderId) {
    clauses.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
  } else {
    clauses.push(`'root' in parents`);
  }

  if (filter === 'schematics') {
    clauses.push(
      `(mimeType = '${FOLDER_MIME}' or mimeType = '${SHORTCUT_MIME}' or name contains '.litematic' or name contains '.schem' or name contains '.schematic' or name contains '.txt' or name contains '.csv')`
    );
  } else if (filter === 'farmcards') {
    clauses.push(
      `(mimeType = '${FOLDER_MIME}' or mimeType = '${SHORTCUT_MIME}' or name contains '.yaml' or name contains '.yml' or name contains '.json')`
    );
  } else if (filter === 'zips') {
    clauses.push(
      `(mimeType = '${FOLDER_MIME}' or mimeType = '${SHORTCUT_MIME}' or name contains '.zip')`
    );
  } else if (filter === 'icons') {
    clauses.push(
      `(mimeType = '${FOLDER_MIME}' or mimeType = '${SHORTCUT_MIME}' or mimeType = 'image/png' or name contains '.png')`
    );
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '100',
    fields:
      'nextPageToken,files(id,name,mimeType,size,modifiedTime,parents,iconLink,thumbnailLink,shortcutDetails)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthError();
  }
  if (!res.ok) {
    throw new Error(await parseDriveErrorMessage(res, 'Error al consultar Google Drive'));
  }

  const data = (await res.json()) as { files?: DriveItem[]; nextPageToken?: string };
  const sorted = (data.files ?? []).slice().sort((a, b) => {
    const af = isFolder(a) ? 0 : 1;
    const bf = isFolder(b) ? 0 : 1;
    if (af !== bf) return af - bf;
    return a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' });
  });
  return {
    files: sorted,
    nextPageToken: data.nextPageToken,
  };
}

export async function downloadDriveFileAsBlob(
  fileId: string,
  accessToken: string,
  retries = 2
): Promise<Blob> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new DriveAuthError();
    }
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      await sleep(350 * (attempt + 1));
      continue;
    }
    if (!res.ok) {
      throw new Error(await parseDriveErrorMessage(res, 'No se pudo descargar el archivo'));
    }
    return res.blob();
  }

  throw new Error('No se pudo descargar el archivo tras varios intentos.');
}

export async function downloadDriveFile(
  item: DriveItem,
  accessToken: string
): Promise<File> {
  const blob = await downloadDriveFileAsBlob(item.id, accessToken);
  return new File([blob], item.name, {
    type: item.mimeType || blob.type || 'application/octet-stream',
  });
}

export async function listAllPngsInFolder(
  folderId: string,
  accessToken: string,
  maxFiles = 2000
): Promise<DriveItem[]> {
  const collected: DriveItem[] = [];
  let pageToken: string | undefined;

  do {
    const res = await listDriveItems({
      accessToken,
      folderId,
      filter: 'icons',
      pageToken,
    });
    for (const f of res.files) {
      if (!isFolder(f) && (f.name.toLowerCase().endsWith('.png') || f.mimeType === 'image/png')) {
        collected.push(f);
        if (collected.length >= maxFiles) return collected;
      }
    }
    pageToken = res.nextPageToken;
  } while (pageToken);

  return collected;
}

export async function findDriveFolderByName(
  folderName: string,
  accessToken: string
): Promise<DriveItem | null> {
  const q = `trashed = false and mimeType = '${FOLDER_MIME}' and name contains '${escapeDriveQueryValue(folderName.trim())}'`;
  const params = new URLSearchParams({
    q,
    pageSize: '10',
    fields: 'files(id,name,mimeType,size,modifiedTime,parents)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthError();
  }
  if (!res.ok) return null;
  const data = (await res.json()) as { files?: DriveItem[] };
  const files = data.files ?? [];
  if (files.length === 0) return null;
  const exact = files.find((f) => f.name.toLowerCase() === folderName.trim().toLowerCase());
  return exact ?? files[0];
}

export interface FolderTreeResult {
  datumFiles: DriveItem[];
  icons: DriveItem[];
  zips: DriveItem[];
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'docs', 'screenshots', '__macosx']);
const SKIP_JSON = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'metadata.json',
  'manifest.json',
  'firebase-applet-config.json',
]);

function shouldSkipIconName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith('favicon') ||
    lower.startsWith('apple-touch') ||
    lower.startsWith('android-chrome') ||
    lower.startsWith('og-') ||
    lower.includes('screenshot') ||
    lower.includes('banner') ||
    lower.includes('logo')
  );
}

/** Walks a Drive folder and its subfolders (up to maxDepth) collecting Datum schematics, FarmCards, ZIPs, and Minecraft PNG icons. */
export async function listFolderTreeForDatum(
  rootFolderId: string,
  accessToken: string,
  onProgress?: (scannedFolders: number, foundCount: number) => void,
  maxDepth = 8,
  maxIcons = 2500
): Promise<FolderTreeResult> {
  const datumFiles: DriveItem[] = [];
  const icons: DriveItem[] = [];
  const zips: DriveItem[] = [];
  const visitedFolders = new Set<string>();
  const queue: Array<{ id: string; depth: number; path: string }> = [
    { id: rootFolderId, depth: 0, path: '' },
  ];
  let scannedFolders = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visitedFolders.has(current.id)) continue;
    visitedFolders.add(current.id);
    scannedFolders += 1;

    let pageToken: string | undefined;
    do {
      const res = await listDriveItems({
        accessToken,
        folderId: current.id,
        filter: 'all',
        pageToken,
      });

      for (const item of res.files) {
        const lower = item.name.toLowerCase();
        if (isFolder(item)) {
          const targetId = resolveDriveTargetId(item);
          if (current.depth < maxDepth && !SKIP_DIRS.has(lower) && !visitedFolders.has(targetId)) {
            queue.push({
              id: targetId,
              depth: current.depth + 1,
              path: current.path ? `${current.path}/${lower}` : lower,
            });
          }
          continue;
        }

        const fullPath = current.path ? `${current.path}/${lower}` : lower;

        if (lower.endsWith('.litematic') || lower.endsWith('.schem') || lower.endsWith('.schematic')) {
          datumFiles.push(item);
        } else if (lower.endsWith('.yaml') || lower.endsWith('.yml')) {
          datumFiles.push(item);
        } else if (lower.endsWith('.json')) {
          if (
            !SKIP_JSON.has(lower) &&
            (fullPath.includes('farm') || fullPath.includes('card') || fullPath.includes('sample'))
          ) {
            datumFiles.push(item);
          }
        } else if (lower.endsWith('.csv') || (lower.endsWith('.txt') && fullPath.includes('material'))) {
          datumFiles.push(item);
        } else if (lower.endsWith('.zip')) {
          zips.push(item);
        } else if (lower.endsWith('.png') || item.mimeType === 'image/png') {
          if (
            icons.length < maxIcons &&
            !shouldSkipIconName(lower) &&
            !fullPath.includes('brand/')
          ) {
            icons.push(item);
          }
        }
      }

      pageToken = res.nextPageToken;
    } while (pageToken);

    onProgress?.(scannedFolders, datumFiles.length + icons.length + zips.length);
  }

  return { datumFiles, icons, zips };
}
