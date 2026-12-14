import { NgTemplateOutlet } from '@angular/common';
import { Component, HostListener, OnDestroy, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { timeout } from 'rxjs/operators';
import { ComparisonsService } from '../../core/services/comparisons.service';
import { SuppliesService } from '../../core/services/supplies.service';
import { ServicesService } from '../../core/services/services.service';
import { ServiceTariff, ServiceType } from '../../core/models/service.model';
import { ExtractComparisonResponse } from '../../core/models/comparison.model';
import { SupplyKind, SupplyOption } from '../../core/models/supply.model';
import { BasikoLoader } from '../../shared/components/basiko-loader/basiko-loader';
import { SupplyTypeStep } from '../../shared/components/supply-type-step/supply-type-step';
import { HolderData, OwnershipChange, SupplyPointData } from './new-supply.types';
import { ProductSelectStep, EligibleProduct } from './steps/product-select-step/product-select-step';
import { HolderDataStep } from './steps/holder-data-step/holder-data-step';
import { SupplyPointStep } from './steps/supply-point-step/supply-point-step';
import { DocumentsStep, SupplyDocuments } from './steps/documents-step/documents-step';
import { ResultStep } from './steps/result-step/result-step';
import { ContractedPowerStep } from './steps/contracted-power-step/contracted-power-step';
import { Icon } from '../../shared/components/icon/icon';

type Step = 1 | 2 | 3 | 4 | 5 | 6;

/** Pantalla visible del asistente de alta. Antes cada una era un modal independiente que se cerraba y abría
 *  (parpadeo); ahora todas viven dentro del mismo panel y solo cambia el contenido, con transición. */
type WizardView = 'mode' | 'invoice' | 'active' | 'ownership' | 'holder' | 'point' | 'product' | 'power' | 'documents' | 'review';

const WIZARD_ORDER: WizardView[] = ['mode', 'invoice', 'active', 'ownership', 'holder', 'point', 'product', 'power', 'documents', 'review'];

/** Etapas que se muestran en la barra de progreso (varias pantallas comparten etapa) */
const WIZARD_STAGES = ['Método', 'Titular', 'Suministro', 'Producto', 'Documentos', 'Revisión'] as const;
const VIEW_STAGE: Record<WizardView, number> = {
  mode: 0, invoice: 0, active: 1, ownership: 1, holder: 1, point: 2, product: 3, power: 3, documents: 4, review: 5,
};
/** Ancho del panel según la pantalla — se anima al cambiar (ver .sx-modal) */
const VIEW_WIDTH: Record<WizardView, string> = {
  mode: '820px', invoice: '760px', active: '820px', ownership: '820px',
  holder: '660px', point: '660px', product: '660px', power: '660px', documents: '660px', review: '720px',
};

const GENERIC_ERROR = 'Ocurrió un error inesperado. Por favor intenta de nuevo más tarde.';

/** El backend no siempre devuelve el mismo formato de error, y a veces { message } trae adentro, como texto, el
 *  JSON crudo que le llegó de un proveedor externo (ej. Gana) reenviado tal cual — ej.
 *  { message: "{\"error\":true,\"msg\":[\"CupsContratable: El cups tiene...\"]}" }. Esta función "desenvuelve"
 *  cualquier nivel de anidado (objeto, string-JSON-serializado, array) hasta encontrar el texto legible, y le
 *  limpia el prefijo "NombreDeCodigo: " para mostrar solo el mensaje al usuario. */
function extractErrorMessage(e: any, fallback: string): string {
  const stripCode = (s: string) => s.replace(/^[A-Za-z][\w]*:\s*/, '').trim();

  const unwrap = (value: unknown): string | null => {
    if (value == null) return null;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const nested = unwrap(JSON.parse(trimmed));
          if (nested) return nested;
        } catch { /* no era JSON válido — se muestra el texto tal cual */ }
      }
      return stripCode(trimmed);
    }
    if (Array.isArray(value)) {
      const parts = value.map(unwrap).filter((v): v is string => !!v);
      return parts.length ? parts.join(' ') : null;
    }
    if (typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      return unwrap(obj['message']) ?? unwrap(obj['msg']) ?? unwrap(obj['detail']) ?? unwrap(obj['title']) ?? null;
    }
    return null;
  };

  return unwrap(e?.error) ?? fallback;
}

interface ErrorFieldInfo { step: Step; focusId: string; label: string; }

/** Mapea el texto libre que devuelve el backend (sin código de campo) a dónde corregirlo en el wizard.
 *  El orden importa: los patrones más específicos van primero para no matchear con uno genérico (ej. "dni"). */
