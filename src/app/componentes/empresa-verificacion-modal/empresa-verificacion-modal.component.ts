import { Component, ElementRef, EventEmitter, Input, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { AdminService, AdminMembershipLimits } from '../../servicios/admin.service';
import { APP_API_URL } from '../../core/api/api.config';
import { validateCuit, diagnoseCuit } from '../../core/utils/cuit-validation.util';

declare const bootstrap: any;
declare const Swal: any;

export interface EmpresaVerifData {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  logoUrl?: string;
  cuilCuit?: string;
  pais?: string;
  slug?: string;
}

export interface EmpresaVerificacion {
  id?: number;
  empresaId: number;
  planMonths: number;
  amountUsd?: number;
  paymentMethod: string;
  status: string;
  startsAt?: string;
  expiresAt?: string;
  createdAt?: string;
}

export interface EmpresaVerifDatosActualizados {
  empresaId: number;
  cuilCuit?: string;
  logoUrl?: string;
  ack?: (ok: boolean) => void;
}

@Component({
  selector: 'app-empresa-verificacion-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './empresa-verificacion-modal.component.html',
  styleUrl: './empresa-verificacion-modal.component.scss'
})
export class EmpresaVerificacionModalComponent implements OnInit {
  @Input() empresa: EmpresaVerifData | null = null;
  @Input() pais = 'AR';

  @Output() verificacionIniciada = new EventEmitter<EmpresaVerificacion>();
  @Output() checkout = new EventEmitter<{ empresaId: number; planMonths: number; paymentMethod: 'MP' | 'PAYPAL' }>();
  @Output() datosActualizados = new EventEmitter<EmpresaVerifDatosActualizados>();

  @ViewChild('verifModal') private modalElement?: ElementRef<HTMLElement>;

  step: 1 | 2 | 3 = 1;
  selectedPlan: 3 | 6 | 12 | null = null;
  limits: AdminMembershipLimits | null = null;
  loading = false;
  savingData = false;
  redirecting = false;
  redirectingTo = '';
  pricesList: { months: 3 | 6 | 12; usd: number; local: number | null; saving: number }[] = [];
  currencyCode = 'USD';
  currencySymbol = 'USD';
  pricesLoading = true;

  // Campos editables step 1
  cuitEdit = '';
  cuitEditError = '';
  logoEdit = '';

  private modalInstance: any = null;

  readonly WHATSAPP_PHONE = '5491128634744';

  private buildPricesList(): void {
    const p3  = this.limits?.precioVerif3mUsd;
    const p6  = this.limits?.precioVerif6mUsd;
    const p12 = this.limits?.precioVerif12mUsd;
    if (p3 == null || p6 == null || p12 == null) {
      this.pricesList = [];
      return;
    }
    const saving6  = Math.round(((p3 * 2) - p6)  / (p3 * 2)  * 100);
    const saving12 = Math.round(((p3 * 4) - p12) / (p3 * 4) * 100);
    this.pricesList = [
      { months: 3,  usd: p3, local: null, saving: 0 },
      { months: 6,  usd: p6, local: null, saving: Math.max(0, saving6) },
      { months: 12, usd: p12, local: null, saving: Math.max(0, saving12) }
    ];
  }

  trackByPlanMonths(_: number, plan: { months: 3 | 6 | 12 }): number {
    return plan.months;
  }

  get selectedPlanPrice(): number | undefined {
    return this.pricesList.find(p => p.months === this.selectedPlan)?.local ?? undefined;
  }

  get cuitEfectivo(): string {
    return this.empresa?.cuilCuit?.trim() || this.cuitEdit.trim();
  }

  get cuitOriginalValido(): boolean {
    if (!this.empresa?.cuilCuit?.trim()) return false;
    return validateCuit(this.empresa.cuilCuit).valid;
  }

  get logoEfectivo(): string {
    return this.empresa?.logoUrl?.trim() || this.logoEdit.trim();
  }

  get canProceed(): boolean {
    if (!this.empresa) return false;
    const e = this.empresa;
    if (!e.name?.trim()) return false;
    if (!e.email?.trim()) return false;
    if (!e.phone?.trim()) return false;
    // CUIT: válido original o válido en el campo editable
    const cuit = this.cuitEfectivo;
    if (!cuit) return false;
    if (!validateCuit(cuit).valid) return false;
    // Error en el campo de edición
    if (this.cuitEditError) return false;
    return true;
  }

  constructor(
    private http: HttpClient,
    private adminService: AdminService
  ) {}

  ngOnInit(): void {
  }

  private loadPrices(): void {
    this.pricesLoading = true;
    const paisName = this.empresa?.pais || this.pais || localStorage.getItem('demoPais') || 'Argentina';
    this.adminService.getLimitsByPais(paisName).subscribe({
      next: l => {
        this.limits = l;
        this.currencyCode = l?.moneda || this.currencyForCountry(paisName);
        this.currencySymbol = this.currencyCode;
        this.buildPricesList();
        if (!l || !this.pricesList.length || !this.currencyCode) {
          this.pricesLoading = false;
          return;
        }
        this.adminService.getFxRate(this.currencyCode).subscribe({
          next: fx => {
            if (fx) this.pricesList = this.pricesList.map(plan => ({
              ...plan,
              local: Math.round(plan.usd * fx.rate * 100) / 100
            }));
            this.pricesLoading = false;
          },
          error: () => { this.pricesLoading = false; }
        });
      },
      error: () => { this.pricesLoading = false; }
    });
  }

  private currencyForCountry(country: string): string {
    switch (country.trim().toUpperCase()) {
      case 'AR': case 'ARGENTINA': return 'ARS';
      case 'UY': case 'URUGUAY': return 'UYU';
      case 'CO': case 'COLOMBIA': return 'COP';
      default: return 'USD';
    }
  }

  open(): void {
    this.step = 1;
    this.selectedPlan = null;
    this.cuitEdit = '';
    this.cuitEditError = '';
    this.logoEdit = '';
    this.savingData = false;
    this.loadPrices();
    const element = this.modalElement?.nativeElement;
    if (!element) return;
    // Destruir instancia previa para garantizar opciones frescas
    if (this.modalInstance) {
      this.modalInstance.dispose();
      this.modalInstance = null;
    }
    this.modalInstance = new bootstrap.Modal(element, {
      backdrop: 'static',
      keyboard: false
    });
    this.modalInstance.show();
    // styles.scss tiene .modal { z-index:9020 !important } — necesitamos setProperty
    // para que el inline-style con !important gane sobre el CSS !important global
    setTimeout(() => {
      element.style.setProperty('z-index', '10100', 'important');
      const backdrops = document.querySelectorAll('.modal-backdrop');
      const last = backdrops[backdrops.length - 1] as HTMLElement | undefined;
      if (last) last.style.setProperty('z-index', '10090', 'important');
    }, 50);
  }

  hide(): void {
    this.modalInstance?.hide();
  }

  onCuitEditInput(): void {
    if (!this.cuitEdit.trim()) { this.cuitEditError = ''; return; }
    const diag = diagnoseCuit(this.cuitEdit, true);
    this.cuitEditError = diag ?? '';
  }

  onCuitEditBlur(): void {
    if (!this.cuitEdit.trim()) { this.cuitEditError = ''; return; }
    const result = validateCuit(this.cuitEdit);
    if (result.formatted) this.cuitEdit = result.formatted;
    this.cuitEditError = result.error ?? '';
  }

  async siguientePaso(): Promise<void> {
    if (this.step === 1 && this.canProceed) {
      const hasEdits = (this.cuitEdit.trim() && !this.cuitOriginalValido) || this.logoEdit.trim();
      if (hasEdits) {
        this.savingData = true;
        const payload: EmpresaVerifDatosActualizados = { empresaId: this.empresa!.id };
        if (this.cuitEdit.trim() && !this.cuitOriginalValido) {
          payload.cuilCuit = this.cuitEdit;
          this.empresa = { ...this.empresa!, cuilCuit: this.cuitEdit };
        }
        if (this.logoEdit.trim()) {
          payload.logoUrl = this.logoEdit;
          this.empresa = { ...this.empresa!, logoUrl: this.logoEdit };
        }
        const ok = await new Promise<boolean>(resolve => {
          const timer = setTimeout(() => resolve(false), 8000);
          payload.ack = (result: boolean) => { clearTimeout(timer); resolve(result); };
          this.datosActualizados.emit(payload);
        });
        this.savingData = false;
        if (!ok) return;
      }
      this.step = 2;
    } else if (this.step === 2 && this.selectedPlan) {
      this.step = 3;
    }
  }

  volver(): void {
    if (this.step === 3) this.step = 2;
    else if (this.step === 2) this.step = 1;
  }

  seleccionarPlan(months: 3 | 6 | 12): void {
    this.selectedPlan = months;
  }

  get showMercadoPago(): boolean {
    const p = (this.empresa?.pais ?? this.pais)?.toUpperCase() ?? '';
    return p === 'AR' || p === 'ARGENTINA';
  }

  pagarConMercadoPago(): void {
    if (!this.empresa || !this.selectedPlan) return;
    this.redirecting = true;
    this.redirectingTo = 'Mercado Pago';
    this.checkout.emit({ empresaId: this.empresa.id, planMonths: this.selectedPlan, paymentMethod: 'MP' });
  }

  pagarConPayPal(): void {
    if (!this.empresa || !this.selectedPlan) return;
    this.redirecting = true;
    this.redirectingTo = 'PayPal';
    this.checkout.emit({ empresaId: this.empresa.id, planMonths: this.selectedPlan, paymentMethod: 'PAYPAL' });
  }

  async pagarPorWhatsApp(): Promise<void> {
    if (!this.empresa || !this.selectedPlan) return;
    const plan = this.pricesList.find(p => p.months === this.selectedPlan);
    const confirmado = await this.confirmarPago('WhatsApp / Transferencia');
    if (!confirmado) return;

    this.loading = true;
    this.http.post(`${APP_API_URL}/empresa-verificacion/${this.empresa.id}/iniciar`, {
      planMonths: this.selectedPlan
    }).subscribe({
      next: (ev: any) => {
        this.loading = false;
        const text = `Hola! Quiero verificar mi empresa *${this.empresa!.name}* en MetroApp.\nPlan: ${this.selectedPlan} meses — ${this.currencyCode} ${plan?.local ?? ''} (referencia USD ${plan?.usd ?? ''})\nCUIT/RUT: ${this.empresa!.cuilCuit || '-'}`;
        window.open(`whatsapp://send?phone=${this.WHATSAPP_PHONE}&text=${encodeURIComponent(text)}`, '_blank');
        this.verificacionIniciada.emit(ev);
        this.hide();
      },
      error: () => { this.loading = false; }
    });
  }

  private esc(s: string): string {
    return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  private confirmarPago(metodo: string): Promise<boolean> {
    if (typeof Swal === 'undefined') return Promise.resolve(true);
    return Swal.fire({
      title: '¿Confirmar verificación?',
      html: `<b>${this.esc(this.empresa?.name ?? '')}</b><br>Plan <b>${this.selectedPlan} meses</b> via ${this.esc(metodo)}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, continuar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#2563eb',
    }).then((r: any) => r.isConfirmed);
  }
}
