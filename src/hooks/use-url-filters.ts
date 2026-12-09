"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildPaginationQueryString } from "@/src/lib/pagination";

// Hook compartido para búsqueda con debounce y filtros sincronizados en URL
export function useUrlSearchFilters(initialQuery: string, debounceMs = 300) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = React.useTransition();
  const [query, setQuery] = React.useState(initialQuery);
  const [prevInitialQuery, setPrevInitialQuery] = React.useState(initialQuery);

  // Sincroniza el input si la URL cambia externamente (ej. botones Atrás/Adelante)
  if (initialQuery !== prevInitialQuery) {
    setPrevInitialQuery(initialQuery);
    setQuery(initialQuery);
  }

  const applyFilter = React.useCallback(
    (updates: Record<string, string | null>) => {
      const qs = buildPaginationQueryString(searchParams, updates);
      startTransition(() => {
        router.replace(qs ? `${pathname}?${qs}` : pathname);
      });
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === initialQuery) return;
    const timer = window.setTimeout(() => {
      applyFilter({ q: trimmed || null });
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [query, initialQuery, debounceMs, applyFilter]);

  const refresh = React.useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);

  return {
    query,
    setQuery,
    isPending,
    applyFilter,
    refresh,
  };
}
