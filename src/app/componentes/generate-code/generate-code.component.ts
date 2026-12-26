import { CommonModule } from '@angular/common';
import { Component, AfterViewInit, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgSelectModule } from '@ng-select/ng-select';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { UiDialogService } from '../../core/services/ui-dialog.service';
import { AuthService, UserDataSummary } from '../../servicios/auth.service';
import { Admin, AdminMembershipLimits, AdminService, PdfMensualInfo } from '../../servicios/admin.service';
import { EmpresaVerificacionService, VerificacionAdminDto } from '../../servicios/empresa-verificacion.service';
import { Tarea, TareaService } from '../../servicios/tarea.service';
import { AjustePrecioService } from '../../servicios/ajuste-precio.service';
import { LegacyCodeService, LegacyCodeDTO, LegacyImportResult } from '../../servicios/legacy-code.service';
import { PrecioMaterial } from '../../servicios/precio-material.service';
import { AdminPrecioMaterialService } from '../../servicios/admin-precio-material.service';

interface AccessCode {
  code: string;
  email: any;
  pais?: string;
  tipo?: string;
  username?: string;
  telefono?: string;
  provincia?: string;
  fechaRegistro?: any;
  fechaVencimiento?: any;
  remainingTime?: string;
  disabled?: boolean;
  maxDevices?: number | null;
  empresaCount?: number;
}

@Component({
  selector: 'app-generate-code',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './generate-code.component.html',
  styleUrl: './generate-code.component.scss'
})
export class GenerateCodeComponent implements OnInit, AfterViewInit, OnDestroy {
  admin!: Admin;
  readonly isPwa = sessionStorage.getItem('adminPwaSession') === '1';

  code = '';
  codes: AccessCode[] = [];
  filteredCodes: AccessCode[] = [];
  generatedCodes: AccessCode[] = [];

  filterText = '';
  sortOrder: 'desc' | 'asc' = 'desc';
  filterTipo: '' | '3 meses' | '6 meses' | '12 meses' = '';
  filterEstado: '' | 'sin-cliente' | 'reservados' = '';
  filterProvincia = '';
  provinciaOptions: { provincia: string; count: number }[] = [];
  codeCount3 = 1;
  codeCount6 = 1;
  codeCount12 = 1;

  currentPage = 1;
  itemsPerPage = 8;
  totalPages = 0;

  showGenerate3Panel = false;
  showGenerate6Panel = false;
  showGenerate12Panel = false;
  showEditAdminPanel = false;
  showLimitsPanel = false;
  showGeneratedCodesModal = false;

  tareas: Tarea[] = [];
  filteredTareas: Tarea[] = [];
  tareaFilter = '';
  tareaPage = 1;
  tareaItemsPerPage = 20;
  tareaTotalPages = 1;
  showTareaForm = false;
  tareaEditingId: number | null = null;
  tareaSubmitted = false;
  tareaForm: Omit<Tarea, 'id' | 'pais' | 'totalCost'> = {
    tarea: '',
    descripcion: '',
    costo: 0,
    rubro: '',
    categoria: '',
    area: 1,
    descuento: 0
  };

  showAjustePreciosPanel = false;

  showVerifPreciosModal = false;
  verificacionesPendientes: VerificacionAdminDto[] = [];
  verificacionesLoading = false;
  verifPreciosDraft = { p3usd: 8, p6usd: 14, p12usd: 21, p3local: 0, p6local: 0, p12local: 0, tasaCambio: 0 };
  preciosVerifSaving = false;
  porcentajeSubirAdmin: number | null = null;
  porcentajeBajarAdmin: number | null = null;
  factorAdmin = 1;

  showAjusteMaterialesPanel = false;
  porcentajeSubirMaterial: number | null = null;
  porcentajeBajarMaterial: number | null = null;
  factorMaterial = 1;

  editAdminNombre = '';
  editAdminUsername = '';
  editAdminPassword = '';
  editAdminPasswordNew = '';
  editAdminError = '';
  showEditPassword = false;
  showEditPasswordNew = false;

  membershipLimits: AdminMembershipLimits | null = null;
  limitsDraft: AdminMembershipLimits | null = null;
  limitsSaving = false;

  mensajeBurbuja = '';
  showMensajeModal = false;
  mensajeBurbujaEdit = '';

  readonly meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  readonly aniosPdf = [new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1];
  pdfInfo = signal<PdfMensualInfo>({ existe: false });
  pdfArchivo = signal<File | null>(null);
  pdfMes = signal(new Date().getMonth() + 1);
  pdfAnio = signal(new Date().getFullYear());
  pdfSubiendo = signal(false);

  totalCodes = 0;
  activeCodes = 0;
  expiredCodes = 0;
  unregisteredCodes = 0;
  provinciaStats: { provincia: string; count: number; pct: number }[] = [];

  legacyCodes: LegacyCodeDTO[] = [];
  filteredLegacyCodes: LegacyCodeDTO[] = [];
  legacyFilterText = '';
  legacySortOrder: 'desc' | 'asc' = 'desc';
  legacyFilterEstado: '' | 'sin-reclamar' | 'reclamados' = '';
  legacyFilterVigencia: '' | 'vigentes' | 'vencidos' = '';
  legacyPage = 1;
  legacyItemsPerPage = 10;
  legacyTotalPages = 0;
  legacyImporting = false;
  legacyImportingFile = false;
  legacyImportResult: LegacyImportResult | null = null;
  legacyStats = { total: 0, vigentes: 0, vencidos: 0, reclamados: 0 };

