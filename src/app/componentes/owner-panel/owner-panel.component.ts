import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, OnDestroy, signal, viewChild, WritableSignal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { API_BASE_URL } from '../../core/api/api.config';
import { clearOwnerToken, getOwnerToken, setOwnerToken, tokenExpiresAtMs } from '../../core/auth/admin-session.util';
import { AssetUrlPipe } from '../../pipes/asset-url.pipe';
import { UiDialogService } from '../../core/services/ui-dialog.service';

interface OwnerAdmin {
  id: string;
  pais: string;
  nombre: string;
  username: string;
}

@Component({
  selector: 'app-owner-panel',
  standalone: true,
  imports: [FormsModule, AssetUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './owner-panel.component.html',
  styleUrl: './owner-panel.component.scss',
  host: {
    '(window:focus)': 'refreshAdmins()',
    '(document:visibilitychange)': 'refreshAdmins()',
    '(document:keydown.escape)': 'onEscape()'
  }
})
export class OwnerPanelComponent implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly uiDialog = inject(UiDialogService);
  private readonly base = `${API_BASE_URL}/owner`;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private refreshing = false;

  readonly authenticated = signal(getOwnerToken() !== null);
  readonly username = signal('');
  readonly password = signal('');
  readonly visible = signal<Record<string, boolean>>({});
  readonly loading = signal(false);
  readonly loadingAdmins = signal(false);
  readonly error = signal('');
  readonly admins = signal<OwnerAdmin[]>([]);
  readonly resettingId = signal<string | null>(null);
  readonly tempPassword = signal<{ username: string; value: string } | null>(null);
  readonly copied = signal(false);

  readonly editingAccount = signal(false);
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  private readonly accountTrigger = viewChild<ElementRef<HTMLButtonElement>>('accountTrigger');
  readonly accountUsername = signal('');
  readonly currentPassword = signal('');
  readonly newPassword = signal('');
  readonly repeatPassword = signal('');
  readonly savingAccount = signal(false);
  readonly accountError = signal('');
  readonly wrongPassword = signal(false);
  private readonly touched = signal<Record<string, boolean>>({});
  private readonly storedUsername = signal('');

  readonly passwordRules = computed(() => {
    const value = this.newPassword();
    return [
      { label: '8 caracteres o más', met: [...value].length >= 8 },
      { label: 'Una mayúscula', met: /\p{Lu}/u.test(value) },
      { label: 'Un número', met: /\p{Nd}/u.test(value) },
      { label: 'Un carácter especial', met: /[^\p{L}\p{Nd}\s]/u.test(value) }
    ];
  });

  readonly strength = computed(() => {
    const met = this.passwordRules().filter(rule => rule.met).length;
    if (met <= 2) return { level: 1, label: 'Débil' };
    if (met === 3) return { level: 2, label: 'Regular' };
    return [...this.newPassword()].length >= 12 ? { level: 4, label: 'Fuerte' } : { level: 3, label: 'Buena' };
  });

  private readonly fieldErrors = computed(() => {
    const user = this.accountUsername().trim();
    const next = this.newPassword();
    const repeat = this.repeatPassword();
    return {
      user: !user ? 'Escribí el usuario con el que querés ingresar.'
        : user.length < 3 ? 'El usuario es muy corto: usá al menos 3 caracteres.' : '',
      current: this.currentPassword() ? '' : 'Para guardar, escribí tu contraseña actual.',
      next: !next ? ''
        : this.passwordRules().some(rule => !rule.met) ? 'Todavía no es segura: completá los requisitos de abajo.'
        : new TextEncoder().encode(next).length > 72 ? 'Es demasiado larga: acortala un poco.' : '',
      repeat: !next && !repeat ? ''
        : !repeat ? 'Repetí la contraseña nueva para confirmarla.'
        : next !== repeat ? 'No coincide con la contraseña nueva.' : ''
    };
  });

  readonly shownErrors = computed(() => {
    const errors = this.fieldErrors();
    const touched = this.touched();
    return {
      user: touched['user'] ? errors.user : '',
      current: this.wrongPassword() ? 'Esa no es tu contraseña actual. Revisala e intentá de nuevo.'
        : touched['current'] ? errors.current : '',
      next: touched['next'] ? errors.next : '',
      repeat: touched['repeat'] ? errors.repeat : ''
    };
  });

  private readonly now = signal(Date.now());
  private readonly expiresAt = signal<number | null>(tokenExpiresAtMs(getOwnerToken()));

  readonly remaining = computed(() => {
    const exp = this.expiresAt();
    if (exp === null) return '—';
    const minutes = Math.max(Math.ceil((exp - this.now()) / 60000), 0);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h} h ${m} min` : `${m} min`;
  });

  constructor() {
    effect(() => this.dialog()?.nativeElement.querySelector('input')?.focus());
    if (this.authenticated()) {
      this.startSessionTimers();
      this.loadAdmins();
    }
  }

  ngOnDestroy(): void {
    this.clearTimers();
    clearOwnerToken();
  }

  login(): void {
    if (this.loading() || !this.username() || !this.password()) return;
    this.loading.set(true);
    this.error.set('');
    this.http.post<{ token: string }>(`${this.base}/login`, { username: this.username(), password: this.password() }).subscribe({
      next: res => {
        setOwnerToken(res.token);
        this.expiresAt.set(tokenExpiresAtMs(res.token));
        this.password.set('');
        this.visible.set({});
        this.authenticated.set(true);
        this.loading.set(false);
        this.startSessionTimers();
        this.loadAdmins();
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(err.status === 429 ? 'Demasiados intentos. Esperá unos minutos antes de volver a probar.'
          : err.status === 503 ? 'El acceso de propietario no está configurado en el servidor.'
          : err.status === 0 ? 'No se pudo conectar con el servidor.'
          : 'Usuario o contraseña incorrectos.');
      }
    });
  }

  async logout(): Promise<void> {
    if (!await this.uiDialog.confirmLogout()) return;
    this.endSession();
    this.router.navigate(['/']);
  }

  async resetPassword(admin: OwnerAdmin): Promise<void> {
    const confirmed = await this.uiDialog.confirm({
      title: '¿Resetear contraseña?',
      text: `La contraseña actual de ${admin.username} (${admin.nombre}) dejará de funcionar y se generará una temporal.`,
      confirmText: 'Sí, resetear',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    // La sesión puede haber vencido con el modal abierto.
    if (!confirmed || !this.authenticated()) return;

    this.resettingId.set(admin.id);
    this.error.set('');
    this.http.post<{ temporaryPassword: string }>(`${this.base}/admins/${admin.id}/reset-password`, {}).subscribe({
      next: res => {
        this.tempPassword.set({ username: admin.username, value: res.temporaryPassword });
        this.copied.set(false);
        this.resettingId.set(null);
        this.uiDialog.success({
          title: 'Contraseña reseteada',
          text: `Copiá la contraseña temporal de ${admin.username}: solo se muestra una vez.`
        });
      },
      error: () => {
        this.resettingId.set(null);
        if (getOwnerToken() === null) {
          this.endSession();
          this.error.set('La sesión venció. Ingresá nuevamente.');
        } else {
          this.uiDialog.error({ title: 'No se pudo resetear', text: 'Intentá nuevamente en unos segundos.' });
        }
      }
    });
  }

  async copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.copied.set(true);
      if (this.copiedTimer) clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(false), 2500);
    } catch {
      this.error.set('No se pudo copiar. Seleccioná la contraseña y copiala manualmente.');
    }
  }

  async dismissTemp(): Promise<void> {
    const confirmed = await this.uiDialog.confirm({
      title: '¿Ya guardaste la contraseña?',
      text: 'No vas a poder volver a verla. Si la perdés, habrá que resetearla de nuevo.',
      confirmText: 'Sí, ocultarla',
      cancelText: 'Volver',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    this.tempPassword.set(null);
    this.copied.set(false);
  }

  refreshAdmins(): void {
    if (this.refreshing || !this.authenticated() || document.visibilityState !== 'visible') return;
    this.refreshing = true;
    this.http.get<OwnerAdmin[]>(`${this.base}/admins`).subscribe({
      next: list => {
        this.refreshing = false;
        if (this.authenticated()) this.admins.set(list);
      },
      // Un corte momentáneo no debe cerrar la sesión; solo si el token ya no existe.
      error: () => {
        this.refreshing = false;
        if (this.authenticated() && getOwnerToken() === null) {
          this.endSession();
          this.error.set('La sesión venció. Ingresá nuevamente.');
        }
      }
    });
  }

  leaveField(field: string): void {
    this.touched.update(t => ({ ...t, [field]: true }));
  }

  editField(field: string, target: WritableSignal<string>, value: string): void {
    target.set(value);
    this.touched.update(t => ({ ...t, [field]: false }));
    this.accountError.set('');
    if (field === 'current') this.wrongPassword.set(false);
  }

  openAccount(): void {
    this.accountError.set('');
    this.http.get<{ username: string }>(`${this.base}/account`).subscribe({
      next: res => {
        this.storedUsername.set(res.username);
        this.accountUsername.set(res.username);
        this.touched.set({});
        this.editingAccount.set(true);
      },
      error: () => this.uiDialog.error({ title: 'No se pudieron cargar tus datos', text: 'Intentá nuevamente.' })
    });
  }

  toggleVisible(field: string): void {
    this.visible.update(v => ({ ...v, [field]: !v[field] }));
  }

  dismissAccount(): void {
    if (this.savingAccount()) return;
    this.closeAccount();
    this.accountTrigger()?.nativeElement.focus();
  }

  onEscape(): void {
    if (this.editingAccount()) this.dismissAccount();
  }

  trapFocus(event: Event): void {
    const { shiftKey } = event as KeyboardEvent;
    const items = this.dialog()?.nativeElement.querySelectorAll<HTMLElement>('input, button:not(:disabled)');
    if (!items?.length) return;
    const edge = shiftKey ? items[0] : items[items.length - 1];
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (shiftKey ? items[items.length - 1] : items[0]).focus();
  }

  private closeAccount(): void {
    this.editingAccount.set(false);
    this.currentPassword.set('');
    this.newPassword.set('');
    this.repeatPassword.set('');
    this.accountError.set('');
    this.wrongPassword.set(false);
    this.touched.set({});
    this.visible.set({});
  }

  async saveAccount(): Promise<void> {
    if (this.savingAccount()) return;
    this.touched.set({ user: true, current: true, next: true, repeat: true });
    if (Object.values(this.fieldErrors()).some(Boolean)) return;

    const username = this.accountUsername().trim();
    const changesUser = username !== this.storedUsername();
    const changesPassword = this.newPassword() !== '';
    if (!changesUser && !changesPassword) {
      this.accountError.set('No hay cambios para guardar: modificá el usuario o escribí una contraseña nueva.');
      return;
    }

    const changes = [changesUser ? `tu usuario pasará a ser "${username}"` : '', changesPassword ? 'tu contraseña será reemplazada' : '']
      .filter(Boolean).join(' y ');
    const confirmed = await this.uiDialog.confirm({
      title: changesUser && changesPassword ? '¿Cambiar usuario y contraseña?'
        : changesUser ? '¿Cambiar tu usuario?' : '¿Cambiar tu contraseña?',
      text: `Al confirmar, ${changes}. Usá los datos nuevos la próxima vez que ingreses.`,
      confirmText: 'Sí, cambiar',
      cancelText: 'Seguir editando',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed || !this.authenticated()) return;

    this.savingAccount.set(true);
    this.accountError.set('');
    this.http.put<{ username: string }>(`${this.base}/account`, {
      username: this.accountUsername().trim(),
      currentPassword: this.currentPassword(),
      newPassword: this.newPassword()
    }).subscribe({
      next: res => {
        this.savingAccount.set(false);
        this.closeAccount();
        this.uiDialog.success({
          title: changesPassword ? 'Contraseña actualizada' : 'Usuario actualizado',
          text: changesPassword
            ? `La próxima vez ingresá como "${res.username}" con tu contraseña nueva.`
            : `La próxima vez ingresá como "${res.username}". Tu contraseña no cambió.`
        });
      },
      error: (err: HttpErrorResponse) => {
        this.savingAccount.set(false);
        if (getOwnerToken() === null) {
          this.endSession();
          this.error.set('La sesión venció. Ingresá nuevamente.');
        } else if (err.status === 403) {
          this.wrongPassword.set(true);
        } else {
          this.accountError.set(err.status === 0
            ? 'No pudimos conectar con el servidor. Tus credenciales no cambiaron.'
            : err.error?.error ?? 'No pudimos guardar los cambios. Intentá nuevamente.');
        }
      }
    });
  }

  private loadAdmins(): void {
    this.loadingAdmins.set(true);
    this.http.get<OwnerAdmin[]>(`${this.base}/admins`).subscribe({
      next: list => {
        this.admins.set(list);
        this.loadingAdmins.set(false);
      },
      error: () => {
        this.loadingAdmins.set(false);
        this.endSession();
        this.error.set('La sesión venció. Ingresá nuevamente.');
      }
    });
  }

  private endSession(): void {
    this.clearTimers();
    clearOwnerToken();
    this.authenticated.set(false);
    this.admins.set([]);
    this.tempPassword.set(null);
    this.resettingId.set(null);
    this.savingAccount.set(false);
    this.closeAccount();
    this.password.set('');
    this.expiresAt.set(null);
  }

  private startSessionTimers(): void {
    this.clearTimers();
    this.now.set(Date.now());
    this.clockTimer = setInterval(() => this.now.set(Date.now()), 30000);
    this.refreshTimer = setInterval(() => this.refreshAdmins(), 10000);
    const exp = this.expiresAt();
    if (exp === null) return;
    this.expiryTimer = setTimeout(() => {
      this.endSession();
      this.error.set('La sesión de propietario venció. Ingresá nuevamente.');
    }, Math.max(exp - Date.now(), 0));
  }

  private clearTimers(): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.expiryTimer = this.clockTimer = this.copiedTimer = this.refreshTimer = null;
  }
}
