import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { APP_API_URL } from '../core/api/api.config';

export interface AjusteResponse {
  factor: number;
  updatedAt: string;
}

export interface AjusteHistorialItem {
  id: number;
  tipo: string;
  porcentaje: number | null;
  factorResultado: number;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class AjustePrecioService {

  private readonly apiUrl                  = `${APP_API_URL}/ajuste-precio`;
  private readonly apiAdminUrl             = `${APP_API_URL}/ajuste-precio-admin`;
  private readonly apiPersonalizadaUrl     = `${APP_API_URL}/ajuste-precio-personalizada`;
  private readonly apiMaterialAdminUrl     = `${APP_API_URL}/ajuste-precio-material-admin`;

  constructor(private http: HttpClient) {}

  // ─── Usuario ────────────────────────────────────────────────────────────────

  private cacheKey(userCode: string, pais: string): string {
    return `ajuste_precio_${userCode}_${pais}`.toLowerCase();
  }

  getFactorLocal(userCode: string, pais: string): number {
    try {
      const raw = localStorage.getItem(this.cacheKey(userCode, pais));
      return raw ? (JSON.parse(raw).factor ?? 1) : 1;
    } catch { return 1; }
  }

  syncFactor(userCode: string, pais: string): void {
    this.http.get<AjusteResponse>(`${this.apiUrl}/${userCode}/${pais}`)
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.cacheKey(userCode, pais), JSON.stringify(res));
      });
  }

  aplicarAjuste(
    userCode: string,
    pais: string,
    tipo: 'subir' | 'bajar' | 'reestablecer',
    porcentaje?: number
  ): void {
    const actual = this.getFactorLocal(userCode, pais);
    let nuevo = tipo === 'reestablecer' ? 1
               : tipo === 'subir'       ? actual * (1 + (porcentaje ?? 0) / 100)
                                        : actual * (1 - (porcentaje ?? 0) / 100);
    nuevo = Math.round(nuevo * 1_000_000) / 1_000_000;
    localStorage.setItem(this.cacheKey(userCode, pais),
      JSON.stringify({ factor: nuevo, updatedAt: new Date().toISOString() }));
    this.http.post<AjusteResponse>(this.apiUrl, { userCode, pais, tipo, porcentaje })
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.cacheKey(userCode, pais), JSON.stringify(res));
      });
  }

  getHistorial(userCode: string, pais: string): Observable<AjusteHistorialItem[]> {
    return this.http.get<AjusteHistorialItem[]>(`${this.apiUrl}/${userCode}/${pais}/historial`)
      .pipe(catchError(() => of([])));
  }

  // ─── Admin (global por país) ─────────────────────────────────────────────────

  private adminCacheKey(pais: string): string {
    return `ajuste_precio_admin_${pais}`.toLowerCase();
  }

  getAdminFactorLocal(pais: string): number {
    try {
      const raw = localStorage.getItem(this.adminCacheKey(pais));
      return raw ? (JSON.parse(raw).factor ?? 1) : 1;
    } catch { return 1; }
  }

  syncAdminFactor(pais: string): void {
    this.http.get<AjusteResponse>(`${this.apiAdminUrl}/${pais}`)
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.adminCacheKey(pais), JSON.stringify(res));
      });
  }

  aplicarAjusteAdmin(
    pais: string,
    tipo: 'subir' | 'bajar' | 'reestablecer',
    porcentaje?: number
  ): void {
    const actual = this.getAdminFactorLocal(pais);
    let nuevo = tipo === 'reestablecer' ? 1
               : tipo === 'subir'       ? actual * (1 + (porcentaje ?? 0) / 100)
                                        : actual * (1 - (porcentaje ?? 0) / 100);
    nuevo = Math.round(nuevo * 1_000_000) / 1_000_000;
    localStorage.setItem(this.adminCacheKey(pais),
      JSON.stringify({ factor: nuevo, updatedAt: new Date().toISOString() }));
    this.http.post<AjusteResponse>(this.apiAdminUrl, { pais, tipo, porcentaje })
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.adminCacheKey(pais), JSON.stringify(res));
      });
  }

  getHistorialAdmin(pais: string): Observable<AjusteHistorialItem[]> {
    return this.http.get<AjusteHistorialItem[]>(`${this.apiAdminUrl}/${pais}/historial`)
      .pipe(catchError(() => of([])));
  }

  // ─── Tareas personalizadas (factor por userCode) ─────────────────────────────

  private personalizadaCacheKey(userCode: string): string {
    return `ajuste_precio_personalizada_${userCode}`.toLowerCase();
  }

  getPersonalizadaFactorLocal(userCode: string): number {
    try {
      const raw = localStorage.getItem(this.personalizadaCacheKey(userCode));
      return raw ? (JSON.parse(raw).factor ?? 1) : 1;
    } catch { return 1; }
  }

  syncPersonalizadaFactor(userCode: string): void {
    this.http.get<AjusteResponse>(`${this.apiPersonalizadaUrl}/${userCode}`)
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.personalizadaCacheKey(userCode), JSON.stringify(res));
      });
  }

  aplicarAjustePersonalizada(
    userCode: string,
    tipo: 'subir' | 'bajar' | 'reestablecer',
    porcentaje?: number
  ): void {
    const actual = this.getPersonalizadaFactorLocal(userCode);
    let nuevo = tipo === 'reestablecer' ? 1
               : tipo === 'subir'       ? actual * (1 + (porcentaje ?? 0) / 100)
                                        : actual * (1 - (porcentaje ?? 0) / 100);
    nuevo = Math.round(nuevo * 1_000_000) / 1_000_000;
    localStorage.setItem(this.personalizadaCacheKey(userCode),
      JSON.stringify({ factor: nuevo, updatedAt: new Date().toISOString() }));
    this.http.post<AjusteResponse>(this.apiPersonalizadaUrl, { userCode, tipo, porcentaje })
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.personalizadaCacheKey(userCode), JSON.stringify(res));
      });
  }

  getHistorialPersonalizada(userCode: string): Observable<AjusteHistorialItem[]> {
    return this.http.get<AjusteHistorialItem[]>(`${this.apiPersonalizadaUrl}/${userCode}/historial`)
      .pipe(catchError(() => of([])));
  }

  // ─── Materiales Admin (factor global por país, independiente de tareas) ──────

  private materialAdminCacheKey(pais: string): string {
    return `ajuste_precio_material_admin_${pais}`.toLowerCase();
  }

  getMaterialAdminFactorLocal(pais: string): number {
    try {
      const raw = localStorage.getItem(this.materialAdminCacheKey(pais));
      return raw ? (JSON.parse(raw).factor ?? 1) : 1;
    } catch { return 1; }
  }

  syncMaterialAdminFactor(pais: string): void {
    this.http.get<AjusteResponse>(`${this.apiMaterialAdminUrl}/${pais}`)
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.materialAdminCacheKey(pais), JSON.stringify(res));
      });
  }

  /** Versión Observable de syncMaterialAdminFactor — permite encadenar con switchMap. */
  syncMaterialAdminFactor$(pais: string): Observable<AjusteResponse | null> {
    return this.http.get<AjusteResponse>(`${this.apiMaterialAdminUrl}/${pais}`)
      .pipe(
        catchError(() => of(null)),
        tap(res => {
          if (res) localStorage.setItem(this.materialAdminCacheKey(pais), JSON.stringify(res));
        })
      );
  }

  aplicarAjusteMaterialAdmin(
    pais: string,
    tipo: 'subir' | 'bajar' | 'reestablecer',
    porcentaje?: number
  ): void {
    const actual = this.getMaterialAdminFactorLocal(pais);
    let nuevo = tipo === 'reestablecer' ? 1
               : tipo === 'subir'       ? actual * (1 + (porcentaje ?? 0) / 100)
                                        : actual * (1 - (porcentaje ?? 0) / 100);
    nuevo = Math.round(nuevo * 1_000_000) / 1_000_000;
    localStorage.setItem(this.materialAdminCacheKey(pais),
      JSON.stringify({ factor: nuevo, updatedAt: new Date().toISOString() }));
    this.http.post<AjusteResponse>(this.apiMaterialAdminUrl, { pais, tipo, porcentaje })
      .pipe(catchError(() => of(null)))
      .subscribe(res => {
        if (res) localStorage.setItem(this.materialAdminCacheKey(pais), JSON.stringify(res));
      });
  }
}
