import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { API_BASE_URL } from '../core/api/api.config';
import { countryAdminKey } from '../core/country/country.util';
import { ADMIN_SESSION_KEY, getAdminToken } from '../core/auth/admin-session.util';

export type AdminCountry = 'argentina' | 'uruguay' | 'colombia';

export interface Admin {
  id: string;
  pais: AdminCountry;
  nombre: string;
  username: string;
  flag: string;
  token?: string;
}

export interface AdminLoginResult {
  admin: Admin | null;
  error: string;
}

export interface AdminMembershipLimits {
  id: string | null;
  pais: string;
  demoMaxEmpresas: number;
  vip3MaxEmpresas: number;
  vip6MaxEmpresas: number;
  vip12MaxEmpresas: number;
  demoMaxClientes: number;
  vip3MaxClientes: number;
  vip6MaxClientes: number;
  vip12MaxClientes: number;
  demoMaxPresupuestos: number;
  vip3MaxPresupuestos: number;
  vip6MaxPresupuestos: number;
  vip12MaxPresupuestos: number;
  precio3Meses: number | null;
  precio6Meses: number | null;
  precio12Meses: number | null;
  moneda: string | null;
  tasaCambio: number | null;
  tasaActual: number | null;  // solo lectura desde el backend, no se envía al PUT
  precioVerif3mUsd: number | null;
  precioVerif6mUsd: number | null;
  precioVerif12mUsd: number | null;
}

const SESSION_KEY = ADMIN_SESSION_KEY;
const RETURN_URL_KEY = 'metro_admin_return_url';
export interface PdfMensualInfo {
  existe: boolean;
  mes?: number;
  anio?: number;
  etiqueta?: string;
  nombreArchivo?: string;
  tamano?: number;
  actualizadoEn?: string;
}

const API_URL = `${API_BASE_URL}/admin-panel`;

@Injectable({ providedIn: 'root' })
export class AdminService {
  constructor(private http: HttpClient) {}

  private normalizeAdmin(admin: Admin): Admin {
    return {
      ...admin,
      pais: countryAdminKey(admin.pais) ?? admin.pais
    };
  }

  getCurrentAdmin(): Admin | null {
    try {
      const session = localStorage.getItem(SESSION_KEY);
      return session ? this.normalizeAdmin(JSON.parse(session)) : null;
    } catch {
      return null;
    }
  }

  isLoggedIn(): boolean {
    if (getAdminToken() === null) {
      localStorage.removeItem(SESSION_KEY);
      return false;
    }
    return this.getCurrentAdmin() !== null;
  }

  setReturnUrl(url: string | null | undefined): void {
    const normalized = (url || '').trim();
    if (!normalized || normalized.startsWith('/admin-generate-code')) {
      return;
    }
    localStorage.setItem(RETURN_URL_KEY, normalized);
  }

  getReturnUrl(): string | null {
    const stored = localStorage.getItem(RETURN_URL_KEY);
    return stored?.trim() || null;
  }

  consumeReturnUrl(): string | null {
    const stored = this.getReturnUrl();
    localStorage.removeItem(RETURN_URL_KEY);
    return stored;
  }

  clearReturnUrl(): void {
    localStorage.removeItem(RETURN_URL_KEY);
  }

  logout(): void {
    localStorage.removeItem(SESSION_KEY);
    this.clearReturnUrl();
  }

  login(username: string, password: string): Observable<Admin | null> {
    return this.http.post<Admin>(`${API_URL}/login`, { username, password }).pipe(
      tap(admin => {
        if (admin) {
          localStorage.setItem(SESSION_KEY, JSON.stringify(this.normalizeAdmin(admin)));
        }
      }),
      catchError(() => of(null))
    );
  }

  loginForCountry(username: string, password: string, pais: AdminCountry | null): Observable<AdminLoginResult> {
    if (!username.trim() || !password.trim()) {
      return of({ admin: null, error: 'Complete usuario y contrasena.' });
    }

    if (!pais) {
      return of({ admin: null, error: 'Selecciona un pais de administrador.' });
    }

    return this.login(username, password).pipe(
      map(admin => {
        if (!admin) {
          return { admin: null, error: 'Credenciales incorrectas.' };
        }

        const normalized = this.normalizeAdmin(admin);
        if (normalized.pais !== pais) {
          this.logout();
          return { admin: null, error: 'Estas credenciales no corresponden a este pais.' };
        }

        return { admin: normalized, error: '' };
      })
    );
  }