const ERROR_FIELD_PATTERNS: { pattern: RegExp; step: Step; focusId: string; label: string }[] = [
  { pattern: /cnae/i,                                            step: 2, focusId: 'holder-cnae',         label: 'CNAE de la empresa' },
  { pattern: /contacto.*dni|contacto.*nif|dni.*contacto|contactdni/i, step: 2, focusId: 'holder-contact-dni', label: 'DNI del contacto' },
  { pattern: /nombre.*contacto|contactname/i,                    step: 2, focusId: 'holder-contact-name', label: 'nombre de contacto' },
  { pattern: /titular anterior|previousholderdni/i,              step: 2, focusId: 'holder-previous-dni', label: 'DNI del titular anterior' },
  { pattern: /raz[oó]n social|tradename/i,                       step: 2, focusId: 'holder-name',         label: 'razón social' },
  { pattern: /\bcif\b/i,                                         step: 2, focusId: 'holder-dni',          label: 'CIF' },
  { pattern: /holdername/i,                                      step: 2, focusId: 'holder-name',         label: 'nombre del titular' },
  { pattern: /holderdni|\bdni\b/i,                                step: 2, focusId: 'holder-dni',          label: 'DNI del titular' },
  { pattern: /tel[eé]fono|phone/i,                               step: 2, focusId: 'holder-phone',        label: 'teléfono' },
  { pattern: /correo|email/i,                                    step: 2, focusId: 'holder-email',        label: 'correo electrónico' },
  { pattern: /cups/i,                                            step: 3, focusId: 'sp-cups',             label: 'CUPS' },
  { pattern: /iban/i,                                            step: 3, focusId: 'sp-iban',             label: 'IBAN' },
  { pattern: /c[oó]digo postal|postalcode/i,                     step: 3, focusId: 'sp-postal-code',      label: 'código postal' },
  { pattern: /provincia|province/i,                              step: 3, focusId: 'sp-province',         label: 'provincia' },
  { pattern: /localidad|municipio|city|locality/i,               step: 3, focusId: 'sp-city',             label: 'localidad' },
  { pattern: /direcci[oó]n|calle|street/i,                       step: 3, focusId: 'sp-street',           label: 'dirección' },
  { pattern: /n[uú]mero|number/i,                                step: 3, focusId: 'sp-number',           label: 'número' },
];

function detectErrorField(message: string): ErrorFieldInfo | null {
  const hit = ERROR_FIELD_PATTERNS.find(p => p.pattern.test(message));
  return hit ? { step: hit.step, focusId: hit.focusId, label: hit.label } : null;
}

@Component({
  selector: 'app-new-supply',
  standalone: true,
  imports: [
    BasikoLoader, SupplyTypeStep, ProductSelectStep, HolderDataStep, SupplyPointStep, ContractedPowerStep,
    DocumentsStep, ResultStep, Icon, NgTemplateOutlet,
  ],
  templateUrl: './new-supply.html',
})
export class NewSupplyComponent implements OnDestroy {
  private comparisonsSvc = inject(ComparisonsService);
  private suppliesSvc = inject(SuppliesService);
  private servicesSvc = inject(ServicesService);
  private sanitizer = inject(DomSanitizer);

  private readonly supplyKindToServiceType: Record<'electricity' | 'gas' | 'internet', ServiceType> = {
    electricity: 'LUZ',
    gas: 'GAS',
    internet: 'INTERNET',
  };

  step = signal<Step>(1);
  selectedSupply = signal<SupplyKind>(null);
  /** Elegido en el modal "¿Cómo quieres dar el alta?" — determina si se abre el modal de factura (OCR) o se
   *  va directo al formulario manual. Los pasos/validaciones son los mismos en ambos casos. */
  altaMode = signal<'automatica' | 'manual' | null>(null);
  showModeModal = signal(false);
  /** Selección dentro del modal, antes de confirmar con "Continuar" — altaMode recién se fija al confirmar */
  pendingAltaMode = signal<'automatica' | 'manual' | null>(null);
  /** null = sin responder todavía (bloquea el Step 2); false = el punto no tiene hoy luz/gas con ninguna
   *  comercializadora (alta nueva, manda "AZ" a Gana) — en ese caso no hay titular anterior, se salta la modal
   *  de titularidad y se fija ownershipType en 'without-change' (sin cambio, sin pedir DNI de titular anterior) */
  hasActiveSupply = signal<boolean | null>(null);
  /** Selección dentro del modal de "¿tiene suministro activo?", antes de confirmar con "Continuar" */
  pendingHasActiveSupply = signal<boolean | null>(null);
  ownershipType = signal<OwnershipChange>(null);
  /** Selección dentro del modal de titularidad, antes de confirmar con "Continuar" */
  pendingOwnership = signal<OwnershipChange>(null);
  status = signal<'idle' | 'success' | 'error'>('idle');
  submitError = signal('');
  errorFieldInfo = signal<ErrorFieldInfo | null>(null);
  verificationWarning = signal<string | null>(null);
  registering = signal(false);

  showInvoiceModal = signal(false);
  invoiceFile = signal<File | null>(null);
  invoicePreviewUrl = signal<SafeResourceUrl | null>(null);
  invoicePreviewKind = signal<'image' | 'pdf' | 'other'>('other');
  invoiceSubmitted = false;
  private invoiceObjectUrl: string | null = null;

