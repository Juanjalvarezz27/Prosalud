import { notify } from "../notify.ts";

export interface DownloadPdfOptions {
  url: string;
  filename: string;
  cacheKey?: string;
  successMessage?: string;
}

const pdfBlobCache = new Map<string, Promise<Blob>>();
const MAX_PDF_CACHE_ENTRIES = 20;

// Obtiene el Blob del PDF reutilizando caché por clave de estado para respuesta instantánea (8.4)
export function fetchPdfBlobCached(url: string, cacheKey?: string): Promise<Blob> {
  const key = cacheKey ? `${url}::${cacheKey}` : url;
  const cached = pdfBlobCache.get(key);
  if (cached) {
    return cached;
  }

  const request = fetch(url, { cache: "no-store" }).then(async (response) => {
    if (!response.ok) {
      const errData = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(errData?.error ?? "No se pudo generar el documento PDF.");
    }
    return response.blob();
  });

  if (pdfBlobCache.size >= MAX_PDF_CACHE_ENTRIES) {
    const oldestKey = pdfBlobCache.keys().next().value;
    if (oldestKey) pdfBlobCache.delete(oldestKey);
  }

  pdfBlobCache.set(key, request);
  request.catch(() => {
    if (pdfBlobCache.get(key) === request) {
      pdfBlobCache.delete(key);
    }
  });

  return request;
}

export function prefetchPdfBlob(url: string, cacheKey?: string) {
  void fetchPdfBlobCached(url, cacheKey).catch(() => {
    // El precalentamiento silencioso nunca muestra errores preventivos
  });
}

export function triggerPdfBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Retiene la URL temporal 30s para asegurar compatibilidad en navegadores móviles
  setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}

// Descarga un PDF desde la API manteniendo control de errores con Sonner (8.2 / 8.4)
export async function downloadPdfFromUrl({
  url,
  filename,
  cacheKey,
  successMessage,
}: DownloadPdfOptions): Promise<boolean> {
  try {
    const blob = await fetchPdfBlobCached(url, cacheKey);
    triggerPdfBlobDownload(blob, filename);
    if (successMessage) {
      notify.success(successMessage);
    }
    return true;
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : "Error de conexión al preparar el PDF.";
    notify.error(message);
    return false;
  }
}

// Abre la vista previa imprimible del PDF en nueva pestaña sin bloqueos de pop-up
export function openPdfPreview(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}
