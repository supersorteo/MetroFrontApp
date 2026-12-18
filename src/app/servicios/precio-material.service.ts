import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { APP_API_URL } from '../core/api/api.config';
import { AjustePrecioService } from './ajuste-precio.service';

export interface PrecioMaterial {
  id: number;
  nombre: string;
  categoriaId: string;
  categoriaNombre: string;
  unidad: string;
  nombreUnidad: string;
  precio: number;
  moneda: string;
  pais: string;
  sourceId?: number;
}

@Injectable({ providedIn: 'root' })
export class PrecioMaterialService {
  private readonly apiUrl = `${APP_API_URL}/precios-materiales`;
  private cache = new Map<string, PrecioMaterial[]>();

  constructor(private http: HttpClient, private ajustePrecio: AjustePrecioService) {}

  getByPais(pais: string): Observable<PrecioMaterial[]> {
    const factor = this.ajustePrecio.getMaterialAdminFactorLocal(pais);
    if (this.cache.has(pais)) {
      const cached = this.cache.get(pais)!;
      return of(factor !== 1 ? cached.map(p => ({ ...p, precio: p.precio * factor })) : cached);
    }
    return this.http.get<PrecioMaterial[]>(`${this.apiUrl}?pais=${encodeURIComponent(pais)}`).pipe(
      tap(data => {
        this.cache.set(pais, data);
        this.ajustePrecio.syncMaterialAdminFactor(pais);
      }),
      map(data => factor !== 1 ? data.map(p => ({ ...p, precio: p.precio * factor })) : data)
    );
  }

  invalidateCache(pais: string): void {
    this.cache.delete(pais);
  }
}