  comparisonLoading = signal(false);
  comparisonError = signal('');
  extractResult = signal<ExtractComparisonResponse | null>(null);
  holderPrefill = signal<Partial<HolderData> | null>(null);
  supplyPointPrefill = signal<Partial<SupplyPointData> | null>(null);

  /** Alta directa exige elegir un producto con comisión fija antes de poder dar de alta — ver POST /api/supplies/register-direct */
  selectedProductId = signal<number | null>(null);
  loadingProducts = signal(false);
  eligibleProducts = signal<EligibleProduct[]>([]);
  productsError = signal('');

  /** Alta manual de luz: sin factura no hay OCR que lea la potencia contratada, pero Gana la exige
   *  igual — se pide a mano, justo después de elegir el producto (para saber cuántos períodos pide).
   *  En automática sirve además de red de seguridad: si el OCR no pudo leer algún período, se pide
   *  solo ese dato (prellenando lo que sí se leyó) en vez de bloquear el alta en silencio. */
  showPowerStep = signal(false);
  manualContractedPower = signal<number[] | null>(null);
  /** Potencia contratada por período (P1..P6) tal como la leyó el OCR, null donde no se pudo leer */
  ocrContractedPower = signal<(number | null)[] | null>(null);
  needsManualPower(): boolean {
    if (this.selectedSupply() !== 'electricity') return false;
    if (this.altaMode() === 'manual') return true;
    const ocrPower = this.ocrPowerForSelectedProduct();
    return !ocrPower || ocrPower.some(v => v == null);
  }
  powerPeriodLabels = computed<string[]>(() => {
    const p = this.selectedProduct();
    const fromEnergy = p?.energyPeriods?.map(e => e.period) ?? [];
    if (fromEnergy.length) return fromEnergy;
    const fromPower = p?.powerPeriods?.map(pp => pp.period) ?? [];
    return fromPower.length ? fromPower : ['P1', 'P2'];
  });
  /** Recorta la lectura del OCR (siempre 6 períodos) a los períodos reales del producto elegido */
  ocrPowerForSelectedProduct = computed<(number | null)[] | null>(() => {
    const ocrPower = this.ocrContractedPower();
    if (!ocrPower) return null;
    return this.powerPeriodLabels().map((_, i) => ocrPower[i] ?? null);
  });
  /** En automática el texto se mantiene neutro a propósito — no menciona que "falló el OCR" para no
   *  generar dudas; solo aparece cuando hace falta, así que no necesita explicar por qué. */
  powerStepLead = computed(() =>
    this.altaMode() === 'manual'
      ? 'Es obligatoria para enviar el alta a la comercializadora — en el alta manual no hay factura de donde leerla.'
      : 'Confirma este dato para poder enviar el alta a la comercializadora.',
  );
  /** Texto para el bloque de revisión, ej. "P1 4.6 kW, P2 3.45 kW" — null si no aplica (no es luz manual) */
  powerSummary = computed<string | null>(() => {
    const power = this.manualContractedPower();
    if (!power) return null;
    const labels = this.powerPeriodLabels();
    return power.map((v, i) => `${labels[i] ?? `P${i + 1}`} ${v} kW`).join(', ');
  });

  /** ¿El alta pide fotos del DNI? Lo decide el proveedor del producto (luz) o de la tarifa (gas) elegido —
   *  `requiresIdentityDocuments` en GET /api/services. Si es true, register-direct exige DniFront y DniBack
   *  (si faltan, 400); si no, el paso "Documentos" no se muestra. */
  requiresIdentityDocs = computed(() => !!this.selectedProduct()?.requiresIdentityDocuments);

  /** Etapas visibles: sin "Documentos" cuando el alta no pide DNI */
  stages = computed<readonly string[]>(() =>
    this.requiresIdentityDocs() ? WIZARD_STAGES : WIZARD_STAGES.filter(s => s !== 'Documentos'));

  pad(n: number): string { return n.toString().padStart(2, '0'); }

  /** Qué pantalla del asistente toca mostrar — misma lógica que tenían los @if de cada modal */
  wizardView = computed<WizardView | null>(() => {
    if (this.status() !== 'idle' || this.registering()) return null;
    if (this.showModeModal()) return 'mode';
    if (this.showInvoiceModal()) return 'invoice';
    switch (this.step()) {
      case 2:
        if (this.hasActiveSupply() === null) return 'active';
        return 'holder';
      case 3: return 'point';
      case 4: return this.showPowerStep() ? 'power' : 'product';
      case 5: return 'documents';
      case 6: return 'review';
      default: return null;
    }
  });

  /** Dirección de la transición: hacia delante entra por la derecha, al volver entra por la izquierda */
  private lastViewIndex = -1;
  wizardMotion = computed(() => {
    const view = this.wizardView();
    const idx = view ? WIZARD_ORDER.indexOf(view) : -1;
    const dir: 'fwd' | 'back' = idx >= this.lastViewIndex ? 'fwd' : 'back';
    this.lastViewIndex = idx;
    return { view, dir };
  });

  wizardStage = computed(() => {
    const view = this.wizardView();
    if (!view) return 0;
    const idx = this.stages().indexOf(WIZARD_STAGES[VIEW_STAGE[view]]);
    return idx < 0 ? 0 : idx;
  });

