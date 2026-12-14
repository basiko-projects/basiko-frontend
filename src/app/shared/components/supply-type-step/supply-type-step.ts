import { Component, EventEmitter, Input, Output } from '@angular/core';
import { SupplyKind, SupplyOption } from '../../../core/models/supply.model';
import { Icon } from '../icon/icon';

@Component({
  selector: 'app-supply-type-step',
  standalone: true,
  imports: [Icon],
  templateUrl: './supply-type-step.html',
  styleUrl: './supply-type-step.css',
})
export class SupplyTypeStep {
  @Input() options: SupplyOption[] = [];
  @Output() select = new EventEmitter<SupplyKind>();

  supplyCardClasses(available: boolean): string {
    const base = 'group relative overflow-hidden rounded-2xl p-6 text-left flex flex-col border-none transition-[transform,box-shadow,background-color] duration-400 ease-(--ease-out)';
    return available
      ? `${base} bg-sx-surface cursor-pointer shadow-[inset_0_0_0_1px_var(--sx-border-2)] hover:-translate-y-1 hover:shadow-[inset_0_0_0_1px_var(--sx-primary-line),0_24px_50px_-24px_var(--sx-primary-glow)] active:scale-[0.99]`
      : `${base} bg-sx-surface-2 cursor-not-allowed shadow-[inset_0_0_0_1px_var(--sx-border)]`;
  }

  iconCircleClasses(available: boolean): string {
    const base = 'w-11 h-11 rounded-xl flex items-center justify-center transition-transform duration-400 ease-(--ease-out)';
    return available
      ? `${base} bg-sx-primary-bg shadow-[inset_0_0_0_1px_var(--sx-primary-line)] group-hover:scale-105`
      : `${base} bg-[rgba(10,20,40,0.05)] shadow-[inset_0_0_0_1px_var(--sx-border)]`;
  }

  iconCircleIconClasses(available: boolean): string {
    return available ? 'w-5 h-5 text-sx-primary-text' : 'w-5 h-5 text-sx-text-3';
  }

  supplyLabelClasses(available: boolean): string {
    const base = 'text-[1.05rem] font-semibold tracking-[-0.02em] mb-1';
    return available ? `${base} text-sx-text` : `${base} text-sx-text-3`;
  }
}