  getAll(): Observable<Admin[]> {
    return this.http.get<Admin[]>(API_URL).pipe(
      catchError(() => of([]))
    );
  }

  getById(id: string): Observable<Admin | null> {
    return this.http.get<Admin>(`${API_URL}/${id}`).pipe(
      map(admin => (admin ? this.normalizeAdmin(admin) : null)),
      catchError(() => of(null))
    );
  }

  getByPais(pais: string): Observable<Admin | null> {
    return this.http.get<Admin>(`${API_URL}/pais/${pais}`).pipe(
      map(admin => (admin ? this.normalizeAdmin(admin) : null)),
      catchError(() => of(null))
    );
  }

  updateAdmin(id: string, changes: { nombre?: string; username?: string; password?: string; currentPassword?: string }): Observable<Admin | null> {
    return this.http.put<Admin>(`${API_URL}/${id}`, changes).pipe(
      tap(updated => {
        if (updated) {
          const current = this.getCurrentAdmin();
          if (current?.id === id) {
            localStorage.setItem(SESSION_KEY, JSON.stringify(this.normalizeAdmin({ ...updated, token: current.token })));
          }
        }
      }),
      catchError(() => of(null))
    );
  }

  getLimitsByPais(pais: string): Observable<AdminMembershipLimits | null> {
    return this.http.get<AdminMembershipLimits>(`${API_URL}/limits/pais/${pais}`).pipe(
      catchError(() => of(null))
    );
  }

  updateLimits(id: string, limits: AdminMembershipLimits): Observable<AdminMembershipLimits | null> {
    return this.http.put<AdminMembershipLimits>(`${API_URL}/${id}/limits`, limits).pipe(
      catchError(() => of(null))
    );
  }

  getFxRate(moneda: string): Observable<{ rate: number; fromApi: boolean; error?: string } | null> {
    return this.http.get<{ rate: number; fromApi: boolean; error?: string }>(`${API_URL}/fx-rate/${moneda}`).pipe(
      catchError(() => of(null))
    );
  }

  getMensajeBurbuja(pais: string): Observable<string> {
    return this.http.get<{ mensaje: string }>(`${API_URL}/pais/${pais}/mensaje`).pipe(
      map(res => res.mensaje || ''),
      catchError(() => of(''))
    );
  }

  updateMensajeBurbuja(id: string, mensaje: string): Observable<boolean> {
    return this.http.put<{ ok: boolean }>(`${API_URL}/${id}/mensaje`, { mensaje }).pipe(
      map(() => true),
      catchError(() => of(false))
    );
  }

  getPdfMensual(pais: string): Observable<PdfMensualInfo> {
    return this.http.get<PdfMensualInfo>(`${API_URL}/pais/${pais}/pdf-mensual`).pipe(
      catchError(() => of({ existe: false }))
    );
  }

  consultarPdfMensual(pais: string): Observable<PdfMensualInfo> {
    return this.http.get<PdfMensualInfo>(`${API_URL}/pais/${pais}/pdf-mensual`);
  }

  urlPdfMensual(pais: string, version: string): string {
    return `${API_URL}/pais/${pais}/pdf-mensual/archivo?v=${encodeURIComponent(version)}`;
  }

  datosPdfMensual(pais: string): Observable<Uint8Array> {
    return this.http.get<{ contenido: string }>(`${API_URL}/pais/${pais}/pdf-mensual/datos`).pipe(
      map(r => Uint8Array.from(atob(r.contenido), c => c.charCodeAt(0)))
    );
  }

  subirPdfMensual(id: string, file: File, mes: number, anio: number): Observable<PdfMensualInfo> {
    const form = new FormData();
    form.append('file', file);
    form.append('mes', String(mes));
    form.append('anio', String(anio));
    return this.http.put<PdfMensualInfo>(`${API_URL}/${id}/pdf-mensual`, form);
  }

  borrarPdfMensual(id: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/${id}/pdf-mensual`);
  }

}