  wizardWidth = computed(() => {
    const view = this.wizardView();
    const w = view ? VIEW_WIDTH[view] : '660px';
    // Con los pasos a la izquierda el panel gana el ancho de esa columna
    // El panel gana el ancho de la columna de pasos
    return `calc(${w} + 220px)`;
  });

  /** Solo se puede cerrar el asistente (clic fuera / X / Esc) en las pantallas donde antes se podía */
  wizardClosable = computed(() => {
    const view = this.wizardView();
    return view === 'mode' || (view === 'invoice' && !this.comparisonLoading());
  });

  @HostListener('document:keydown.escape')
  onEscape() {
    if (!this.wizardView()) return;
    if (this.cancelConfirm()) this.cancelConfirm.set(false);
    else if (this.wizardClosable()) this.closeWizard();
    else this.requestCancel();
  }

  /** Confirmación de "Cancelar alta" — se puede salir en cualquier paso, pero avisando de que se pierde lo cargado */
  cancelConfirm = signal(false);

  requestCancel() {
    if (this.comparisonLoading()) return;
    if (this.wizardClosable()) { this.closeWizard(); return; }
    this.cancelConfirm.set(true);
  }

  confirmCancel() {
    this.cancelConfirm.set(false);
    this.reset();
  }

  /** Valores que la IA leyó de la factura — los formularios marcan los campos que todavía los conservan */
  aiHolderValues = signal<Partial<HolderData> | null>(null);
  aiPointValues = signal<Partial<SupplyPointData> | null>(null);

  /** true mientras se edita un paso desde la revisión: al guardarlo se vuelve directo a la revisión */
  private returnToReview = false;

  private advance(next: Step) {
    if (this.returnToReview) {
      this.returnToReview = false;
      this.step.set(6);
    } else {
      this.step.set(next);
    }
  }

  editFromReview(step: Step) {
    this.returnToReview = true;
    this.step.set(step);
  }

  selectedProduct = computed(() => this.eligibleProducts().find(p => p.id === this.selectedProductId()) ?? null);

  maskIban(iban: string): string {
    const clean = (iban ?? '').replace(/\s+/g, '');
    if (clean.length < 8) return clean;
    return `${clean.slice(0, 4)} •••• •••• ${clean.slice(-4)}`;
  }

  closeWizard() {
    const view = this.wizardView();
    if (view === 'mode') this.closeModeModal();
    else if (view === 'invoice') this.closeInvoiceModal();
  }

  supplyLabel = computed(() => {
    const kind = this.selectedSupply();
    return kind === 'electricity' ? 'Luz' : kind === 'gas' ? 'Gas' : kind === 'internet' ? 'Internet' : '';
  });

  supplyOptions: SupplyOption[] = [
    { id: 'electricity', label: 'Suministro de luz',      description: 'Dar de alta nuevo suministro de luz',      icon: 'bolt',      available: true  },
    { id: 'gas',         label: 'Suministro de gas',      description: 'Dar de alta nuevo suministro de gas',      icon: 'cloud',     available: true  },
    { id: null,          label: 'Suministro de agua',     description: 'Dar de alta nuevo suministro de agua',     icon: 'drop',                available: false },
    { id: null,          label: 'Suministro de Internet', description: 'Dar de alta nuevo suministro de internet', icon: 'wifi',                available: false },
    { id: null,          label: 'Suministro de móvil',    description: 'Dar de alta nueva línea de móvil',         icon: 'device-phone-mobile', available: false },
  ];

  /** Finalizado de cada paso, se guarda acá porque register() lo necesita todo junto al final */
  finalHolderData: HolderData | null = null;
  finalSupplyPointData: SupplyPointData | null = null;
  finalDocuments: SupplyDocuments | null = null;

  private requiresCups(): boolean {
    return this.selectedSupply() === 'electricity' || this.selectedSupply() === 'gas';
  }

  /** Al elegir el tipo de suministro se abre el modal "¿Cómo quieres dar el alta?" — recién se avanza al Step 2
   *  cuando se elige un modo (ver chooseAltaMode). Si se cierra el modal sin elegir, el usuario se queda en el
   *  Step 1, que nunca llegó a abandonarse. */
  selectSupply(kind: SupplyKind) {
    if (kind === null) return;
    this.selectedSupply.set(kind);
    this.altaMode.set(null);
    this.pendingAltaMode.set(null);
    this.showModeModal.set(true);
  }

  closeModeModal() {
    this.showModeModal.set(false);
  }

  /** "Automatizada" abre el modal de factura (OCR autocompleta los pasos siguientes); "Manual" va directo al
   *  Step 2 con los mismos formularios, vacíos. Los productos elegibles se cargan ya mismo en el caso manual
   *  (sin filtrar por tarifa, porque no hay OCR) para que estén listos cuando se llegue al paso de producto. */
  chooseAltaMode(mode: 'automatica' | 'manual') {
    this.altaMode.set(mode);
    this.showModeModal.set(false);
    if (mode === 'automatica') {
      this.invoiceSubmitted = false;
      this.comparisonError.set('');
      this.revokeInvoicePreview();
      this.showInvoiceModal.set(true);
    } else {
      this.loadEligibleProducts(this.selectedSupply());
      this.step.set(2);
    }
  }

