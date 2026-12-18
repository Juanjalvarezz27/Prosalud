// Patrón Adapter para emisión fiscal (Providencia 0071 Forma Libre + preparación Providencia SNAT/2026/00093)

import type { FiscalCalculationResult } from "./calculator.ts";
import type {
  CondicionPagoFiscal,
  ModoEmisionFiscal,
  TipoDocumentoFiscal,
} from "./types.ts";
import { validateNumeroControlInput } from "./validation.ts";

export interface FiscalEmissionPayload {
  tipoDocumento: TipoDocumentoFiscal;
  numeroDocumento: string;
  numeroControlSolicitado: string;
  fechaEmisionIso: string;
  condicionPago: CondicionPagoFiscal;
  fechaVencimientoIso: string | null;
  tasaBcv: string;
  fechaTasaBcvIso: string;
  emisor: {
    razonSocial: string;
    rif: string;
    domicilioFiscal: string;
    telefono: string;
  };
  cliente: {
    nombre: string;
    rif: string;
    domicilioFiscal: string;
    telefono: string;
  };
  facturaAfectada?: {
    numeroDocumento: string;
    numeroControl: string;
    fechaEmisionIso: string;
  } | null;
  calculo: FiscalCalculationResult;
}

export interface FiscalEmissionResult {
  numeroControlAsignado: string;
  modoEmision: ModoEmisionFiscal;
  proveedorNombre: string;
  payloadDigitalSerializado?: Record<string, unknown>;
}

export interface IFiscalEmissionProvider {
  readonly modo: ModoEmisionFiscal;
  readonly nombre: string;
  emitir(payload: FiscalEmissionPayload): Promise<FiscalEmissionResult>;
}

// Proveedor activo: valida y registra el N° de Control físico confirmado en Forma Libre
export class FormaLibreLocalProvider implements IFiscalEmissionProvider {
  readonly modo: ModoEmisionFiscal = "FORMA_LIBRE_FISICA";
  readonly nombre = "FormaLibreLocalProvider";

  async emitir(payload: FiscalEmissionPayload): Promise<FiscalEmissionResult> {
    const check = validateNumeroControlInput(payload.numeroControlSolicitado);
    if (!check.ok) {
      throw new Error(check.error);
    }
    return {
      numeroControlAsignado: check.numeroControl,
      modoEmision: this.modo,
      proveedorNombre: this.nombre,
    };
  }
}

// Serializador estándar listo para futura Imprenta Digital autorizada (SNAT/2026/00093)
export function serializeDigitalFiscalPayload(
  payload: FiscalEmissionPayload
): Record<string, unknown> {
  return {
    versionEsquema: "SENIAT-00093-DRAFT-1",
    documento: {
      tipo: payload.tipoDocumento,
      numero: payload.numeroDocumento,
      fechaEmision: payload.fechaEmisionIso,
      condicionPago: payload.condicionPago,
      fechaVencimiento: payload.fechaVencimientoIso,
      tasaBcv: payload.tasaBcv,
      fechaTasaBcv: payload.fechaTasaBcvIso,
      documentoAfectado: payload.facturaAfectada ?? null,
    },
    emisor: payload.emisor,
    receptor: payload.cliente,
    detalles: payload.calculo.items.map((item) => ({
      orden: item.orden,
      codigo: item.codigo,
      descripcion: item.descripcion,
      cantidad: item.cantidad,
      tipoImpuesto: item.tipoImpuesto,
      alicuotaIva: item.alicuotaIva,
      precioUnitarioBaseBs: item.precioUnitarioBaseBs,
      subtotalBaseBs: item.subtotalBaseBs,
    })),
    totales: {
      subtotalExentoBs: payload.calculo.subtotalExentoBs,
      baseImponible16Bs: payload.calculo.baseImponible16Bs,
      iva16Bs: payload.calculo.iva16Bs,
      baseImponible8Bs: payload.calculo.baseImponible8Bs,
      iva8Bs: payload.calculo.iva8Bs,
      totalAntesIgtfBs: payload.calculo.totalAntesIgtfBs,
      baseIgtfBs: payload.calculo.baseIgtfBs,
      igtf3Bs: payload.calculo.igtf3Bs,
      totalBs: payload.calculo.totalBs,
      totalRefUsdBcv: payload.calculo.totalRefUsdBcv,
    },
  };
}

// Stub preparado para conectar API de Imprenta Digital autorizada sin tocar BD ni UI
export class ImprentaDigitalProviderStub implements IFiscalEmissionProvider {
  readonly modo: ModoEmisionFiscal = "DIGITAL_API";
  readonly nombre = "ImprentaDigitalProviderStub";

  async emitir(payload: FiscalEmissionPayload): Promise<FiscalEmissionResult> {
    const serialized = serializeDigitalFiscalPayload(payload);
    // Verifica configuración futura de endpoint antes de intentar emitir en modo digital
    if (!process.env.FISCAL_DIGITAL_API_URL) {
      throw new Error(
        "El modo Imprenta Digital (API) aún no tiene credenciales configuradas (FISCAL_DIGITAL_API_URL). Usa Forma Libre Física."
      );
    }
    const check = validateNumeroControlInput(payload.numeroControlSolicitado);
    if (!check.ok) {
      throw new Error(check.error);
    }
    return {
      numeroControlAsignado: check.numeroControl,
      modoEmision: this.modo,
      proveedorNombre: this.nombre,
      payloadDigitalSerializado: serialized,
    };
  }
}

export function getFiscalEmissionProvider(
  modo: ModoEmisionFiscal
): IFiscalEmissionProvider {
  if (modo === "DIGITAL_API") {
    return new ImprentaDigitalProviderStub();
  }
  return new FormaLibreLocalProvider();
}
