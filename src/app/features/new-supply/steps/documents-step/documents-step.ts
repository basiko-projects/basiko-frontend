import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { Icon } from '../../../../shared/components/icon/icon';

export interface SupplyDocuments {
  idFront: File;
  idBack: File;
}

@Component({
  selector: 'app-documents-step',
  standalone: true,
  imports: [Icon],
  templateUrl: './documents-step.html',
})
export class DocumentsStep implements OnInit {
  /** Documentos ya adjuntados (al volver a editar desde la revisión) */
  @Input() initial: SupplyDocuments | null = null;
  @Output() submitted = new EventEmitter<SupplyDocuments>();

  documents: { idFront: File | null; idBack: File | null } = { idFront: null, idBack: null };
  documentsSubmitted = false;

  ngOnInit() {
    if (this.initial) this.documents = { idFront: this.initial.idFront, idBack: this.initial.idBack };
  }

  onFileSelect(event: Event, doc: keyof typeof this.documents) {
    const input = event.target as HTMLInputElement;
    if (input.files?.[0]) this.documents[doc] = input.files[0];
  }

  onDrop(event: DragEvent, doc: keyof typeof this.documents) {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (file) this.documents[doc] = file;
  }

  uploadAreaClasses(done: unknown, error: boolean): string {
    const base = 'group rounded-2xl py-8 px-5 min-h-[170px] flex flex-col items-center justify-center text-center cursor-pointer transition-[background-color,box-shadow,transform] duration-400 ease-(--ease-out) hover:-translate-y-0.5';
    if (done) return `${base} bg-sx-green-bg shadow-[inset_0_0_0_1.5px_rgba(22,163,74,0.45)]`;
    if (error) return `${base} wizard-drop is-error`;
    return `${base} wizard-drop`;
  }

  uploadIconClasses(success: unknown): string {
    return success ? 'w-7 h-7 text-sx-green mb-2.5' : 'w-7 h-7 text-sx-text-3 mb-2.5';
  }

  submitDocuments() {
    this.documentsSubmitted = true;
    if (!this.documents.idFront || !this.documents.idBack) return;
    this.submitted.emit({ idFront: this.documents.idFront, idBack: this.documents.idBack });
  }
}