  /** Desde la pantalla de factura: si el punto no tiene hoy suministro activo (alta nueva) no existe
   *  ninguna factura previa que subir — la carga automática (OCR) no tiene sentido y dejaba al usuario
   *  atascado pidiendo un documento que no puede conseguir. Se pasa a manual sin perder la selección. */
  switchToManualFromInvoice() {
    this.showInvoiceModal.set(false);
    this.comparisonError.set('');
    this.chooseAltaMode('manual');
  }

  /** Click en "Continuar" dentro del modal — recién ahí se confirma la selección hecha con las tarjetas */
  confirmAltaMode() {
    const mode = this.pendingAltaMode();
    if (!mode) return;
    this.chooseAltaMode(mode);
  }

  modeCardClasses(selected: boolean): string {
    return selected ? 'sx-choice is-selected' : 'sx-choice';
  }

  /** Se llama tras leer la factura por OCR — filtra el selector de producto a la tarifa real leída (ej. 2.0TD/3.0TD).
   *  Solo LUZ trae tarifa por OCR; en GAS/INTERNET se listan todos los productos elegibles del tipo, sin filtrar. */
  private loadEligibleProducts(kind: SupplyKind, tariffCode?: string | null) {
    if (kind === null) return;
    this.loadingProducts.set(true);
    this.productsError.set('');
    this.eligibleProducts.set([]);
    const targetType = this.supplyKindToServiceType[kind];
    const normalize = (v: string | null | undefined) => (v ?? '').trim().toUpperCase();

    this.servicesSvc.getServices().subscribe({
      next: groups => {
        const group = groups.find(g => g.serviceType === targetType);
        const allTariffs = group?.tariffs ?? [];
        const matchingTariffs = tariffCode
          ? allTariffs.filter(t => normalize(t.code) === normalize(tariffCode))
          : [];
        const pool = matchingTariffs.length ? matchingTariffs : allTariffs;

        // Gas no tiene productos: cada tarifa (RL.1/RL.2/RL.3) es una opción elegible y se envía su tariffId
        if (kind === 'gas') {
          this.eligibleProducts.set(pool
            .filter(t => t.isActive !== false && t.gas && t.gas.fixedCommissionAmount != null)
            .map(t => this.gasTariffAsOption(t)));
          this.loadingProducts.set(false);
          return;
        }

        const eligible = pool.flatMap(t =>
          (t.products ?? [])
            .filter(p => p.isActive && p.fixedCommissionAmount != null)
            .map(p => ({ ...p, tariffName: t.code ?? t.name, tariffId: t.id }))
        );
        this.eligibleProducts.set(eligible);
        this.loadingProducts.set(false);
      },
      error: () => {
        this.loadingProducts.set(false);
        this.productsError.set('No se pudieron cargar los productos disponibles. Inténtalo de nuevo.');
      },
    });
  }

  /** Una tarifa de gas con la forma de una tarjeta de producto: id = id de la tarifa. Los precios exactos
   *  (€/kWh y término fijo €/día) se piden al abrir "Ver precios" (GET /api/tariffs/{id}/gas-detail). */
  private gasTariffAsOption(t: ServiceTariff): EligibleProduct {
    const g = t.gas!;
    return {
      id: t.id,
      name: g.name || t.name,
      type: g.productType,
      isActive: true,
      fixedCommissionAmount: g.fixedCommissionAmount,
      providerId: g.providerId ?? null,
      providerName: g.providerName ?? null,
      providerLogoUrl: g.providerLogoUrl ?? null,
      requiresIdentityDocuments: !!g.requiresIdentityDocuments,
      externalTariffId: g.externalTariffId ?? null,
      energyPeriods: [{ period: 'P1', priceKwh: g.priceKwh, baseValue: null }],
      tariffName: t.code ?? t.name,
      tariffId: t.id,
    };
  }

  onProductSelected(productId: number) {
    this.selectedProductId.set(productId);
    // Luz manual: sin factura no hay potencia contratada por OCR — se pide a mano antes de seguir
    if (this.needsManualPower()) {
      this.showPowerStep.set(true);
      return;
    }
    this.afterProductReady();
  }

  /** Se llama tras elegir producto (altas que no piden potencia a mano) o tras confirmarla */
  private afterProductReady() {
    // Si el producto nuevo pide DNI y aún no está, se pasa por Documentos aunque se venga de la revisión
    if (this.requiresIdentityDocs() && !this.hasIdentityDocs()) {
      this.returnToReview = false;
      this.step.set(5);
      return;
    }
    this.advance(this.requiresIdentityDocs() ? 5 : 6);
  }

  confirmManualPower(values: number[]) {
    this.manualContractedPower.set(values);
    this.showPowerStep.set(false);
    this.afterProductReady();
  }

