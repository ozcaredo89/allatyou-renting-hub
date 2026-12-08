import { useEffect, useState } from "react";
import { Download, EllipsisVertical, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type PwaWindow = Window & { __aayInstallPrompt?: BeforeInstallPromptEvent | null };

const DISMISS_KEY = "aay_pwa_banner_dismissed";

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

function isAndroidDevice(): boolean {
  if (typeof window === "undefined") return false;
  return /android/i.test(window.navigator.userAgent);
}

/**
 * Banner para instalar la PWA "Inspección AAY" desde el navegador móvil.
 * El evento `beforeinstallprompt` se captura globalmente en main.tsx (se dispara una sola vez al cargar),
 * así el botón funciona aunque el usuario llegue a esta ruta desde /login u otra pantalla.
 * Si el navegador no ofrece el prompt, se muestran instrucciones manuales (Android / iPhone).
 * Se oculta si ya está instalada (modo standalone) o si el usuario lo descarta.
 */
export default function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => (typeof window === "undefined" ? null : (window as PwaWindow).__aayInstallPrompt ?? null)
  );
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [standalone] = useState<boolean>(() => isStandaloneMode());
  const [isIos] = useState<boolean>(() => isIosDevice());
  const [isAndroid] = useState<boolean>(() => isAndroidDevice());

  useEffect(() => {
    if (standalone || dismissed) return;

    const syncPrompt = () => {
      setDeferredPrompt((window as PwaWindow).__aayInstallPrompt ?? null);
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };

    syncPrompt();
    window.addEventListener("aay-installprompt", syncPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("aay-installprompt", syncPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, [standalone, dismissed]);

  if (standalone || dismissed) return null;
  // En escritorio solo mostramos el banner si el navegador ofrece el prompt nativo
  if (!deferredPrompt && !isIos && !isAndroid) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    // El prompt solo puede usarse una vez
    (window as PwaWindow).__aayInstallPrompt = null;
    setDeferredPrompt(null);
    if (outcome === "accepted") setDismissed(true);
  };

  return (
    <div className="mx-auto max-w-2xl mb-3 rounded-2xl bg-slate-900 text-white px-4 py-3 shadow-md border border-slate-700/80 flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-emerald-400">
          App Inspección AAY
        </p>
        {deferredPrompt ? (
          <p className="text-xs text-slate-300">
            Instálala en tu celular para abrir esta pantalla en 1 toque.
          </p>
        ) : isIos ? (
          <p className="text-xs text-slate-300 flex items-center gap-1 flex-wrap">
            <span>Instálala en tu iPhone desde Safari: toca</span>
            <span className="inline-flex items-center gap-0.5 font-semibold text-white">
              <Share className="w-3.5 h-3.5 text-emerald-400" /> Compartir
            </span>
            <span>→ «Agregar a inicio».</span>
          </p>
        ) : (
          <p className="text-xs text-slate-300 flex items-center gap-1 flex-wrap">
            <span>Instálala desde Chrome: toca el menú</span>
            <span className="inline-flex items-center gap-0.5 font-semibold text-white">
              <EllipsisVertical className="w-3.5 h-3.5 text-emerald-400" />
            </span>
            <span>→ «Instalar app» o «Agregar a pantalla principal».</span>
          </p>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-bold text-xs px-3 py-2 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Instalar app
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso de instalación"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
