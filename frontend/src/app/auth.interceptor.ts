import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { BehaviorSubject, catchError, filter, switchMap, take, throwError } from 'rxjs';
import { environment } from '../environments/environment';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'admin';
}

export interface AuthState {
  token: string | null;
  user: AuthUser | null;
}

const state: AuthState = { token: null, user: null };
let refreshInFlight = false;
const refreshSubject = new BehaviorSubject<string | null>(null);
let onLogoutCallback: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  state.token = token;
}

export function getAccessToken(): string | null {
  return state.token;
}

export function registerLogoutCallback(cb: () => void): void {
  onLogoutCallback = cb;
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const http = inject(HttpClient);
  const skipAuth =
    req.url.includes('/auth/login') ||
    req.url.includes('/auth/signup') ||
    req.url.includes('/auth/refresh') ||
    req.url.includes('/auth/logout');

  const authReq = req.clone({
    withCredentials: true,
    setHeaders: state.token && !skipAuth ? { Authorization: `Bearer ${state.token}` } : {},
  });

  return next(authReq).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401 || skipAuth) {
        return throwError(() => err);
      }

      if (refreshInFlight) {
        return refreshSubject.pipe(
          filter((token): token is string => token !== null),
          take(1),
          switchMap((token) =>
            next(
              req.clone({
                withCredentials: true,
                setHeaders: { Authorization: `Bearer ${token}` },
              })
            )
          )
        );
      }

      refreshInFlight = true;
      refreshSubject.next(null);

      return http
        .post<{ data: { accessToken: string } }>(
          `${environment.apiUrl}/auth/refresh`,
          {},
          { withCredentials: true }
        )
        .pipe(
          switchMap((res) => {
            const newToken = res.data.accessToken;
            refreshInFlight = false;
            state.token = newToken;
            refreshSubject.next(newToken);
            return next(
              req.clone({
                withCredentials: true,
                setHeaders: { Authorization: `Bearer ${newToken}` },
              })
            );
          }),
          catchError((refreshErr) => {
            refreshInFlight = false;
            state.token = null;
            onLogoutCallback?.();
            return throwError(() => refreshErr);
          })
        );
    })
  );
};
