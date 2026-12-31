import { useEffect, useState } from 'react';
import { Copy, Download, Link2, MapPin, Power, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';
import { CubeIcon } from './CubeIcon';
import { DatumMark } from './DatumMark';
import type { AtlasMachine } from '../types/atlas';
import type { FarmCard } from '../types/datum';

interface AtlasQrModalProps {
  machine: AtlasMachine | null;
  serverName: string;
  farmCard?: FarmCard;
  onClose: () => void;
  onCopyText: (text: string) => void;
}

export function AtlasQrModal({
  machine,
  serverName,
  farmCard,
  onClose,
  onCopyText,
}: AtlasQrModalProps) {
  const [qrMode, setQrMode] = useState<'url' | 'text'>('url');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const mainOut = farmCard?.resultados[0];
  const deepLinkUrl = machine
    ? `${window.location.origin}${window.location.pathname}?module=atlas&machine=${encodeURIComponent(machine.id)}`
    : '';
  const textPayload = machine
    ? [
        `Datum · Atlas · ${serverName}`,
        `${machine.name} (${machine.category})`,
        `Ubicación: ${machine.dimension} ${machine.coords.x}, ${machine.coords.y}, ${machine.coords.z}`,
        `TP: /tp @s ${machine.coords.x} ${machine.coords.y} ${machine.coords.z}`,
        `Interruptor: ${machine.hasKillSwitch ? 'Sí' : 'Pendiente'}`,
        mainOut
          ? `Producción: ~${mainOut.por_hora.promedio.toLocaleString('es-CL')}/h ${mainOut.item}`
          : null,
        machine.mobLimitNote ? `Reglas: ${machine.mobLimitNote}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const payload = qrMode === 'url' ? deepLinkUrl : textPayload;

  useEffect(() => {
    if (!machine) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      color: {
        dark: '#09090b',
        light: '#f2f2f0',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [machine, payload]);

  if (!machine) return null;

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `datum-qr-${machine.id}-${qrMode}.png`;
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[440px] rounded-[22px] border border-white/15 bg-[#111114] p-5 shadow-[0_28px_72px_rgba(0,0,0,0.6)] animate-rise space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#f2f2f0]">
              <QrCode className="h-3.5 w-3.5" />
              Cartel QR · Vista previa
            </p>
            <h2 className="mt-0.5 text-[19px] font-bold text-[#f2f2f0]">
              Ficha escaneable de la máquina
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar cartel QR"
            className="rounded-[8px] p-1 text-[#b2b2b8] hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* QR mode switcher */}
        <div className="inline-flex w-full rounded-[11px] border border-white/[0.08] bg-[#0b0b0f] p-1">
          <button
            type="button"
            onClick={() => setQrMode('url')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              qrMode === 'url'
                ? 'bg-[#f2f2f0] font-semibold text-[#0b0b0d]'
                : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Enlace a Atlas
          </button>
          <button
            type="button"
            onClick={() => setQrMode('text')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              qrMode === 'text'
                ? 'bg-[#f2f2f0] font-semibold text-[#0b0b0d]'
                : 'text-[#b2b2b8] hover:text-[#f2f2f0]'
            }`}
          >
            <Copy className="h-3.5 w-3.5" />
            Texto y /tp
          </button>
        </div>

        {/* Industrial Datum plaque */}
        <div className="rounded-[18px] border border-[#f2f2f0]/35 bg-gradient-to-b from-[#17171f] to-[#0b0b0f] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
            <span className="inline-flex items-center gap-2 text-[13px] font-bold text-[#f2f2f0]">
              <DatumMark className="h-5 w-5" />
              Datum · Atlas
            </span>
            <span className="rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#b2b2b8]">
              {serverName}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="shrink-0 rounded-[12px] bg-[#f2f2f0] p-2">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Código QR de ${machine.name}`}
                  className="h-[116px] w-[116px] block"
                />
              ) : (
                <div className="grid h-[116px] w-[116px] place-items-center text-[#09090b]">
                  <QrCode className="h-8 w-8 animate-pulse" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2">
                {mainOut && <CubeIcon itemId={mainOut.item} className="w-6 h-6" />}
                <p className="text-[16px] font-bold leading-snug text-[#f2f2f0] truncate">
                  {machine.name}
                </p>
              </div>
              <p className="inline-flex items-center gap-1 font-mono text-[11px] text-[#b2b2b8]">
                <MapPin className="h-3 w-3 text-[#f2f2f0]" />
                {machine.dimension} · {machine.coords.x}, {machine.coords.y}, {machine.coords.z}
              </p>
              <p
                className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                  machine.hasKillSwitch ? 'text-[#52d19a]' : 'text-[#ffb3ad]'
                }`}
              >
                <Power className="h-3 w-3" />
                Interruptor: {machine.hasKillSwitch ? 'Sí' : 'Pendiente'}
              </p>
              {mainOut && (
                <p className="font-mono text-[11.5px] font-semibold text-[#f2f2f0]">
                  ~{mainOut.por_hora.promedio.toLocaleString('es-CL')}/h {mainOut.item}
                </p>
              )}
            </div>
          </div>

          {machine.mobLimitNote && (
            <p className="border-t border-white/[0.07] pt-2 text-[11.5px] text-[#85858e]">
              {machine.mobLimitNote}
            </p>
          )}
        </div>

        <p className="text-[12px] leading-[1.5] text-[#85858e]">
          {qrMode === 'url'
            ? 'Al escanear este QR desde el celular se abrirá Datum directamente en la ficha de esta máquina dentro de Atlas.'
            : 'Codifica nombre, coordenadas, comando /tp, reglas de apagado y producción medida — funciona incluso sin conexión.'}
        </p>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => onCopyText(payload)}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/15 bg-white/[0.04] px-3.5 py-2 text-[12.5px] font-semibold text-[#f2f2f0] hover:bg-white/[0.08]"
          >
            <Copy className="h-3.5 w-3.5" />
            {qrMode === 'url' ? 'Copiar enlace' : 'Copiar texto'}
          </button>
          <button
            type="button"
            disabled={!qrDataUrl}
            onClick={handleDownloadQr}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f2f2f0] px-3.5 py-2 text-[12.5px] font-semibold text-[#09090b] hover:bg-[#ffffff] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar QR (.png)
          </button>
        </div>
      </div>
    </div>
  );
}
