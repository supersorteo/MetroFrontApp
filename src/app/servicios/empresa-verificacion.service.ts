import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { APP_API_URL, API_BASE_URL } from '../core/api/api.config';

export interface VerificacionAdminDto {
  id: number;
  empresaId: number;
  empresaNombre: string;
  cuilCuit: string;
  planMonths: number;
  amountUsd: number;
  precioLocal?: number | null;
  moneda?: string | null;
  createdAt: string;
  expiresAt?: string | null;
  status: string;
  cancelReason?: string | null;
  empresaPhone?: string | null;
}

@Injectable({ providedIn: 'root' })
export class EmpresaVerificacionService {

  constructor(private http: HttpClient) {}

  /** Todas las verificaciones (panel admin) */
  getAll(): Observable<VerificacionAdminDto[]> {
    return this.http.get<VerificacionAdminDto[]>(`${API_BASE_URL}/admin-panel/verificaciones`);
  }

  /** Solo las pendientes (retrocompatibilidad) */
  getPendientes(): Observable<VerificacionAdminDto[]> {
    return this.http.get<VerificacionAdminDto[]>(`${API_BASE_URL}/admin-panel/verificaciones-pendientes`);
  }

  /** Admin: activar verificación pendiente */
  activar(id: number): Observable<any> {
    return this.http.post(`${API_BASE_URL}/admin-panel/verificaciones/${id}/activar`, {});
  }

  /** Admin: cancelar con motivo */
  cancelar(id: number, reason: string): Observable<any> {
    return this.http.put(`${API_BASE_URL}/admin-panel/verificaciones/${id}/cancelar`, { reason });
  }

  /** Admin: eliminar registro */
  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/admin-panel/verificaciones/${id}`);
  }

  /** Usuario: iniciar solicitud (pais se deriva server-side) */
  iniciar(empresaId: number, planMonths: number): Observable<any> {
    return this.http.post(`${APP_API_URL}/empresa-verificacion/${empresaId}/iniciar`, { planMonths });
  }

  /** Usuario: descarta una cancelación — elimina el registro CANCELLED del backend */
  descartarCancelacion(empresaId: number): Observable<any> {
    return this.http.delete(`${APP_API_URL}/empresa-verificacion/${empresaId}/cancelacion`);
  }
}
