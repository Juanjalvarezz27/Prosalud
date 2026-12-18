// Tipos y constantes compartidas del módulo independiente de Facturación Fiscal (SENIAT)

export type TipoImpuestoFiscal = "GRAVADO_16" | "REDUCIDO_8" | "EXENTO";
export type TipoContribuyenteFiscal = "ORDINARIO" | "ESPECIAL";
export type ModoPrecioCatalogoFiscal = "MAS_IVA" | "IVA_INCLUIDO";
export type ModoEmisionFiscal = "FORMA_LIBRE_FISICA" | "DIGITAL_API";
export type FormatoPapelFiscal = "CARTA" | "MEDIA_CARTA" | "PERSONALIZADO";
export type TipoDocumentoFiscal = "FACTURA" | "NOTA_CREDITO" | "NOTA_DEBITO";
export type EstadoDocumentoFiscal = "EMITIDA" | "ANULADA";
export type CondicionPagoFiscal = "CONTADO" | "CREDITO";
export type AccionAuditoriaFiscal =
  | "EMISION"
  | "ANULACION"
  | "IMPRESION_ORIGINAL"
  | "IMPRESION_COPIA"
  | "NOTA_CREDITO"
  | "NOTA_DEBITO"
  | "CAMBIO_CONFIG";

export type ModoImpresionFiscal = "PREIMPRESO" | "COMPLETO_COPIA";

export const DEFAULT_FISCAL_CONFIG = {
  id: "default",
  razonSocial: "ProSalud Servicios Integrales, C.A.",
  rif: "J-50435652-2",
  domicilioFiscal:
    "Av 6 Edif Chama Piso 1 Apt A-1, Sector Las Acacias, Pquia Juan Ignacio Montilla, Mcipio Valera, Trujillo, Zona Postal 3101",
  telefono: "+58 412-2230842",
  tipoContribuyente: "ORDINARIO" as TipoContribuyenteFiscal,
  modoPrecioCatalogo: "IVA_INCLUIDO" as ModoPrecioCatalogoFiscal,
  serieFactura: "",
  proximoNumeroFactura: 1,
  digitosCorrelativo: 5,
  proximoNumeroNotaCredito: 1,
  proximoNumeroNotaDebito: 1,
  prefijoControl: "00-",
  proximoNumeroControl: 1,
  digitosControl: 5,
  modoEmisionActivo: "FORMA_LIBRE_FISICA" as ModoEmisionFiscal,
  formatoPapel: "CARTA" as FormatoPapelFiscal,
  anchoHojaMm: "215.9",
  altoHojaMm: "279.4",
  margenSuperiorMm: "42.0",
  margenInferiorMm: "25.0",
  margenIzquierdoMm: "12.0",
  margenDerechoMm: "12.0",
  tamanoFuentePt: "9.5",
} as const;

export const PAPER_FORMAT_PRESETS: Record<
  Exclude<FormatoPapelFiscal, "PERSONALIZADO">,
  { label: string; anchoHojaMm: string; altoHojaMm: string }
> = {
  CARTA: {
    label: "Carta (215,9 × 279,4 mm)",
    anchoHojaMm: "215.9",
    altoHojaMm: "279.4",
  },
  MEDIA_CARTA: {
    label: "Media Carta (215,9 × 139,7 mm)",
    anchoHojaMm: "215.9",
    altoHojaMm: "139.7",
  },
};

export const TIPO_DOCUMENTO_LABELS: Record<TipoDocumentoFiscal, string> = {
  FACTURA: "FACTURA",
  NOTA_CREDITO: "NOTA DE CRÉDITO",
  NOTA_DEBITO: "NOTA DE DÉBITO",
};

export const TIPO_IMPUESTO_LABELS: Record<TipoImpuestoFiscal, string> = {
  GRAVADO_16: "Gravado 16%",
  REDUCIDO_8: "Reducido 8%",
  EXENTO: "Exento (E)",
};

export interface ConfiguracionFiscalDto {
  id: string;
  razonSocial: string;
  rif: string;
  domicilioFiscal: string;
  telefono: string;
  tipoContribuyente: TipoContribuyenteFiscal;
  modoPrecioCatalogo: ModoPrecioCatalogoFiscal;
  serieFactura: string;
  proximoNumeroFactura: number;
  digitosCorrelativo: number;
  proximoNumeroNotaCredito: number;
  proximoNumeroNotaDebito: number;
  prefijoControl: string;
  proximoNumeroControl: number;
  digitosControl: number;
  modoEmisionActivo: ModoEmisionFiscal;
  formatoPapel: FormatoPapelFiscal;
  anchoHojaMm: string;
  altoHojaMm: string;
  margenSuperiorMm: string;
  margenInferiorMm: string;
  margenIzquierdoMm: string;
  margenDerechoMm: string;
  tamanoFuentePt: string;
}

export interface FacturaFiscalItemDto {
  id: string;
  orden: number;
  productoId: string | null;
  codigo: string | null;
  descripcion: string;
  cantidad: string;
  tipoImpuesto: TipoImpuestoFiscal;
  alicuotaIva: string;
  precioUnitarioBaseBs: string;
  subtotalBaseBs: string;
}

export interface AuditoriaFiscalDto {
  id: string;
  accion: AccionAuditoriaFiscal;
  usuarioNombre: string;
  detalleJson: unknown;
  createdAt: string;
}

export interface FacturaFiscalSummaryDto {
  id: string;
  tipoDocumento: TipoDocumentoFiscal;
  numeroDocumento: string;
  numeroControl: string;
  estado: EstadoDocumentoFiscal;
  fechaEmision: string;
  condicionPago: CondicionPagoFiscal;
  fechaVencimiento: string | null;
  tasaBcv: string;
  fechaTasaBcv: string;
  clienteId: string | null;
  clienteNombre: string;
  clienteRif: string;
  notaEntregaId: string | null;
  notaEntregaNumero: string | null;
  facturaAfectadaId: string | null;
  facturaAfectadaNumero: string | null;
  subtotalExentoBs: string;
  baseImponible16Bs: string;
  iva16Bs: string;
  baseImponible8Bs: string;
  iva8Bs: string;
  baseIgtfBs: string;
  igtf3Bs: string;
  totalAntesIgtfBs: string;
  totalBs: string;
  totalRefUsdBcv: string;
  creadoPorNombre: string;
}

export interface FacturaFiscalDetailDto extends FacturaFiscalSummaryDto {
  modoEmision: ModoEmisionFiscal;
  emisorRazonSocial: string;
  emisorRif: string;
  emisorDomicilioFiscal: string;
  emisorTelefono: string;
  clienteDomicilioFiscal: string;
  clienteTelefono: string;
  observaciones: string | null;
  motivoAnulacion: string | null;
  anuladaEn: string | null;
  anuladaPorNombre: string | null;
  facturaAfectadaControl: string | null;
  facturaAfectadaFecha: string | null;
  items: FacturaFiscalItemDto[];
  documentosDerivados: Array<{
    id: string;
    tipoDocumento: TipoDocumentoFiscal;
    numeroDocumento: string;
    numeroControl: string;
    estado: EstadoDocumentoFiscal;
    fechaEmision: string;
    totalBs: string;
    items: Array<{
      productoId: string | null;
      descripcion: string;
      cantidad: string;
    }>;
  }>;
  auditorias: AuditoriaFiscalDto[];
}