  closeInvoiceModal() {
    if (this.comparisonLoading()) return;
    this.showInvoiceModal.set(false);
  }

  /** Con cambio de titular no tiene sentido prefillear con los datos del titular anterior leídos de la factura —
   *  se completan a mano. Sin cambio sí se mantiene el prefill de OCR ya cargado al subir la factura. */
  selectOwnership(type: OwnershipChange) {
    this.ownershipType.set(type);
    if (type === 'with-change') {
      this.holderPrefill.set(null);
      this.aiHolderValues.set(null);
    }
  }

  /** Click en "Continuar" dentro del modal de titularidad — confirma la selección hecha con las tarjetas */
  confirmOwnership() {
    const type = this.pendingOwnership();
    if (!type) return;
    this.selectOwnership(type);
    this.pendingOwnership.set(null);
  }

  /** Si no hay suministro activo (alta nueva) no existe un "titular anterior" con quien compararse — se salta la
   *  modal de titularidad directamente y se fija 'without-change' (sin cambio, sin pedir DNI de titular anterior) */
  selectHasActiveSupply(value: boolean) {
    this.hasActiveSupply.set(value);
    this.ownershipType.set(value ? null : 'without-change');
  }

  /** Pantalla única de titularidad: «¿hay suministro hoy?» va marcado por defecto (null cuenta como sí) */
  hasLightNow = computed(() => this.pendingHasActiveSupply() !== false);
  setLightNow(v: boolean) { this.pendingHasActiveSupply.set(v); }
  confirmOwnershipStep() {
    const light = this.hasLightNow();
    if (light && !this.pendingOwnership()) return;
    this.hasActiveSupply.set(light);
    this.ownershipType.set(light ? this.pendingOwnership() : 'without-change');
  }

  /** Click en "Continuar" dentro del modal de "¿tiene suministro activo?" — confirma la selección hecha con las tarjetas */
  confirmHasActiveSupply() {
    const value = this.pendingHasActiveSupply();
    if (value === null) return;
    this.selectHasActiveSupply(value);
    this.pendingHasActiveSupply.set(null);
  }

