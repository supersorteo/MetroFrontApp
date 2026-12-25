import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { AdminService } from '../../servicios/admin.service';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.js';

@Component({
  selector: 'app-pdf-visor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #paginas class="pdf-visor-paginas"></div>
    @if (cargando()) {
      <div class="pdf-visor-estado">Cargando PDF…</div>
    }
    @if (fallo()) {
      <div class="pdf-visor-estado">
        <p class="mb-2">No pudimos mostrar el PDF.</p>
        <button type="button" class="btn btn-primary btn-sm" (click)="reintentar()">Reintentar</button>
      </div>
    }
  `,
  styles: [`
    :host { display: block; background: #e9ecef; min-height: 100%; }
    .pdf-visor-paginas { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 12px 0; }
    .pdf-visor-paginas ::ng-deep canvas { display: block; max-width: 100%; height: auto !important; background: #fff; box-shadow: 0 1px 6px rgba(0,0,0,.25); }
    .pdf-visor-estado { padding: 2rem; text-align: center; color: #6c757d; }
  `]
})
export class PdfVisorComponent implements OnDestroy {
  private readonly adminService = inject(AdminService);
  readonly pais = input.required<string>();
  readonly version = input.required<string>();
  readonly fallido = output<void>();
  private readonly contenedor = viewChild.required<ElementRef<HTMLDivElement>>('paginas');
  readonly cargando = signal(false);
  readonly fallo = signal(false);
  private generacion = 0;
  private doc: pdfjsLib.PDFDocumentProxy | null = null;

  constructor() {
    effect(() => {
      const pais = this.pais();
      this.version();
      this.mostrar(pais);
    }, { allowSignalWrites: true });
  }

  reintentar(): void {
    this.mostrar(this.pais());
  }

  ngOnDestroy(): void {
    this.generacion++;
    this.doc?.destroy();
  }

  private mostrar(pais: string): void {
    const gen = ++this.generacion;
    this.cargando.set(true);
    this.fallo.set(false);
    this.adminService.datosPdfMensual(pais).subscribe({
      next: async datos => {
        try {
          const doc = await pdfjsLib.getDocument({ data: datos, isEvalSupported: false }).promise;
          if (gen !== this.generacion) { doc.destroy(); return; }
          const nodos: HTMLCanvasElement[] = [];
          const escala = Math.min(window.devicePixelRatio || 1, 2) * 1.6;
          for (let n = 1; n <= doc.numPages; n++) {
            const pagina = await doc.getPage(n);
            if (gen !== this.generacion) { doc.destroy(); return; }
            const vista = pagina.getViewport({ scale: escala });
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(vista.width);
            canvas.height = Math.floor(vista.height);
            await pagina.render({ canvasContext: canvas.getContext('2d')!, viewport: vista }).promise;
            nodos.push(canvas);
          }
          if (gen !== this.generacion) { doc.destroy(); return; }
          this.doc?.destroy();
          this.doc = doc;
          this.contenedor().nativeElement.replaceChildren(...nodos);
          this.cargando.set(false);
        } catch (e) {
          this.error(gen, e);
        }
      },
      error: e => this.error(gen, e)
    });
  }

  private error(gen: number, e: unknown): void {
    if (gen !== this.generacion) return;
    console.warn('[PDF visor]', e);
    this.cargando.set(false);
    this.fallo.set(true);
    this.fallido.emit();
  }
}
