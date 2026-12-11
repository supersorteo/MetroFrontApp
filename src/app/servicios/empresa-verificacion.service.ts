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
  createdAt: string;
  expiresAt?: string | null;
  status: string;
}

@Injectable({ providedIn: 'root' })
export class EmpresaVerificacionService {

  constructor(private http: HttpClient) {}

  /** Todas las verificaciones de un pais (panel admin) */
  getAll(): Observable<VerificacionAdminDto[]> {
    return this.http.get<VerificacionAdminDto[]>(`${API_BASE_URL}/admin-panel/verificaciones`);
  }

  /** Solo las pendientes (compatibilidad) */
  getPendientes(): Observable<VerificacionAdminDto[]> {
    return this.http.get<VerificacionAdminDto[]>(`${API_BASE_URL}/admin-panel/verificaciones-pendientes`);
  }

  activar(id: number): Observable<any> {
    return this.http.post(`${APP_API_URL}/empresa-verificacion/${id}/activar`, {});
  }

  cancelar(id: number): Observable<any> {
    return this.http.put(`${APP_API_URL}/empresa-verificacion/${id}/cancelar`, {});
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${APP_API_URL}/empresa-verificacion/${id}`);
  }
}
