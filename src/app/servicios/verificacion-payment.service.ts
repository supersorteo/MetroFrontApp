import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { APP_API_URL } from '../core/api/api.config';

export interface CreateVerificacionMpPayload {
  empresaId: number;
  planMonths: number;
  payerName: string;
  payerEmail: string;
  payerPhone?: string;
  payerDocument?: string;
  countryCode: string;
  callbackUrl?: string;
}

export interface CreateVerificacionPayPalPayload {
  empresaId: number;
  planMonths: number;
  payerName: string;
  payerEmail: string;
  payerPhone?: string;
  countryCode: string;
  callbackUrl?: string;
}

export interface VerificacionPaymentResponse {
  externalId: string;
  status: string;
  redirectUrl?: string;
  approvalUrl?: string;
  countryCode?: string;
  currencyCode?: string;
  planMonths?: number;
  amount?: number;
  amountUsd?: number;
}

export interface VerificacionPaymentStatus {
  externalId: string;
  provider: string;
  status: string;
  statusDetail?: string;
  empresaVerificacionId?: number;
  paidAt?: string;
}

@Injectable({ providedIn: 'root' })
export class VerificacionPaymentService {
  private readonly base = `${APP_API_URL}/payments/verificacion`;

  constructor(private readonly http: HttpClient) {}

  createMpCheckout(payload: CreateVerificacionMpPayload, userCode: string): Observable<VerificacionPaymentResponse> {
    return this.http.post<VerificacionPaymentResponse>(`${this.base}/checkout`, payload, {
      headers: { 'X-User-Code': userCode }
    });
  }

  createPayPalOrder(payload: CreateVerificacionPayPalPayload, userCode: string): Observable<VerificacionPaymentResponse> {
    return this.http.post<VerificacionPaymentResponse>(`${this.base}/paypal/create`, payload, {
      headers: { 'X-User-Code': userCode }
    });
  }

  capturePayPal(externalId: string, token: string): Observable<VerificacionPaymentStatus> {
    return this.http.post<VerificacionPaymentStatus>(
      `${this.base}/paypal/capture?externalId=${encodeURIComponent(externalId)}&token=${encodeURIComponent(token)}`,
      null
    );
  }

  getStatus(externalId: string, paymentId?: string): Observable<VerificacionPaymentStatus> {
    const params = paymentId ? `?paymentId=${encodeURIComponent(paymentId)}` : '';
    return this.http.get<VerificacionPaymentStatus>(`${this.base}/status/${encodeURIComponent(externalId)}${params}`);
  }
}