  onInvoiceFileSelect(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files?.[0]) this.setInvoiceFile(input.files[0]);
  }

  onInvoiceDrop(event: DragEvent) {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (file) this.setInvoiceFile(file);
  }

  private setInvoiceFile(file: File) {
    this.revokeInvoicePreview();
    this.comparisonError.set('');
    this.invoiceObjectUrl = URL.createObjectURL(file);
    this.invoicePreviewUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.invoiceObjectUrl));
    this.invoicePreviewKind.set(
      file.type.startsWith('image/') ? 'image' : file.type === 'application/pdf' ? 'pdf' : 'other',
    );
    this.invoiceFile.set(file);
  }

  private revokeInvoicePreview() {
    if (this.invoiceObjectUrl) {
      URL.revokeObjectURL(this.invoiceObjectUrl);
      this.invoiceObjectUrl = null;
    }
    this.invoiceFile.set(null);
    this.invoicePreviewUrl.set(null);
    this.invoicePreviewKind.set('other');
  }

  /** Llama a POST /api/comparisons/extract: solo OCR, sin comparar tarifas ni guardar nada (el alta ahora es directa, sin comparativa). */
  submitInvoice() {
    this.invoiceSubmitted = true;
    const file = this.invoiceFile();
    const kind = this.selectedSupply();
    if (!file || !kind) return;

    this.comparisonError.set('');
    this.comparisonLoading.set(true);
    const serviceType = this.supplyKindToServiceType[kind];

    this.comparisonsSvc.extract(file, serviceType).subscribe({
      next: result => {
        this.comparisonLoading.set(false);
        this.extractResult.set(result);

        const { luz, gas, internet } = result.ocrData;
        const svcData = luz ?? gas ?? internet;
        const titular = svcData?.titular;
        this.holderPrefill.set({
          fullName: titular?.nombre ?? '',
          nationalId: titular?.dni ?? '',
          phoneNumber: titular?.telefono ?? '',
          email: titular?.email ?? '',
        });
        this.supplyPointPrefill.set({
          streetAddress: titular?.calle ?? '',
          number: titular?.numero ?? '',
          floor: titular?.piso ?? '',
          door: titular?.puerta ?? '',
          postalCode: titular?.codigoPostal ?? '',
          province: titular?.provincia ?? '',
          city: titular?.municipio ?? '',
          // El OCR a veces lee el CUPS con espacios entre bloques — nunca deben llegar al formulario ni al backend
          cups: (luz?.cups ?? gas?.cups ?? '').replace(/\s+/g, ''),
        });
        this.aiHolderValues.set(this.holderPrefill());
        this.aiPointValues.set(this.supplyPointPrefill());

        // La OCR siempre extrae hasta 6 períodos (p: 1..6); se guarda por período para luego recortar
        // al número real de períodos de la tarifa elegida (ver ocrPowerForSelectedProduct)
        this.ocrContractedPower.set(
          luz?.potencia
            ? Array.from({ length: 6 }, (_, i) => luz.potencia!.find(pp => pp.p === i + 1)?.contratada?.kw ?? null)
            : null,
        );

        this.loadEligibleProducts(kind, luz?.tarifa);
        this.showInvoiceModal.set(false);
        this.step.set(2);
      },
      error: (e) => {
        this.comparisonLoading.set(false);
        this.comparisonError.set(extractErrorMessage(e, 'No se pudo procesar la factura. Inténtalo de nuevo.'));
      },
    });
  }

  ngOnDestroy() {
    this.revokeInvoicePreview();
  }

  onHolderSubmit(data: HolderData) {
    this.finalHolderData = data;
    // Se guarda también como prefill para que, si el usuario vuelve atrás (p. ej. desde "Corregir"), no pierda lo ya cargado
    this.holderPrefill.set(data);
    this.advance(3);
  }

  /** Dentro del paso 2, "volver" retrocede de a un sub-paso: titular → titularidad → ¿suministro activo? → tipo
   *  de suministro. Si no hay suministro activo, la titularidad se fijó sola (sin modal) — desde "Datos del
   *  titular" se vuelve directo a la pregunta de suministro activo, no a una modal de titularidad que nunca se mostró. */
  goBack() {
    const s = this.step();
    if (s === 4 && this.showPowerStep()) { this.showPowerStep.set(false); return; }
    if (s === 2 && (this.ownershipType() || this.hasActiveSupply() !== null)) {
      const light = this.hasActiveSupply() !== false;
      this.pendingHasActiveSupply.set(light);
      this.pendingOwnership.set(light ? this.ownershipType() : null);
      this.hasActiveSupply.set(null);
      this.ownershipType.set(null);
      return;
    }
    // Sin paso de documentos, desde la revisión se vuelve directo al producto
    if (s === 6 && !this.requiresIdentityDocs()) { this.step.set(4); return; }
    if (s > 1) this.step.set((s - 1) as Step);
  }

  onSupplyPointSubmit(supplyPointData: SupplyPointData) {
    this.finalSupplyPointData = supplyPointData;
    // Se guarda también como prefill para que, si el usuario vuelve atrás (p. ej. desde "Corregir"), no pierda lo ya cargado
    this.supplyPointPrefill.set(supplyPointData);
    this.advance(4);
  }

  /** POST /api/supplies/register-direct — alta directa sin comparativa; OcrDocumentId es solo trazabilidad opcional
   *  y las fotos de DNI son opcionales (verificación best-effort, nunca bloquea el alta). */
  /** Los documentos ya no envían el alta: llevan a la pantalla de revisión, desde donde se confirma */
  private hasIdentityDocs(): boolean {
    return !!this.finalDocuments?.idFront && !!this.finalDocuments?.idBack;
  }

  onDocumentsSubmit(files: SupplyDocuments) {
    this.finalDocuments = files;
    this.returnToReview = false;
    this.step.set(6);
  }

  confirmRegister() {
    const files = this.finalDocuments;
    const kind = this.selectedSupply();
    const holderData = this.finalHolderData;
    const supplyPointData = this.finalSupplyPointData;
    if (!kind || !holderData || !supplyPointData) {
      this.submitError.set('Faltan datos para completar el alta. Vuelve a intentarlo desde el inicio.');
      this.status.set('error');
      return;
    }
    const ocrDocumentId = this.extractResult()?.ocrDocumentId;

    const productId = this.selectedProductId();
    if (!productId) {
      this.submitError.set(kind === 'gas'
        ? 'Falta elegir la tarifa contratada. Vuelve a intentarlo desde el inicio.'
        : 'Falta elegir el producto contratado. Vuelve a intentarlo desde el inicio.');
      this.status.set('error');
      return;
    }
    // El proveedor exige DNI y falta: se vuelve al paso de documentos en lugar de dejar que la API devuelva 400
    if (this.requiresIdentityDocs() && !this.hasIdentityDocs()) {
      this.step.set(5);
      return;
    }

    const form = new FormData();
    form.append('ServiceType', this.supplyKindToServiceType[kind]);
    // LUZ elige producto; GAS elige directamente la tarifa (no tiene productos)
    form.append(kind === 'gas' ? 'TariffId' : 'ProductId', String(productId));
    if (ocrDocumentId) form.append('OcrDocumentId', ocrDocumentId);
    form.append('HolderName', holderData.fullName.trim());
    form.append('HolderDni', holderData.nationalId.trim());
    form.append('HolderPhone', `${holderData.phoneCountry}${holderData.phoneNumber.replace(/\D/g, '')}`);
    form.append('HolderEmail', holderData.email.trim());
    form.append('IsUserTheHolder', String(this.ownershipType() === 'without-change'));
    const isHolderChange = this.ownershipType() === 'with-change';
    form.append('IsHolderChange', String(isHolderChange));
    form.append('HasActiveSupply', String(this.hasActiveSupply() ?? true));
    form.append('IsCompanyHolder', String(holderData.isCompanyHolder));
    if (holderData.isCompanyHolder) {
      if (holderData.tradeName.trim()) form.append('HolderTradeName', holderData.tradeName.trim());
      form.append('HolderContactName', holderData.contactName.trim());
      form.append('HolderContactDni', holderData.contactDni.trim());
      form.append('HolderCnae', holderData.cnae.trim());
    } else if (isHolderChange) {
      form.append('PreviousHolderDni', holderData.previousHolderDni.trim());
    }
    const iban = supplyPointData.bankAccount.replace(/\s+/g, '');
    if (iban) form.append('HolderIban', iban);
    form.append('Street', supplyPointData.streetAddress.trim());
    form.append('Number', supplyPointData.number.trim());
    if (supplyPointData.floor.trim()) form.append('Floor', supplyPointData.floor.trim());
    if (supplyPointData.door.trim()) form.append('Door', supplyPointData.door.trim());
    form.append('PostalCode', supplyPointData.postalCode.trim());
    form.append('Province', supplyPointData.province.trim());
    form.append('Locality', supplyPointData.city.trim());
    if (this.requiresCups()) {
      // El OCR a veces lee el CUPS con espacios entre bloques — nunca deben llegar al backend
      form.append('Cups', supplyPointData.cups.replace(/\s+/g, ''));
    } else {
      form.append('PhoneToPort', supplyPointData.phoneToPort.replace(/\D/g, ''));
    }
    // Luz manual: sin esto Gana rechaza el alta por "potencia contratada no encontrada" (ver confirmManualPower)
    const power = this.manualContractedPower();
    if (power) power.forEach(v => form.append('ManualContractedPowerPerPeriod', String(v)));
    // Las fotos del DNI solo se envían cuando el proveedor elegido las pide (quedan en memoria si se cambió de producto)
    if (this.requiresIdentityDocs()) {
      if (files?.idFront) form.append('DniFront', files.idFront);
      if (files?.idBack) form.append('DniBack', files.idBack);
    }

    // El backend responde verificationSuccess:false también cuando no hay fotos ("No se proporcionaron fotos de DNI");
    // eso solo es un aviso útil si se enviaron fotos y algo falló con ellas
    const sentIdentityDocs = form.has('DniFront') || form.has('DniBack');

    this.submitError.set('');
    this.verificationWarning.set(null);
    this.registering.set(true);
    this.suppliesSvc.registerDirect(form).pipe(timeout(35000)).subscribe({
      next: (res) => {
        this.registering.set(false);
        if (sentIdentityDocs && !res.verificationSuccess) this.verificationWarning.set(res.verificationMessage ?? GENERIC_ERROR);
        this.status.set('success');
      },
      error: (e) => {
        this.registering.set(false);
        const message = e?.name === 'TimeoutError'
          ? 'El servidor tardó demasiado en responder al dar de alta el suministro. Inténtalo de nuevo.'
          : extractErrorMessage(e, GENERIC_ERROR);
        this.submitError.set(message);
        this.errorFieldInfo.set(detectErrorField(message));
        this.status.set('error');
      },
    });
  }

  /** Desde la pantalla de error: nunca vuelve al principio (eso obligaría a resubir la factura). Si el mensaje
   *  del backend permite identificar el campo, va directo a él; si no, igual vuelve al formulario (paso 2, titular)
   *  en vez de forzar a empezar de cero — todo lo ya cargado (titular, punto de suministro) se conserva. */
  correctError() {
    const info = this.errorFieldInfo();
    this.status.set('idle');
    this.returnToReview = true;
    this.step.set(info?.step ?? 2);
    this.errorFieldInfo.set(null);
    if (info) {
      setTimeout(() => {
        const el = document.getElementById(info.focusId) as HTMLElement | null;
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.focus();
      });
    }
  }

  reset() {
    this.status.set('idle');
    this.cancelConfirm.set(false);
    this.returnToReview = false;
    this.aiHolderValues.set(null);
    this.aiPointValues.set(null);
    this.step.set(1);
    this.selectedSupply.set(null);
    this.altaMode.set(null);
    this.pendingAltaMode.set(null);
    this.showModeModal.set(false);
    this.hasActiveSupply.set(null);
    this.pendingHasActiveSupply.set(null);
    this.ownershipType.set(null);
    this.pendingOwnership.set(null);
    this.submitError.set('');
    this.errorFieldInfo.set(null);
    this.verificationWarning.set(null);
    this.registering.set(false);
    this.showInvoiceModal.set(false);
    this.invoiceSubmitted = false;
    this.revokeInvoicePreview();
    this.comparisonLoading.set(false);
    this.comparisonError.set('');
    this.extractResult.set(null);
    this.holderPrefill.set(null);
    this.supplyPointPrefill.set(null);
    this.finalHolderData = null;
    this.finalSupplyPointData = null;
    this.finalDocuments = null;
    this.selectedProductId.set(null);
    this.loadingProducts.set(false);
    this.eligibleProducts.set([]);
    this.productsError.set('');
    this.showPowerStep.set(false);
    this.manualContractedPower.set(null);
    this.ocrContractedPower.set(null);
  }
}
