import { CommonModule } from '@angular/common';
import { AssetUrlPipe } from '../../pipes/asset-url.pipe';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { MembershipPaymentService, MembershipPaymentStatusResponse } from '../../servicios/membership-payment.service';
import { PayPalPaymentService, PayPalPaymentStatusResponse } from '../../servicios/paypal-payment.service';
import { AuthService } from '../../servicios/auth.service';

type UnifiedOrder = MembershipPaymentStatusResponse | PayPalPaymentStatusResponse;

const POLL_INTERVAL_MS = 4000;
const MAX_POLLS        = 30;

@Component({
  selector: 'app-payment-result',
  standalone: true,
  imports: [CommonModule, AssetUrlPipe],
  templateUrl: './payment-result.component.html',
  styleUrl: './payment-result.component.scss'
})
export class PaymentResultComponent implements OnInit, OnDestroy {
  order: UnifiedOrder | null = null;
  provider: 'mercadopago' | 'paypal' = 'mercadopago';
  loading    = true;
  errorMessage = '';
  codigoCopiado = false;

  private pollInterval: any    = null;
  private pollCount            = 0;
  private pollingStarted       = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private membershipPaymentService: MembershipPaymentService,
    private payPalPaymentService: PayPalPaymentService,
    private authService: AuthService
  ) {}

  private cacheKey(provider: 'mercadopago' | 'paypal', externalId: string): string {
    return `paymentResult_${provider}_${externalId}`;
  }

  private cacheOrder(provider: 'mercadopago' | 'paypal', externalId: string, order: UnifiedOrder): void {
    localStorage.setItem(this.cacheKey(provider, externalId), JSON.stringify(order));
  }

  private getCachedOrder(provider: 'mercadopago' | 'paypal', externalId: string): UnifiedOrder | null {
    try {
      const raw = localStorage.getItem(this.cacheKey(provider, externalId));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private useCachedOrder(provider: 'mercadopago' | 'paypal', externalId: string, message: string): boolean {
    const cached = this.getCachedOrder(provider, externalId);
    if (!cached) {
      return false;
    }

    this.provider = provider;
    this.order = cached;
    this.loading = false;
    this.errorMessage = message;
    return true;
  }

  ngOnInit(): void {
    // Guard: evitar iniciar múltiples loops si ngOnInit se llama más de una vez
    if (this.pollingStarted) return;
    this.pollingStarted = true;

    const params        = this.route.snapshot.queryParamMap;
    const externalId    = params.get('externalId') || params.get('external_reference') || localStorage.getItem('pendingPaymentId');
    const token         = params.get('token');
    const providerParam = params.get('provider');

    if (!externalId && !token) {
      this.loading = false;
      this.errorMessage = 'No se encontro una orden de pago pendiente.';
      return;
    }

    const isPayPal = providerParam === 'paypal' || !!externalId?.startsWith('PP-');

    if (isPayPal) {
      this.provider = 'paypal';
      this.handlePayPal(externalId, token);
    } else {
      this.provider = 'mercadopago';
      this.startMercadoPagoPolling(externalId!);
    }
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  // ─── PayPal ───────────────────────────────────────────────
  private handlePayPal(externalId: string | null, token: string | null): void {
    if (externalId && token) {
      this.payPalPaymentService.capturePayment(externalId, token).subscribe({
        next: (order) => {
          this.order   = order;
          this.loading = false;
          this.cacheOrder('paypal', externalId, order);
          if (order.status === 'PAID') localStorage.removeItem('pendingPaymentId');
        },
        error: (err) => {
          if (this.useCachedOrder('paypal', externalId, 'Mostrando el ultimo estado guardado del pago en PayPal.')) {
            return;
          }
          this.loading = false;
          this.errorMessage = !navigator.onLine
            ? 'Sin conexion. No se pudo capturar el pago con PayPal.'
            : err?.error?.message || 'No se pudo capturar el pago con PayPal.';
        }
      });
    } else if (externalId) {
      this.payPalPaymentService.getStatus(externalId).subscribe({
        next:  (order) => {
          this.order = order;
          this.loading = false;
          this.cacheOrder('paypal', externalId, order);
        },
        error: (err)   => {
          if (this.useCachedOrder('paypal', externalId, 'Mostrando el ultimo estado guardado del pago en PayPal.')) {
            return;
          }
          this.loading = false;
          this.errorMessage = !navigator.onLine
            ? 'Sin conexion. No se pudo consultar PayPal.'
            : err?.message || 'Error consultando PayPal.';
        }
      });
    }
  }

  // ─── MercadoPago polling ──────────────────────────────────
  private startMercadoPagoPolling(externalId: string): void {
    const params    = this.route.snapshot.queryParamMap;
    const paymentId = params.get('payment_id') || params.get('collection_id') || undefined;

    // Primera consulta inmediata
    this.fetchStatus(externalId, paymentId);

    // Polling periódico solo si no tenemos payment_id (tab principal sin redirect de MP)
    if (!paymentId) {
      this.pollInterval = setInterval(() => {
        if (this.pollCount >= MAX_POLLS) {
          this.stopPolling();
          return;
        }
        this.pollCount++;
        this.fetchStatus(externalId);
      }, POLL_INTERVAL_MS);
    }
  }

  private fetchStatus(externalId: string, paymentId?: string): void {
    this.membershipPaymentService.getStatus(externalId, paymentId).subscribe({
      next: (order) => {
        this.order   = order;
        this.loading = false;
        this.cacheOrder('mercadopago', externalId, order);

        if (order.status === 'PAID') {
          const pendingId = localStorage.getItem('pendingPaymentId');
          localStorage.removeItem('pendingPaymentId');
          this.stopPolling();
          // Auto-login solo si este browser inició el checkout (evita session fixation).
          if (order.accessCode && pendingId) {
            this.useAccessCode();
          } else if (!order.accessCode && pendingId) {
            // accessCode null = pago confirmado pero sin código nuevo (edge case o error backend).
            // Recargar la sesión con el código preexistente en localStorage.
            this.refreshExistingSession();
          }
        } else if (order.status === 'REJECTED') {
          this.stopPolling();
        }
      },
      error: (error) => {
        if (this.useCachedOrder('mercadopago', externalId, 'Mostrando el ultimo estado guardado del pago en Mercado Pago.')) {
          this.stopPolling();
          return;
        }
        this.loading = false;
        this.errorMessage = !navigator.onLine
          ? 'Sin conexion. No se pudo consultar el estado del pago.'
          : error?.message || 'No se pudo consultar el estado del pago.';
        this.stopPolling();
        console.error('[PaymentResult] Error:', error);
      }
    });
  }

  private stopPolling(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  // ─── Acciones ─────────────────────────────────────────────
  retryCheck(): void {
    this.stopPolling();
    this.pollingStarted = false;
    this.pollCount      = 0;
    this.loading        = true;
    this.errorMessage   = '';
    this.order          = null;
    this.ngOnInit();
  }

  get paymentMessage(): string {
    const name = this.provider === 'paypal' ? 'PayPal' : 'Mercado Pago';
    switch (this.order?.status) {
      case 'PAID':     return `${name} confirmo el pago correctamente.`;
      case 'REJECTED': return `${name} informo que el pago fue rechazado o cancelado.`;
      default:         return `El pago sigue pendiente de confirmacion por ${name}.`;
    }
  }

  async copiarCodigo(): Promise<void> {
    const accessCode = this.order?.accessCode;
    if (!accessCode) return;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(accessCode);
      } else if (!this.copiarCodigoConFallback(accessCode)) {
        return;
      }
      this.codigoCopiado = true;
      window.setTimeout(() => this.codigoCopiado = false, 1800);
    } catch {
      this.codigoCopiado = this.copiarCodigoConFallback(accessCode);
      if (this.codigoCopiado) {
        window.setTimeout(() => this.codigoCopiado = false, 1800);
      }
    }
  }

  private copiarCodigoConFallback(accessCode: string): boolean {
    const input = document.createElement('textarea');
    input.value = accessCode;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    return copied;
  }

  refreshExistingSession(): void {
    const code = localStorage.getItem('userCode');
    if (!code || code === 'demo') { this.router.navigate(['/dashboard']); return; }
    this.authService.login(code).subscribe({
      next: (res) => {
        this.authService.clearStaleSessionIfNeeded(res.code);
        localStorage.setItem('userCode', res.code);
        localStorage.setItem('lastLoginCode', res.code);
        localStorage.setItem('userEmail', res.email);
        if (res.sessionToken) localStorage.setItem('sessionToken', res.sessionToken);
        localStorage.setItem('userData', JSON.stringify(res));
        localStorage.setItem('trialMode', 'false');
        this.router.navigate(['/dashboard']);
      },
      error: () => { this.router.navigate(['/dashboard']); }
    });
  }

  useAccessCode(): void {
    if (!this.order?.accessCode) return;
    const code = this.order.accessCode;

    if (localStorage.getItem('userCode') === code) {
      this.router.navigate(['/dashboard']);
      return;
    }

    this.authService.login(code).subscribe({
      next: (res) => {
        this.authService.clearStaleSessionIfNeeded(res.code);
        localStorage.setItem('userCode', res.code);
        localStorage.setItem('lastLoginCode', res.code);
        localStorage.setItem('userEmail', res.email);
        if (res.sessionToken) localStorage.setItem('sessionToken', res.sessionToken);
        localStorage.setItem('userData', JSON.stringify(res));
        localStorage.setItem('trialMode', 'false');
        this.router.navigate(['/dashboard']);
      },
      error: () => {
        this.router.navigate(['/login'], { queryParams: { code, paid: '1' } });
      }
    });
  }

}
