"use client";

import * as React from "react";
import { Skeleton } from "@/src/components/ui";

// Monta el iframe solo en pantallas de escritorio (>=640px) para evitar descargas dobles de PDF en móvil
export function DesktopPdfFrame({ src, title }: { src: string; title: string }) {
  const [isDesktop, setIsDesktop] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  if (!isDesktop) return null;

  return (
    <div className="relative h-[76vh] w-full overflow-hidden rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white">
      {!loaded ? (
        <div
          className="absolute inset-0 z-10 space-y-4 bg-white p-6"
          aria-busy="true"
          aria-label="Cargando visor PDF"
        >
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : null}
      <iframe
        src={src}
        title={title}
        onLoad={() => setLoaded(true)}
        className="h-full w-full bg-white"
      />
    </div>
  );
}
