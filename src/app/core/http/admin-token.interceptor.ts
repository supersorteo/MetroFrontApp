import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from '../api/api.config';
import { clearAdminSession, clearOwnerToken, getAdminToken, getOwnerToken } from '../auth/admin-session.util';

export const adminTokenInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_BASE_URL + '/') || req.headers.has('Authorization')) {
    return next(req);
  }

  const isOwnerCall = req.url.startsWith(API_BASE_URL + '/owner/');
  const token = isOwnerCall ? getOwnerToken() : getAdminToken();
  if (!token) {
    return next(req);
  }

  const router = inject(Router);
  return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) {
        if (isOwnerCall) {
          clearOwnerToken();
        } else {
          clearAdminSession();
          router.navigate(['/']);
        }
      }
      return throwError(() => error);
    })
  );
};
