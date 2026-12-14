import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';

/** Alta manual de luz: sin factura no hay OCR que lea la potencia contratada, pero Gana la exige
 *  igual — ver POST /api/supplies/register-direct (ManualContractedPowerPerPeriod). Se pide un valor
 *  por cada período de la tarifa/producto ya elegido (2.0TD = 2, 3.0TD/6.1TD pueden tener más). */
@Component({
  selector: 'app-contracted-power-step',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './contracted-power-step.html',
})
export class ContractedPowerStep implements OnChanges {
  @Input() periodLabels: string[] = ['P1', 'P2'];
  @Input() initialValues: (number | null)[] | null = null;
  @Output() submitted = new EventEmitter<number[]>();

  values: string[] = [];
  formSubmitted = false;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['periodLabels'] || changes['initialValues']) {
      this.values = this.periodLabels.map((_, i) => {
        const v = this.initialValues?.[i];
        return v != null ? String(v) : '';
      });
    }
  }

  errorFor(i: number): string | null {
    if (!this.formSubmitted) return null;
    const raw = (this.values[i] ?? '').replace(',', '.').trim();
    if (!raw) return 'Este campo es obligatorio';
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? null : 'Introduce una potencia válida';
  }

  formInputClasses(invalid: boolean): string {
    const base = 'w-full h-12 px-4 bg-white border rounded-xl text-[0.94rem] text-sx-text outline-none transition-[border-color,box-shadow] duration-400 ease-(--ease-out) placeholder:text-sx-text-3';
    return invalid
      ? `${base} border-sx-red focus:shadow-[0_0_0_4px_var(--sx-red-bg)]`
      : `${base} border-sx-border-2 hover:border-[rgba(10,20,40,0.24)] focus:border-sx-primary-line focus:shadow-[0_0_0_4px_var(--sx-primary-bg)]`;
  }

  submitForm() {
    this.formSubmitted = true;
    if (this.periodLabels.some((_, i) => this.errorFor(i))) return;
    this.submitted.emit(this.values.map(v => Number(v.replace(',', '.').trim())));
  }
}