  showExpiryBtn = false;
  private readonly _expiryKeyHandler = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.altKey && e.key === 'p') {
      e.preventDefault();
      this.showExpiryBtn = !this.showExpiryBtn;
    }
  };

  editingExpiryCode: string | null = null;
  expiryEditRegistro = '';
  expiryEditVencimiento = '';

  editingMaxDevicesCode: string | null = null;
  maxDevicesDraft: number = 2;

  editingEmailCode: string | null = null;
  emailDraft = '';

  activeSessions: Map<string, number> = new Map();
  sessionLimits: Map<string, number> = new Map();
  readonly today = new Date().toISOString().split('T')[0];

  formatDate(dateStr: string | undefined | null): string {
    if (!dateStr) return '—';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  navOpen = false;
  activeSection = '';

  get navItems() {
    return [
      { id: 'sec-stats',           label: 'Estadísticas', icon: '◈' },
      { id: 'sec-limits',          label: 'Límites',       icon: '⚙' },
      { id: 'sec-generate',        label: 'Generar',       icon: '⊕' },
      { id: 'sec-codes',           label: 'Códigos',       icon: '▤' },
      ...(this.admin?.pais === 'argentina' ? [{ id: 'sec-legacy', label: 'Legacy', icon: '◷' }] : []),
      { id: 'sec-mensaje',          label: 'Mensaje',       icon: '💬' },
      { id: 'sec-verificaciones',  label: 'Verificaciones', icon: '⊛' },
      { id: 'tarea-form-section',  label: 'Tareas',        icon: '✓' },
      { id: 'precio-form-section', label: 'Materiales',    icon: '◫' },
    ];
  }

  scrollTo(id: string): void {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top, behavior: 'smooth' });
    this.navOpen = false;
  }

  private sectionObserver?: IntersectionObserver;

  private timer: any;
  private sessionPollInterval: any;
  private adminEventSource: EventSource | null = null;
  private adminEventTicket: Subscription | null = null;
  private adminEventRetry: ReturnType<typeof setTimeout> | null = null;
  private preciosBuscarTimer: any;

  constructor(
    private authService: AuthService,
    private adminService: AdminService,
    private tareaService: TareaService,
    private router: Router,
    private uiDialog: UiDialogService,
    private ajustePrecioService: AjustePrecioService,
    private legacyCodeService: LegacyCodeService,
    private adminPrecioMaterialService: AdminPrecioMaterialService,
    private http: HttpClient,
    private verifService: EmpresaVerificacionService
  ) {}

  private readonly ADMIN_MANIFEST = '/manifest.admin.webmanifest';
  private originalManifestHref: string | null = null;

  private swapManifest(href: string): void {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) return;
    this.originalManifestHref = link.href;
    link.href = href;
  }

  private restoreManifest(): void {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (link && this.originalManifestHref) {
      link.href = this.originalManifestHref;
    }
  }

  ngOnInit(): void {
    const admin = this.adminService.getCurrentAdmin();
    if (!admin) {
      this.router.navigate(['/']);
      return;
    }

    this.swapManifest(this.ADMIN_MANIFEST);
    this.admin = admin;
    document.addEventListener('keydown', this._expiryKeyHandler);
    this.loadCodes();
    this.loadTareas();
    this.loadMembershipLimits();
    if (admin.pais === 'argentina') this.loadLegacyCodes();
    this.factorMaterial = this.ajustePrecioService.getMaterialAdminFactorLocal(admin.pais);
    this.ajustePrecioService.syncMaterialAdminFactor(admin.pais);
    this.loadAdminPrecios();
    this.loadAdminPreciosCategorias();
    this.cargarVerificacionesPendientes();
    this.timer = setInterval(() => this.updateRemainingTimes(), 1000);
    this.sessionPollInterval = setInterval(() => this.loadActiveSessions(), 10000);
    this.subscribeToAdminEvents();
    this.cargarMensajeBurbuja();
    this.cargarPdfMensual();
  }

  ngAfterViewInit(): void {
    const ids = ['sec-stats', 'sec-limits', 'sec-generate', 'sec-codes',
                 'sec-legacy', 'sec-mensaje', 'sec-verificaciones', 'tarea-form-section', 'precio-form-section'];
    this.sectionObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          this.activeSection = entry.target.id;
          break;
        }
      }
    }, { rootMargin: '-20% 0px -70% 0px' });
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) this.sectionObserver!.observe(el);
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this._expiryKeyHandler);
    if (this.timer) clearInterval(this.timer);
    if (this.sessionPollInterval) clearInterval(this.sessionPollInterval);
    this.closeAdminEvents();
    if (this.preciosBuscarTimer) clearTimeout(this.preciosBuscarTimer);
    this.sectionObserver?.disconnect();
    this.restoreManifest();
  }

  logout(): void {
    this.uiDialog.confirmLogout().then(confirmed => {
      if (confirmed) {
        this.adminService.logout();
        this.router.navigate(['/login'], { queryParams: { admin: '1' } });
      }
    });
  }

  goBack(): void {
    const returnUrl = this.adminService.consumeReturnUrl();
    if (returnUrl && returnUrl !== '/admin-generate-code') {
      this.router.navigateByUrl(returnUrl);
      return;
    }
    this.router.navigate(['/']);
  }

  private subscribeToAdminEvents(): void {
    this.closeAdminEvents();
    this.adminEventTicket = this.authService.getAdminEventSource().subscribe({
      next: source => this.listenToAdminEvents(source),
      error: () => this.retryAdminEvents()
    });
  }

  private closeAdminEvents(): void {
    this.adminEventTicket?.unsubscribe();
    if (this.adminEventRetry) clearTimeout(this.adminEventRetry);
    this.adminEventSource?.close();
    this.adminEventSource = null;
  }

  private retryAdminEvents(): void {
    this.adminEventRetry = setTimeout(() => this.subscribeToAdminEvents(), 5000);
  }

  private listenToAdminEvents(source: EventSource): void {
    this.adminEventSource = source;
    this.adminEventSource.addEventListener('code-registered', (event: MessageEvent) => {
      const data = JSON.parse(event.data);
      if (data.pais.toLowerCase() === this.admin.pais.toLowerCase()) {
        this.loadCodes();
      }
    });
    this.adminEventSource.addEventListener('legacy-claimed', (event: MessageEvent) => {
      const data = JSON.parse(event.data);
      if (data.pais.toLowerCase() === this.admin.pais.toLowerCase()) {
        this.loadLegacyCodes();
      }
    });
    this.adminEventSource.addEventListener('code-reactivated', (event: MessageEvent) => {
      const data = JSON.parse(event.data);
      if (data.pais.toLowerCase() === this.admin.pais.toLowerCase()) {
        this.loadCodes();
      }
    });
    this.adminEventSource.addEventListener('code-paid', (event: MessageEvent) => {
      const data = JSON.parse(event.data);
      if (data.pais.toLowerCase() === this.admin.pais.toLowerCase()) {
        this.loadCodes();
      }
    });
    this.adminEventSource.addEventListener('verificacion-solicitada', (event: MessageEvent) => {
      const data = JSON.parse(event.data);
      if (data.pais.toLowerCase() === this.admin.pais.toLowerCase()) {
        this.cargarVerificacionesPendientes();
      }
    });
    this.adminEventSource.onerror = () => {
      this.closeAdminEvents();
      this.retryAdminEvents();
    };
  }

  loadCodes(): void {
    this.authService.getCodesByPais(this.admin.pais).subscribe({
      next: response => {
        this.codes = response
          .map(code => ({
            ...code,
            tipo: code.code.length >= 7 ? '12 meses' : code.code.length === 6 ? '6 meses' : '3 meses',
            fechaRegistro: code.fechaRegistro || '',
            fechaVencimiento: code.fechaVencimiento || ''
          }))
          .sort((a, b) => {
            const dA = new Date(a.fechaRegistro).getTime();
            const dB = new Date(b.fechaRegistro).getTime();
            if (isNaN(dA) || isNaN(dB)) return isNaN(dA) ? 1 : -1;
            return dB - dA;
          });
        this.applyFilter();
        this.computeStats();
        this.loadActiveSessions();
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudieron cargar los códigos.' })
    });
  }

  applyFilter(): void {
    let result = [...this.codes];

    const f = this.filterText.toLowerCase();
    if (f) {
      result = result.filter(c =>
        (c.code?.toLowerCase().includes(f)) ||
        (c.email?.toLowerCase().includes(f)) ||
        (c.username?.toLowerCase().includes(f)) ||
        (c.telefono?.toLowerCase().includes(f)) ||
        (c.provincia?.toLowerCase().includes(f)) ||
        (String(c.fechaRegistro || '').toLowerCase().includes(f)) ||
        (String(c.fechaVencimiento || '').toLowerCase().includes(f))
      );
    }

    if (this.filterTipo) {
      result = result.filter(c => c.tipo === this.filterTipo);
    }

    if (this.filterEstado === 'sin-cliente') {
      result = result.filter(c => !c.email);
    } else if (this.filterEstado === 'reservados') {
      result = result.filter(c => !!c.email);
    }

    if (this.filterProvincia) {
      result = result.filter(c => (c.provincia?.trim() || 'Sin provincia') === this.filterProvincia);
    }

    result.sort((a, b) => {
      const dA = new Date(a.fechaRegistro ?? a.fechaVencimiento ?? 0).getTime();
      const dB = new Date(b.fechaRegistro ?? b.fechaVencimiento ?? 0).getTime();
      return this.sortOrder === 'desc' ? dB - dA : dA - dB;
    });

    this.filteredCodes = result;
    this.currentPage = 1;
    this.updatePagination();
  }

  toggleSort(): void {
    this.sortOrder = this.sortOrder === 'desc' ? 'asc' : 'desc';
    this.applyFilter();
  }

  computeStats(): void {
    const now = new Date().getTime();
    this.totalCodes = this.codes.length;
    this.unregisteredCodes = this.codes.filter(c => !c.email).length;
    this.activeCodes = this.codes.filter(c => {
      if (!c.fechaVencimiento) return false;
      const exp = new Date(c.fechaVencimiento).getTime();
      return !isNaN(exp) && exp > now;
    }).length;
    this.expiredCodes = this.codes.filter(c => {
      if (!c.fechaVencimiento) return false;
      const exp = new Date(c.fechaVencimiento).getTime();
      return !isNaN(exp) && exp <= now;
    }).length;

    const registrados = this.codes.filter(c => !!c.email);
    const map = new Map<string, number>();
    for (const c of registrados) {
      const key = c.provincia?.trim() || 'Sin provincia';
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    const total = registrados.length || 1;
    this.provinciaStats = [...map.entries()]
      .map(([provincia, count]) => ({ provincia, count, pct: Math.round((count / total) * 100) }))
      .sort((a, b) => b.count - a.count);
    this.provinciaOptions = this.provinciaStats.map(s => ({ provincia: s.provincia, count: s.count }));
  }

  filterCodes(): void {
    this.applyFilter();
  }

  async validateAndGenerateCode(): Promise<void> {
    if (!this.code.trim()) {
      this.uiDialog.warning({ title: 'Campo requerido', text: 'Debe ingresar un código.' });
      return;
    }

    const normalizedCode = this.code.trim().toUpperCase();
    const confirmed = await this.uiDialog.confirm({
      title: 'Agregar código',
      text: `¿Confirmas agregar el código "${normalizedCode}"?`,
      confirmText: 'Agregar',
      cancelText: 'Cancelar'
    });
    if (!confirmed) return;

    this.authService.agregarCode({ code: normalizedCode, email: null, pais: this.admin.pais }).subscribe({
      next: response => {
        if (response.message === 'Código agregado con éxito') {
          this.uiDialog.success({ title: 'Código agregado', text: response.message });
          this.code = '';
          this.loadCodes();
        } else {
          this.uiDialog.error({ title: 'No se pudo agregar', text: response.message });
        }
      },
      error: err => this.uiDialog.error({ title: 'Error', text: err.message })
    });
  }

  async generateCodes(months: 3 | 6 | 12): Promise<void> {
    const count = months === 3 ? this.codeCount3 : months === 6 ? this.codeCount6 : this.codeCount12;
    if (count <= 0) {
      this.uiDialog.warning({ title: 'Cantidad inválida', text: 'La cantidad debe ser mayor a 0.' });
      return;
    }

    const plural = count !== 1 ? 's' : '';
    const confirmed = await this.uiDialog.confirm({
      title: `Generar ${count} código${plural}`,
      text: `¿Confirmas generar ${count} código${plural} de ${months} meses?`,
      confirmText: 'Generar',
      cancelText: 'Cancelar'
    });
    if (!confirmed) return;

    const length = months === 3 ? 5 : months === 6 ? 6 : 7;
    const tipo = months === 3 ? '3 meses' : months === 6 ? '6 meses' : '12 meses';
    const newCodes: AccessCode[] = Array.from({ length: count }, () => ({
      code: this.randomCode(length),
      email: null,
      pais: this.admin.pais,
      tipo
    }));

    this.generatedCodes = newCodes;
    this.showGenerate3Panel = false;
    this.showGenerate6Panel = false;
    this.showGenerate12Panel = false;

    this.authService.agregarCodes(newCodes).subscribe({
      next: () => {
        this.showGeneratedCodesModal = true;
        this.loadCodes();
      },
      error: err => this.uiDialog.error({ title: 'Error al generar', text: err.message })
    });
  }

  randomCode(length: number): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    return Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  }

  confirmDeleteCode(code: string): void {
    // Paso 1: confirmación simple e inmediata
    this.uiDialog.confirmDelete(code).then(async firstConfirmed => {
      if (!firstConfirmed) return;

      // Paso 2: verificar si el código tiene datos
      this.authService.getUserDataSummary(code).subscribe(async summary => {
        if (!summary || !summary.hasData) {
          // Sin datos — borrar el código directamente
          this.authService.deleteCode(code).subscribe({
            next: () => {
              this.uiDialog.success({ title: 'Código eliminado', text: `El código ${code} fue eliminado correctamente.` });
              this.loadCodes();
            },
            error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo eliminar el código.' })
          });
        } else {
          // Tiene datos — segundo modal con el detalle
          const secondConfirmed = await this.uiDialog.confirm({
            title: 'Este código tiene datos asociados',
            html: `
              <div style="text-align:left;font-size:14px">
                <p>El código <strong>${code}</strong> pertenece a <strong>${summary.email}</strong> y tiene:</p>
                <ul style="margin:8px 0 12px 16px;line-height:1.8">
                  <li>${summary.empresas} empresa${summary.empresas !== 1 ? 's' : ''}</li>
                  <li>${summary.clientes} cliente${summary.clientes !== 1 ? 's' : ''}</li>
                  <li>${summary.presupuestos} presupuesto${summary.presupuestos !== 1 ? 's' : ''}</li>
                  <li>${summary.tareasPersonalizadas} tarea${summary.tareasPersonalizadas !== 1 ? 's' : ''} personalizada${summary.tareasPersonalizadas !== 1 ? 's' : ''}</li>
                </ul>
                <p style="color:#dc3545;font-weight:600">Todo esto se eliminará de forma permanente. Esta acción no se puede deshacer.</p>
              </div>`,
            confirmText: 'Sí, eliminar todo',
            cancelText: 'Cancelar',
            tone: 'danger',
            icon: 'warning'
          });
          if (!secondConfirmed) return;
          this.authService.deleteUserData(code).subscribe({
            next: () => {
              this.uiDialog.success({ title: 'Cuenta eliminada', text: `El código ${code} y todos sus datos fueron eliminados. El slot queda disponible para reasignar.` });
              this.loadCodes();
            },
            error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudieron eliminar todos los datos. Intentá de nuevo.' })
          });
        }
      });
    });
  }

  toggleDisableCode(item: AccessCode): void {
    const action = item.disabled ? 'reactivar' : 'desactivar';
    const actionText = item.disabled ? 'reactivará' : 'desactivará';
    const icon = item.disabled ? 'question' : 'warning';
    this.uiDialog.confirm({
      title: `¿${action.charAt(0).toUpperCase() + action.slice(1)} el código ${item.code}?`,
      text: item.disabled
        ? `El usuario ${item.email} podrá volver a iniciar sesión.`
        : `El usuario ${item.email} no podrá iniciar sesión hasta que lo reactives. Sus datos se conservan.`,
      confirmText: `Sí, ${action}`,
      cancelText: 'Cancelar',
      tone: item.disabled ? 'primary' : 'warning',
      icon
    }).then(confirmed => {
      if (!confirmed) return;
      const obs = item.disabled
        ? this.authService.enableCode(item.code)
        : this.authService.disableCode(item.code);
      obs.subscribe({
        next: res => {
          item.disabled = res.disabled;
          this.uiDialog.success({
            title: item.disabled ? 'Código desactivado' : 'Código reactivado',
            text: item.disabled
              ? `El código ${item.code} fue desactivado. El usuario no puede iniciar sesión.`
              : `El código ${item.code} fue reactivado correctamente.`
          });
        },
        error: () => this.uiDialog.error({ title: 'Error', text: `No se pudo ${action} el código.` })
      });
    });
  }

  copyToClipboard(code: string): void {
    navigator.clipboard.writeText(code).then(
      () => this.uiDialog.success({ title: 'Copiado', text: `El código ${code} fue copiado al portapapeles.` }),
      () => this.uiDialog.error({ title: 'Error', text: 'No se pudo copiar el código.' })
    );
  }

  copyAllGeneratedCodes(): void {
    const text = this.generatedCodes.map(c => c.code).join('\n');
    navigator.clipboard.writeText(text).then(
      () => this.uiDialog.success({ title: 'Copiados', text: `${this.generatedCodes.length} código${this.generatedCodes.length !== 1 ? 's' : ''} copiado${this.generatedCodes.length !== 1 ? 's' : ''} al portapapeles.` }),
      () => this.uiDialog.error({ title: 'Error', text: 'No se pudo copiar los códigos.' })
    );
  }

  getPaginatedCodes(): AccessCode[] {
    const start = (this.currentPage - 1) * this.itemsPerPage;
    return this.filteredCodes.slice(start, start + this.itemsPerPage);
  }

  updatePagination(): void {
    this.totalPages = Math.ceil(this.filteredCodes.length / this.itemsPerPage);
    if (this.currentPage > this.totalPages) this.currentPage = 1;
  }

  changePage(page: number): void {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
  }

  get pageNumbers(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  updateRemainingTimes(): void {
    this.filteredCodes.forEach(c => {
      if (c.fechaVencimiento) c.remainingTime = this.calcRemaining(c.fechaVencimiento);
    });
  }

  calcRemaining(fechaVencimiento: string): string {
    if (!fechaVencimiento) return '–';
    const diff = new Date(fechaVencimiento).getTime() - Date.now();
    if (isNaN(diff)) return 'Fecha inválida';
    if (diff <= 0) return 'Expirado';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    return `${d}d ${h}h ${m}m ${s}s`;
  }

  openEditAdmin(): void {
    this.editAdminNombre = this.admin.nombre;
    this.editAdminUsername = this.admin.username;
    this.editAdminPassword = '';
    this.editAdminPasswordNew = '';
    this.editAdminError = '';
    this.showEditAdminPanel = true;
  }

  loadMembershipLimits(): void {
    this.adminService.getLimitsByPais(this.admin.pais).subscribe({
      next: limits => {
        if (!limits) return;
        this.membershipLimits = limits;
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudieron cargar los límites de membresía.' })
    });
  }

  cargarMensajeBurbuja(): void {
    this.adminService.getMensajeBurbuja(this.admin.pais).subscribe(msg => {
      this.mensajeBurbuja = msg;
    });
  }

  cargarPdfMensual(): void {
    this.adminService.getPdfMensual(this.admin.pais).subscribe(info => {
      this.pdfInfo.set(info);
      if (info.existe && info.mes && info.anio) {
        this.pdfMes.set(info.mes);
        this.pdfAnio.set(info.anio);
      }
    });
  }

  onPdfSeleccionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) {
      this.pdfArchivo.set(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      this.uiDialog.warning({ title: 'Archivo no válido', text: 'Seleccioná un archivo PDF.' });
      input.value = '';
      this.pdfArchivo.set(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.uiDialog.warning({ title: 'Archivo muy pesado', text: 'El PDF no puede superar los 5 MB.' });
      input.value = '';
      this.pdfArchivo.set(null);
      return;
    }
    this.pdfArchivo.set(file);
  }

  subirPdfMensual(): void {
    const file = this.pdfArchivo();
    if (!file) {
      this.uiDialog.warning({ title: 'Falta el archivo', text: 'Seleccioná el PDF que querés subir.' });
      return;
    }
    this.pdfSubiendo.set(true);
    this.adminService.subirPdfMensual(this.admin.id, file, this.pdfMes(), this.pdfAnio()).subscribe({
      next: info => {
        this.pdfSubiendo.set(false);
        this.pdfInfo.set(info);
        this.pdfArchivo.set(null);
        const input = document.getElementById('pdfMensualInput') as HTMLInputElement | null;
        if (input) input.value = '';
        this.uiDialog.success({ title: 'PDF publicado', text: `Los usuarios ya ven el PDF de ${info.etiqueta}.` });
      },
      error: err => {
        this.pdfSubiendo.set(false);
        this.uiDialog.error({ title: 'No se pudo subir', text: err?.error?.error || 'No se pudo subir el PDF. Intentá de nuevo.' });
      }
    });
  }

  async eliminarPdfMensual(): Promise<void> {
    const ok = await this.uiDialog.confirmDelete('el PDF del mes', 'Los usuarios dejarán de ver el PDF de tu país hasta que subas uno nuevo.');
    if (!ok) return;
    this.adminService.borrarPdfMensual(this.admin.id).subscribe({
      next: () => {
        this.pdfInfo.set({ existe: false });
        this.uiDialog.success({ title: 'Eliminado', text: 'El PDF del mes fue eliminado.' });
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo eliminar el PDF.' })
    });
  }

  abrirMensajeModal(): void {
    this.mensajeBurbujaEdit = this.mensajeBurbuja;
    this.showMensajeModal = true;
  }

  cerrarMensajeModal(): void {
    this.showMensajeModal = false;
  }

  guardarMensajeBurbuja(): void {
    this.adminService.updateMensajeBurbuja(this.admin.id, this.mensajeBurbujaEdit).subscribe(ok => {
      if (ok) {
        this.mensajeBurbuja = this.mensajeBurbujaEdit;
        this.showMensajeModal = false;
        this.uiDialog.success({ title: 'Guardado', text: 'Mensaje actualizado correctamente.' });
      } else {
        this.uiDialog.error({ title: 'Error', text: 'No se pudo guardar el mensaje.' });
      }
    });
  }

  openLimitsPanel(): void {
    const base = this.membershipLimits ?? {
      id: this.admin.id,
      pais: this.admin.pais,
      demoMaxEmpresas: 3,
      vip3MaxEmpresas: 1,
      vip6MaxEmpresas: 3,
      vip12MaxEmpresas: 5,
      demoMaxClientes: 6,
      vip3MaxClientes: 200,
      vip6MaxClientes: 500,
      vip12MaxClientes: 1000,
      demoMaxPresupuestos: 5,
      vip3MaxPresupuestos: 30,
      vip6MaxPresupuestos: 120,
      vip12MaxPresupuestos: 250,
      precio3Meses: null,
      precio6Meses: null,
      precio12Meses: null,
      moneda: null,
      tasaCambio: null,
      tasaActual: null,
      precioVerif3mUsd: null,
      precioVerif6mUsd: null,
      precioVerif12mUsd: null
    };

    this.limitsDraft = { ...base };
    this.initTasa();
    this.initPreciosUsd();
    this.showLimitsPanel = true;
  }

  closeLimitsPanel(): void {
    this.showLimitsPanel = false;
    this.limitsDraft = null;
    this.limitsSaving = false;
  }

  readonly basePlansUsd: Record<number, number> = { 3: 10, 6: 18, 12: 30 };

  /* USD de trabajo por plan (editable en la UI, NO se persiste como campo directo) */
  preciosUsd: Record<number, number> = { 3: 10, 6: 18, 12: 30 };

  /** Inicializa preciosUsd al abrir el panel: deriva USD de precio_local / tasa, o usa base. */
  private initPreciosUsd(): void {
    const d = this.limitsDraft;
    if (!d) return;
    const tasa = d.tasaCambio ?? d.tasaActual ?? 0;
    for (const m of [3, 6, 12] as const) {
      const local = m === 3 ? d.precio3Meses : m === 6 ? d.precio6Meses : d.precio12Meses;
      this.preciosUsd[m] = (local && local > 0 && tasa > 0)
        ? parseFloat((local / tasa).toFixed(4))
        : this.basePlansUsd[m];
    }
  }

  tasaRefreshing = false;
  tasaStatus: 'api' | 'fallback' | 'error' | null = null;

  verifTasaRefreshing = false;
  verifTasaStatus: 'api' | 'fallback' | 'error' | null = null;

  /** Pre-carga la tasa con tasaActual si tasaCambio no está guardada. */
  private initTasa(): void {
    if (this.limitsDraft && (!this.limitsDraft.tasaCambio || this.limitsDraft.tasaCambio <= 0)) {
      this.limitsDraft.tasaCambio = this.limitsDraft.tasaActual ?? null;
    }
    this.tasaStatus = null;
  }

  /** Consulta la API live, invalida caché en el backend y actualiza el campo de tasa. */
  refreshTasa(): void {
    if (!this.limitsDraft?.moneda || this.tasaRefreshing) return;
    this.tasaRefreshing = true;
    this.tasaStatus = null;
    this.adminService.getFxRate(this.limitsDraft.moneda).subscribe({
      next: (res) => {
        this.tasaRefreshing = false;
        if (res?.rate) {
          this.limitsDraft!.tasaCambio = res.rate;
          this.tasaStatus = res.fromApi ? 'api' : 'fallback';
          this.initPreciosUsd();
          this.onTasaCambioChange();
        } else {
          this.tasaStatus = 'error';
        }
      },
      error: () => {
        this.tasaRefreshing = false;
        this.tasaStatus = 'error';
      }
    });
  }

  /** Limpia la tasa guardada → al guardar, el backend vuelve a usar la API automáticamente. */
  clearTasa(): void {
    if (!this.limitsDraft) return;
    this.limitsDraft.tasaCambio = null;
    this.tasaStatus = null;
    this.initPreciosUsd();
  }

  refreshVerifTasa(): void {
    if (!this.membershipLimits?.moneda || this.verifTasaRefreshing) return;
    this.verifTasaRefreshing = true;
    this.verifTasaStatus = null;
    this.adminService.getFxRate(this.membershipLimits.moneda).subscribe({
      next: (res) => {
        this.verifTasaRefreshing = false;
        if (res?.rate) {
          this.verifPreciosDraft.tasaCambio = res.rate;
          this.verifTasaStatus = res.fromApi ? 'api' : 'fallback';
          this.onVerifTasaChange();
        } else {
          this.verifTasaStatus = 'error';
        }
      },
      error: () => {
        this.verifTasaRefreshing = false;
        this.verifTasaStatus = 'error';
      }
    });
  }

  clearVerifTasa(): void {
    this.verifPreciosDraft.tasaCambio = 0;
    this.verifTasaStatus = null;
    this.onVerifTasaChange();
  }

  /** Admin cambió la TASA → recalcula precios locales desde USD de trabajo × tasa nueva. */
  onTasaCambioChange(): void {
    const d = this.limitsDraft;
    if (!d || !d.tasaCambio || d.tasaCambio <= 0) return;
    const t = d.tasaCambio;
    d.precio3Meses  = Math.round(this.preciosUsd[3]  * t);
    d.precio6Meses  = Math.round(this.preciosUsd[6]  * t);
    d.precio12Meses = Math.round(this.preciosUsd[12] * t);
  }

  /** Admin cambió el precio LOCAL → actualiza el USD de trabajo correspondiente. */
  onLocalPriceChange(meses: 3 | 6 | 12): void {
    const d = this.limitsDraft;
    if (!d || !d.tasaCambio || d.tasaCambio <= 0) return;
    const local = meses === 3 ? d.precio3Meses : meses === 6 ? d.precio6Meses : d.precio12Meses;
    this.preciosUsd[meses] = (local && local > 0)
      ? parseFloat((local / d.tasaCambio).toFixed(4))
      : this.basePlansUsd[meses];
  }

  /** Admin cambió el precio USD → recalcula precio local × tasa. */
  onUsdPriceChange(meses: 3 | 6 | 12): void {
    const d = this.limitsDraft;
    if (!d || !d.tasaCambio || d.tasaCambio <= 0) return;
    const local = Math.round(this.preciosUsd[meses] * d.tasaCambio);
    if (meses === 3)  d.precio3Meses  = local;
    if (meses === 6)  d.precio6Meses  = local;
    if (meses === 12) d.precio12Meses = local;
  }

  abrirVerifPreciosModal(): void {
    const limits = this.membershipLimits;
    const tasa = limits?.tasaCambio ?? limits?.tasaActual ?? 0;
    const p3 = limits?.precioVerif3mUsd ?? 8;
    const p6 = limits?.precioVerif6mUsd ?? 14;
    const p12 = limits?.precioVerif12mUsd ?? 21;
    this.verifPreciosDraft = {
      p3usd: p3, p6usd: p6, p12usd: p12,
      p3local: tasa > 0 ? Math.round(p3 * tasa) : 0,
      p6local: tasa > 0 ? Math.round(p6 * tasa) : 0,
      p12local: tasa > 0 ? Math.round(p12 * tasa) : 0,
      tasaCambio: tasa
    };
    this.showVerifPreciosModal = true;
  }

  cerrarVerifPreciosModal(): void {
    this.showVerifPreciosModal = false;
  }

  onVerifTasaChange(): void {
    const t = this.verifPreciosDraft.tasaCambio;
    if (!t || t <= 0) return;
    this.verifPreciosDraft.p3local  = Math.round(this.verifPreciosDraft.p3usd  * t);
    this.verifPreciosDraft.p6local  = Math.round(this.verifPreciosDraft.p6usd  * t);
    this.verifPreciosDraft.p12local = Math.round(this.verifPreciosDraft.p12usd * t);
  }

  onVerifUsdChange(m: 3 | 6 | 12): void {
    const t = this.verifPreciosDraft.tasaCambio;
    if (!t || t <= 0) return;
    if (m === 3)  this.verifPreciosDraft.p3local  = Math.round(this.verifPreciosDraft.p3usd  * t);
    if (m === 6)  this.verifPreciosDraft.p6local  = Math.round(this.verifPreciosDraft.p6usd  * t);
    if (m === 12) this.verifPreciosDraft.p12local = Math.round(this.verifPreciosDraft.p12usd * t);
  }

  onVerifLocalChange(m: 3 | 6 | 12): void {
    const t = this.verifPreciosDraft.tasaCambio;
    if (!t || t <= 0) return;
    if (m === 3)  this.verifPreciosDraft.p3usd  = parseFloat((this.verifPreciosDraft.p3local  / t).toFixed(4));
    if (m === 6)  this.verifPreciosDraft.p6usd  = parseFloat((this.verifPreciosDraft.p6local  / t).toFixed(4));
    if (m === 12) this.verifPreciosDraft.p12usd = parseFloat((this.verifPreciosDraft.p12local / t).toFixed(4));
  }

  cargarVerificacionesPendientes(): void {
    this.verificacionesLoading = true;
    this.verifService.getAll().subscribe({
      next: data => { this.verificacionesPendientes = data; this.verificacionesLoading = false; },
      error: () => { this.verificacionesLoading = false; }
    });
  }

  activarVerificacion(id: number): void {
    this.uiDialog.confirm({ title: '¿Activar verificación?', text: 'Se marcará como ACTIVA y comenzará la vigencia.', confirmText: 'Activar', cancelText: 'Cancelar' }).then(ok => {
      if (!ok) return;
      this.verifService.activar(id).subscribe({
        next: () => { this.cargarVerificacionesPendientes(); this.uiDialog.success({ title: 'Verificación activada', text: '' }); },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo activar.' })
      });
    });
  }

  cancelarVerificacionAdmin(id: number): void {
    this.uiDialog.confirm({
      title: 'Cancelar verificación',
      text: '¿Confirmás que querés cancelar esta verificación?',
      confirmText: 'Cancelar verificación',
      cancelText: 'No, volver',
      tone: 'danger'
    }).then(ok => {
      if (!ok) return;
      this.verifService.cancelar(id).subscribe({
        next: () => { this.cargarVerificacionesPendientes(); this.uiDialog.success({ title: 'Verificación cancelada', text: '' }); },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo cancelar.' })
      });
    });
  }

  eliminarVerificacionAdmin(id: number): void {
    this.uiDialog.confirm({ title: '¿Eliminar verificación?', text: 'Se elimina el registro de verificación. La empresa no se elimina.', confirmText: 'Eliminar', cancelText: 'No' }).then(ok => {
      if (!ok) return;
      this.verifService.eliminar(id).subscribe({
        next: () => { this.cargarVerificacionesPendientes(); this.uiDialog.success({ title: 'Eliminada', text: '' }); },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo eliminar.' })
      });
    });
  }

  guardarPreciosVerif(): void {
    const id = this.admin?.id;
    if (!id) return;
    this.preciosVerifSaving = true;
    const base = this.membershipLimits ?? ({} as any);
    const payload = { ...base, precioVerif3mUsd: this.verifPreciosDraft.p3usd, precioVerif6mUsd: this.verifPreciosDraft.p6usd, precioVerif12mUsd: this.verifPreciosDraft.p12usd };
    this.adminService.updateLimits(id, payload).subscribe({
      next: () => {
        this.preciosVerifSaving = false;
        if (this.membershipLimits) {
          this.membershipLimits.precioVerif3mUsd  = this.verifPreciosDraft.p3usd;
          this.membershipLimits.precioVerif6mUsd  = this.verifPreciosDraft.p6usd;
          this.membershipLimits.precioVerif12mUsd = this.verifPreciosDraft.p12usd;
        }
        this.cerrarVerifPreciosModal();
        this.uiDialog.success({ title: 'Precios guardados', text: '' });
      },
      error: () => { this.preciosVerifSaving = false; this.uiDialog.error({ title: 'Error', text: 'No se pudieron guardar.' }); }
    });
  }

  async saveLimits(): Promise<void> {
    if (!this.limitsDraft?.id) {
      this.uiDialog.error({ title: 'Error', text: 'No se pudo identificar la configuración a actualizar.' });
      return;
    }

    const values = [
      this.limitsDraft.demoMaxEmpresas,
      this.limitsDraft.vip3MaxEmpresas,
      this.limitsDraft.vip6MaxEmpresas,
      this.limitsDraft.vip12MaxEmpresas,
      this.limitsDraft.demoMaxClientes,
      this.limitsDraft.vip3MaxClientes,
      this.limitsDraft.vip6MaxClientes,
      this.limitsDraft.vip12MaxClientes,
      this.limitsDraft.demoMaxPresupuestos,
      this.limitsDraft.vip3MaxPresupuestos,
      this.limitsDraft.vip6MaxPresupuestos,
      this.limitsDraft.vip12MaxPresupuestos
    ];

    if (values.some(value => Number(value) < 0 || Number.isNaN(Number(value)))) {
      this.uiDialog.warning({ title: 'Valores inválidos', text: 'Todos los límites deben ser números válidos mayores o iguales a 0.' });
      return;
    }

    const confirmed = await this.uiDialog.confirm({
      title: 'Guardar límites',
      text: '¿Confirmas guardar los cambios en los límites de membresía?',
      confirmText: 'Guardar',
      cancelText: 'Cancelar'
    });
    if (!confirmed) return;

    this.limitsSaving = true;
    this.adminService.updateLimits(this.limitsDraft.id, this.limitsDraft).subscribe({
      next: updated => {
        this.limitsSaving = false;
        if (!updated) {
          this.uiDialog.error({ title: 'Error', text: 'No se pudieron actualizar los límites.' });
          return;
        }
        this.membershipLimits = updated;
        localStorage.removeItem('membershipCatalogCache');
        this.uiDialog.success({ title: 'Límites actualizados', text: 'Los límites de membresía fueron guardados correctamente.' });
        this.closeLimitsPanel();
      },
      error: () => {
        this.limitsSaving = false;
        this.uiDialog.error({ title: 'Error', text: 'No se pudieron guardar los límites.' });
      }
    });
  }

  async saveAdminChanges(): Promise<void> {
    if (!this.editAdminUsername.trim()) {
      this.editAdminError = 'El usuario no puede estar vacío.';
      return;
    }

    const confirmed = await this.uiDialog.confirm({
      title: 'Guardar perfil',
      text: '¿Confirmas guardar los cambios del perfil de administrador?',
      confirmText: 'Guardar',
      cancelText: 'Cancelar'
    });
    if (!confirmed) return;

    this.adminService.updateAdmin(this.admin.id, {
      nombre: this.editAdminNombre,
      username: this.editAdminUsername,
      password: this.editAdminPasswordNew.trim() || undefined,
      currentPassword: this.editAdminPassword
    }).subscribe(updated => {
      if (!updated) {
        this.editAdminError = 'No se pudo guardar. Verificá que la contraseña actual sea correcta.';
        return;
      }
      this.editAdminPassword = '';
      this.editAdminPasswordNew = '';
      this.admin = this.adminService.getCurrentAdmin()!;
      this.uiDialog.success({ title: 'Perfil actualizado', text: 'Los cambios del perfil fueron guardados correctamente.' });
      this.showEditAdminPanel = false;
    });
  }

  loadTareas(): void {
    this.tareaService.getTareasByPais(this.admin.pais).subscribe({
      next: list => {
        const factor = this.ajustePrecioService.getAdminFactorLocal(this.admin.pais);
        this.factorAdmin = factor;
        this.tareas = factor !== 1
          ? list.map(t => ({ ...t, costo: t.costo * factor }))
          : list;
        this.ajustePrecioService.syncAdminFactor(this.admin.pais);
        this.filtrarTareas();
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudieron cargar las tareas.' })
    });
  }

  get factorAdminDisplay(): string {
    if (this.factorAdmin === 1) return 'Sin ajuste';
    const pct = (this.factorAdmin - 1) * 100;
    return pct > 0 ? `+${pct.toFixed(4)}%` : `${pct.toFixed(4)}%`;
  }

  async ajustarPreciosAdmin(): Promise<void> {
    const porcentaje = parseFloat(String(this.porcentajeSubirAdmin));
    if (isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 500) {
      this.uiDialog.warning({ title: 'Valor inválido', text: 'Ingresá un porcentaje entre 0.01 y 500.' });
      return;
    }
    if (!this.tareas.length) {
      this.uiDialog.warning({ title: 'Sin tareas', text: 'No hay tareas en el catálogo para ajustar.' });
      return;
    }
    const confirmed = await this.uiDialog.confirm({
      title: `Subir precios ${porcentaje}%`,
      text: `Los precios del catálogo de ${this.admin.pais} se incrementarán un ${porcentaje}% para todos los usuarios. ¿Confirmas?`,
      confirmText: 'Sí, subir',
      cancelText: 'Cancelar',
      tone: 'primary',
      icon: 'question'
    });
    if (!confirmed) return;
    const delta = 1 + porcentaje / 100;
    this.tareas = this.tareas.map(t => ({ ...t, costo: t.costo * delta }));
    this.factorAdmin = Math.round(this.factorAdmin * delta * 1_000_000) / 1_000_000;
    this.filtrarTareas();
    this.ajustePrecioService.aplicarAjusteAdmin(this.admin.pais, 'subir', porcentaje);
    this.porcentajeSubirAdmin = null;
    this.uiDialog.success({ title: 'Lista actualizada', text: `Precios del catálogo incrementados en ${porcentaje}% para todos los usuarios de ${this.admin.pais}.` });
  }

  async disminuirPreciosAdmin(): Promise<void> {
    const porcentaje = parseFloat(String(this.porcentajeBajarAdmin));
    if (isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 100) {
      this.uiDialog.warning({ title: 'Valor inválido', text: 'Ingresá un porcentaje entre 0.01 y 100.' });
      return;
    }
    if (!this.tareas.length) {
      this.uiDialog.warning({ title: 'Sin tareas', text: 'No hay tareas en el catálogo para ajustar.' });
      return;
    }
    const confirmed = await this.uiDialog.confirm({
      title: `Bajar precios ${porcentaje}%`,
      text: `Los precios del catálogo de ${this.admin.pais} se reducirán un ${porcentaje}% para todos los usuarios. ¿Confirmas?`,
      confirmText: 'Sí, bajar',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    const delta = 1 - porcentaje / 100;
    this.tareas = this.tareas.map(t => ({ ...t, costo: t.costo * delta }));
    this.factorAdmin = Math.round(this.factorAdmin * delta * 1_000_000) / 1_000_000;
    this.filtrarTareas();
    this.ajustePrecioService.aplicarAjusteAdmin(this.admin.pais, 'bajar', porcentaje);
    this.porcentajeBajarAdmin = null;
    this.uiDialog.success({ title: 'Lista actualizada', text: `Precios del catálogo reducidos en ${porcentaje}% para todos los usuarios de ${this.admin.pais}.` });
  }

  async reestablecerPreciosAdmin(): Promise<void> {
    const confirmed = await this.uiDialog.confirm({
      title: 'Restablecer precios',
      text: `Se eliminarán todos los ajustes activos y los precios del catálogo de ${this.admin.pais} volverán a sus valores originales para todos los usuarios. ¿Confirmas?`,
      confirmText: 'Sí, restablecer',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    this.ajustePrecioService.aplicarAjusteAdmin(this.admin.pais, 'reestablecer');
    this.factorAdmin = 1;
    this.showAjustePreciosPanel = false;
    this.loadTareas();
    this.uiDialog.success({ title: 'Precios restablecidos', text: `Se restauraron los precios originales del catálogo para todos los usuarios de ${this.admin.pais}.` });
  }

  filtrarTareas(): void {
    const q = this.tareaFilter.toLowerCase();
    this.filteredTareas = q
      ? this.tareas.filter(t =>
          t.tarea.toLowerCase().includes(q) ||
          (t.rubro || '').toLowerCase().includes(q) ||
          (t.categoria || '').toLowerCase().includes(q) ||
          (t.descripcion || '').toLowerCase().includes(q) ||
          String(t.costo).includes(q)
        )
      : [...this.tareas];
    this.tareaPage = 1;
    this.tareaTotalPages = Math.max(1, Math.ceil(this.filteredTareas.length / this.tareaItemsPerPage));
  }

  getPaginatedTareas(): Tarea[] {
    const start = (this.tareaPage - 1) * this.tareaItemsPerPage;
    return this.filteredTareas.slice(start, start + this.tareaItemsPerPage);
  }

  changeTareaPage(page: number): void {
    if (page < 1 || page > this.tareaTotalPages) return;
    this.tareaPage = page;
  }

  get tareaPageNumbers(): number[] {
    const total = this.tareaTotalPages;
    const cur = this.tareaPage;
    const range: number[] = [];
    const delta = 2;
    for (let i = Math.max(1, cur - delta); i <= Math.min(total, cur + delta); i++) {
      range.push(i);
    }
    return range;
  }

  abrirNuevaTarea(): void {
    this.tareaEditingId = null;
    this.tareaSubmitted = false;
    this.tareaForm = { tarea: '', descripcion: '', costo: 0, rubro: '', categoria: '', area: 1, descuento: 0 };
    this.showTareaForm = true;
  }

  tareaEditar(t: Tarea): void {
    this.tareaEditingId = t.id ?? null;
    this.tareaSubmitted = false;
    this.tareaForm = {
      tarea: t.tarea,
      descripcion: t.descripcion,
      costo: t.costo,
      rubro: t.rubro,
      categoria: t.categoria,
      area: t.area,
      descuento: t.descuento
    };
    this.showTareaForm = true;
    setTimeout(() => document.getElementById('tarea-form-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  async tareaGuardar(): Promise<void> {
    this.tareaSubmitted = true;
    if (!this.tareaForm.tarea.trim()) {
      this.uiDialog.warning({ title: 'Campo requerido', text: 'El nombre de la tarea es obligatorio.' });
      return;
    }
    if (!this.tareaForm.costo || this.tareaForm.costo <= 0) {
      this.uiDialog.warning({ title: 'Campo requerido', text: 'El costo debe ser mayor a 0.' });
      return;
    }

    const isEditing = this.tareaEditingId != null;
    const confirmed = await this.uiDialog.confirm({
      title: isEditing ? 'Actualizar tarea' : 'Crear tarea',
      text: isEditing
        ? `¿Confirmas actualizar "${this.tareaForm.tarea.trim()}"?`
        : `¿Confirmas agregar "${this.tareaForm.tarea.trim()}" al catálogo?`,
      confirmText: isEditing ? 'Actualizar' : 'Crear',
      cancelText: 'Cancelar'
    });
    if (!confirmed) return;

    const payload: Tarea = {
      ...this.tareaForm,
      tarea: this.tareaForm.tarea.trim(),
      pais: this.admin.pais
    };

    if (this.tareaEditingId != null) {
      this.tareaService.actualizarTarea(this.tareaEditingId, payload).subscribe({
        next: updated => {
          this.uiDialog.success({ title: 'Tarea actualizada', text: `"${updated.tarea}" fue actualizada correctamente.` });
          this.tareaReset();
          this.tareaService.invalidatePaisCache(this.admin.pais);
          this.loadTareas();
        },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo actualizar la tarea.' })
      });
    } else {
      this.tareaService.agregarTarea(payload).subscribe({
        next: created => {
          this.uiDialog.success({ title: 'Tarea creada', text: `"${created.tarea}" fue agregada al catálogo.` });
          this.tareaReset();
          this.tareaService.invalidatePaisCache(this.admin.pais);
          this.loadTareas();
        },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo crear la tarea.' })
      });
    }
  }

  tareaEliminar(t: Tarea): void {
    if (t.id == null) return;
    this.uiDialog.confirmDelete(t.tarea).then(confirmed => {
      if (!confirmed) return;
      this.tareaService.eliminarTarea(t.id!).subscribe({
        next: () => {
          this.uiDialog.success({ title: 'Tarea eliminada', text: `"${t.tarea}" fue eliminada del catálogo.` });
          this.tareaService.invalidatePaisCache(this.admin.pais);
          this.loadTareas();
        },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo eliminar la tarea.' })
      });
    });
  }

  tareaReset(): void {
    this.tareaEditingId = null;
    this.tareaSubmitted = false;
    this.showTareaForm = false;
    this.tareaForm = { tarea: '', descripcion: '', costo: 0, rubro: '', categoria: '', area: 1, descuento: 0 };
  }

  get factorMaterialDisplay(): string {
    if (this.factorMaterial === 1) return 'Sin ajuste';
    const pct = (this.factorMaterial - 1) * 100;
    return pct > 0 ? `+${pct.toFixed(4)}%` : `${pct.toFixed(4)}%`;
  }

  async ajustarPreciosMaterial(): Promise<void> {
    const porcentaje = parseFloat(String(this.porcentajeSubirMaterial));
    if (isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 500) {
      this.uiDialog.warning({ title: 'Valor inválido', text: 'Ingresá un porcentaje entre 0.01 y 500.' });
      return;
    }
    if (!this.adminPrecios.length) {
      this.uiDialog.warning({ title: 'Sin materiales', text: 'No hay materiales en el catálogo para ajustar.' });
      return;
    }
    const confirmed = await this.uiDialog.confirm({
      title: `Subir precios de materiales ${porcentaje}%`,
      text: `Los precios de materiales de ${this.admin.pais} se incrementarán un ${porcentaje}% para todos los usuarios. ¿Confirmas?`,
      confirmText: 'Sí, subir',
      cancelText: 'Cancelar',
      tone: 'primary',
      icon: 'question'
    });
    if (!confirmed) return;
    const delta = 1 + porcentaje / 100;
    this.factorMaterial = Math.round(this.factorMaterial * delta * 1_000_000) / 1_000_000;
    this.ajustePrecioService.aplicarAjusteMaterialAdmin(this.admin.pais, 'subir', porcentaje);
    this.porcentajeSubirMaterial = null;
    this.loadAdminPrecios();
    this.uiDialog.success({ title: 'Lista actualizada', text: `Precios de materiales incrementados en ${porcentaje}% para todos los usuarios de ${this.admin.pais}.` });
  }

  async disminuirPreciosMaterial(): Promise<void> {
    const porcentaje = parseFloat(String(this.porcentajeBajarMaterial));
    if (isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 100) {
      this.uiDialog.warning({ title: 'Valor inválido', text: 'Ingresá un porcentaje entre 0.01 y 100.' });
      return;
    }
    if (!this.adminPrecios.length) {
      this.uiDialog.warning({ title: 'Sin materiales', text: 'No hay materiales en el catálogo para ajustar.' });
      return;
    }
    const confirmed = await this.uiDialog.confirm({
      title: `Bajar precios de materiales ${porcentaje}%`,
      text: `Los precios de materiales de ${this.admin.pais} se reducirán un ${porcentaje}% para todos los usuarios. ¿Confirmas?`,
      confirmText: 'Sí, bajar',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    const delta = 1 - porcentaje / 100;
    this.factorMaterial = Math.round(this.factorMaterial * delta * 1_000_000) / 1_000_000;
    this.ajustePrecioService.aplicarAjusteMaterialAdmin(this.admin.pais, 'bajar', porcentaje);
    this.porcentajeBajarMaterial = null;
    this.loadAdminPrecios();
    this.uiDialog.success({ title: 'Lista actualizada', text: `Precios de materiales reducidos en ${porcentaje}% para todos los usuarios de ${this.admin.pais}.` });
  }

  async reestablecerPreciosMaterial(): Promise<void> {
    const confirmed = await this.uiDialog.confirm({
      title: 'Restablecer precios de materiales',
      text: `Se eliminarán todos los ajustes activos y los precios de materiales de ${this.admin.pais} volverán a sus valores originales para todos los usuarios. ¿Confirmas?`,
      confirmText: 'Sí, restablecer',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    this.ajustePrecioService.aplicarAjusteMaterialAdmin(this.admin.pais, 'reestablecer');
    this.factorMaterial = 1;
    this.showAjusteMaterialesPanel = false;
    this.loadAdminPrecios();
    this.uiDialog.success({ title: 'Precios restablecidos', text: `Se restauraron los precios originales de materiales para todos los usuarios de ${this.admin.pais}.` });
  }

  // ── PRECIOS DE MATERIALES ADMIN ──────────────────────────────────────
  adminPrecios: PrecioMaterial[] = [];
  adminPreciosTotal = 0;
  adminPreciosTotalPages = 1;
  adminPreciosPagina = 0;
  adminPreciosTamanoPagina = 50;
  adminPreciosBuscar = '';
  adminPreciosLoading = false;
  adminPreciosCategorias: string[] = [];
  adminPreciosCategoriasSeleccionadas: string[] = [];
  adminPreciosCategoriasTemp: string[] = [];
  adminPreciosFiltroOpen = false;
  showPrecioForm = false;
  precioEditingId: number | null = null;
  precioSubmitted = false;
  precioForm = {
    nombre: '', categoriaNombre: '', categoriaId: '',
    unidad: '', nombreUnidad: '', precio: 0, moneda: 'ARS', pais: ''
  };

  get adminPreciosPaginasArray(): (number | null)[] {
    const total = this.adminPreciosTotalPages;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i);
    const p = this.adminPreciosPagina;
    const pages: (number | null)[] = [0];
    if (p > 2) pages.push(null);
    for (let i = Math.max(1, p - 1); i <= Math.min(total - 2, p + 1); i++) pages.push(i);
    if (p < total - 3) pages.push(null);
    pages.push(total - 1);
    return pages;
  }

  get adminPreciosFiltroLabel(): string {
    const n = this.adminPreciosCategoriasSeleccionadas.length;
    if (n === 0) return 'Categoría';
    if (n === 1) return this.adminPreciosCategoriasSeleccionadas[0];
    return `${n} categorías`;
  }

  abrirFiltroPrecios(event: Event): void {
    event.stopPropagation();
    this.adminPreciosCategoriasTemp = [...this.adminPreciosCategoriasSeleccionadas];
    this.adminPreciosFiltroOpen = !this.adminPreciosFiltroOpen;
  }

  cerrarFiltroPrecios(): void {
    this.adminPreciosFiltroOpen = false;
  }

  isCategoriaTemp(cat: string): boolean {
    return this.adminPreciosCategoriasTemp.includes(cat);
  }

  toggleCategoriaTemp(cat: string): void {
    const idx = this.adminPreciosCategoriasTemp.indexOf(cat);
    if (idx === -1) {
      this.adminPreciosCategoriasTemp = [...this.adminPreciosCategoriasTemp, cat];
    } else {
      this.adminPreciosCategoriasTemp = this.adminPreciosCategoriasTemp.filter(c => c !== cat);
    }
  }

  seleccionarTodasCategorias(): void {
    this.adminPreciosCategoriasTemp = this.adminPreciosCategorias.slice();
  }

  limpiarCategoriasTemp(): void {
    this.adminPreciosCategoriasTemp = [];
  }

  aplicarFiltroPrecios(): void {
    this.adminPreciosCategoriasSeleccionadas = this.adminPreciosCategoriasTemp.slice();
    this.adminPreciosFiltroOpen = false;
    this.adminPreciosPagina = 0;
    this.loadAdminPrecios();
  }

  quitarCategoriaAdmin(cat: string): void {
    this.adminPreciosCategoriasSeleccionadas = this.adminPreciosCategoriasSeleccionadas.filter(c => c !== cat);
    this.adminPreciosPagina = 0;
    this.loadAdminPrecios();
  }

  limpiarFiltrosAdmin(): void {
    this.adminPreciosCategoriasSeleccionadas = [];
    this.adminPreciosCategoriasTemp = [];
    this.adminPreciosBuscar = '';
    this.adminPreciosPagina = 0;
    this.loadAdminPrecios();
  }

  onAdminPreciosBuscar(): void {
    if (this.preciosBuscarTimer) clearTimeout(this.preciosBuscarTimer);
    this.preciosBuscarTimer = setTimeout(() => {
      this.adminPreciosPagina = 0;
      this.loadAdminPrecios();
    }, 400);
  }

  trackByPrecioId(_: number, p: PrecioMaterial): number {
    return p.id;
  }

  loadAdminPrecios(): void {
    this.adminPreciosLoading = true;
    this.adminPrecioMaterialService.getPage(
      this.admin.pais, this.adminPreciosPagina, this.adminPreciosTamanoPagina,
      this.adminPreciosBuscar, this.adminPreciosCategoriasSeleccionadas
    ).subscribe({
      next: page => {
        this.adminPrecios = this.factorMaterial !== 1
          ? page.content.map(p => ({ ...p, precio: p.precio * this.factorMaterial }))
          : page.content;
        this.adminPreciosTotal = page.totalElements;
        this.adminPreciosTotalPages = page.totalPages;
        this.adminPreciosLoading = false;
      },
      error: () => {
        this.adminPreciosLoading = false;
        this.uiDialog.error({ title: 'Error', text: 'No se pudieron cargar los materiales.' });
      }
    });
  }

  loadAdminPreciosCategorias(): void {
    this.adminPrecioMaterialService.getCategorias(this.admin.pais).subscribe({
      next: cats => this.adminPreciosCategorias = cats,
      error: () => {}
    });
  }

  changeAdminPreciosPage(p: number): void {
    if (p < 0 || p >= this.adminPreciosTotalPages) return;
    this.adminPreciosPagina = p;
    this.loadAdminPrecios();
  }

  abrirNuevoPrecio(): void {
    this.precioReset();
    this.precioForm.pais = this.admin.pais;
    this.showPrecioForm = true;
  }

  precioEditar(p: PrecioMaterial): void {
    this.precioEditingId = p.id ?? null;
    this.precioForm = {
      nombre: p.nombre,
      categoriaNombre: p.categoriaNombre,
      categoriaId: p.categoriaId,
      unidad: p.unidad,
      nombreUnidad: p.nombreUnidad,
      precio: p.precio,
      moneda: p.moneda || 'ARS',
      pais: p.pais
    };
    this.showPrecioForm = true;
  }

  precioGuardar(): void {
    this.precioSubmitted = true;
    if (!this.precioForm.nombre.trim() || !this.precioForm.categoriaNombre.trim() ||
        !this.precioForm.unidad.trim() || this.precioForm.precio <= 0) return;

    const payload: Partial<PrecioMaterial> = { ...this.precioForm } as any;

    if (this.precioEditingId != null) {
      this.adminPrecioMaterialService.update(this.precioEditingId, payload).subscribe({
        next: () => {
          this.precioReset();
          this.loadAdminPrecios();
          this.uiDialog.success({ title: 'Material actualizado', text: 'Los cambios fueron guardados.' });
        },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo actualizar el material.' })
      });
    } else {
      this.adminPrecioMaterialService.create(payload).subscribe({
        next: () => {
          this.precioReset();
          this.loadAdminPrecios();
          this.loadAdminPreciosCategorias();
          this.uiDialog.success({ title: 'Material creado', text: 'El material fue agregado al catálogo.' });
        },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo crear el material.' })
      });
    }
  }

  precioEliminar(p: PrecioMaterial): void {
    if (p.id == null) return;
    this.uiDialog.confirmDelete(p.nombre).then(confirmed => {
      if (!confirmed) return;
      this.adminPrecioMaterialService.delete(p.id!).subscribe({
        next: () => {
          this.uiDialog.success({ title: 'Material eliminado', text: `"${p.nombre}" fue eliminado del catálogo.` });
          this.loadAdminPrecios();
        },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo eliminar el material.' })
      });
    });
  }

  precioReset(): void {
    this.precioEditingId = null;
    this.precioSubmitted = false;
    this.showPrecioForm = false;
    this.precioForm = { nombre: '', categoriaNombre: '', categoriaId: '', unidad: '', nombreUnidad: '', precio: 0, moneda: 'ARS', pais: '' };
  }

  loadLegacyCodes(): void {
    this.legacyCodeService.getCodes().subscribe({
      next: page => {
        this.legacyCodes = page.content || [];
        for (const lc of this.legacyCodes) {
          if (lc.claimed && lc.maxDevices != null) {
            this.sessionLimits.set(lc.code, lc.maxDevices);
          }
        }
        this.applyLegacyFilter();
        this.computeLegacyStats();
        this.loadActiveSessions();
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudieron cargar los códigos legacy.' })
    });
  }

  applyLegacyFilter(): void {
    let result = [...this.legacyCodes];

    const f = this.legacyFilterText.toLowerCase();
    if (f) {
      result = result.filter(c =>
        c.code.toLowerCase().includes(f) ||
        (c.claimedByEmail?.toLowerCase().includes(f) ?? false) ||
        (c.fechaVencimiento?.includes(f) ?? false) ||
        (c.fechaAdquisicion?.includes(f) ?? false) ||
        String(c.meses).includes(f) ||
        (c.claimed ? 'reclamado' : 'no reclamado').includes(f) ||
        (this.isLegacyVigente(c) ? 'vigente' : 'vencido').includes(f)
      );
    }

    if (this.legacyFilterEstado === 'sin-reclamar') {
      result = result.filter(c => !c.claimed);
    } else if (this.legacyFilterEstado === 'reclamados') {
      result = result.filter(c => !!c.claimed);
    }

    if (this.legacyFilterVigencia === 'vigentes') {
      result = result.filter(c => this.isLegacyVigente(c));
    } else if (this.legacyFilterVigencia === 'vencidos') {
      result = result.filter(c => !this.isLegacyVigente(c));
    }

    result.sort((a, b) => {
      const dA = a.fechaAdquisicion ? this.parseLegacyDate(a.fechaAdquisicion).getTime() : 0;
      const dB = b.fechaAdquisicion ? this.parseLegacyDate(b.fechaAdquisicion).getTime() : 0;
      return this.legacySortOrder === 'desc' ? dB - dA : dA - dB;
    });

    this.filteredLegacyCodes = result;
    this.legacyPage = 1;
    this.legacyTotalPages = Math.ceil(this.filteredLegacyCodes.length / this.legacyItemsPerPage);
  }

  toggleLegacySort(): void {
    this.legacySortOrder = this.legacySortOrder === 'desc' ? 'asc' : 'desc';
    this.applyLegacyFilter();
  }

  private parseLegacyDate(dateStr: string): Date {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  computeLegacyStats(): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    this.legacyStats.total = this.legacyCodes.length;
    this.legacyStats.reclamados = this.legacyCodes.filter(c => c.claimed).length;
    this.legacyStats.vigentes = this.legacyCodes.filter(c => {
      if (!c.fechaVencimiento) return false;
      return this.parseLegacyDate(c.fechaVencimiento) >= today;
    }).length;
    this.legacyStats.vencidos = this.legacyCodes.filter(c => {
      if (!c.fechaVencimiento) return false;
      return this.parseLegacyDate(c.fechaVencimiento) < today;
    }).length;
  }

  getPaginatedLegacyCodes(): LegacyCodeDTO[] {
    const start = (this.legacyPage - 1) * this.legacyItemsPerPage;
    return this.filteredLegacyCodes.slice(start, start + this.legacyItemsPerPage);
  }

  changeLegacyPage(page: number): void {
    if (page < 1 || page > this.legacyTotalPages) return;
    this.legacyPage = page;
  }

  get legacyPageNumbers(): number[] {
    const total = this.legacyTotalPages;
    const cur = this.legacyPage;
    const range: number[] = [];
    const delta = 2;
    for (let i = Math.max(1, cur - delta); i <= Math.min(total, cur + delta); i++) {
      range.push(i);
    }
    return range;
  }

  isLegacyVigente(lc: LegacyCodeDTO): boolean {
    if (!lc.fechaVencimiento || lc.migrated) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return this.parseLegacyDate(lc.fechaVencimiento) >= today;
  }

  isLegacyMigrado(lc: LegacyCodeDTO): boolean {
    return !!lc.migrated;
  }

  async deleteLegacyCode(lc: LegacyCodeDTO): Promise<void> {
    const extra = lc.claimed
      ? `\n\nEste código fue reclamado por <strong>${lc.claimedByEmail}</strong>. Se eliminarán también todos sus datos de la app.`
      : '';

    const confirmed = await this.uiDialog.confirm({
      title: `Eliminar código ${lc.code}`,
      html: `¿Confirmas eliminar el código legacy <strong>${lc.code}</strong>?${extra}`,
      confirmText: 'Sí, eliminar',
      cancelText: 'Cancelar',
      tone: 'danger',
      icon: 'warning'
    });
    if (!confirmed) return;

    if (lc.claimed) {
      const secondConfirm = await this.uiDialog.confirm({
        title: 'Confirmar eliminación de datos',
        html: `Esta acción eliminará permanentemente la cuenta de <strong>${lc.claimedByEmail}</strong> y todos sus datos. No se puede deshacer.`,
        confirmText: 'Sí, eliminar todo',
        cancelText: 'Cancelar',
        tone: 'danger',
        icon: 'warning'
      });
      if (!secondConfirm) return;
    }

    this.legacyCodeService.deleteCode(lc.code).subscribe({
      next: () => {
        this.uiDialog.success({ title: 'Eliminado', text: `El código ${lc.code} fue eliminado correctamente.` });
        this.loadLegacyCodes();
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo eliminar el código.' })
    });
  }

  async importLegacyCodes(): Promise<void> {
    const confirmed = await this.uiDialog.confirm({
      title: 'Importar códigos legacy',
      text: 'Se importarán todos los códigos del sistema anterior de Argentina. Los duplicados serán ignorados. ¿Confirmas?',
      confirmText: 'Importar',
      cancelText: 'Cancelar'
    });
    if (!confirmed) return;

    this.legacyImporting = true;
    this.legacyImportResult = null;
    this.legacyCodeService.importCodes().subscribe({
      next: result => {
        this.legacyImporting = false;
        this.legacyImportResult = result;
        this.loadLegacyCodes();
        this.uiDialog.success({
          title: 'Importación completada',
          text: `${result.imported} códigos importados, ${result.skipped} ignorados de ${result.total} totales.`
        });
      },
      error: (err) => {
        this.legacyImporting = false;
        const detail = err?.error?.error || err?.error?.message || err?.message || '';
        this.uiDialog.error({ title: 'Error de importación', text: detail || 'No se pudo completar la importación.' });
      }
    });
  }

  onLegacyFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length) return;
    const file = input.files[0];
    input.value = '';
    this.legacyImportingFile = true;
    this.legacyImportResult = null;
    this.legacyCodeService.importCodesFromFile(file).subscribe({
      next: result => {
        this.legacyImportingFile = false;
        this.legacyImportResult = result;
        this.loadLegacyCodes();
        this.uiDialog.success({
          title: 'Importación completada',
          text: `${result.imported} nuevos · ${result.skipped} ignorados · ${result.total} total`
        });
      },
      error: (err) => {
        this.legacyImportingFile = false;
        const detail = err?.error?.error || err?.error?.message || err?.message || '';
        this.uiDialog.error({ title: 'Error al subir archivo', text: detail || 'No se pudo procesar el archivo.' });
      }
    });
  }

  async deleteExpiredLegacyCodes(): Promise<void> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const toDelete = this.legacyCodes.filter(c =>
      !c.claimed && !!c.fechaVencimiento && this.parseLegacyDate(c.fechaVencimiento) < today
    );
    const claimedExpired = this.legacyCodes.filter(c =>
      c.claimed && !!c.fechaVencimiento && this.parseLegacyDate(c.fechaVencimiento) < today
    );

    let text = `Se eliminarán <strong>${toDelete.length}</strong> código${toDelete.length !== 1 ? 's' : ''} vencido${toDelete.length !== 1 ? 's' : ''} no reclamado${toDelete.length !== 1 ? 's' : ''}.`;
    if (claimedExpired.length > 0) {
      text += ` <br><small style="color:#b45309">Nota: ${claimedExpired.length} código${claimedExpired.length !== 1 ? 's' : ''} vencido${claimedExpired.length !== 1 ? 's' : ''} reclamado${claimedExpired.length !== 1 ? 's' : ''} no se eliminarán (usá el botón ↺ para resetear individualmente).</small>`;
    }

    const confirmed = await this.uiDialog.confirm({
      title: 'Eliminar vencidos',
      html: text,
      confirmText: `Eliminar ${toDelete.length}`,
      cancelText: 'Cancelar'
    });
    if (!confirmed) return;

    this.legacyCodeService.deleteExpired().subscribe({
      next: (res) => {
        this.uiDialog.success({ title: 'Listo', text: `${res.deleted} códigos vencidos eliminados.` });
        this.loadLegacyCodes();
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudieron eliminar los códigos vencidos.' })
    });
  }

  async deleteAllLegacyCodes(): Promise<void> {
    const confirmed1 = await this.uiDialog.confirm({
      title: 'Eliminar TODOS los códigos legacy',
      html: '¿Estás seguro? Se eliminarán <strong>todos</strong> los códigos legacy, incluyendo los reclamados y sus datos de usuario.',
      confirmText: 'Continuar',
      cancelText: 'Cancelar',
      tone: 'danger',
      icon: 'warning'
    });
    if (!confirmed1) return;
    const confirmed2 = await this.uiDialog.confirm({
      title: 'Confirmar eliminación total',
      html: 'Esta acción <strong>no se puede deshacer</strong>. ¿Confirmas eliminar absolutamente todo?',
      confirmText: 'Sí, eliminar todo',
      cancelText: 'Cancelar',
      tone: 'danger',
      icon: 'warning'
    });
    if (!confirmed2) return;
    this.legacyCodeService.deleteAllCodes().subscribe({
      next: (res) => {
        this.uiDialog.success({ title: 'Listo', text: `${res.deleted} códigos legacy eliminados.` });
        this.loadLegacyCodes();
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudieron eliminar los códigos.' })
    });
  }

  openExpiryEdit(item: AccessCode): void {
    this.editingExpiryCode = item.code;
    this.expiryEditRegistro  = item.fechaRegistro  ?? '';
    this.expiryEditVencimiento = item.fechaVencimiento ?? '';
  }

  closeExpiryEdit(): void {
    this.editingExpiryCode = null;
  }

  onExpiryRegistroChange(): void {
    if (!this.expiryEditRegistro || !this.editingExpiryCode) return;
    if (this.expiryEditRegistro > this.today) {
      this.expiryEditRegistro = this.today;
    }
    const len = this.editingExpiryCode.length;
    const months = len === 5 ? 3 : len === 6 ? 6 : 12;
    const d = new Date(this.expiryEditRegistro + 'T00:00:00');
    d.setMonth(d.getMonth() + months);
    this.expiryEditVencimiento = d.toISOString().split('T')[0];
  }

  async applyExpiry(): Promise<void> {
    const code = this.editingExpiryCode;
    if (!code || !this.expiryEditRegistro) {
      this.uiDialog.warning({ title: 'Campo requerido', text: 'La fecha de registro es obligatoria.' });
      return;
    }
    const confirmed = await this.uiDialog.confirm({
      title: 'Modificar fechas',
      html: `¿Confirmás cambiar las fechas del código <strong>${code}</strong>?<br><small>Registro: ${this.formatDate(this.expiryEditRegistro)} · Vence: ${this.formatDate(this.expiryEditVencimiento)}</small>`,
      confirmText: 'Sí, aplicar',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;

    this.authService.setExpiry(code, this.expiryEditVencimiento, this.expiryEditRegistro || undefined).subscribe({
      next: (res: any) => {
        this.editingExpiryCode = null;
        this.loadCodes();
        this.uiDialog.success({ title: 'Fechas actualizadas', text: `Código ${res.code} — vence el ${this.formatDate(res.fechaVencimiento)}.` });
      },
      error: (err: any) => {
        this.uiDialog.error({ title: 'Error', text: err?.message || 'No se pudo actualizar.' });
      }
    });
  }

  openMaxDevicesEdit(item: AccessCode): void {
    this.editingMaxDevicesCode = item.code;
    this.maxDevicesDraft = item.maxDevices ?? 2;
  }

  closeMaxDevicesEdit(): void {
    this.editingMaxDevicesCode = null;
  }

  openEmailEdit(item: AccessCode): void {
    this.editingEmailCode = item.code;
    this.emailDraft = item.email ?? '';
  }

  closeEmailEdit(): void {
    this.editingEmailCode = null;
    this.emailDraft = '';
  }

  applyEmailEdit(): void {
    const code = this.editingEmailCode;
    if (!code || !this.emailDraft.trim()) {
      this.uiDialog.warning({ title: 'Campo requerido', text: 'El email no puede estar vacío.' });
      return;
    }
    this.authService.updateCodeEmail(code, this.emailDraft.trim()).subscribe({
      next: (res: any) => {
        this.editingEmailCode = null;
        const item = this.codes.find(c => c.code === code);
        if (item) item.email = res.email;
        this.uiDialog.success({ title: 'Email actualizado', text: `Código ${code} → ${res.email}` });
      },
      error: (err: any) => {
        const msg = err?.error?.error ?? err?.message ?? 'Error al actualizar el email.';
        this.uiDialog.error({ title: 'No se pudo actualizar', text: msg });
      }
    });
  }

  applyMaxDevices(): void {
    const code = this.editingMaxDevicesCode;
    if (!code) return;
    this.authService.updateMaxDevices(code, this.maxDevicesDraft).subscribe({
      next: (res) => {
        this.editingMaxDevicesCode = null;
        const item = this.codes.find(c => c.code === code);
        if (item) item.maxDevices = res.maxDevices;
        const legacyItem = this.legacyCodes.find(c => c.code === code);
        if (legacyItem) legacyItem.maxDevices = res.maxDevices;
        this.sessionLimits.set(code, res.maxDevices);
        this.uiDialog.success({ title: 'Límite actualizado', text: `Código ${res.code} — máximo ${res.maxDevices} dispositivo${res.maxDevices === 1 ? '' : 's'}.` });
      },
      error: (err: any) => {
        this.uiDialog.error({ title: 'Error', text: err?.message || 'No se pudo actualizar.' });
      }
    });
  }

  async terminateAllSessionsLegacy(lc: LegacyCodeDTO): Promise<void> {
    const active = this.activeSessions.get(lc.code) ?? 0;
    const confirmed = await this.uiDialog.confirm({
      title: 'Cerrar sesiones',
      html: `Se cerrarán las <strong>${active}</strong> sesión${active === 1 ? '' : 'es'} activa${active === 1 ? '' : 's'} del código <strong>${lc.code}</strong>. Los dispositivos conectados serán desconectados en el próximo ciclo.`,
      confirmText: 'Sí, cerrar sesiones',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    this.authService.terminateAllSessions(lc.code).subscribe({
      next: () => {
        this.activeSessions.set(lc.code, 0);
        this.uiDialog.success({ title: 'Sesiones cerradas', text: `Todos los dispositivos del código ${lc.code} fueron desconectados.` });
      },
      error: (err: any) => {
        this.uiDialog.error({ title: 'Error', text: err?.message || 'No se pudo cerrar las sesiones.' });
      }
    });
  }

  openMaxDevicesEditLegacy(lc: LegacyCodeDTO): void {
    this.editingMaxDevicesCode = lc.code;
    this.maxDevicesDraft = lc.maxDevices ?? 2;
  }

  toggleDisableLegacyCode(lc: LegacyCodeDTO): void {
    const action = lc.disabled ? 'reactivar' : 'desactivar';
    const icon = lc.disabled ? 'question' : 'warning';
    this.uiDialog.confirm({
      title: `¿${action.charAt(0).toUpperCase() + action.slice(1)} el código ${lc.code}?`,
      text: lc.disabled
        ? `El usuario ${lc.claimedByEmail} podrá volver a iniciar sesión.`
        : `El usuario ${lc.claimedByEmail} no podrá iniciar sesión hasta que lo reactives. Sus datos se conservan.`,
      confirmText: `Sí, ${action}`,
      cancelText: 'Cancelar',
      tone: lc.disabled ? 'primary' : 'warning',
      icon
    }).then(confirmed => {
      if (!confirmed) return;
      const obs = lc.disabled ? this.authService.enableCode(lc.code) : this.authService.disableCode(lc.code);
      obs.subscribe({
        next: res => {
          lc.disabled = res.disabled;
          this.uiDialog.success({
            title: lc.disabled ? 'Código desactivado' : 'Código reactivado',
            text: lc.disabled
              ? `El código ${lc.code} fue desactivado. El usuario no puede iniciar sesión.`
              : `El código ${lc.code} fue reactivado correctamente.`
          });
        },
        error: () => this.uiDialog.error({ title: 'Error', text: `No se pudo ${action} el código.` })
      });
    });
  }

  loadActiveSessions(): void {
    const regularCodes = this.codes.filter(c => c.email).map(c => c.code);
    const legacyCodes  = this.legacyCodes.filter(c => c.claimed).map(c => c.code);
    const codes = [...new Set([...regularCodes, ...legacyCodes])];
    if (!codes.length) return;
    this.authService.getSessionsSummary(codes).subscribe(summary => {
      for (const [code, count] of Object.entries(summary)) {
        this.activeSessions.set(code, count as number);
      }
    });
  }

  async terminateAllSessions(item: AccessCode): Promise<void> {
    const active = this.activeSessions.get(item.code) ?? 0;
    const confirmed = await this.uiDialog.confirm({
      title: 'Cerrar sesiones',
      html: `Se cerrarán las <strong>${active}</strong> sesión${active === 1 ? '' : 'es'} activa${active === 1 ? '' : 's'} del código <strong>${item.code}</strong>. Los dispositivos conectados serán desconectados en el próximo ciclo.`,
      confirmText: 'Sí, cerrar sesiones',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    this.authService.terminateAllSessions(item.code).subscribe({
      next: () => {
        this.activeSessions.set(item.code, 0);
        this.uiDialog.success({ title: 'Sesiones cerradas', text: `Todos los dispositivos del código ${item.code} fueron desconectados.` });
      },
      error: (err: any) => {
        this.uiDialog.error({ title: 'Error', text: err?.message || 'No se pudo cerrar las sesiones.' });
      }
    });
  }

  getSessionBadgeClass(code: string): string {
    const active = this.activeSessions.get(code) ?? 0;
    const limit = this.sessionLimits.get(code) ?? 2;
    if (active === 0) return 'session-badge session-badge--off';
    if (active >= limit) return 'session-badge session-badge--full';
    return 'session-badge session-badge--partial';
  }

  async resetLegacyClaim(lc: LegacyCodeDTO): Promise<void> {
    const confirmed = await this.uiDialog.confirm({
      title: `Resetear código ${lc.code}`,
      html: `Se desmarcará como reclamado el código <strong>${lc.code}</strong> y se eliminarán todos los datos del usuario <strong>${lc.claimedByEmail}</strong>.`,
      confirmText: 'Sí, resetear',
      cancelText: 'Cancelar',
      tone: 'danger',
      icon: 'warning'
    });
    if (!confirmed) return;
    this.legacyCodeService.resetClaim(lc.code).subscribe({
      next: () => {
        this.uiDialog.success({ title: 'Listo', text: `Código ${lc.code} reseteado correctamente.` });
        this.loadLegacyCodes();
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo resetear el código.' })
    });
  }

}
