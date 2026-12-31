import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Download,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  LogOut,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  downloadDriveFile,
  downloadDriveFileAsBlob,
  DriveAuthError,
  findDriveFolderByName,
  getDatumFileKind,
  isFolder,
  isSupportedDatumFile,
  listAllPngsInFolder,
  listDriveItems,
  listFolderTreeForDatum,
  resolveDriveTargetId,
  type DriveFilterMode,
  type DriveItem,
} from '../lib/googleDrive';
import { useIconRegistry } from '../lib/iconStore';

interface GoogleDriveModalProps {
  open: boolean;
  user: User | null;
  accessToken: string | null;
  isCheckingAuth: boolean;
  isSigningIn: boolean;
  authNotice: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onAuthExpired: (message: string) => void;
  onImportFiles: (files: File[]) => Promise<void>;
  onClose: () => void;
  onToast: (text: string, isError?: boolean) => void;
}

interface Crumb {
  id: string;
  name: string;
}

function formatBytes(sizeStr?: string): string {
  if (!sizeStr) return '';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDriveDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function GoogleIcon() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="h-[18px] w-[18px] shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

const FILTERS: Array<{ id: DriveFilterMode; label: string }> = [
  { id: 'all', label: 'Todo' },
  { id: 'schematics', label: '.litematic' },
  { id: 'farmcards', label: 'FarmCards' },
  { id: 'zips', label: '.zip' },
  { id: 'icons', label: 'Íconos .png' },
];

export function GoogleDriveModal({
  open,
  user,
  accessToken,
  isCheckingAuth,
  isSigningIn,
  authNotice,
  onSignIn,
  onSignOut,
  onAuthExpired,
  onImportFiles,
  onClose,
  onToast,
}: GoogleDriveModalProps) {
  const { iconCount, hasIcon, saveIcons } = useIconRegistry();
  const cancelBulkRef = useRef(false);

  const [source, setSource] = useState<'my-drive' | 'shared'>('my-drive');
  const [breadcrumbs, setBreadcrumbs] = useState<Crumb[]>([{ id: 'root', name: 'Mi unidad' }]);
  const [filter, setFilter] = useState<DriveFilterMode>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');

  const [items, setItems] = useState<DriveItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{ label: string; done: number; total: number } | null>(null);
  const [suggestedFolder, setSuggestedFolder] = useState<DriveItem | null>(null);
  const [didAutoCheckFolder, setDidAutoCheckFolder] = useState(false);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] ?? { id: 'root', name: 'Mi unidad' };
  const needsAuth = !accessToken || !user;

  const fetchFolder = useCallback(
    async (opts?: { pageToken?: string; append?: boolean }) => {
      if (!accessToken) return;
      const isAppend = Boolean(opts?.append && opts?.pageToken);
      if (isAppend) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await listDriveItems({
          accessToken,
          folderId: activeSearch ? undefined : currentFolder.id,
          search: activeSearch || undefined,
          sharedWithMe: source === 'shared' && !activeSearch && currentFolder.id === 'root',
          filter,
          pageToken: opts?.pageToken,
        });
        setItems((prev) => (isAppend ? [...prev, ...res.files] : res.files));
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          onAuthExpired(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'No se pudieron listar los archivos.');
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [accessToken, activeSearch, currentFolder.id, filter, onAuthExpired, source]
  );

  useEffect(() => {
    if (!open || !accessToken) return;
    void fetchFolder();
  }, [open, accessToken, fetchFolder]);

  // Offer a direct one-click shortcut to the user's "proyecto 2" folder when signed in.
  useEffect(() => {
    if (!accessToken) {
      setDidAutoCheckFolder(false);
      setSuggestedFolder(null);
      return;
    }
    if (!open || didAutoCheckFolder) return;
    let active = true;
    setDidAutoCheckFolder(true);
    findDriveFolderByName('proyecto 2', accessToken)
      .then((folder) => {
        if (active && folder) {
          setSuggestedFolder(folder);
        }
      })
      .catch(() => {
        // Ignore shortcut lookup errors gracefully.
      });
    return () => {
      active = false;
    };
  }, [open, accessToken, didAutoCheckFolder]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const switchSource = (next: 'my-drive' | 'shared') => {
    setSource(next);
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs([
      { id: 'root', name: next === 'my-drive' ? 'Mi unidad' : 'Compartidos conmigo' },
    ]);
  };

  const openFolder = (item: DriveItem) => {
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs((prev) => [...prev, { id: resolveDriveTargetId(item), name: item.name }]);
  };

  const jumpToCrumb = (idx: number) => {
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
  };

  const handleImportSingle = async (item: DriveItem) => {
    if (!accessToken) return;
    setDownloadingId(item.id);
    setError(null);
    try {
      const file = await downloadDriveFile(item, accessToken);
      if (item.name.toLowerCase().endsWith('.png')) {
        const saved = await saveIcons([{ name: item.name, blob: file }]);
        onToast(`Ícono «${item.name}» guardado (${saved} cargado).`);
      } else {
        await onImportFiles([file]);
        if (!item.name.toLowerCase().endsWith('.zip')) {
          onClose();
        }
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onAuthExpired(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo descargar el archivo.');
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const handleImportFolderIcons = async () => {
    if (!accessToken || currentFolder.id === 'root') return;
    cancelBulkRef.current = false;
    setError(null);
    setBulkProgress({ label: 'Buscando íconos .png…', done: 0, total: 1 });
    try {
      const allPngs = await listAllPngsInFolder(currentFolder.id, accessToken);
      if (allPngs.length === 0) {
        setBulkProgress(null);
        onToast('No se encontraron imágenes .png en esta carpeta.', true);
        return;
      }

      const pendingPngs = allPngs.filter((f) => !hasIcon(f.name));
      const alreadySaved = allPngs.length - pendingPngs.length;
      if (pendingPngs.length === 0) {
        setBulkProgress(null);
        onToast(`Todos los ${allPngs.length} íconos de esta carpeta ya están guardados.`);
        return;
      }

      setBulkProgress({
        label:
          alreadySaved > 0
            ? `Reanudando (${alreadySaved} ya listos)`
            : 'Descargando íconos',
        done: 0,
        total: pendingPngs.length,
      });

      let buffer: Array<{ name: string; blob: Blob }> = [];
      let totalSaved = 0;
      let failed = 0;
      const BATCH_SIZE = 12;

      for (let i = 0; i < pendingPngs.length; i += BATCH_SIZE) {
        if (cancelBulkRef.current) break;
        const batch = pendingPngs.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(
          batch.map(async (f) => ({
            name: f.name,
            blob: await downloadDriveFileAsBlob(resolveDriveTargetId(f), accessToken),
          }))
        );
        for (const r of settled) {
          if (r.status === 'fulfilled') buffer.push(r.value);
          else {
            if (r.reason instanceof DriveAuthError) throw r.reason;
            failed += 1;
          }
        }
        // Flush every ~48 icons so progress survives pauses or refreshes.
        if (buffer.length >= 48) {
          totalSaved += await saveIcons(buffer);
          buffer = [];
        }
        setBulkProgress({
          label: cancelBulkRef.current ? 'Pausando y guardando…' : 'Descargando íconos',
          done: Math.min(i + batch.length, pendingPngs.length),
          total: pendingPngs.length,
        });
      }

      if (buffer.length > 0) {
        totalSaved += await saveIcons(buffer);
      }

      if (totalSaved === 0 && alreadySaved === 0) {
        throw new Error(
          'No se pudo descargar ningún ícono desde Google Drive. Revisa permisos o vuelve a iniciar sesión.'
        );
      }

      onToast(
        cancelBulkRef.current
          ? `Pausado: ${totalSaved} íconos nuevos guardados (${alreadySaved + totalSaved}/${allPngs.length} listos).`
          : failed > 0
            ? `Se importaron ${totalSaved} íconos (${failed} no se pudieron bajar).`
            : `Listo: ${alreadySaved + totalSaved} íconos originales activos en Datum.`
      );
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onAuthExpired(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Error al importar la carpeta de íconos.');
      }
    } finally {
      cancelBulkRef.current = false;
      setBulkProgress(null);
    }
  };

  const handleImportWholeFolder = async (folder: DriveItem | Crumb) => {
    if (!accessToken || folder.id === 'root') return;
    cancelBulkRef.current = false;
    const rootId = 'mimeType' in folder ? resolveDriveTargetId(folder) : folder.id;
    setError(null);
    setBulkProgress({ label: `Explorando «${folder.name}»…`, done: 0, total: 1 });
    try {
      const tree = await listFolderTreeForDatum(
        rootId,
        accessToken,
        (scanned, found) => {
          setBulkProgress({
            label: `Explorando (${scanned} carpetas, ${found} hallados)…`,
            done: found,
            total: Math.max(found, 1),
          });
        }
      );

      const pendingIcons = tree.icons.filter((f) => !hasIcon(f.name));
      const alreadySavedIcons = tree.icons.length - pendingIcons.length;
      const totalFiles = tree.datumFiles.length + pendingIcons.length + tree.zips.length;

      if (tree.datumFiles.length + tree.icons.length + tree.zips.length === 0) {
        setBulkProgress(null);
        setError(
          `Se revisó «${folder.name}» y no aparecieron archivos .litematic, .yaml, .zip ni .png legibles.`
        );
        return;
      }

      let done = 0;
      let failedDownloads = 0;
      let failedImports = 0;
      let savedIcons = 0;

      // 1. Download & import schematics, FarmCards, and ZIPs FIRST so the user gets their projects immediately.
      let importedDatumCount = 0;
      for (const f of [...tree.datumFiles, ...tree.zips]) {
        if (cancelBulkRef.current) break;
        done += 1;
        setBulkProgress({ label: `Importando ${f.name}`, done, total: Math.max(totalFiles, 1) });
        try {
          const targetFile = await downloadDriveFile(
            { ...f, id: resolveDriveTargetId(f) },
            accessToken
          );
          await onImportFiles([targetFile]);
          importedDatumCount += 1;
        } catch (fileErr) {
          if (fileErr instanceof DriveAuthError) throw fileErr;
          failedImports += 1;
        }
      }

      // 2. Download icons in parallel batches of 12, persisting every 48 so 1,500+ icons can pause/resume safely.
      let buffer: Array<{ name: string; blob: Blob }> = [];
      const BATCH_SIZE = 12;
      for (let i = 0; i < pendingIcons.length; i += BATCH_SIZE) {
        if (cancelBulkRef.current) break;
        const batch = pendingIcons.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(
          batch.map(async (f) => ({
            name: f.name,
            blob: await downloadDriveFileAsBlob(resolveDriveTargetId(f), accessToken),
          }))
        );
        for (const r of settled) {
          if (r.status === 'fulfilled') buffer.push(r.value);
          else {
            if (r.reason instanceof DriveAuthError) throw r.reason;
            failedDownloads += 1;
          }
        }
        if (buffer.length >= 48) {
          savedIcons += await saveIcons(buffer);
          buffer = [];
        }
        done += batch.length;
        setBulkProgress({
          label:
            alreadySavedIcons > 0
              ? `Íconos (${alreadySavedIcons + savedIcons} guardados)`
              : 'Importando íconos de Minecraft',
          done,
          total: Math.max(totalFiles, 1),
        });
      }
      if (buffer.length > 0) {
        savedIcons += await saveIcons(buffer);
      }

      if (savedIcons === 0 && alreadySavedIcons === 0 && importedDatumCount === 0) {
        throw new Error(
          `Se encontraron ${totalFiles} archivo(s), pero Google Drive no permitió descargarlos.`
        );
      }

      const summary: string[] = [];
      if (importedDatumCount > 0) summary.push(`${importedDatumCount} archivo(s)`);
      if (savedIcons > 0 || alreadySavedIcons > 0) {
        summary.push(`${savedIcons + alreadySavedIcons} íconos .png`);
      }
      const skipped = failedDownloads + failedImports;
      onToast(
        cancelBulkRef.current
          ? `Pausado y guardado: ${summary.join(' y ')}. Vuelve a pulsar para reanudar.`
          : skipped > 0
            ? `Carpeta «${folder.name}» importada: ${summary.join(' y ')} (${skipped} omitidos).`
            : `Carpeta «${folder.name}» importada: ${summary.join(' y ')}.`
      );
      if (skipped > 0 && !cancelBulkRef.current) {
        setError(
          `Se importaron ${summary.join(' y ')}. ${skipped} archivo(s) no se pudieron leer o no correspondían a un formato válido de Datum.`
        );
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onAuthExpired(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo importar la carpeta completa.');
      }
    } finally {
      cancelBulkRef.current = false;
      setBulkProgress(null);
    }
  };

  const visiblePngCount = items.filter((it) => getDatumFileKind(it) === 'icon').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gdrive-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-[820px] flex-col overflow-hidden rounded-[22px] border border-white/15 bg-[#111114] shadow-[0_28px_80px_rgba(0,0,0,0.6)] animate-rise">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="min-w-0">
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#f2f2f0]">
              Google Drive · solo lectura
            </p>
            <h2
              id="gdrive-modal-title"
              className="mt-0.5 truncate text-[20px] font-bold tracking-[-0.02em] text-[#f2f2f0]"
            >
              Importar desde Google Drive
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {iconCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#52d19a]/35 bg-[#52d19a]/[0.08] px-2.5 py-1 font-mono text-[11px] text-[#52d19a]">
                <ImageIcon className="w-3.5 h-3.5" />
                {iconCount} íconos activos
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Google Drive"
              className="rounded-[10px] p-1.5 text-[#b2b2b8] hover:bg-white/10 hover:text-[#f2f2f0]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Body */}
        {isCheckingAuth ? (
          <div className="grid place-items-center py-20 text-center">
            <span className="h-7 w-7 rounded-full border-[3px] border-white/15 border-t-[#f2f2f0] animate-spin" />
            <p className="mt-3 text-[13.5px] text-[#b2b2b8]">Comprobando sesión de Google…</p>
          </div>
        ) : needsAuth ? (
          <div className="grid place-items-center px-6 py-12 text-center">
            <div className="mb-4 grid h-16 w-16 place-items-center rounded-[20px] border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] text-[#f2f2f0]">
              <FolderOpen className="h-8 w-8" />
            </div>
            <h3 className="text-[21px] font-bold tracking-[-0.02em] text-[#f2f2f0]">
              Conecta tu Google Drive
            </h3>
            <p className="mt-2 max-w-[46ch] text-[14px] leading-[1.6] text-[#b2b2b8]">
              Inicia sesión para explorar tus carpetas en{' '}
              <strong className="font-semibold text-[#f2f2f0]">Google Drive</strong> (solo lectura)
              e importar archivos <span className="font-mono text-[#f2f2f0]">.litematic</span>,{' '}
              <span className="font-mono text-[#f2f2f0]">.yaml</span>, paquetes{' '}
              <span className="font-mono text-[#f2f2f0]">.zip</span> o tu carpeta de íconos{' '}
              <span className="font-mono text-[#f2f2f0]">.png</span> de Minecraft.
            </p>

            {authNotice && (
              <div
                role="alert"
                className="mt-4 max-w-[46ch] rounded-[12px] border border-[#f5b84a]/35 bg-[#f5b84a]/[0.08] px-3.5 py-2.5 text-[13px] text-[#f4d9a4]"
              >
                {authNotice}
              </div>
            )}

            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => void onSignIn()}
              className="mt-6 inline-flex h-[42px] items-center justify-center gap-3 rounded-full border border-[#747775] bg-white px-5 text-[14px] font-medium text-[#1f1f1f] shadow-sm transition-colors hover:bg-[#f7f8f8] disabled:opacity-60"
            >
              <GoogleIcon />
              <span>{isSigningIn ? 'Conectando…' : 'Sign in with Google'}</span>
            </button>

            <p className="mt-4 max-w-[44ch] text-[12px] text-[#85858e]">
              Datum nunca modifica ni borra archivos de tu Drive. El acceso temporal se mantiene solo
              en memoria mientras usas esta pestaña.
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Account + source bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0e0e11] px-5 py-2.5">
              <div className="flex items-center gap-1 rounded-[10px] border border-white/[0.08] bg-[#111114] p-0.5">
                <button
                  type="button"
                  onClick={() => switchSource('my-drive')}
                  className={`rounded-[8px] px-3 py-1 text-[12.5px] font-medium transition-colors ${
                    source === 'my-drive'
                      ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                      : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
                  }`}
                >
                  Mi unidad
                </button>
                <button
                  type="button"
                  onClick={() => switchSource('shared')}
                  className={`rounded-[8px] px-3 py-1 text-[12.5px] font-medium transition-colors ${
                    source === 'shared'
                      ? 'bg-[#f2f2f0] text-[#0b0b0d]'
                      : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
                  }`}
                >
                  Compartidos conmigo
                </button>
              </div>

              <div className="flex items-center gap-2 text-[12px] text-[#85858e]">
                <span className="max-w-[200px] truncate font-mono">{user.email}</span>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[12px] text-[#b2b2b8] hover:border-white/20 hover:text-[#f2f2f0]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Salir
                </button>
              </div>
            </div>

            {/* Search + filters */}
            <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-5 py-3">
              <form
                className="relative flex-1 min-w-[200px]"
                onSubmit={(e) => {
                  e.preventDefault();
                  setActiveSearch(searchInput.trim());
                }}
              >
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#85858e]" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    if (!e.target.value.trim()) setActiveSearch('');
                  }}
                  placeholder="Buscar archivo o carpeta en Drive…"
                  className="w-full rounded-[10px] border border-white/10 bg-[#0b0b0f] py-1.5 pl-9 pr-3 text-[13px] text-[#f2f2f0] placeholder:text-[#85858e] focus:border-[#f2f2f0]/50 focus:outline-none"
                />
              </form>

              <div className="flex flex-wrap items-center gap-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                      filter === f.id
                        ? 'border-[#f2f2f0]/50 bg-[#f2f2f0]/[0.14] text-[#e5a93c]'
                        : 'border-white/[0.08] bg-white/[0.02] text-[#b2b2b8] hover:text-[#f2f2f0]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void fetchFolder()}
                aria-label="Actualizar carpeta"
                className="rounded-[9px] border border-white/10 bg-white/[0.03] p-1.5 text-[#b2b2b8] hover:bg-white/[0.08] hover:text-[#f2f2f0]"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Direct shortcut banner when "proyecto 2" is found */}
            {suggestedFolder && currentFolder.id !== suggestedFolder.id && (
              <div className="mx-5 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.08] px-3.5 py-2.5 text-[13px]">
                <span className="inline-flex items-center gap-2 text-[#f2f2f0]">
                  <Folder className="h-4 w-4 text-[#f2f2f0]" />
                  <span>
                    Se encontró tu carpeta <strong>{suggestedFolder.name}</strong>
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openFolder(suggestedFolder)}
                    className="rounded-[8px] border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[12px] font-semibold text-[#f2f2f0] hover:bg-white/[0.12]"
                  >
                    Abrir
                  </button>
                  <button
                    type="button"
                    disabled={bulkProgress !== null}
                    onClick={() => void handleImportWholeFolder(suggestedFolder)}
                    className="rounded-[8px] bg-[#f2f2f0] px-3 py-1 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-60"
                  >
                    Importar todo
                  </button>
                </div>
              </div>
            )}

            {/* Breadcrumbs + bulk import CTAs */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[12.5px]">
              <nav className="flex flex-wrap items-center gap-1 text-[#b2b2b8]" aria-label="Ruta">
                {activeSearch ? (
                  <span className="font-mono text-[#f2f2f0]">
                    Resultados para «{activeSearch}»
                  </span>
                ) : (
                  breadcrumbs.map((crumb, idx) => (
                    <span key={`${crumb.id}-${idx}`} className="inline-flex items-center gap-1">
                      {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[#85858e]" />}
                      <button
                        type="button"
                        onClick={() => jumpToCrumb(idx)}
                        className={`rounded-[6px] px-1.5 py-0.5 hover:bg-white/[0.06] ${
                          idx === breadcrumbs.length - 1
                            ? 'font-semibold text-[#f2f2f0]'
                            : 'text-[#b2b2b8]'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </span>
                  ))
                )}
              </nav>

              <div className="flex flex-wrap items-center gap-1.5">
                {!activeSearch && currentFolder.id !== 'root' && (
                  <button
                    type="button"
                    disabled={bulkProgress !== null}
                    onClick={() => void handleImportWholeFolder(currentFolder)}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-3 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-60 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {bulkProgress
                      ? `${bulkProgress.label} ${bulkProgress.done}/${bulkProgress.total}`
                      : 'Importar carpeta completa'}
                  </button>
                )}

                {!activeSearch && currentFolder.id !== 'root' && visiblePngCount > 0 && (
                  <button
                    type="button"
                    disabled={bulkProgress !== null}
                    onClick={() => void handleImportFolderIcons()}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#52d19a]/35 bg-[#52d19a]/[0.1] px-3 py-1.5 text-[12px] font-semibold text-[#8be6be] hover:bg-[#52d19a]/[0.18] disabled:opacity-60 whitespace-nowrap"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    Solo íconos .png
                  </button>
                )}
              </div>
            </div>

            {bulkProgress && (
              <div
                role="status"
                className="mx-5 mb-2 rounded-[11px] border border-[#f2f2f0]/35 bg-[#f2f2f0]/[0.1] px-3.5 py-2.5 text-[12.5px] text-[#f2f2f0]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{bulkProgress.label}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-[11px] text-[#e5a93c] tabular-nums">
                      {bulkProgress.done}/{bulkProgress.total}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        cancelBulkRef.current = true;
                      }}
                      className="rounded-[6px] border border-white/15 bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-[#f2f2f0] hover:bg-white/10"
                    >
                      Pausar
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#f2f2f0] transition-all duration-200"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((bulkProgress.done / Math.max(bulkProgress.total, 1)) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mx-5 mb-2 flex items-center justify-between gap-2 rounded-[11px] border border-[#ff6b6b]/35 bg-[#ff5a5a]/[0.08] px-3 py-2 text-[12.5px] text-[#f0c9c5]"
              >
                <span className="break-words leading-[1.45]">{error}</span>
                <button
                  type="button"
                  onClick={() => void fetchFolder()}
                  className="shrink-0 font-semibold text-[#ffb3ad] hover:underline"
                >
                  Reintentar
                </button>
              </div>
            )}

            {/* File list */}
            <div className="min-h-[260px] flex-1 overflow-y-auto px-5 pb-4">
              {loading ? (
                <div className="grid gap-2 py-2">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 rounded-[12px] border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 animate-pulse"
                    >
                      <div className="h-8 w-8 rounded-[8px] bg-white/[0.08]" />
                      <div className="flex-1 space-y-1.5">
                        <div className="h-3.5 w-48 rounded bg-white/[0.08]" />
                        <div className="h-2.5 w-28 rounded bg-white/[0.05]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="grid place-items-center py-14 text-center">
                  <Folder className="h-9 w-9 text-[#85858e]" />
                  <p className="mt-2.5 text-[14px] font-medium text-[#f2f2f0]">
                    No hay archivos compatibles aquí
                  </p>
                  <p className="mt-1 max-w-[38ch] text-[12.5px] text-[#85858e]">
                    {activeSearch
                      ? 'Prueba con otro término de búsqueda o limpia el filtro.'
                      : 'Abre otra carpeta o cambia el filtro superior para ver tus .litematic, .yaml, .zip o .png.'}
                  </p>
                </div>
              ) : (
                <ul className="grid gap-1.5">
                  {items.map((item) => {
                    const kind = getDatumFileKind(item);
                    const supported = isSupportedDatumFile(item.name);
                    const isBusy = downloadingId === item.id;

                    return (
                      <li
                        key={item.id}
                        className="flex items-center gap-3 rounded-[12px] border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 transition-colors hover:border-white/[0.14] hover:bg-white/[0.04]"
                      >
                        <span
                          className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] ${
                            kind === 'folder'
                              ? 'bg-[#f2f2f0]/[0.12] text-[#f2f2f0]'
                              : kind === 'litematic'
                                ? 'bg-[#52d19a]/[0.12] text-[#52d19a]'
                                : kind === 'farmcard'
                                  ? 'bg-[#f5b84a]/[0.12] text-[#f5b84a]'
                                  : kind === 'zip'
                                    ? 'bg-[#7aa2ff]/[0.14] text-[#9ec0ff]'
                                    : kind === 'icon'
                                      ? 'bg-white/[0.08] text-[#f2f2f0]'
                                      : 'bg-white/[0.04] text-[#85858e]'
                          }`}
                        >
                          {kind === 'folder' && <Folder className="h-4.5 w-4.5" />}
                          {kind === 'litematic' && <FileCode2 className="h-4.5 w-4.5" />}
                          {kind === 'farmcard' && <FileSpreadsheet className="h-4.5 w-4.5" />}
                          {kind === 'list' && <FileSpreadsheet className="h-4.5 w-4.5" />}
                          {kind === 'zip' && <FileArchive className="h-4.5 w-4.5" />}
                          {kind === 'icon' && <ImageIcon className="h-4.5 w-4.5" />}
                          {kind === 'other' && <FileCode2 className="h-4.5 w-4.5" />}
                        </span>

                        <div className="min-w-0 flex-1">
                          {isFolder(item) ? (
                            <button
                              type="button"
                              onClick={() => openFolder(item)}
                              className="block max-w-full truncate text-left text-[14px] font-semibold text-[#f2f2f0] hover:text-[#f2f2f0]"
                            >
                              {item.name}
                            </button>
                          ) : (
                            <p className="truncate text-[14px] font-medium text-[#f2f2f0]">
                              {item.name}
                            </p>
                          )}
                          <p className="truncate font-mono text-[11px] text-[#85858e]">
                            {isFolder(item)
                              ? 'Carpeta'
                              : [formatBytes(item.size), formatDriveDate(item.modifiedTime)]
                                  .filter(Boolean)
                                  .join(' · ') || 'Archivo'}
                          </p>
                        </div>

                        {isFolder(item) ? (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openFolder(item)}
                              className="rounded-[9px] border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[12px] font-semibold text-[#f2f2f0] hover:bg-white/[0.09]"
                            >
                              Abrir
                            </button>
                            <button
                              type="button"
                              disabled={bulkProgress !== null}
                              onClick={() => void handleImportWholeFolder(item)}
                              className="inline-flex items-center gap-1 rounded-[9px] bg-[#f2f2f0] px-2.5 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-55 whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Importar todo
                            </button>
                          </div>
                        ) : supported ? (
                          <button
                            type="button"
                            disabled={isBusy || bulkProgress !== null}
                            onClick={() => void handleImportSingle(item)}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-[9px] bg-[#f2f2f0] px-3 py-1.5 text-[12px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-60"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {isBusy ? 'Bajando…' : 'Importar'}
                          </button>
                        ) : (
                          <span className="shrink-0 font-mono text-[11px] text-[#85858e]">
                            No compatible
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {nextPageToken && !loading && (
                <div className="mt-3 text-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void fetchFolder({ pageToken: nextPageToken, append: true })}
                    className="rounded-[10px] border border-white/15 bg-white/[0.04] px-4 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08] disabled:opacity-60"
                  >
                    {loadingMore ? 'Cargando más…' : 'Cargar más archivos'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
