import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, AfterViewInit, HostListener, effect, inject, ChangeDetectorRef, signal, computed } from '@angular/core';
import { interval, lastValueFrom, of, Subject, Subscription } from 'rxjs';
import { finalize, map, switchMap, takeUntil } from 'rxjs/operators';
import { FormsModule, NgForm } from '@angular/forms';
import { AuthService } from '../../servicios/auth.service';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Tarea, TareaService } from '../../servicios/tarea.service';
import { Provincia, ProvinciaService } from '../../servicios/provincia.service';
import { UserTarea, UserTareaService } from '../../servicios/user-tarea.service';
import { PresupuestoService } from '../../servicios/presupuesto.service';
import { Empresa, EmpresaService } from '../../servicios/empresa.service';
import { Cliente, ClienteService } from '../../servicios/cliente.service';
import { UiDialogService } from '../../core/services/ui-dialog.service';
import { FilterEmpresaPipe } from '../../pipes/filter-empresa.pipe';
import { PrecioArgentinoPipe } from '../../pipes/precio-argentino.pipe';
import { PresupuestosGuardadosComponent } from '../presupuestos-guardados/presupuestos-guardados.component';
import { TerminosCondicionesComponent } from '../terminos-condiciones/terminos-condiciones.component';
import { termsStorageKey, TERMS_VERSION } from '../../core/terms/terms.util';

import { firstValueFrom } from 'rxjs';
//import { SavedPresupuesto } from '../../servicios/budget-storage.service';
import { BudgetService, SavedPresupuesto } from '../../servicios/budget.service';
import { OfflineSyncService, PendingSyncSummary } from '../../servicios/offline-sync.service';
import { OfflineStatusService } from '../../servicios/offline-status.service';
import { OfflineLocalStoreService } from '../../servicios/offline-local-store.service';
import { EmpresaStore } from '../../stores/empresa.store';
import { ClienteStore } from '../../stores/cliente.store';
import { UserTareaStore } from '../../stores/user-tarea.store';
import { PresupuestoStore } from '../../stores/presupuesto.store';
import { TareaPersonalizadaService, TareaPersonalizada } from '../../servicios/tarea-personalizada.service';
import { AppToastService } from '../../servicios/app-toast.service';
import { MembershipLimits, MembershipLimitsService } from '../../servicios/membership-limits.service';
import { AdminService, PdfMensualInfo } from '../../servicios/admin.service';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { AjustePrecioService } from '../../servicios/ajuste-precio.service';
import { PrecioMaterial, PrecioMaterialService } from '../../servicios/precio-material.service';
import { PHONE_COUNTRIES, PhoneCountry, validatePhone } from '../../core/utils/phone-validation.util';
import { cleanCuit, diagnoseCuit, validateCuit } from '../../core/utils/cuit-validation.util';
import { shrinkImageDataUrl } from '../../core/utils/image.util';
import { AssetUrlPipe } from '../../pipes/asset-url.pipe';
import {
  MembershipCheckoutSelection,
  MembershipModalComponent,
  MembershipWhatsAppSelection
} from '../membership-modal/membership-modal.component';
import { EmpresaVerificacionModalComponent, EmpresaVerifData, EmpresaVerifDatosActualizados, EmpresaVerificacion } from '../empresa-verificacion-modal/empresa-verificacion-modal.component';
import { EmpresaVerificacionService } from '../../servicios/empresa-verificacion.service';
import { VerificacionPaymentService, CreateVerificacionMpPayload, CreateVerificacionPayPalPayload } from '../../servicios/verificacion-payment.service';


declare var bootstrap: any;
declare var QRCodeStyling: any;

interface AccessCode {
  code: string;
  email: string;
  username: string;
  telefono: string;
  provincia: string;
  fechaRegistro: string;
  fechaVencimiento: string;
}

interface LegacyBudgetTask {
  type: string;
  area: string;
  cost: string;
  description: string;
  discount: string;
  totalCost: string;
}

interface ColorScheme {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  textColor: string;
  tableTextColor: string;
}

type ColorPickerTarget =
  | 'primary'
  | 'secondary'
  | 'secondary2'
  | 'text'
  | 'table'
  | 'tableBody'
  | 'tableText'
  | 'infoBox';

interface ColorPickerDraft {
  hex: string;
  hue: number;
  saturation: number;
  value: number;
}

interface DemoTourStep {
  target: string;
  title: string;
  text: string;
}

function cleanupBootstrapModals(): void {
  document.body.classList.remove('modal-open');
  document.body.style.overflow = '';
  document.body.style.paddingRight = '';
  document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
  document.querySelectorAll('.modal.show').forEach(el => {
    el.classList.remove('show');
    (el as HTMLElement).style.display = 'none';
  });
}

type PdfEstado = 'inicial' | 'cargando' | 'ok' | 'sin-pdf' | 'error';

interface PdfActual {
  pais: string;
  info: PdfMensualInfo;
  version: string;
  estado: PdfEstado;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    FilterEmpresaPipe,
    PrecioArgentinoPipe,
    PresupuestosGuardadosComponent,
    TerminosCondicionesComponent,
    MembershipModalComponent,
    EmpresaVerificacionModalComponent,
    AssetUrlPipe
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent implements OnInit, OnDestroy, AfterViewInit {
  private destroy$ = new Subject<void>();
  private premiumCtaTimer: ReturnType<typeof setTimeout> | null = null;
  deferredPrompt: any;
  showArchiIntro = false;
  archiIntroIndex = 0;
  archiIntroSceneVisible = true;
  archiIntroDontShowAgain = false;
  private readonly archiIntroStorageKey = 'metroArchiIntroDismissed_v1';
  private readonly archiIntroSessionKey = 'metroArchiIntroShown_v1';
  readonly archiIntroScenes = [
    {
      image: 'assets/archi-tour/archi-tour-bienvenida.webp',
      eyebrow: 'ARCHI te da la bienvenida',
      title: 'Una nueva versión para construir mejor',
      text: 'METRO evoluciona para acompañarte con más claridad, orden y confianza en cada presupuesto.'
    },
    {
      image: 'assets/archi-tour/archi-tour-beneficios.webp',
      eyebrow: 'Más claridad, menos vueltas',
      title: 'Todo lo importante, en un solo lugar',
      text: 'Organiza tareas, empresas y clientes; consulta valores de referencia y prepara presupuestos con una experiencia más simple.'
    },
    {
      image: 'assets/archi-tour/archi-tour-organizacion.webp',
      eyebrow: 'Planificar también es construir',
      title: 'Decisiones mejor pensadas',
      text: 'METRO te ayuda a ordenar la información, revisar cada detalle y avanzar con una visión más profesional de tu trabajo.'
    },
    {
      image: 'assets/archi-tour/archi-tour-camino.webp',
      eyebrow: 'Un gran camino comienza hoy',
      title: 'Bienvenido al mundo de la construcción',
      text: 'Que esta nueva etapa te encuentre midiendo, planificando y convirtiendo tus ideas en proyectos reales. ¡Vamos a construir!'
    }
  ] as const;
  showDemoTourWelcome = false;
  showDemoTourStep = false;
  demoTourIndex = 0;
  demoTourBubblePlacement: 'above' | 'below' | 'centered' = 'below';
  demoTourBubbleStyle: Record<string, string> = {};
  demoTourSpotlightStyle: Record<string, string> = {};
  demoTourPositionReady = false;
  private demoTourPositionTimer: ReturnType<typeof setTimeout> | null = null;
  private demoTourAutomationTimer: ReturnType<typeof setTimeout> | null = null;
  demoTourAutomationInProgress = false;
  readonly demoTourSteps: readonly DemoTourStep[] = [
    { target: 'busqueda', title: 'Busca tareas', text: 'Explora el catálogo por descripción, categoría o costo. Los importes que ves son valores de prueba.' },
    { target: 'demoTourProvince', title: 'Consulta la provincia', text: 'Revisa la provincia seleccionada y conoce cómo se organiza el catálogo para tu zona.' },
    { target: 'demoTourEmpresa', title: 'Explora Empresa y Clientes', text: 'Desde aquí puedes consultar la información de ejemplo de la empresa y sus clientes.' },
    { target: 'demoTourToolbar', title: 'Revisa tus herramientas', text: 'La barra inferior reúne presupuesto, tareas agregadas, gestor y calculadora.' },
    { target: '', title: 'Estás en modo demo', text: 'Como estás en modo demo, solo puedes visualizar valores de prueba. Los importes no representan valores reales.' }
  ];
  activeDemoTourSteps: readonly DemoTourStep[] = this.demoTourSteps;
  private demoTourFlow: 'general' | 'panel-tareas' | 'empresa' | 'personalizadas' | 'presupuesto' | 'cliente' = 'general';
  readonly taskPanelTourSteps: readonly DemoTourStep[] = [
    { target: 'demoTourTaskTable', title: 'Selecciona una tarea', text: 'El tour elegirá automáticamente una tarea del catálogo para mostrarte el flujo completo de carga.' },
    { target: 'area', title: 'Completa el área', text: 'Este es el campo donde se indica la cantidad de metros cuadrados o metros cúbicos. Usaremos el ejemplo 20.' },
    { target: 'demoTourAddTaskButton', title: 'Agrega la tarea', text: 'Después de completar el área, este botón incorpora la tarea al panel.' },
    { target: 'demoTourPanelOpenButton', title: 'Abre el panel', text: 'La tarea ya fue agregada. Ahora el tour abrirá este botón para mostrarte el panel de tareas.' },
    { target: 'demoTourPanelTasks', title: 'Tarea cargada en el panel', text: 'Aquí aparece la tarea agregada, junto con su área, costo y total para la cotización.' },
    { target: 'demoTourPanelEmpresa', title: 'Agrega o cambia la empresa', text: 'Toca el espacio de la empresa para seleccionar otra o agregar una empresa al panel.' },
    { target: 'demoTourPanelCliente', title: 'Agrega o cambia el cliente', text: 'Desde este botón puedes seleccionar un cliente diferente para asociarlo al presupuesto.' },
    { target: 'demoTourPanelToolbar', title: 'Usa la barra del panel', text: 'La barra inferior permite cerrar el panel, guardar, quitar una carga, eliminar tareas y consultar ayuda.' },
    { target: '', title: 'Panel listo', text: 'Ya sabes cómo agregar tareas y completar los datos del panel. En modo demo, los valores mostrados son únicamente de prueba.' }
  ];
  readonly companyTourSteps: readonly DemoTourStep[] = [
    { target: 'demoTourOpenCompanyButton', title: 'Abre Empresas', text: 'Desde este botón puedes consultar tus empresas y comenzar el alta de una nueva.' },
    { target: 'demoTourCreateCompanyButton', title: 'Pulsa Crear', text: 'En esta lista se inicia el formulario para registrar una empresa.' },
    { target: 'demoTourCompanyFields', title: 'Datos de prueba cargados', text: 'El formulario se completa con información de ejemplo para que puedas reconocer los campos principales.' },
    { target: 'demoTourUploadImageButton', title: 'Subir imagen', text: 'Este botón abre el espacio donde puedes seleccionar el logo de la empresa.' },
    { target: 'demoTourLoadImageButton', title: 'Cargar imagen', text: 'Aquí se confirma la carga de la imagen seleccionada. En este recorrido solo mostramos el botón.' },
    { target: 'demoTourCompanyPalette', title: 'Paleta del presupuesto', text: 'Desde aquí puedes personalizar los colores que se utilizarán en tus presupuestos.' },
    { target: 'demoTourPaletteContent', title: 'Personaliza la paleta', text: 'Esta ventana permite revisar y ajustar los colores del presupuesto. No aplicaremos cambios durante el tour.' },
    { target: 'demoTourCompanySave', title: 'Guardar empresa', text: 'Este es el botón para guardar la empresa. No lo presionaremos: el tour solo muestra el flujo y no guarda nada.' },
    { target: '', title: 'Tour de empresa finalizado', text: 'La información mostrada fue únicamente de prueba y no se guardó ninguna empresa ni cambio de paleta.' }
  ];
  readonly clientTourSteps: readonly DemoTourStep[] = [
    { target: 'demoTourOpenClientButton', title: 'Abre Clientes', text: 'Desde este botón puedes consultar los clientes asociados y comenzar el alta de uno nuevo.' },
    { target: 'demoTourClientList', title: 'Revisa la lista', text: 'En esta ventana puedes seleccionar un cliente existente o crear uno nuevo desde el botón Crear.' },
    { target: 'demoTourClientFields', title: 'Completa los datos', text: 'El formulario se carga con información de prueba para mostrar nombre, teléfono, email, identificación y dirección.' },
    { target: 'demoTourClientSave', title: 'Guardar cliente', text: 'Este botón confirmaría el alta. En este tutorial solo lo señalamos: no guardaremos el cliente de prueba.' },
    { target: '', title: 'Tour de cliente finalizado', text: 'Ya conoces el flujo para agregar un cliente. La información de prueba fue descartada y no se creó ningún registro.' }
  ];
  readonly customTaskTourSteps: readonly DemoTourStep[] = [
    { target: 'demoTourPersonalizedTab', title: 'Abre Tus tareas', text: 'Esta pestaña contiene las tareas personalizadas que puedes adaptar a tu forma de cotizar.' },
    { target: 'demoTourPersonalizedCreateButton', title: 'Pulsa Crear', text: 'Desde este botón se abre el formulario para definir una nueva tarea personalizada.' },
    { target: 'demoTourPersonalizedFields', title: 'Completa los datos', text: 'El formulario se carga con información de prueba: nombre, descripción y costo unitario.' },
    { target: 'demoTourPersonalizedCreateTaskButton', title: 'Crear tarea', text: 'Este botón confirma la creación. En este recorrido solo lo señalamos: no guardaremos la tarea.' },
    { target: 'demoTourPersonalizedImportButton', title: 'Importar tareas', text: 'Este botón abre el catálogo para importar una tarea base y convertirla en una tarea personalizada. En este recorrido solo lo señalamos.' },
    { target: '', title: 'Tour finalizado', text: 'Ya conoces el flujo de Tus tareas. La información de ejemplo no se guardó ni se importó ninguna tarea.' }
  ];
  readonly budgetTourSteps: readonly DemoTourStep[] = [
    { target: 'demoTourBudgetOpenButton', title: 'Abre el presupuesto', text: 'Desde este botón puedes abrir la vista previa del presupuesto con la empresa, el cliente y las tareas seleccionadas.' },
    { target: '', title: 'Continúa en la vista previa', text: 'La vista de presupuesto se abrirá al avanzar. Allí podrás recorrer sus secciones y conocer sus opciones de descarga.' }
  ];

  // ===== TOUR PRESUPUESTO (guardar/cargar/editar) =====
  dashboardTourFlow: 'crear' | 'cargar' | 'quitar' | 'actualizar' | null = null;

  private readonly crearTourSteps: readonly DemoTourStep[] = [
    { target: 'demoTourOpenCompanyButton', title: '1. Seleccioná una empresa', text: 'Comenzá por este botón. El presupuesto necesita una empresa seleccionada.' },
    { target: 'demoTourCompanyListModal', title: '2. Elegí una empresa', text: 'La lista de empresas está abierta. Seleccioná cualquier empresa para asociarla al presupuesto.' },
    { target: 'demoTourOpenClientButton', title: '3. Abrí Clientes', text: 'Después de revisar la empresa, avanzá hacia el botón de clientes.' },
    { target: 'demoTourClientList', title: '4. Seleccioná un cliente', text: 'La lista de clientes está abierta. Elegí un cliente para asociarlo al presupuesto.' },
    { target: 'busqueda', title: '5. Buscá una tarea', text: 'Usá este buscador para encontrar una tarea dentro del catálogo.' },
    { target: 'demoTourPanelOpenButton', title: '6. Abrí el panel', text: 'Desde este botón podés abrir el panel donde se reúnen las tareas del presupuesto.' },
    { target: 'demoTourPanelSaveButton', title: '7. Guardá el presupuesto', text: 'En el panel, este es el botón para abrir la ventana de guardado. El tour no guardará nada.' },
    { target: 'demoTourSaveBudgetModal', title: '8. Revisá el guardado', text: 'Esta ventana permite nombrar y guardar el presupuesto. En este tutorial solo la mostramos.' },
    { target: '', title: '¡Tour finalizado!', text: 'Ya conocés el recorrido básico para crear un presupuesto. No se guardó ninguna información.' },
  ];

  private readonly cargarTourSteps: readonly DemoTourStep[] = [
    { target: 'tourGestorButton',        title: '1. Abrí el Gestor',       text: 'El Gestor reúne todos tus presupuestos guardados. El tour lo abrirá.' },
    { target: 'tourCargarButton',        title: '2. Cargá un presupuesto', text: 'Hacé clic en el botón ↓ para cargar el presupuesto. Al cargarse, verás la etiqueta "Cargado" junto al nombre.' },
    { target: '',                        title: '¡Presupuesto cargado!',   text: 'Ya sabés cómo abrir un presupuesto guardado. Cuando quieras descargarlo, usá el tour "Quitar carga".' },
  ];

  private readonly quitarTourSteps: readonly DemoTourStep[] = [
    { target: 'demoTourPanelOpenButton', title: '1. Abrí el panel de tareas', text: 'El panel muestra las tareas del presupuesto activo. El tour lo abrirá.' },
    { target: 'demoTourPanelToolbar',    title: '2. Quitá la carga',          text: 'En este toolbar, el botón de borrador (eraser) aparece junto al diskette cuando hay un presupuesto cargado. Hacé clic en él para quitar la carga y limpiar el panel.' },
    { target: '',                        title: '¡Carga quitada!',            text: 'Ya sabés cómo descargar un presupuesto activo desde el panel de tareas.' },
  ];

  private readonly actualizarTourSteps: readonly DemoTourStep[] = [
    { target: 'tourGestorButton',        title: '1. Abrí el Gestor',              text: 'Abrí el Gestor para seleccionar el presupuesto que querés modificar. El tour lo abrirá.' },
    { target: 'tourCargarButton',        title: '2. Cargá el presupuesto a editar', text: 'Hacé clic en este botón ↓ para cargar el presupuesto que querés modificar.' },
    { target: 'demoTourPanelOpenButton', title: '3. Revisá el presupuesto cargado', text: 'El panel muestra las tareas del presupuesto cargado (requiere al menos una tarea). El tour lo abrirá.' },
    { target: 'busqueda',                title: '4. Editá empresa, cliente o tareas', text: 'Podés cambiar la empresa, el cliente o agregar/quitar tareas desde el catálogo o el panel.' },
    { target: 'demoTourPanelToolbar',    title: '5. Guardá los cambios',           text: 'Con un presupuesto cargado, el diskette abre el formulario con el botón "Actualizar". El tour lo abrirá.' },
    { target: '',                        title: '¡Presupuesto actualizado!',        text: 'Al tocar "Actualizar" en el formulario los cambios se guardan sobre el presupuesto existente.' },
  ];

  get dashboardTourSteps(): readonly DemoTourStep[] {
    if (this.dashboardTourFlow === 'cargar')     return this.cargarTourSteps;
    if (this.dashboardTourFlow === 'quitar')     return this.quitarTourSteps;
    if (this.dashboardTourFlow === 'actualizar') return this.actualizarTourSteps;
    return this.crearTourSteps;
  }
  showDashboardTour = false;
  dashboardTourIndex = 0;
  dashboardTourPositionReady = false;
  dashboardTourBubbleStyle: Record<string, string> = {};
  dashboardTourSpotlightStyle: Record<string, string> = {};
  dashboardTourBubblePlacement: 'above' | 'below' | 'centered' = 'below';
  private dashboardTourPositionTimer: ReturnType<typeof setTimeout> | null = null;

  filtroCliente: string = '';
  filtroEmpresa: string = '';
  selectedEmpresaId: any = null;
  selectedEmpresa: Empresa | null = null;
  presupuestoModeBaselineIds: Set<number> = new Set();
  private empresaBeforePresupuesto: any = null;
  empresaEditId: number | null = null; // ID de empresa en edición
  // --- EMPRESAS ---

  empresas: Empresa[] = [];
  paginatedEmpresas: Empresa[] = [];
  currentEmpresaPage: number = 1;
  itemsPerPageEmpresas: number = 5;
  totalEmpresaPages: number = 1;

  clienteSeleccionado: Cliente | null = null;

  clienteAEliminar: number | null = null;
  mostrarModalConfirmacion = false;

  tareaAEliminar: number | null = null;
  tareaDescripcionAEliminar: string | null = null;

  // --- COLORES PRESUPUESTO ---
  presupuestoColorPrimario: string = '#0b69a6';
  presupuestoColorSecundario: string = '#f0f4fa';
  presupuestoColorSecundario2: string = '#f0f4fa';
  presupuestoGradienteAngulo: string = 'to bottom';
  presupuestoColorTexto: string = '#333333';
  presupuestoColorTabla: string = '#343a40';
  presupuestoColorTablaTexto: string = '#ffffff';
  presupuestoColorTablaCuerpo: string = '#ffffff';
  presupuestoInfoBoxColorHex: string = '#f8f9fa';
  presupuestoInfoBoxOpacity: number = 1;
  activeColorSlide = 0;
  readonly colorSlideCount = 7;

  cambiarColorSlide(delta: number): void {
    this.activeColorSlide = Math.min(
      this.colorSlideCount - 1,
      Math.max(0, this.activeColorSlide + delta)
    );
  }

  getBackgroundColorRgba(hex: string, alpha: number): string {
    if (!hex || hex.length < 7) return `rgba(248, 249, 250, ${alpha})`;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const red = isNaN(r) ? 248 : r;
    const green = isNaN(g) ? 249 : g;
    const blue = isNaN(b) ? 250 : b;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  @HostListener('window:beforeinstallprompt', ['$event'])
  onBeforeInstallPrompt(e: any) {
    // Previene que se muestre el banner por defecto del navegador
    e.preventDefault();
    // Guarda el evento para poder dispararlo después
    this.deferredPrompt = e;
  }

  toggleMenuPanel(): void {
    this.showMenuPanel = !this.showMenuPanel;
    if (this.showMenuPanel) {
      this.refreshPendingSyncSummary();
    }
  }

  compartirApp(): void {
    const url = 'www.metroapp.site';
    const text = `METRO, la app con precios de la construccion. Hace tus presupuestos mas facil y rapido. ${url}`;
    const whatsappUrl = `whatsapp://send?text=${encodeURIComponent(text)}`;
    window.location.href = whatsappUrl;
  }

  // --- PRECIOS DE MATERIALES ---
  precios: PrecioMaterial[] = [];
  preciosFiltrados: PrecioMaterial[] = [];
  categorias: string[] = [];
  categoriasSeleccionadas: string[] = [];
  categoriasTemp: string[] = [];
  filtroDropdownOpen = false;
  busquedaPrecio = '';
  preciosLoading = false;
  preciosFecha = 'ago. 2026';
  preciosPagina = 1;
  preciosTamanoPagina = 25;
  readonly preciosTamanoPaginaOpciones = [25, 50, 100];

  get preciosPaginados(): PrecioMaterial[] {
    const start = (this.preciosPagina - 1) * this.preciosTamanoPagina;
    return this.preciosFiltrados.slice(start, start + this.preciosTamanoPagina);
  }

  get preciosTotalPaginas(): number {
    return Math.ceil(this.preciosFiltrados.length / this.preciosTamanoPagina);
  }

  get preciosPaginasArray(): (number | null)[] {
    const total = this.preciosTotalPaginas;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const p = this.preciosPagina;
    const pages: (number | null)[] = [1];
    if (p > 3) pages.push(null);
    for (let i = Math.max(2, p - 1); i <= Math.min(total - 1, p + 1); i++) pages.push(i);
    if (p < total - 2) pages.push(null);
    pages.push(total);
    return pages;
  }

  get preciosLabelCategoria(): string {
    if (this.categoriasSeleccionadas.length === 0) return 'Categorías';
    if (this.categoriasSeleccionadas.length === 1) return this.categoriasSeleccionadas[0];
    return `${this.categoriasSeleccionadas.length} categorías`;
  }

  get preciosRangoInfo(): string {
    const total = this.preciosFiltrados.length;
    if (total === 0) return '0 materiales';
    const start = (this.preciosPagina - 1) * this.preciosTamanoPagina + 1;
    const end = Math.min(this.preciosPagina * this.preciosTamanoPagina, total);
    return `${start}–${end} de ${total.toLocaleString('es-AR')} materiales`;
  }

  get tienePreciosMateriales(): boolean {
    return this.userData?.pais === 'Argentina';
  }

  get mostrarMaterialesProximamente(): boolean {
    const pais = this.userData?.pais;
    return pais === 'Uruguay' || pais === 'Colombia';
  }

  abrirPreciosMateriales(): void {
    const el = document.getElementById('preciosMaterialesModal');
    if (!el) return;
    new (window as any).bootstrap.Modal(el).show();
    // Solo muestra spinner en la primera carga; re-aperturas actualizan en background.
    if (this.precios.length === 0) this.preciosLoading = true;
    // Sincroniza el factor desde el servidor antes de leer los precios.
    // Garantiza que tanto el mismo usuario (sesión única) como distintos usuarios
    // vean el factor actualizado sin refrescar la página.
    this.ajustePrecioService.syncMaterialAdminFactor$(this.userData.pais)
      .pipe(switchMap(() => this.precioMaterialService.getByPais(this.userData.pais)))
      .subscribe({
        next: data => {
          const shouldMask = this.trialMode || this.codeExpired;
          this.precios = shouldMask ? data.map(p => ({ ...p, precio: 1234 })) : data;
          this.categorias = Array.from(new Set(data.map(p => p.categoriaNombre)))
            .sort((a, b) => a.localeCompare(b, 'es'));
          this.filtrarPrecios();
          this.preciosLoading = false;
        },
        error: () => { this.preciosLoading = false; }
      });
  }

  abrirDropdownFiltro(event: Event): void {
    event.stopPropagation();
    this.filtroDropdownOpen = !this.filtroDropdownOpen;
    if (this.filtroDropdownOpen) this.categoriasTemp = [...this.categoriasSeleccionadas];
  }

  cerrarDropdownFiltro(): void {
    this.filtroDropdownOpen = false;
  }

  isCategoriaTemp(cat: string): boolean {
    return this.categoriasTemp.includes(cat);
  }

  toggleCategoriaTemp(cat: string): void {
    if (this.categoriasTemp.includes(cat))
      this.categoriasTemp = this.categoriasTemp.filter(c => c !== cat);
    else
      this.categoriasTemp = [...this.categoriasTemp, cat];
  }

  seleccionarTodasTemp(): void {
    this.categoriasTemp = [...this.categorias];
  }

  limpiarCategoriasTemp(): void {
    this.categoriasTemp = [];
  }

  aplicarFiltro(): void {
    this.categoriasSeleccionadas = [...this.categoriasTemp];
    this.filtroDropdownOpen = false;
    this.filtrarPrecios();
  }

  quitarCategoria(cat: string): void {
    this.categoriasSeleccionadas = this.categoriasSeleccionadas.filter(c => c !== cat);
    this.categoriasTemp = [...this.categoriasSeleccionadas];
    this.filtrarPrecios();
  }

  limpiarFiltros(): void {
    this.categoriasSeleccionadas = [];
    this.categoriasTemp = [];
    this.busquedaPrecio = '';
    this.filtrarPrecios();
  }

  filtrarPrecios(): void {
    const busq = this.busquedaPrecio.toLowerCase().trim();
    this.preciosFiltrados = this.precios.filter(p => {
      const matchCat = this.categoriasSeleccionadas.length === 0 ||
                       this.categoriasSeleccionadas.includes(p.categoriaNombre);
      const matchBusq = !busq || p.nombre.toLowerCase().includes(busq);
      return matchCat && matchBusq;
    });
    this.preciosPagina = 1;
  }

  irAPagina(p: number | null): void {
    if (p === null || p < 1 || p > this.preciosTotalPaginas) return;
    this.preciosPagina = p;
  }

  cambiarTamanoPagina(size: number): void {
    this.preciosTamanoPagina = size;
    this.preciosPagina = 1;
  }

  @ViewChild(MembershipModalComponent) private membershipModal?: MembershipModalComponent;
  @ViewChild(EmpresaVerificacionModalComponent) private verificacionModal?: EmpresaVerificacionModalComponent;

  abrirModalPlanes(): void {
    this.membershipModal?.open();
  }

  onMembershipCheckout(selection: MembershipCheckoutSelection): void {
    const params: Record<string, any> = { step: 'checkout', plan: selection.planMonths };
    if (selection.countryCode) params['country'] = selection.countryCode;
    if (selection.email) params['email'] = selection.email;
    if (selection.phone) params['phone'] = selection.phone;
    if (selection.province) params['province'] = selection.province;
    setTimeout(() => this.route.navigate(['/login'], { queryParams: params }), 320);
  }

  onMembershipWhatsApp(_selection: MembershipWhatsAppSelection): void {
    if (this.trialMode) {
      setTimeout(() => this.route.navigate(['/login'], { queryParams: { step: 'register' } }), 350);
      return;
    }

    this.dashReactivateEmail = this.userData?.email || '';
    this.dashReactivateNewCode = '';
    this.dashReactivateError = '';
    setTimeout(() => { this.showDashboardReactivateModal = true; }, 350);
  }

  closeDashboardReactivateModal(): void {
    this.showDashboardReactivateModal = false;
    this.dashReactivateError = '';
  }

  dashboardReactivar(): void {
    this.dashReactivateError = '';
    const newCode = this.dashReactivateNewCode.trim().toUpperCase();
    const email = this.dashReactivateEmail.trim();
    if (!newCode || !email) {
      this.dashReactivateError = 'Ingresá el nuevo código y tu email.';
      return;
    }
    this.dashReactivateLoading = true;
    this.authService.reactivate(this.userCode, newCode, email).subscribe({
      next: (ac) => {
        this.dashReactivateLoading = false;
        // Carry over terms acceptance so returning user doesn't see T&C again
        const oldTermsVal = localStorage.getItem(termsStorageKey(this.userCode));
        if (oldTermsVal) localStorage.setItem(termsStorageKey(ac.code), oldTermsVal);

        localStorage.setItem('userCode', ac.code);
        localStorage.setItem('userEmail', ac.email);
        if (ac.sessionToken) localStorage.setItem('sessionToken', ac.sessionToken);
        const userData = {
          email: ac.email,
          pais: ac.pais,
          provincia: ac.provincia,
          telefono: ac.telefono,
          fechaVencimiento: ac.fechaVencimiento,
          fechaRegistro: ac.fechaRegistro,
          selectedEmpresaId: ac.selectedEmpresaId,
          selectedClienteId: ac.selectedClienteId,
        };
        localStorage.setItem('userData', JSON.stringify(userData));
        this.userCode = ac.code;
        this.userData = userData;
        if (this.expiryPollInterval) {
          clearInterval(this.expiryPollInterval);
          this.expiryPollInterval = null;
        }
        this.codeExpired = false;
        this.bannerDismissed = false;
        this.showDashboardReactivateModal = false;
        this.aplicarFactoresCatalogo();
        // Re-inicializar stores con el nuevo código para que liveQuery (IDB) y HTTP sync
        // apunten al nuevo userCode sin necesitar un refresh de página.
        this.empresaStore.init(ac.code);
        this.uiDialog.success({ title: '¡Reactivación exitosa!', text: 'Tu membresía fue renovada correctamente.' });
      },
      error: (err) => {
        this.dashReactivateLoading = false;
        console.error('[REACTIVAR] Error completo:', err);
        console.error('[REACTIVAR] Body:', err?.error);
        this.dashReactivateError = err?.error?.email || err?.error?.message || 'Error al reactivar. Verificá el código ingresado.';
      }
    });
  }

  installPwa() {
    if (!this.deferredPrompt) {
      return;
    }
    // Muestra el prompt de instalación
    this.deferredPrompt.prompt();
    // Espera la respuesta del usuario
    this.deferredPrompt.userChoice.then((choiceResult: any) => {
      if (choiceResult.outcome === 'accepted') {
        console.log('User accepted the A2HS prompt');
      } else {
        console.log('User dismissed the A2HS prompt');
      }
      this.deferredPrompt = null;
    });
  }

  editarCliente(id: number) {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.route.navigate([`/editar-clientes`, id]);
  }

  editarEmpresa(id: number) {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.route.navigate([`/editar-empresa`, id]);
  }

  private verifModalSubs: { unsubscribe(): void }[] = [];

  verifBenefitsSlide = 0;
  mostrarTipVerificacion = false;

  abrirBeneficiosVerificacion(): void {
    const lista = document.getElementById('listaEmpresasModal');
    const beneficios = document.getElementById('verifBenefitsModal');
    if (!beneficios) return;

    this.verifBenefitsSlide = 0;
    beneficios.addEventListener('hidden.bs.modal', () => {
      if (lista && !lista.classList.contains('show')) {
        (bootstrap.Modal.getInstance(lista) || new bootstrap.Modal(lista)).show();
      }
    }, { once: true });

    const mostrar = () => (bootstrap.Modal.getInstance(beneficios) || new bootstrap.Modal(beneficios)).show();
    if (lista?.classList.contains('show')) {
      lista.addEventListener('hidden.bs.modal', mostrar, { once: true });
      bootstrap.Modal.getInstance(lista)?.hide();
    } else {
      mostrar();
    }
  }

  moverBeneficiosVerificacion(direccion: number): void {
    this.verifBenefitsSlide = Math.max(0, Math.min(3, this.verifBenefitsSlide + direccion));
  }

  elegirEmpresaParaVerificar(): void {
    const lista = document.getElementById('listaEmpresasModal');
    const beneficios = document.getElementById('verifBenefitsModal');
    if (!lista || !beneficios) return;

    const primeraVerificable = this.paginatedEmpresas.some(empresa =>
      empresa.id !== undefined && (!empresa.verificacion?.status || this.cancelledVerifExpanded.has(empresa.id))
    );
    this.mostrarTipVerificacion = primeraVerificable;
    if (primeraVerificable) {
      lista.addEventListener('shown.bs.modal', () => {
        this.mostrarTipVerificacion = true;
      }, { once: true });
    }

    (bootstrap.Modal.getInstance(beneficios) || new bootstrap.Modal(beneficios)).hide();
  }

  esPrimeraEmpresaVerificable(empresaActual: Empresa): boolean {
    const primera = this.paginatedEmpresas.find(empresa =>
      empresa.id !== undefined && (!empresa.verificacion?.status || this.cancelledVerifExpanded.has(empresa.id))
    );
    return primera?.id === empresaActual.id;
  }

  abrirVerificacion(empresa: Empresa, event: Event): void {
    event.stopPropagation();
    if (this.trialMode) {
      this.uiDialog.warning({
        title: 'Solo disponible con código activo',
        text: 'La verificación de empresas es exclusiva para usuarios registrados. Adquirí tu código.'
      });
      return;
    }
    this.mostrarTipVerificacion = false;
    if (!this.verificacionModal) return;
    this.verificacionModal.empresa = {
      id: empresa.id!,
      name: empresa.name,
      phone: empresa.phone,
      email: empresa.email,
      logoUrl: empresa.logoUrl,
      cuilCuit: empresa.cuilCuit,
      pais: localStorage.getItem('demoPais') || 'Argentina',
      slug: empresa.slug
    };
    this.verifModalSubs.forEach(s => s.unsubscribe());
    this.verifModalSubs = [
      this.verificacionModal.datosActualizados.subscribe((payload: EmpresaVerifDatosActualizados) => {
        this.onVerifDatosActualizados(payload, empresa);
      }),
      this.verificacionModal.checkout.subscribe((sel: { empresaId: number; planMonths: number; paymentMethod: 'MP' | 'PAYPAL' }) => {
        this.onVerifCheckout(sel, empresa);
      }),
      this.verificacionModal.verificacionIniciada.subscribe((ev: EmpresaVerificacion) => {
        this.onVerifIniciada(ev, empresa);
      })
    ];
    // Cerrar listaEmpresasModal antes de abrir verifModal para evitar
    // el problema de modales Bootstrap apilados que interceptan clicks
    const listaEl = document.getElementById('listaEmpresasModal');
    if (listaEl?.classList.contains('show')) {
      bootstrap.Modal.getInstance(listaEl)?.hide();
      setTimeout(() => this.verificacionModal!.open(), 350);
    } else {
      this.verificacionModal.open();
    }
  }

  onVerifDatosActualizados(payload: EmpresaVerifDatosActualizados, empresaRef: Empresa): void {
    const updated: Empresa = {
      ...empresaRef,
      cuilCuit: payload.cuilCuit ?? empresaRef.cuilCuit,
      logoUrl:  payload.logoUrl  ?? empresaRef.logoUrl,
    };
    this.empresaService.updateEmpresa(empresaRef.id!, updated).subscribe({
      next: () => payload.ack?.(true),
      error: () => {
        payload.ack?.(false);
        this.uiDialog.error({ title: 'Error', text: 'No se pudieron guardar los datos de la empresa. Intentá nuevamente.' });
      }
    });
  }

  onVerifCheckout(
    sel: { empresaId: number; planMonths: number; paymentMethod: 'MP' | 'PAYPAL' },
    empresa: Empresa
  ): void {
    const countryCode = this.paisNameToCode(localStorage.getItem('demoPais') ?? 'Argentina');

    const dashboardUrl = `${window.location.origin}/dashboard`;

    if (sel.paymentMethod === 'MP') {
      const payload: CreateVerificacionMpPayload = {
        empresaId: sel.empresaId,
        planMonths: sel.planMonths,
        payerName: empresa.name,
        payerEmail: empresa.email ?? '',
        payerPhone: empresa.phone,
        payerDocument: empresa.cuilCuit ?? undefined,
        countryCode,
        callbackUrl: dashboardUrl
      };
      this.verificacionPaymentService.createMpCheckout(payload, this.userCode).subscribe({
        next: res => {
          if (res.redirectUrl) window.location.href = res.redirectUrl;
        },
        error: () => {
          if (this.verificacionModal) this.verificacionModal.redirecting = false;
          this.uiDialog.error({ title: 'Error', text: 'No se pudo iniciar el pago con Mercado Pago.' });
        }
      });
    } else {
      const payload: CreateVerificacionPayPalPayload = {
        empresaId: sel.empresaId,
        planMonths: sel.planMonths,
        payerName: empresa.name,
        payerEmail: empresa.email ?? '',
        payerPhone: empresa.phone,
        countryCode,
        callbackUrl: dashboardUrl
      };
      this.verificacionPaymentService.createPayPalOrder(payload, this.userCode).subscribe({
        next: res => {
          if (res.approvalUrl) window.location.href = res.approvalUrl;
        },
        error: () => {
          if (this.verificacionModal) this.verificacionModal.redirecting = false;
          this.uiDialog.error({ title: 'Error', text: 'No se pudo iniciar el pago con PayPal.' });
        }
      });
    }
  }

  private paisNameToCode(nombre: string): string {
    switch (nombre.toLowerCase()) {
      case 'argentina': return 'AR';
      case 'uruguay': return 'UY';
      case 'colombia': return 'CO';
      default: return 'AR';
    }
  }

  private limpiarParamsRetornoPago(): void {
    this.route.navigate([], { relativeTo: this.activatedRoute, queryParams: {}, replaceUrl: true });
  }

  private manejarRetornoVerifMp(externalId: string, paymentId?: string): void {
    this.verificacionPaymentService.getStatus(externalId, paymentId).subscribe({
      next: res => {
        if (res.status === 'PAID') {
          this.uiDialog.success({ title: '¡Verificación activada!', text: 'Tu empresa fue verificada exitosamente.' });
          if (this.userCode) this.empresaStore.init(this.userCode);
        } else if (res.status === 'REJECTED') {
          this.uiDialog.error({ title: 'Pago rechazado', text: 'El pago no fue aprobado. Por favor intentá nuevamente.' });
        } else {
          this.uiDialog.success({ title: 'Pago en proceso', text: 'Estamos esperando la confirmación de Mercado Pago. Tu verificación se activará automáticamente al acreditarse.' });
        }
      },
      error: () => this.uiDialog.error({ title: 'No pudimos confirmar el pago', text: 'Si ya pagaste, tu verificación se activará en unos minutos. Si no, contactanos por WhatsApp.' })
    });
  }

  private manejarRetornoVerifPayPal(externalId: string, token: string): void {
    this.verificacionPaymentService.capturePayPal(externalId, token).subscribe({
      next: res => {
        if (res.status === 'PAID') {
          this.uiDialog.success({ title: '¡Verificación activada!', text: 'Tu empresa fue verificada exitosamente.' });
          if (this.userCode) this.empresaStore.init(this.userCode);
        } else {
          this.uiDialog.error({ title: 'Error', text: 'No se pudo confirmar el pago. Contactanos por WhatsApp.' });
        }
      },
      error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo confirmar el pago PayPal.' })
    });
  }

  onVerifIniciada(_ev: EmpresaVerificacion, empresaRef: Empresa): void {
    const idx = this.empresas.findIndex(e => e.id === empresaRef.id);
    if (idx >= 0) {
      this.empresas[idx] = { ...this.empresas[idx], verificacion: { status: 'PENDING_WHATSAPP' } };
      this.updatePaginatedEmpresas();
    }
  }

  eliminarVerificacion(empresa: Empresa, event: Event): void {
    event.stopPropagation();
    this.uiDialog.confirm({
      title: 'Eliminar verificación',
      text: `¿Eliminar la verificación de "${empresa.name}"? La empresa no se elimina.`,
      confirmText: 'Sí, eliminar',
      cancelText: 'No'
    }).then(ok => {
      if (!ok) return;
      const verifId = empresa.verificacion?.id;
      if (!verifId) {
        this.uiDialog.error({ title: 'Error', text: 'No se pudo identificar la verificación.' });
        return;
      }
      this.verifService.eliminar(verifId).subscribe({
        next: () => {
          const idx = this.empresas.findIndex(e => e.id === empresa.id);
          if (idx >= 0) {
            this.empresas[idx] = { ...this.empresas[idx], verificacion: null };
            this.updatePaginatedEmpresas();
          }
        },
        error: () => this.uiDialog.error({ title: 'Error', text: 'No se pudo eliminar la verificación.' })
      });
    });
  }

  isSavingClient = false;
  private reabrirEmpresaModal = false;
  private _reopenListaOnExampleClose = false;
  private _reabrirTareasPanelOnClientesClose = false;
  private _presupuestoGuardadoExitosamente = false;
  // Control de modales para empresa e imagen

  empresaName: string = '';
  empresaPhone: string = '';
  empresaPrefix: string = '+549';
  empresaPhoneInvalid = false;
  empresaPhoneInvalidMsg = '';
  empresaEmail: string = '';
  additionalDetailsEmpresa: string = '';
  empresaWebsite: string = '';
  empresaTikTok: string = '';
  empresaInstagram: string = '';
  empresaFacebook: string = '';
  empresaCuilCuit: string = '';
  clientName: string = '';
  clientContact: string = '';
  clientPrefix: string = '+549';
  clientNumber: string = '';
  phoneNumberInvalid = false;
  phoneNumberInvalidMsg = '';
  clientCuitError = '';
  clientCuitWarning = '';
  empresaCuitError = '';
  empresaCuitWarning = '';
  readonly phoneCountries: PhoneCountry[] = PHONE_COUNTRIES;
  budgetDate: any = '';
  additionalDetailsClient: string = '';

  clientEmail: string = '';
  clientClave: string = '';
  clientDireccion: string = '';
  porcentajeBajar!: any;
  porcentajeSubir!: any ;


  userCode: string = '';
  userData: any | null = null;
  remainingTime: string = '';
  codeExpired = false;
  daysUntilExpiry = 9999;
  bannerDismissed = false;

  showDashboardReactivateModal = false;
  dashReactivateNewCode = '';
  dashReactivateEmail = '';
  dashReactivateLoading = false;
  dashReactivateError = '';

  private expiryPollInterval: ReturnType<typeof setInterval> | null = null;

  @ViewChild('imageInput') imageInput!: ElementRef<HTMLInputElement>;
  @ViewChild('modalImagePreview') modalImagePreview!: ElementRef<HTMLImageElement>;
  @ViewChild('uploadMessage') uploadMessage!: ElementRef<HTMLParagraphElement>;
  @ViewChild(PresupuestosGuardadosComponent) presupuestosGuardadosComponent?: PresupuestosGuardadosComponent;
  imageSelected: boolean = false;

  tareas: Tarea[] = [];
  tareasFiltradas: Tarea[] = [];
  busquedaTareas = '';
  filtroTarea = '';
  filtroTareasDropdownOpen = false;
  rubrosTareas: string[] = [];
  categoriasTareas: string[] = [];

  mostrarTabla: boolean = false;
  showSavedBudgetsPanel: boolean = false;
  showSaveBudgetModal: boolean = false;
  nombrePresupuestoModal = '';
  showTareasPanel: boolean = false;
  fontSizeLista = 12;
  private readonly fontSizeListaMin = 10;
  private readonly fontSizeListaMax = 24;
  activeTaskTab: 'catalogo' | 'personalizadas' = 'catalogo';
  showTareasPersonalizadasPanel: boolean = false;
  showTpEditorModal: boolean = false;
  showTpHero: boolean = localStorage.getItem('tpHeroDismissed') !== 'true';
  tpHeroDontShowAgain: boolean = localStorage.getItem('tpHeroDismissed') === 'true';
  tareasPersonalizadas: TareaPersonalizada[] = [];
  tareaPersonalizadaNotice: { title: string; text?: string } | null = null;
  tpEditingId: number | null = null;
  tpForm = { tarea: '', descripcion: '', costo: 0 };
  tpSubmitted = false;
  tpMostrarImportar: boolean = false;
  tpFiltroCatalogo: string = '';
  private tareaPersonalizadaNoticeTimeout: ReturnType<typeof setTimeout> | null = null;
  tpBusquedaPersonalizada: string = '';
  tareasAgregadas: UserTarea[] = [];
  tareasDelCliente: UserTarea[] = [];
  legacyBudgetTasks: LegacyBudgetTask[] = [];
  showMenuPanel: boolean = false;
  showSocialFields: boolean = false;
  weatherLoading: boolean = false;
  weatherError: string = '';
  pendingSyncSummary: PendingSyncSummary = {
    total: 0,
    empresa: 0,
    cliente: 0,
    userTarea: 0,
    presupuesto: 0,
    calculoMaterial: 0,
    empresaLogo: 0
  };
  currentWeather: { temperature: number; windspeed: number; weathercode: number; location: string } | null = null;
  dailyForecast: { date: Date; max: number; min: number; code: number }[] = [];
  colorSchemeMessageVisible = false;
  readonly defaultColorScheme: ColorScheme = {
    primaryColor: '#409eff',
    secondaryColor: '#deecea',
    accentColor: '#5d8eea',
    textColor: '#0b69a6',
    tableTextColor: '#132d6b'
  };
  colorScheme: ColorScheme = { ...this.defaultColorScheme };
  private readonly colorSchemeStorageKey = 'metroColorScheme';
  colorPickerOpen = false;
  colorPickerTarget: ColorPickerTarget | null = null;
  colorPickerPointerMode: 'square' | 'hue' | null = null;
  colorPickerDraft: ColorPickerDraft = {
    hex: '#ffffff',
    hue: 0,
    saturation: 0,
    value: 1
  };


    tareaSeleccionada: Tarea = {
    tarea: '',
    costo: 0,
    rubro: '',
    categoria: '',
    pais: '',
    descripcion: '',
    descuento: 0,
    area: 1,
    totalCost: 0
  };
  costoModalTexto = '0';

  provincias: Provincia[] = []; // Nuevo
  provinciaSeleccionada: string = '';
  tareasCatalogoBase: Tarea[] = [];

  isContentVisible: boolean = false;
  showAjustesListaInfo: boolean = false;
  tareasAgregadasUser: UserTarea[] = [];
  clientes: Cliente[] = [];

  paginatedClientes: Cliente[] = [];
  currentPage: number = 1;
  itemsPerPage: number = 5;
  totalPages: number = 1;

  tareasCurrentPage: number = 1;
  tareasTotalPages: number = 1;
  readonly TAREAS_PANEL_PAGE_SIZE = 10;
  tareasAgregadasPaginadas: UserTarea[] = [];

  recentTasks: any[] = []; // Property to store the last 10 tasks

  logoUrl: string = '';
  currentEmpresaLogoUrl: string = '';
  empresaLogoUrls: Record<string, string> = {};
  trialMode: boolean = false;
  mensajeBurbuja = '';
  showAnuncioToast = false;
  private readonly ANUNCIO_DISMISSED_KEY = 'metro_anuncio_dismissed';
  // private publicEventSource: EventSource | null = null; // SSE reemplazado por polling
  private mensajeInterval: ReturnType<typeof setInterval> | null = null;
  showPremiumCta: boolean = false;
  totalClientesUsuario: number = 0;
  membershipLimits: MembershipLimits = {
    id: null,
    pais: '',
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
    vip12MaxPresupuestos: 250
  };

  private demoTareasKey(empresaId: number | null | undefined): string {
    return `demoTareasEmpresa_${empresaId ?? 'sinEmpresa'}`;
  }

  private authTareasKey(empresaId: number | null | undefined): string {
    return `authTareasEmpresa_${empresaId ?? 'sinEmpresa'}`;
  }

  private dashboardStateKey(name: string): string {
    return `dashboard:${this.userCode || 'anon'}:${name}`;
  }

  private provinciasCacheKey(pais: string | null | undefined): string {
    return `provincias_${(pais || 'sin-pais').toLowerCase()}`;
  }

  private weatherCacheKey(location: string | null | undefined): string {
    return `weather_${(location || 'sin-ubicacion').toLowerCase()}`;
  }

presupuestoSeleccionado: SavedPresupuesto | null = null;
private presupuestoPendiente: SavedPresupuesto | null = null;
  private viewInitDone = false;
  private pendingPresupuestoId: number | null = null;

  // Variables QR
  qrCode: any = null;
  qrLogoUrlValue: string = '';

  private getStoredAuthTasks(empresaId: number | null | undefined): UserTarea[] {
    const key = this.authTareasKey(empresaId);
    const raw = localStorage.getItem(key);
    if (!raw) {
      return [];
    }

    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  private async getStoredAuthTasksLocal(): Promise<UserTarea[]> {
    if (!this.userCode) {
      return [];
    }

    const indexedTasks = await this.localStore.listUserTareasByUserCode(this.userCode);
    if (indexedTasks.length > 0) {
      return indexedTasks as UserTarea[];
    }

    return this.getStoredAuthTasks(this.selectedEmpresaId?.id);
  }

  private applyCurrentTasks(tareas: UserTarea[]): void {
    this.tareasAgregadas = tareas;
    this.actualizarTablaYStorage();
  }

  private clearVisibleTasks(closePanel = true): void {
    this.tareasAgregadas = [];
    this.tareasAgregadasPaginadas = [];
    this.tareasCurrentPage = 1;
    this.mostrarTabla = false;
    if (closePanel) {
      this.showTareasPanel = false;
    }
    this.presupuestoService.setTareasAgregadas([]);
  }

  private clearEmpresaDependentState(): void {
    this.presupuestoSeleccionado = null;
    this.presupuestoPendiente = null;
    this.currentEmpresaLogoUrl = '';
    // Cerrar el aside y resetear paginación, pero NO limpiar tareas ni cliente.
    // Las tareas pertenecen al cliente, que es independiente de la empresa.
    this.showTareasPanel = false;
    this.tareasCurrentPage = 1;
    this.updatePaginatedTareasPanel();
    localStorage.removeItem('presupuestoCargado');
    localStorage.removeItem('selectedPresupuestoName');
    void this.localStore.removeState('budget:active-preview').catch(() => {});
    if (navigator.onLine) this.authService.saveLastPresupuesto(null).subscribe();
  }

  private empresaLogoKey(empresa: any): string | null {
    const key = empresa?.id ?? empresa?.localId;
    return key != null ? String(key) : null;
  }

  getEmpresaDisplayLogo(empresa: any): string {
    const key = this.empresaLogoKey(empresa);
    return (key && this.empresaLogoUrls[key]) || String(empresa?.logoUrl || '');
  }

  private normalizeEmpresaSelection(empresa: Empresa | number | null | undefined): Empresa | null {
    if (empresa == null) {
      return null;
    }

    if (typeof empresa === 'object') {
      return empresa;
    }

    return this.empresas.find(item => Number(item.id) === Number(empresa)) ?? null;
  }

  private syncPreferencesToServer(): void {
    if (this.trialMode || !this.userCode) return;
    const empresaId = this.selectedEmpresaId?.id ? Number(this.selectedEmpresaId.id) : null;
    const clienteId = this.clienteSeleccionado?.id ? Number(this.clienteSeleccionado.id) : null;
    this.authService.updatePreferences(this.userCode, empresaId, clienteId)
      .pipe(takeUntil(this.destroy$))
      .subscribe();
  }

  private syncSelectedClienteStorage(): void {
    if (this.clienteSeleccionado?.id != null) {
      localStorage.setItem('selectedClienteId', String(this.clienteSeleccionado.id));
      localStorage.setItem('selectedCliente', JSON.stringify(this.clienteSeleccionado));
      this.localStore.setState(this.dashboardStateKey('selectedCliente'), this.clienteSeleccionado);
      return;
    }

    localStorage.removeItem('selectedClienteId');
    localStorage.removeItem('selectedCliente');
    this.localStore.removeState(this.dashboardStateKey('selectedCliente'));
  }

  private syncSelectedEmpresaStorage(empresa: Empresa | null): void {
    if (empresa?.id != null) {
      localStorage.setItem('selectedEmpresaId', String(empresa.id));
      localStorage.setItem('selectedEmpresa', JSON.stringify(empresa));
      this.localStore.setState(this.dashboardStateKey('selectedEmpresa'), empresa);
      return;
    }

    localStorage.removeItem('selectedEmpresaId');
    localStorage.removeItem('selectedEmpresa');
    this.localStore.removeState(this.dashboardStateKey('selectedEmpresa'));
  }

  private finishClientSaveFlow(message: string): void {
    this.clientName = '';
    this.clientContact = '';
    this.clientPrefix = '+549';
    this.clientNumber = '';
    this.phoneNumberInvalid = false;
    this.phoneNumberInvalidMsg = '';
    this.budgetDate = '';
    this.additionalDetailsClient = '';
    this.clientEmail = '';
    this.clientClave = '';
    this.clientCuitError = '';
    this.clientCuitWarning = '';
    this.clientDireccion = '';

    const confirmationMessage = document.getElementById('confirmationMessage');
    if (confirmationMessage) {
      confirmationMessage.style.display = 'block';
      setTimeout(() => confirmationMessage.style.display = 'none', 3000);
    }

    const modal = bootstrap.Modal.getInstance(document.getElementById('clientModal'));
    modal?.hide();
    this.isSavingClient = false;
    this.uiDialog.success({ title: 'Cliente guardado', text: message });
  }

  private applySavedCliente(cliente: Cliente): void {
    const normalized = { ...cliente };
    const index = this.clientes.findIndex(item => item.id === normalized.id);

    if (index >= 0) {
      this.clientes[index] = normalized;
    } else {
      this.clientes = [normalized, ...this.clientes];
    }

    this.updatePaginatedClientes();
    this.totalClientesUsuario = this.trialMode ? this.getDemoClientesCount() : this.totalClientesUsuario + (index >= 0 ? 0 : 1);
    if (this.trialMode) {
      this.clienteSeleccionado = normalized;
      this.syncSelectedClienteStorage();
      return;
    }

    this.clienteStore.select(normalized);
  }

  private applySavedEmpresa(empresa: Empresa): void {
    const normalized = { ...empresa };
    const index = this.empresas.findIndex(item => item.id === normalized.id);
    const isNew = index < 0;

    if (isNew) {
      this.empresas = [...this.empresas, normalized];
    } else {
      this.empresas[index] = normalized;
    }

    this.updatePaginatedEmpresas();

    if (this.trialMode) {
      this.selectedEmpresaId = normalized;
      this.syncSelectedEmpresaStorage(normalized);
      this.cargarDatosEmpresaSeleccionada();
      this.actualizarImagenEmpresa(normalized);
      return;
    }

    // Solo actualizar selección si la empresa ya estaba seleccionada (UPDATE)
    if (!isNew && this.selectedEmpresaId?.id === normalized.id) {
      this.syncSelectedEmpresaStorage(normalized);
      this.empresaStore.select(normalized);
    }
    // Si es nueva (CREATE): solo aparece en la lista, el usuario la elige manualmente
  }

  private removeClienteFromState(id: number): void {
    this.clientes = this.clientes.filter(cliente => cliente.id !== id);

    if (this.clienteSeleccionado?.id === id) {
      this.clienteSeleccionado = null;
      this.syncSelectedClienteStorage();
      localStorage.removeItem('selectedTareas');
      localStorage.removeItem('presupuestoCargado');
      localStorage.removeItem('selectedPresupuestoName');
      this.presupuestoSeleccionado = null;
      if (navigator.onLine) this.authService.saveLastPresupuesto(null).subscribe();
    }

    if (this.paginatedClientes.length === 1 && this.currentPage > 1) {
      this.currentPage--;
    }

    this.updatePaginatedClientes();
    this.totalClientesUsuario = this.trialMode ? this.getDemoClientesCount() : Math.max(0, this.totalClientesUsuario - 1);
  }

  private removeEmpresaFromState(id: number): void {
    this.empresas = this.empresas.filter(empresa => empresa.id !== id);

    if (this.selectedEmpresaId?.id === id) {
      if (this.trialMode) {
        this.selectedEmpresaId = this.empresas[0] ?? null;
        this.syncSelectedEmpresaStorage(this.selectedEmpresaId);
        this.cargarDatosEmpresaSeleccionada();
        void this.actualizarImagenEmpresa(this.selectedEmpresaId);
        this.loadDemoClientesGlobales();
      } else {
        this.selectedEmpresaId = null;
        this.clienteSeleccionado = null;
        this.syncSelectedClienteStorage();
        this.clientes = [];
        localStorage.removeItem('selectedEmpresaId');
        localStorage.removeItem('selectedEmpresa');
        localStorage.removeItem('selectedTareas');
        localStorage.removeItem('presupuestoCargado');
        localStorage.removeItem('selectedPresupuestoName');
        this.presupuestoSeleccionado = null;
        if (navigator.onLine) this.authService.saveLastPresupuesto(null).subscribe();
        this.cargarDatosEmpresaSeleccionada();
        this.actualizarImagenEmpresa(null);
        this.updatePaginatedClientes();
      }
    }

    if (this.paginatedEmpresas.length === 1 && this.currentEmpresaPage > 1) {
      this.currentEmpresaPage--;
    }

    this.updatePaginatedEmpresas();
  }

  private cacheProvincias(pais: string, provincias: Provincia[]): void {
    localStorage.setItem(this.provinciasCacheKey(pais), JSON.stringify(provincias));
  }

  private getCachedProvincias(pais: string | null | undefined): Provincia[] {
    if (!pais) {
      return [];
    }

    try {
      const raw = localStorage.getItem(this.provinciasCacheKey(pais));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private cacheWeather(location: string, payload: {
    currentWeather: { temperature: number; windspeed: number; weathercode: number; location: string } | null;
    dailyForecast: { date: Date; max: number; min: number; code: number }[];
  }): void {
    localStorage.setItem(this.weatherCacheKey(location), JSON.stringify(payload));
  }

  private getCachedWeather(location: string | null | undefined): {
    currentWeather: { temperature: number; windspeed: number; weathercode: number; location: string } | null;
    dailyForecast: { date: Date; max: number; min: number; code: number }[];
  } | null {
    if (!location) {
      return null;
    }

    try {
      const raw = localStorage.getItem(this.weatherCacheKey(location));
      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw);
      return {
        currentWeather: parsed.currentWeather ?? null,
        dailyForecast: Array.isArray(parsed.dailyForecast)
          ? parsed.dailyForecast.map((item: any) => ({
              date: new Date(item.date),
              max: item.max,
              min: item.min,
              code: item.code
            }))
          : []
      };
    } catch {
      return null;
    }
  }

private async resolveEmpresaLogoUrl(empresa: any): Promise<string> {
    if (!empresa) {
      return '';
    }

    const directLogo = String(empresa.logoUrl || '');
    if (directLogo.startsWith('data:image/')) {
      return directLogo;
    }

    const localLogo = await this.localStore.getEmpresaLogoUrl({
      empresaId: Number(empresa.id),
      userCode: empresa.userCode || this.userCode,
      currentLogoUrl: directLogo
    });

    return localLogo || directLogo;
  }

  private _empresaLogoListToken: symbol | null = null;

  private async refreshEmpresaLogoUrls(empresas: Empresa[]): Promise<void> {
    if (!empresas.length) {
      this.empresaLogoUrls = {};
      return;
    }

    const token = Symbol();
    this._empresaLogoListToken = token;

    const entries = await Promise.all(
      empresas.map(async empresa => {
        const key = this.empresaLogoKey(empresa);
        const resolved = await this.resolveEmpresaLogoUrl(empresa);
        return [key, resolved || String(empresa?.logoUrl || '')] as const;
      })
    );

    if (this._empresaLogoListToken !== token) return;

    const next: Record<string, string> = {};
    for (const [key, logo] of entries) {
      if (key) {
        next[key] = logo;
      }
    }

    this.empresaLogoUrls = next;
  }

  // Reemplazado por EmpresaStore + ClienteStore + UserTareaStore (liveQuery reactivo)

  private applyImageUrl(url: string): void {
    this.logoUrl = url;
    if (this.empresaEditId) {
      this.currentEmpresaLogoUrl = url;
    }

    if (this.selectedEmpresaId && this.empresaEditId !== null && this.empresaEditId === this.selectedEmpresaId.id) {
      this.selectedEmpresaId = {
        ...this.selectedEmpresaId,
        logoUrl: url
      };
      localStorage.setItem('selectedEmpresa', JSON.stringify(this.selectedEmpresaId));
      localStorage.setItem('selectedEmpresaId', String(this.selectedEmpresaId.id));
      const logoKey = this.empresaLogoKey(this.selectedEmpresaId);
      if (logoKey) {
        this.empresaLogoUrls = {
          ...this.empresaLogoUrls,
          [logoKey]: url
        };
      }

      if (this.trialMode) {
        const demoEmpresasRaw = localStorage.getItem('demoEmpresas');
        const demoEmpresas = demoEmpresasRaw ? JSON.parse(demoEmpresasRaw) : [];
        const idx = demoEmpresas.findIndex((empresa: any) => empresa.id === this.selectedEmpresaId?.id);
        if (idx !== -1) {
          demoEmpresas[idx] = {
            ...demoEmpresas[idx],
            logoUrl: url
          };
          localStorage.setItem('demoEmpresas', JSON.stringify(demoEmpresas));
        }
      }
    }

    const modalPreview = this.modalImagePreview?.nativeElement as HTMLImageElement | undefined;
    if (modalPreview) {
      modalPreview.src = url;
      modalPreview.style.display = 'block';
    }

    // Solo actualizar la imagen visible del dashboard cuando editamos la empresa seleccionada,
    // no cuando creamos una empresa nueva (empresaEditId === null en ese caso)
    if (this.empresaEditId !== null && this.selectedEmpresaId && this.empresaEditId === this.selectedEmpresaId.id) {
      const mainPreview = document.getElementById('fixedImageIcon') as HTMLImageElement;
      const mainPreview2 = document.getElementById('fixedImageIconmodal') as HTMLImageElement;
      if (mainPreview) {
        mainPreview.src = url;
        mainPreview.style.display = 'block';
      }
      if (mainPreview2) {
        mainPreview2.src = url;
        mainPreview2.style.display = 'block';
      }
    }

    if (this.uploadMessage) {
      this.uploadMessage.nativeElement.style.display = 'block';
    }
  }



  readonly empresaStore = inject(EmpresaStore);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly pdfAbreviaturas = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  private pdfSincronizando = false;
  private pdfPendiente = false;
  private pdfSub: Subscription | null = null;
  private pdfInterval: ReturnType<typeof setInterval> | null = null;
  private pdfAvisoTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onPdfVisibilidad = () => {
    if (document.visibilityState === 'visible') this.sincronizarPdf();
  };
  private readonly onPdfFoco = () => this.sincronizarPdf();

  pdfActual = signal<PdfActual>({ pais: '', info: { existe: false }, version: '', estado: 'inicial' });
  pdfAvisoActualizado = signal(false);
  pdfModalAbierto = signal(false);
  pdfDescargando = signal(false);
  pdfDisponible = computed(() => this.pdfActual().estado === 'ok');
  pdfBotonEtiqueta = computed(() => {
    const i = this.pdfActual().info;
    return i.existe && i.mes && i.anio ? `${this.pdfAbreviaturas[i.mes - 1]}/${i.anio}` : '';
  });
  pdfTitulo = computed(() => {
    const i = this.pdfActual().info;
    return i.existe && i.etiqueta ? i.etiqueta : '';
  });
  pdfNombreDescarga = computed(() => {
    const i = this.pdfActual().info;
    return i.existe && i.mes && i.anio ? `PDF-Valor-Vivienda-${this.pdfAbreviaturas[i.mes - 1]}${i.anio}.pdf` : 'PDF-Valor-Vivienda.pdf';
  });
  pdfVisorUrl = computed<SafeResourceUrl | null>(() => {
    const a = this.pdfActual();
    return a.estado === 'ok'
      ? this.sanitizer.bypassSecurityTrustResourceUrl(`${this.adminService.urlPdfMensual(a.pais, a.version)}#navpanes=0`)
      : null;
  });

  readonly clienteStore = inject(ClienteStore);
  readonly userTareaStore = inject(UserTareaStore);
  readonly presupuestoStore = inject(PresupuestoStore);

  constructor(
    private authService: AuthService,
    private route:Router,
    private tareaService: TareaService,
    private provinciaService: ProvinciaService,
    private userTareaService: UserTareaService,
    private presupuestoService: PresupuestoService,
    private empresaService: EmpresaService,
    private clienteService: ClienteService,
    private membershipLimitsService: MembershipLimitsService,
    private ajustePrecioService: AjustePrecioService,
    private http: HttpClient,
    readonly offlineSync: OfflineSyncService,
    readonly offlineStatus: OfflineStatusService,
    private localStore: OfflineLocalStoreService,
    private tpService: TareaPersonalizadaService,
    private appToast: AppToastService,
    private uiDialog: UiDialogService,
    private budgetService: BudgetService,
    private activatedRoute: ActivatedRoute,
    private precioMaterialService: PrecioMaterialService,
    private adminService: AdminService,
    private verifService: EmpresaVerificacionService,
    private verificacionPaymentService: VerificacionPaymentService,
    private cdr: ChangeDetectorRef
  ) {
    // Sync empresas IDB → lista local + paginación
    effect(() => {
      if (this.trialMode) return;
      this.empresas = this.empresaStore.empresas();
      this.updatePaginatedEmpresas();
      void this.refreshEmpresaLogoUrls(this.empresas);
    });

    // Sync empresa seleccionada → formulario + imagen
    effect(() => {
      if (this.trialMode) return;
      const empresa = this.empresaStore.selected();
      if (this.presupuestoSeleccionado) return;
      // Guard: si localStorage no tiene selectedEmpresaId, el store puede tener dato stale
      // (race condition IDB tras quitar carga) → no aplicar el valor del store
      const lsEmpresaId = localStorage.getItem('selectedEmpresaId');
      const resolvedEmpresa = lsEmpresaId ? empresa : null;
      this.selectedEmpresaId = resolvedEmpresa;
      this.cargarDatosEmpresaSeleccionada();
      void this.actualizarImagenEmpresa(resolvedEmpresa);
    });

    // Sync clientes IDB → lista local + paginación
    effect(() => {
      if (this.trialMode) return;
      this.clientes = this.clienteStore.clientes();
      this.updatePaginatedClientes();
    });

    // Sync cliente seleccionado → estado local + presupuesto pendiente
    effect(() => {
      if (this.trialMode) return;
      const storeCliente = this.clienteStore.selected();
      // No sobreescribir cliente cuando hay presupuesto cargado
      if (!this.presupuestoSeleccionado) {
        // Guard: si localStorage no tiene selectedCliente, el store puede tener dato stale
        // (race condition IDB tras quitar carga) → no aplicar el valor del store
        const lsClienteId = localStorage.getItem('selectedClienteId');
        this.clienteSeleccionado = lsClienteId ? storeCliente : null;
      }
      if (!storeCliente || !this.presupuestoPendiente) return;
      const mismoCliente =
        this.presupuestoPendiente.cliente?.id &&
        this.presupuestoPendiente.cliente.id === storeCliente.id;
      if (mismoCliente) {
        void this.aplicarPresupuestoGuardado(this.presupuestoPendiente, {
          scrollToTable: false, useStoredBaseline: true
        });
        this.presupuestoPendiente = null;
      }
    });

    // Sync user-tareas IDB → tareasAgregadas (solo modo autenticado)
    effect(() => {
      if (this.trialMode) return;
      const storeTareas = this.userTareaStore.tareas();
      if (this.presupuestoSeleccionado) {
        // Modo presupuesto: solo agregar tareas verdaderamente nuevas (post-baseline)
        const existingInPresupuesto = new Set(this.tareasAgregadas.map(t => t.id));
        const trulyNew = storeTareas.filter(t =>
          t.id &&
          !this.presupuestoModeBaselineIds.has(t.id) &&
          !existingInPresupuesto.has(t.id)
        );
        /*console.log('[PRESUPUESTO] UserTareaStore effect en modo presupuesto', {
          storeTareas: storeTareas.length,
          baselineIds: [...this.presupuestoModeBaselineIds],
          existingInPresupuesto: [...existingInPresupuesto],
          trulyNew: trulyNew.map(t => ({ id: t.id, tarea: t.tarea }))
        });*/
        if (trulyNew.length > 0) {
          this.tareasAgregadas = [...this.tareasAgregadas, ...trulyNew];
          this.mostrarTabla = true;
          this.presupuestoService.setTareasAgregadas(this.tareasAgregadas);
          this.updatePaginatedTareasPanel();
        }
        return;
      }
      this.tareasAgregadas = [...storeTareas];
      this.mostrarTabla = this.tareasAgregadas.length > 0;
      this.presupuestoService.setTareasAgregadas(this.tareasAgregadas);
      this.updatePaginatedTareasPanel();
      if (this.userCode) {
        void this.userTareaService.cacheUserTareas(
          `user:${this.userCode}`, this.tareasAgregadas
        ).catch(() => {});
      }
    });

    // Restaura presupuesto cross-device cuando IDB se puebla tras fetchBackend
    effect(() => {
      const list = this.presupuestoStore.presupuestos();
      if (!this.pendingPresupuestoId || list.length === 0) return;
      const found = list.find(p => p.id === this.pendingPresupuestoId);
      if (!found) return;
      this.pendingPresupuestoId = null;
      if (!this.presupuestoSeleccionado) {
        void this.cargarPresupuestoDesdeLista(found);
      }
    }, { allowSignalWrites: false });
  }

  ngOnInit(): void {
    this.loadLegacyBudgetList();
    this.initSession();
    this.cargarMensajeDashboard();
    this.iniciarSincronizacionPdf();
    // this.suscribirMensajePublico(); // SSE reemplazado por polling
    this.iniciarPollingMensaje();
    this.iniciarDemoOnboarding();
    this.initPremiumCtaVisibility();
    this.maybeStartDashboardTour();
    this.activatedRoute.queryParams.pipe(takeUntil(this.destroy$)).subscribe(params => {
      if (this.trialMode && params['openMembership'] === 'true') {
        setTimeout(() => this.abrirModalPlanes(), 0);
      }
      const verifExt = params['verif_ext'];
      const verifPid = params['payment_id'];
      if (verifExt) {
        this.limpiarParamsRetornoPago();
        setTimeout(() => this.manejarRetornoVerifMp(verifExt, verifPid), 500);
      }
      const ppExt = params['verif_pp_ext'];
      const ppToken = params['token'];
      if (ppExt && ppToken) {
        this.limpiarParamsRetornoPago();
        setTimeout(() => this.manejarRetornoVerifPayPal(ppExt, ppToken), 500);
      }
    });
    this.loadRecentTasks();
    this.refreshPendingSyncSummary();
    this.restorePendingBudget();
    this.initUiState();
    this.tareaService.tareasPaisChanged$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.obtenerTareas();
    });
    if (this.trialMode) return;
    // Los stores reaccionan a IDB via liveQuery desde el primer momento.
    // HTTP corre en background y actualiza IDB; los effects sincronizan al componente.
    if (this.userCode) {
      this.empresaStore.init(this.userCode);
    }
  }

  comenzarDemoTour(): void {
    this.setTourOverlayActive(true);
    this.demoTourAutomationInProgress = false;
    this.demoTourFlow = 'general';
    this.activeDemoTourSteps = this.demoTourSteps;
    this.showDemoTourWelcome = false;
    this.showDemoTourStep = true;
    this.demoTourIndex = 0;
    this.updateDemoTourTarget();
  }

  avanzarArchiIntro(): void {
    if (this.archiIntroIndex < this.archiIntroScenes.length - 1) {
      this.archiIntroSceneVisible = false;
      this.archiIntroIndex += 1;
      setTimeout(() => this.archiIntroSceneVisible = true, 40);
      return;
    }

    this.finalizarArchiIntro();
  }

  cerrarArchiIntro(): void {
    this.finalizarArchiIntro();
  }

  private iniciarDemoOnboarding(): void {
    if (!this.trialMode) {
      this.setTourOverlayActive(false);
      return;
    }

    const introDismissed = localStorage.getItem(this.archiIntroStorageKey) === 'true';
    const introShownThisSession = sessionStorage.getItem(this.archiIntroSessionKey) === 'true';

    if (!introDismissed && !introShownThisSession) {
      sessionStorage.setItem(this.archiIntroSessionKey, 'true');
      this.setTourOverlayActive(true);
      this.showArchiIntro = true;
      this.archiIntroIndex = 0;
      this.archiIntroSceneVisible = true;
      return;
    }

    if (sessionStorage.getItem('demoTourBubbleDismissed_v1') !== 'true') {
      this.setTourOverlayActive(true);
      this.showDemoTourWelcome = true;
      return;
    }

    this.setTourOverlayActive(false);
  }

  private finalizarArchiIntro(): void {
    if (this.archiIntroDontShowAgain) {
      localStorage.setItem(this.archiIntroStorageKey, 'true');
    }

    this.showArchiIntro = false;
    this.archiIntroSceneVisible = true;
    this.setTourOverlayActive(true);
    this.showDemoTourWelcome = true;
  }

  private setTourOverlayActive(active: boolean): void {
    window.dispatchEvent(new CustomEvent('metro-tour-state', { detail: { active } }));
  }

  avanzarDemoTour(delta: number): void {
    if (this.demoTourAutomationInProgress) {
      return;
    }

    if (this.demoTourFlow === 'panel-tareas' && delta > 0) {
      this.avanzarTourPanelTareasManualmente();
      return;
    }

    if (this.demoTourFlow === 'empresa' && delta > 0) {
      this.avanzarTourEmpresaManualmente();
      return;
    }

    if (this.demoTourFlow === 'personalizadas' && delta > 0) {
      this.avanzarTourTareasPersonalizadasManualmente();
      return;
    }

    if (this.demoTourFlow === 'presupuesto' && delta > 0) {
      this.avanzarTourPresupuestoManualmente();
      return;
    }

    if (this.demoTourFlow === 'cliente' && delta > 0) {
      this.avanzarTourClienteManualmente();
      return;
    }

    this.demoTourIndex = Math.max(0, Math.min(this.activeDemoTourSteps.length - 1, this.demoTourIndex + delta));
    this.updateDemoTourTarget();
  }

  abrirComoUsarMetro(): void {
    const modalElement = document.getElementById('comoUsarMetroModal');
    if (modalElement) {
      bootstrap.Modal.getOrCreateInstance(modalElement).show();
    }
  }

  iniciarTourCompletoDesdeAyuda(): void {
    this.cerrarComoUsarMetro();
    setTimeout(() => this.comenzarDemoTour(), 250);
  }

  iniciarTourPanelTareas(): void {
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      // El recorrido queda detenido hasta que el usuario pulse una flecha.
      this.demoTourAutomationInProgress = false;
      this.demoTourFlow = 'panel-tareas';
      this.activeDemoTourSteps = this.taskPanelTourSteps;
      this.activeTaskTab = 'catalogo';
      this.showTareasPanel = false;
      this.showDemoTourWelcome = false;
      this.showDemoTourStep = true;
      this.demoTourIndex = 0;
      this.updateDemoTourTarget();
    }, 250);
  }

  iniciarTourEmpresa(): void {
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.demoTourAutomationInProgress = false;
      this.demoTourFlow = 'empresa';
      this.activeDemoTourSteps = this.companyTourSteps;
      this.showTareasPanel = false;
      this.showDemoTourWelcome = false;
      this.showDemoTourStep = true;
      this.demoTourIndex = 0;
      this.updateDemoTourTarget();
    }, 250);
  }

  iniciarTourTareasPersonalizadas(): void {
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.demoTourAutomationInProgress = false;
      this.demoTourFlow = 'personalizadas';
      this.activeDemoTourSteps = this.customTaskTourSteps;
      this.activeTaskTab = 'catalogo';
      this.showTpEditorModal = false;
      this.showDemoTourWelcome = false;
      this.showDemoTourStep = true;
      this.demoTourIndex = 0;
      this.updateDemoTourTarget();
    }, 250);
  }

  iniciarTourPresupuesto(): void {
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.demoTourAutomationInProgress = false;
      this.demoTourFlow = 'presupuesto';
      this.activeDemoTourSteps = this.budgetTourSteps;
      this.showTareasPanel = false;
      this.showDemoTourWelcome = false;
      this.showDemoTourStep = true;
      this.demoTourIndex = 0;
      this.updateDemoTourTarget();
    }, 250);
  }

  iniciarTourCrearPresupuesto(): void {
    this.dashboardTourFlow = 'crear';
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.showDashboardTour = true;
      this.dashboardTourIndex = 0;
      this.updateDashboardTourTarget();
    }, 250);
  }

  iniciarTourCargarPresupuesto(): void {
    if (!this.budgetService.presupuestosActuales?.length) {
      this.uiDialog.info({ title: 'Se necesitan presupuestos guardados', text: 'Para este tour necesitás tener al menos un presupuesto guardado en el Gestor.' });
      return;
    }
    this.dashboardTourFlow = 'cargar';
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.showDashboardTour = true;
      this.dashboardTourIndex = 0;
      this.updateDashboardTourTarget();
    }, 250);
  }

  iniciarTourQuitarCarga(): void {
    if (!this.presupuestoSeleccionado) {
      this.uiDialog.info({ title: 'Se necesita un presupuesto cargado', text: 'Para este tour necesitás tener un presupuesto cargado actualmente. Usá el tour "Cargar presupuesto" primero.' });
      return;
    }
    this.dashboardTourFlow = 'quitar';
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.showDashboardTour = true;
      this.dashboardTourIndex = 0;
      this.updateDashboardTourTarget();
    }, 250);
  }

  iniciarTourActualizarPresupuesto(): void {
    if (!this.budgetService.presupuestosActuales?.length) {
      this.uiDialog.info({ title: 'Se necesitan presupuestos guardados', text: 'Para este tour necesitás tener al menos un presupuesto guardado en el Gestor.' });
      return;
    }
    this.dashboardTourFlow = 'actualizar';
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.showDashboardTour = true;
      this.dashboardTourIndex = 0;
      this.updateDashboardTourTarget();
    }, 250);
  }

  iniciarTourCliente(): void {
    this.cerrarComoUsarMetro();
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.demoTourAutomationInProgress = false;
      this.demoTourFlow = 'cliente';
      this.activeDemoTourSteps = this.clientTourSteps;
      this.showTareasPanel = false;
      this.showDemoTourWelcome = false;
      this.showDemoTourStep = true;
      this.demoTourIndex = 0;
      this.updateDemoTourTarget();
    }, 250);
  }

  cerrarDemoTour(): void {
    const tourFlow = this.demoTourFlow;
    this.showDemoTourWelcome = false;
    this.showDemoTourStep = false;
    this.demoTourAutomationInProgress = false;
    this.demoTourFlow = 'general';
    this.activeDemoTourSteps = this.demoTourSteps;
    this.demoTourBubbleStyle = {};
    this.demoTourSpotlightStyle = {};
    this.demoTourBubblePlacement = 'below';
    this.demoTourPositionReady = false;
    if (this.demoTourPositionTimer) {
      clearTimeout(this.demoTourPositionTimer);
      this.demoTourPositionTimer = null;
    }
    if (this.demoTourAutomationTimer) {
      clearTimeout(this.demoTourAutomationTimer);
      this.demoTourAutomationTimer = null;
    }
    if (tourFlow === 'personalizadas') {
      this.cerrarTpEditor();
    }
    if (tourFlow === 'cliente') {
      this.cerrarModalClienteParaTour();
    }
    this.setTourOverlayActive(false);
    sessionStorage.setItem('demoTourBubbleDismissed_v1', 'true');
  }

  private updateDemoTourTarget(): void {
    this.demoTourPositionReady = false;
    const targetId = this.activeDemoTourSteps[this.demoTourIndex]?.target;
    const target = targetId ? document.getElementById(targetId) : null;
    target?.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });

    if (this.demoTourPositionTimer) {
      clearTimeout(this.demoTourPositionTimer);
    }
    this.demoTourPositionTimer = setTimeout(() => {
      this.demoTourPositionTimer = null;
      this.positionDemoTourBubble();
    }, target ? 350 : 0);
  }

  @HostListener('window:resize')
  @HostListener('window:scroll')
  repositionDemoTour(): void {
    if (this.showDemoTourStep && this.demoTourPositionReady) {
      this.positionDemoTourBubble();
    }
  }

  private positionDemoTourBubble(): void {
    if (!this.showDemoTourStep) {
      return;
    }

    const targetId = this.activeDemoTourSteps[this.demoTourIndex]?.target;
    if (!targetId) {
      this.demoTourBubblePlacement = 'centered';
      this.demoTourBubbleStyle = {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)'
      };
      this.demoTourSpotlightStyle = {};
      this.demoTourPositionReady = true;
      return;
    }

    const target = document.getElementById(targetId);
    if (!target) {
      return;
    }

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const bubbleWidth = Math.min(360, viewportWidth - 32);
    const targetRect = target.getBoundingClientRect();
    const bubbleElement = document.querySelector('.demo-tour-bubble') as HTMLElement | null;
    const bubbleHeight = bubbleElement?.offsetHeight ?? 250;
    const canFitBelow = viewportHeight - targetRect.bottom - 16 >= bubbleHeight;
    const showBelow = canFitBelow || targetRect.top - 16 < bubbleHeight;
    const top = showBelow
      ? Math.min(targetRect.bottom + 16, viewportHeight - bubbleHeight - 16)
      : Math.max(16, targetRect.top - bubbleHeight - 16);
    const left = Math.max(
      16,
      Math.min(targetRect.left + targetRect.width / 2 - bubbleWidth / 2, viewportWidth - bubbleWidth - 16)
    );

    this.demoTourBubblePlacement = showBelow ? 'below' : 'above';
    this.demoTourBubbleStyle = {
      top: `${Math.max(16, top)}px`,
      left: `${left}px`,
      width: `${bubbleWidth}px`,
      transform: 'none'
    };
    this.demoTourSpotlightStyle = {
      top: `${Math.max(8, targetRect.top - 8)}px`,
      left: `${Math.max(8, targetRect.left - 8)}px`,
      width: `${targetRect.width + 16}px`,
      height: `${targetRect.height + 16}px`
    };
    this.demoTourPositionReady = true;
  }

  // ===== TOUR PRESUPUESTO (guardar/cargar/editar) =====
  avanzarDashboardTour(delta: number): void {
    if (this.demoTourAutomationInProgress) return;
    if (!this.showDashboardTour) return;
    if (delta > 0) {
      if (this.dashboardTourFlow === 'cargar')     { this.avanzarTourCargarManualmente();     return; }
      if (this.dashboardTourFlow === 'quitar')     { this.avanzarTourQuitarManualmente();     return; }
      if (this.dashboardTourFlow === 'actualizar') { this.avanzarTourActualizarManualmente(); return; }
      this.avanzarTourCrearManualmente();
      return;
    }

    if (this.dashboardTourFlow === 'crear') {
      if (this.dashboardTourIndex === 1) {
        this.cerrarModalDashboardTour('listaEmpresasModal', 0);
        return;
      }
      if (this.dashboardTourIndex === 3) {
        this.cerrarModalDashboardTour('listaClientesModal', 2);
        return;
      }
      if (this.dashboardTourIndex === 7) {
        this.closeSaveBudgetModal();
        this.mostrarPasoDashboardTour(6);
        return;
      }
    }

    this.dashboardTourIndex = Math.max(0, this.dashboardTourIndex - 1);
    this.updateDashboardTourTarget();
  }

  cerrarDashboardTour(): void {
    this.showDashboardTour = false;
    this.dashboardTourFlow = null;
    this.demoTourAutomationInProgress = false;
    if (this.demoTourAutomationTimer) {
      clearTimeout(this.demoTourAutomationTimer);
      this.demoTourAutomationTimer = null;
    }
    this.closeSaveBudgetModal();
    this.ocultarModalDashboardTour('listaEmpresasModal');
    this.ocultarModalDashboardTour('listaClientesModal');
    if (this.showSavedBudgetsPanel) this.toggleSavedBudgetsPanel();
    this.dashboardTourBubbleStyle = {};
    this.dashboardTourSpotlightStyle = {};
    this.dashboardTourBubblePlacement = 'below';
    this.dashboardTourPositionReady = false;
    if (this.dashboardTourPositionTimer) {
      clearTimeout(this.dashboardTourPositionTimer);
      this.dashboardTourPositionTimer = null;
    }
    this.setTourOverlayActive(false);
  }

  private mostrarPasoDashboardTour(index: number): void {
    this.dashboardTourPositionReady = false;
    this.dashboardTourIndex = index;
    this.showDashboardTour = true;
    setTimeout(() => this.updateDashboardTourTarget(), 0);
  }

  // ── Flows ──────────────────────────────────────────────────────────

  private avanzarTourCrearManualmente(): void {
    switch (this.dashboardTourIndex) {
      case 0: this.abrirEmpresaParaTour(1); return;
      case 1: this.cerrarModalDashboardTour('listaEmpresasModal', 2); return;
      case 2: this.abrirClienteParaTour(3); return;
      case 3: this.cerrarModalDashboardTour('listaClientesModal', 4); return;
      case 5: this.abrirPanelParaTour(6); return;
      case 6: this.abrirGuardarParaTour(7); return;
      case 7:
        this.closeSaveBudgetModal();
        this.mostrarPasoDashboardTour(8);
        return;
      default:
        this.dashboardTourIndex = Math.min(this.crearTourSteps.length - 1, this.dashboardTourIndex + 1);
        this.updateDashboardTourTarget();
    }
  }

  private avanzarTourCargarManualmente(): void {
    switch (this.dashboardTourIndex) {
      case 0: this.abrirGestorParaTour(1); return;
      default:
        this.dashboardTourIndex = Math.min(this.cargarTourSteps.length - 1, this.dashboardTourIndex + 1);
        this.updateDashboardTourTarget();
    }
  }

  private avanzarTourQuitarManualmente(): void {
    switch (this.dashboardTourIndex) {
      case 0: this.abrirPanelParaTour(1); return;
      default:
        this.dashboardTourIndex = Math.min(this.quitarTourSteps.length - 1, this.dashboardTourIndex + 1);
        this.updateDashboardTourTarget();
    }
  }

  private avanzarTourActualizarManualmente(): void {
    switch (this.dashboardTourIndex) {
      case 0: this.abrirGestorParaTour(1);  return;
      case 2: this.abrirPanelParaTour(3);   return;
      case 4: this.abrirGuardarParaTour(5); return;
      default:
        this.dashboardTourIndex = Math.min(this.actualizarTourSteps.length - 1, this.dashboardTourIndex + 1);
        this.updateDashboardTourTarget();
    }
  }

  // ── Acciones genéricas ─────────────────────────────────────────────

  private abrirEmpresaParaTour(nextStep: number): void {
    const button = document.getElementById('demoTourOpenCompanyButton') as HTMLButtonElement | null;
    if (!button) { this.mostrarPasoDashboardTour(nextStep); return; }
    this.demoTourAutomationInProgress = true;
    this.showDashboardTour = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoDashboardTour(nextStep);
    }, 800);
  }

  private abrirClienteParaTour(nextStep: number): void {
    const button = document.getElementById('demoTourOpenClientButton') as HTMLButtonElement | null;
    if (!button) { this.mostrarPasoDashboardTour(nextStep); return; }
    this.demoTourAutomationInProgress = true;
    this.showDashboardTour = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoDashboardTour(nextStep);
    }, 800);
  }

  private cerrarModalDashboardTour(modalId: string, nextStep: number): void {
    this.demoTourAutomationInProgress = true;
    this.showDashboardTour = false;
    const modal = document.getElementById(modalId);
    (window as any).bootstrap?.Modal?.getInstance(modal)?.hide();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoDashboardTour(nextStep);
    }, 400);
  }

  private ocultarModalDashboardTour(modalId: string): void {
    const modal = document.getElementById(modalId);
    (window as any).bootstrap?.Modal?.getInstance(modal)?.hide();
  }

  private abrirPanelParaTour(nextStep: number): void {
    this.demoTourAutomationInProgress = true;
    this.showDashboardTour = false;
    if (!this.showTareasPanel) {
      const btn = document.getElementById('demoTourPanelOpenButton') as HTMLButtonElement | null;
      btn?.click();
    }
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoDashboardTour(nextStep);
    }, 500);
  }

  private abrirGuardarParaTour(nextStep: number): void {
    this.demoTourAutomationInProgress = true;
    this.showDashboardTour = false;
    // El tutorial solo muestra la ventana; nunca debe depender de las
    // validaciones ni ejecutar una operación real de guardado.
    this.nombrePresupuestoModal = '';
    this._presupuestoGuardadoExitosamente = false;
    this.showSaveBudgetModal = true;
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoDashboardTour(nextStep);
    }, 500);
  }

  private abrirGestorParaTour(nextStep: number): void {
    this.demoTourAutomationInProgress = true;
    this.showDashboardTour = false;
    this.closeSaveBudgetModal();
    setTimeout(() => {
      if (!this.showSavedBudgetsPanel) this.toggleSavedBudgetsPanel();
      this.demoTourAutomationTimer = setTimeout(() => {
        this.demoTourAutomationTimer = null;
        this.demoTourAutomationInProgress = false;
        this.mostrarPasoDashboardTour(nextStep);
      }, 500);
    }, 300);
  }

  @HostListener('window:resize')
  @HostListener('window:scroll')
  repositionDashboardTour(): void {
    if (this.showDashboardTour && this.dashboardTourPositionReady) {
      this.positionDashboardTourBubble();
    }
  }

  private maybeStartDashboardTour(): void {
    if (sessionStorage.getItem('metroDashboardTourPending') !== 'true') return;
    sessionStorage.removeItem('metroDashboardTourPending');
    setTimeout(() => {
      this.setTourOverlayActive(true);
      this.showDashboardTour = true;
      this.dashboardTourIndex = 0;
      this.updateDashboardTourTarget();
    }, 350);
  }

  private updateDashboardTourTarget(): void {
    this.dashboardTourPositionReady = false;
    const targetId = this.dashboardTourSteps[this.dashboardTourIndex]?.target;
    const target = targetId ? document.getElementById(targetId) : null;
    target?.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });

    if (this.dashboardTourPositionTimer) clearTimeout(this.dashboardTourPositionTimer);
    this.dashboardTourPositionTimer = setTimeout(() => {
      this.dashboardTourPositionTimer = null;
      this.positionDashboardTourBubble();
    }, target ? 350 : 0);
  }

  private positionDashboardTourBubble(): void {
    if (!this.showDashboardTour) return;

    const targetId = this.dashboardTourSteps[this.dashboardTourIndex]?.target;
    if (!targetId) {
      this.dashboardTourBubblePlacement = 'centered';
      this.dashboardTourBubbleStyle = { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };
      this.dashboardTourSpotlightStyle = {};
      this.dashboardTourPositionReady = true;
      return;
    }

    const target = document.getElementById(targetId);
    if (!target) return;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const bubbleWidth = Math.min(360, viewportWidth - 32);
    const targetRect = target.getBoundingClientRect();
    const bubbleElement = document.querySelector('.dashboard-tour-bubble') as HTMLElement | null;
    const bubbleHeight = bubbleElement?.offsetHeight ?? 250;
    const canFitBelow = viewportHeight - targetRect.bottom - 16 >= bubbleHeight;
    const showBelow = canFitBelow || targetRect.top - 16 < bubbleHeight;
    const top = showBelow
      ? Math.min(targetRect.bottom + 16, viewportHeight - bubbleHeight - 16)
      : Math.max(16, targetRect.top - bubbleHeight - 16);
    const left = Math.max(16, Math.min(targetRect.left + targetRect.width / 2 - bubbleWidth / 2, viewportWidth - bubbleWidth - 16));

    this.dashboardTourBubblePlacement = showBelow ? 'below' : 'above';
    this.dashboardTourBubbleStyle = { top: `${Math.max(16, top)}px`, left: `${left}px`, width: `${bubbleWidth}px`, transform: 'none' };
    this.dashboardTourSpotlightStyle = {
      top: `${Math.max(8, targetRect.top - 8)}px`,
      left: `${Math.max(8, targetRect.left - 8)}px`,
      width: `${targetRect.width + 16}px`,
      height: `${targetRect.height + 16}px`
    };
    this.dashboardTourPositionReady = true;
  }

  private cerrarComoUsarMetro(): void {
    const modalElement = document.getElementById('comoUsarMetroModal');
    if (modalElement) {
      bootstrap.Modal.getInstance(modalElement)?.hide();
    }
  }

  private avanzarTourPanelTareasManualmente(): void {
    switch (this.demoTourIndex) {
      case 0:
        this.seleccionarTareaParaTourPanel();
        return;
      case 1:
        this.completarAreaParaTourPanel();
        return;
      case 2:
        this.pulsarAgregarTareaDelTour();
        return;
      case 3:
        this.pulsarBotonPanelDelTour();
        return;
      default:
        this.demoTourIndex = Math.min(this.activeDemoTourSteps.length - 1, this.demoTourIndex + 1);
        this.updateDemoTourTarget();
    }
  }

  private avanzarTourEmpresaManualmente(): void {
    switch (this.demoTourIndex) {
      case 0:
        this.abrirEmpresasParaTour();
        return;
      case 1:
        this.crearEmpresaParaTour();
        return;
      case 2:
        this.mostrarPasoTourPanel(3);
        return;
      case 3:
        this.abrirImagenParaTour();
        return;
      case 4:
        this.cerrarImagenParaTour();
        return;
      case 5:
        this.abrirPaletaParaTour();
        return;
      case 6:
        this.cerrarPaletaParaTour();
        return;
      case 7:
        this.mostrarPasoTourPanel(8);
        return;
      default:
        this.demoTourIndex = Math.min(this.activeDemoTourSteps.length - 1, this.demoTourIndex + 1);
        this.updateDemoTourTarget();
    }
  }

  private avanzarTourTareasPersonalizadasManualmente(): void {
    switch (this.demoTourIndex) {
      case 0:
        this.abrirTusTareasParaTour();
        return;
      case 1:
        this.abrirCrearTareaPersonalizadaParaTour();
        return;
      case 2:
        this.mostrarPasoTourPanel(3);
        return;
      case 3:
        this.cerrarFormularioTareaPersonalizadaParaTour();
        return;
      case 4:
        this.mostrarPasoTourPanel(5);
        return;
      default:
        this.demoTourIndex = Math.min(this.activeDemoTourSteps.length - 1, this.demoTourIndex + 1);
        this.updateDemoTourTarget();
    }
  }

  private avanzarTourPresupuestoManualmente(): void {
    if (this.demoTourIndex !== 0) {
      return;
    }

    const budgetButton = document.getElementById('demoTourBudgetOpenButton') as HTMLButtonElement | null;
    if (!budgetButton) {
      this.demoTourAutomationInProgress = false;
      return;
    }

    this.demoTourAutomationInProgress = true;
    sessionStorage.setItem('metroBudgetTourPending', 'true');
    this.showDemoTourStep = false;
    budgetButton.click();
  }

  private avanzarTourClienteManualmente(): void {
    switch (this.demoTourIndex) {
      case 0:
        this.abrirClientesParaTour();
        return;
      case 1:
        this.abrirCrearClienteParaTour();
        return;
      case 2:
        this.mostrarPasoTourPanel(3);
        return;
      case 3:
        this.cerrarFormularioClienteParaTour();
        return;
      default:
        this.demoTourIndex = Math.min(this.activeDemoTourSteps.length - 1, this.demoTourIndex + 1);
        this.updateDemoTourTarget();
    }
  }

  private abrirClientesParaTour(): void {
    const button = document.getElementById('demoTourOpenClientButton') as HTMLButtonElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(1);
    }, 500);
  }

  private abrirCrearClienteParaTour(): void {
    const button = document.getElementById('demoTourCreateClientButton') as HTMLButtonElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.cargarDatosClienteParaTour();
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(2);
    }, 750);
  }

  private cargarDatosClienteParaTour(): void {
    this.clientName = 'Cliente Demo Metro';
    this.clientPrefix = '+549';
    this.clientNumber = '1122334455';
    this.clientEmail = 'cliente@metro.test';
    this.clientClave = '';
    this.clientDireccion = 'Av. Demo 123, CABA';
    this.additionalDetailsClient = 'Cliente de prueba para recorrer el alta en METRO.';
    this.phoneNumberInvalid = false;
    this.phoneNumberInvalidMsg = '';
    this.clientCuitError = '';
    this.clientCuitWarning = '';
  }

  private cerrarFormularioClienteParaTour(): void {
    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    const clientModal = document.getElementById('clientModal');
    if (clientModal) {
      bootstrap.Modal.getOrCreateInstance(clientModal).hide();
    }

    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      const listaModal = document.getElementById('listaClientesModal');
      if (listaModal) {
        bootstrap.Modal.getInstance(listaModal)?.hide();
      }
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(4);
    }, 750);
  }

  private cerrarModalClienteParaTour(): void {
    const clientModal = document.getElementById('clientModal');
    const listaModal = document.getElementById('listaClientesModal');
    if (clientModal) {
      bootstrap.Modal.getInstance(clientModal)?.hide();
    }
    if (listaModal) {
      bootstrap.Modal.getInstance(listaModal)?.hide();
    }
  }

  private abrirTusTareasParaTour(): void {
    const button = document.getElementById('demoTourPersonalizedTab') as HTMLAnchorElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(1);
    }, 350);
  }

  private abrirCrearTareaPersonalizadaParaTour(): void {
    const button = document.getElementById('demoTourPersonalizedCreateButton') as HTMLButtonElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.cargarDatosTareaPersonalizadaParaTour();
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(2);
    }, 350);
  }

  private cargarDatosTareaPersonalizadaParaTour(): void {
    this.tpForm = {
      tarea: 'Pintura interior de paredes',
      descripcion: 'Aplicación de pintura interior como ejemplo de tarea personalizada.',
      costo: 2500
    };
    this.tpSubmitted = false;
  }

  private cerrarFormularioTareaPersonalizadaParaTour(): void {
    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    this.cerrarTpEditor();
    setTimeout(() => {
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(4);
    }, 250);
  }

  private abrirEmpresasParaTour(): void {
    const button = document.getElementById('demoTourOpenCompanyButton') as HTMLButtonElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(1);
    }, 500);
  }

  private crearEmpresaParaTour(): void {
    const button = document.getElementById('demoTourCreateCompanyButton') as HTMLButtonElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.cargarDatosEmpresaParaTour();
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(2);
    }, 750);
  }

  private cargarDatosEmpresaParaTour(): void {
    this.empresaName = 'Metro Constructora Demo';
    this.empresaPrefix = '+549';
    this.empresaPhone = '1122334455';
    this.empresaEmail = 'demo@metro.test';
    this.empresaCuilCuit = '';
    this.additionalDetailsEmpresa = 'Empresa de prueba para recorrer el alta de una empresa en METRO.';
    this.empresaWebsite = 'https://metro.test';
    this.empresaPhoneInvalid = false;
    this.empresaPhoneInvalidMsg = '';
    this.showSocialFields = false;
  }

  private abrirImagenParaTour(): void {
    const button = document.getElementById('demoTourUploadImageButton') as HTMLButtonElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(4);
    }, 500);
  }

  private cerrarImagenParaTour(): void {
    const imageModal = document.getElementById('imageModal');
    if (!imageModal) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    bootstrap.Modal.getInstance(imageModal)?.hide();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(5);
    }, 750);
  }

  private abrirPaletaParaTour(): void {
    const button = document.getElementById('demoTourCompanyPalette') as HTMLButtonElement | null;
    if (!button) return;

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    button.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(6);
    }, 750);
  }

  private cerrarPaletaParaTour(): void {
    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    this.volverAModalEmpresa();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(7);
    }, 750);
  }

  private seleccionarTareaParaTourPanel(): void {
    const tarea = this.tareasFiltradas[0] ?? this.tareas[0];
    if (!tarea) {
      return;
    }

    this.demoTourAutomationInProgress = true;
    this.showDemoTourStep = false;
    this.demoTourBubbleStyle = {};
    this.demoTourSpotlightStyle = {};
    this.seleccionar(tarea);

    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(1);
    }, 450);
  }

  private completarAreaParaTourPanel(): void {
    const areaInput = document.getElementById('area') as HTMLInputElement | null;
    if (!areaInput) {
      return;
    }

    this.demoTourAutomationInProgress = true;
    this.tareaSeleccionada.area = 20;
    areaInput.value = '20';
    areaInput.dispatchEvent(new Event('input', { bubbles: true }));

    setTimeout(() => {
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(2);
    }, 0);
  }

  private pulsarAgregarTareaDelTour(): void {
    if (this.demoTourFlow !== 'panel-tareas') {
      return;
    }

    this.demoTourAutomationInProgress = true;
    const agregarButton = document.getElementById('demoTourAddTaskButton') as HTMLButtonElement | null;
    if (!agregarButton) {
      this.demoTourAutomationInProgress = false;
      this.showDemoTourStep = true;
      this.updateDemoTourTarget();
      return;
    }

    // Pulsar el botón real dispara el mismo flujo que una interacción del usuario.
    this.showDemoTourStep = false;
    agregarButton.click();

    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.cerrarDialogoExitoTarea();
      this.demoTourAutomationTimer = setTimeout(() => {
        this.demoTourAutomationTimer = null;
        this.demoTourAutomationInProgress = false;
        this.mostrarPasoTourPanel(3);
      }, 350);
    }, 1500);
  }

  private pulsarBotonPanelDelTour(): void {
    if (this.demoTourFlow !== 'panel-tareas') {
      return;
    }

    this.demoTourAutomationInProgress = true;
    const panelButton = document.getElementById('demoTourPanelOpenButton') as HTMLButtonElement | null;
    if (!panelButton) {
      this.demoTourAutomationInProgress = false;
      this.showDemoTourStep = true;
      this.updateDemoTourTarget();
      return;
    }

    this.showDemoTourStep = false;
    panelButton.click();
    this.demoTourAutomationTimer = setTimeout(() => {
      this.demoTourAutomationTimer = null;
      this.demoTourAutomationInProgress = false;
      this.mostrarPasoTourPanel(4);
    }, 500);
  }

  private mostrarPasoTourPanel(index: number): void {
    this.demoTourPositionReady = false;
    this.demoTourIndex = index;
    this.showDemoTourStep = true;
    setTimeout(() => this.updateDemoTourTarget(), 0);
  }

  private cerrarDialogoExitoTarea(): void {
    const confirmButton = document.querySelector(
      '.swal2-popup.app-dialog--success .swal2-confirm'
    ) as HTMLButtonElement | null;
    confirmButton?.click();
  }

  private loadLegacyBudgetList(): void {
    const storedBudgetList = localStorage.getItem('metroBudgetList');
    if (!storedBudgetList) {
      this.legacyBudgetTasks = [];
      return;
    }

    try {
      const parsed: unknown = JSON.parse(storedBudgetList);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        this.legacyBudgetTasks = [];
        return;
      }

      this.legacyBudgetTasks = parsed.map((item: unknown) => {
        const task = item && typeof item === 'object'
          ? item as Record<string, unknown>
          : {};

        return {
          type: this.legacyBudgetValue(task['type']),
          area: this.legacyBudgetValue(task['area']),
          cost: this.legacyBudgetValue(task['cost']),
          description: this.legacyBudgetValue(task['description']),
          discount: this.legacyBudgetValue(task['discount']),
          totalCost: this.legacyBudgetValue(task['totalCost'])
        };
      });
    } catch {
      this.legacyBudgetTasks = [];
    }
  }

  private legacyBudgetValue(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'object') {
      try {
        return JSON.stringify(value);
      } catch {
        return '—';
      }
    }
    return String(value);
  }

  private escapeLegacyHtml(value: string): string {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return value.replace(/[&<>"']/g, character => entities[character]);
  }

  abrirMetroBudgetListModal(): void {
    const modalElement = document.getElementById('metroBudgetListModal');
    if (!modalElement) return;

    bootstrap.Modal.getOrCreateInstance(modalElement).show();
  }

  descargarMetroBudgetListHtml(): void {
    if (this.legacyBudgetTasks.length === 0) return;

    const rows = this.legacyBudgetTasks.map(task => `
      <tr>
        <td>${this.escapeLegacyHtml(task.type)}</td>
        <td>${this.escapeLegacyHtml(task.area)}</td>
        <td>${this.escapeLegacyHtml(task.cost)}</td>
        <td>${this.escapeLegacyHtml(task.description)}</td>
        <td>${this.escapeLegacyHtml(task.discount)}</td>
        <td>${this.escapeLegacyHtml(task.totalCost)}</td>
      </tr>`).join('');

    const htmlContent = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Tareas de MetroBudgetList</title>
    <style>
      :root { color-scheme: light; font-family: Arial, sans-serif; }
      body { margin: 0; padding: 24px; color: #1f2937; background: #f5f7fb; }
      main { max-width: 1280px; margin: 0 auto; background: #fff; padding: 24px; border-radius: 12px; box-shadow: 0 8px 24px rgba(15, 23, 42, .08); }
      h1 { margin: 0 0 8px; color: #0b69a6; font-size: 1.5rem; }
      p { margin: 0 0 20px; color: #64748b; }
      .table-wrap { overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; min-width: 760px; }
      th, td { padding: 10px 12px; border: 1px solid #dbe3ef; text-align: left; vertical-align: top; }
      th { background: #0b69a6; color: #fff; font-weight: 700; }
      tbody tr:nth-child(even) { background: #f8fafc; }
    </style>
  </head>
  <body>
    <main>
      <h1>Tareas de MetroBudgetList</h1>
      <p>Copia local generada desde la aplicación METRO. Tareas encontradas: ${this.legacyBudgetTasks.length}.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Área</th>
              <th>Costo</th>
              <th>Descripción</th>
              <th>Descuento</th>
              <th>Costo total</th>
            </tr>
          </thead>
          <tbody>${rows}
          </tbody>
        </table>
      </div>
    </main>
  </body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'tareas-metroBudgetList.html';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  // -- Sesión: leer userCode, detectar demo, fetchUserData o redirigir ------
  private initSession(): void {
    this.trialMode = this.isTrialMode();
    this.showTpHero = this.trialMode || localStorage.getItem('tpHeroDismissed') !== 'true';
    if (this.trialMode) {
      this.loadDemoData();
      this.totalClientesUsuario = this.getDemoClientesCount();
      this.loadMembershipLimits();
      this.loadProvincias();
      this.cargarTareasPersonalizadas();
      return;
    }
    this.loadUserCode();
    // reloadClientes ya no es necesario: ClienteStore reacciona a IDB via liveQuery
    localStorage.removeItem('reloadClientes');
  }

  // -- Presupuesto pendiente: leer antes de initEmpresas para que el --------
  //    callback de clientes lo encuentre en this.presupuestoPendiente --------
  private restorePendingBudget(): void {
    // Fase 1 (sync): leer localStorage para que ngAfterViewInit lo encuentre
    const stored = localStorage.getItem('presupuestoCargado');
    const localId: number | null = stored ? ((JSON.parse(stored) as SavedPresupuesto).id ?? null) : null;
    if (stored) {
      this.presupuestoPendiente = JSON.parse(stored) as SavedPresupuesto;
      const baselineStored = localStorage.getItem('presupuestoBaselineIds');
      if (baselineStored) {
        this.presupuestoModeBaselineIds = new Set(JSON.parse(baselineStored) as number[]);
      }
    }

    // Fase 2 (async): verificar backend — es la fuente de verdad para sync cross-device
    if (!navigator.onLine || !this.userCode) return;

    this.authService.getLastPresupuesto(this.userCode).subscribe(resp => {
      const backendId: number | null = resp?.id ?? null;
      if (backendId === localId) return; // sin cambios, nada que hacer

      // Caso null: no necesita el store IDB → ejecutar siempre de inmediato
      if (!backendId) {
        localStorage.removeItem('presupuestoCargado');
        localStorage.removeItem('selectedPresupuestoName');
        this.presupuestoPendiente = null;
        if (this.presupuestoSeleccionado) this.limpiarPresupuestoCargado();
        return;
      }

      // Caso positivo: necesita encontrar el presupuesto en el store IDB
      const applyChange = () => {
        const found = this.presupuestoStore.presupuestos().find(p => p.id === backendId);
        if (!found) return;
        if (this.presupuestoSeleccionado) {
          void this.cargarPresupuestoDesdeLista(found);
        } else if (!this.viewInitDone) {
          this.presupuestoPendiente = found;
        } else {
          void this.cargarPresupuestoDesdeLista(found);
        }
      };

      if (this.presupuestoStore.presupuestos().length > 0) {
        applyChange();
      } else {
        this.pendingPresupuestoId = backendId;
      }
    });
  }

  // -- UI auxiliar: countdown, colorScheme, fecha de presupuesto ------------
  private initUiState(): void {
    interval(1000).pipe(takeUntil(this.destroy$)).subscribe(() => {
      if (this.userData?.fechaVencimiento) {
        this.calculateRemainingTime(this.userData.fechaVencimiento);
      }
    });
    if (!this.trialMode) {
      // Activo: cada 4s con ops pendientes. Idle: cada 5 ticks (20s)
      let idleTicks = 0;
      interval(4000).pipe(takeUntil(this.destroy$)).subscribe(() => {
        if (this.offlineSync.hasPendingOps() || this.offlineSync.isSyncing()) {
          idleTicks = 0;
          this.refreshPendingSyncSummary();
        } else if (++idleTicks >= 5) {
          idleTicks = 0;
          this.refreshPendingSyncSummary();
        }
      });
    }
    interval(30000).pipe(takeUntil(this.destroy$)).subscribe(() => {
      if (!this.userCode) return;
      this.empresaStore.refreshFromRemote();
      this.clienteStore.refresh();
    });
    this.colorScheme = this.loadColorScheme();
  }

  async refreshPendingSyncSummary(): Promise<void> {
    this.pendingSyncSummary = await this.offlineSync.getPendingSummary();
  }





  private readonly MESES_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
    'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

  private resolverMes(mensaje: string): string {
    return mensaje.replace('{mes}', this.MESES_ES[new Date().getMonth()]);
  }

  private cargarMensajeDashboard(): void {
    this.adminService.getMensajeBurbuja('argentina').subscribe(msg => {
      const resolved = this.resolverMes(msg);
      this.mensajeBurbuja = resolved;
      try {
        const dismissed = localStorage.getItem(this.ANUNCIO_DISMISSED_KEY) ?? '';
        if (resolved && resolved !== dismissed) {
          this.showAnuncioToast = true;
        }
      } catch {}
    });
  }

  cerrarAnuncioToast(): void {
    try {
      localStorage.setItem(this.ANUNCIO_DISMISSED_KEY, this.mensajeBurbuja);
    } catch {}
    this.showAnuncioToast = false;
  }

  // private suscribirMensajePublico(): void { // SSE reemplazado por polling
  //   this.publicEventSource = this.authService.getPublicEventSource();
  //   this.publicEventSource.addEventListener('mensaje-updated', (event: MessageEvent) => {
  //     const data = JSON.parse(event.data);
  //     this.mensajeBurbuja = this.resolverMes(data.mensaje || '');
  //   });
  //   this.publicEventSource.onerror = () => {
  //     this.publicEventSource?.close();
  //     setTimeout(() => this.suscribirMensajePublico(), 5000);
  //   };
  // }

  private iniciarPollingMensaje(): void {
    this.mensajeInterval = setInterval(() => this.cargarMensajeDashboard(), 60_000);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    // this.publicEventSource?.close(); // SSE reemplazado por polling
    if (this.mensajeInterval) clearInterval(this.mensajeInterval);
    this.detenerSincronizacionPdf();
    if (this.expiryPollInterval) clearInterval(this.expiryPollInterval);
    if (this.premiumCtaTimer) {
      clearTimeout(this.premiumCtaTimer);
      this.premiumCtaTimer = null;
    }
    if (this.demoTourPositionTimer) {
      clearTimeout(this.demoTourPositionTimer);
      this.demoTourPositionTimer = null;
    }
    if (this.demoTourAutomationTimer) {
      clearTimeout(this.demoTourAutomationTimer);
      this.demoTourAutomationTimer = null;
    }
    this.clearTareaPersonalizadaNotice();
    cleanupBootstrapModals();
  }




  private isTrialMode(): boolean {
  return localStorage.getItem('trialMode') === 'true';
}

  private initPremiumCtaVisibility(): void {
    this.showPremiumCta = this.trialMode;
  }


  private loadDemoData(): void {
  const demoPais = localStorage.getItem('demoPais') || 'Argentina';
  this.userData = { pais: demoPais, provincia: '' };
  this.userCode = 'demo';

  const DEMO_EMPRESA_ID = 1;
  const demoEmpresaBase = {
    id: DEMO_EMPRESA_ID,
    name: 'Metro Constructora Demo',
    phone: '11-2233-4455',
    email: 'contacto@metrodemo.com',
    description: 'Líderes en construcción modular y refacciones premium. Tu proyecto, nuestra pasión.',
    logoUrl: 'assets/demo-logo/demo-logo.jpg',
    userCode: 'demo',
    website: 'www.metroconstructora.com.ar',
    tiktok: '@MetroDemoConstruye',
    instagram: '@metro_demo_ok',
    facebook: 'MetroConstructoraOficial',
    cuilCuit: '30-77889900-1'
  };

  const storedRaw = localStorage.getItem('demoEmpresas');
  const storedList: any[] = storedRaw ? JSON.parse(storedRaw) : [];
  const empresasDemo = storedList.length > 0 ? storedList : [demoEmpresaBase];
  this.empresas = empresasDemo.map(empresa => Number(empresa.id) === DEMO_EMPRESA_ID
    ? { ...demoEmpresaBase, ...empresa, tiktok: demoEmpresaBase.tiktok, instagram: demoEmpresaBase.instagram, facebook: demoEmpresaBase.facebook, website: demoEmpresaBase.website }
    : empresa
  );
  localStorage.setItem('demoEmpresas', JSON.stringify(this.empresas));

  this.updatePaginatedEmpresas();
  let selectedEmpresaId = Number(localStorage.getItem('selectedEmpresaId'));
  let selectedEmpresa = this.empresas.find(empresa => Number(empresa.id) === selectedEmpresaId) ?? null;
  if (!selectedEmpresa) {
    try {
      const storedSelected = localStorage.getItem('selectedEmpresa');
      const parsedSelected = storedSelected ? JSON.parse(storedSelected) : null;
      selectedEmpresa = parsedSelected?.id != null
        ? this.empresas.find(empresa => Number(empresa.id) === Number(parsedSelected.id)) ?? null
        : null;
    } catch {}
  }
  this.selectedEmpresaId = selectedEmpresa ?? this.empresas[0] ?? null;

  this.tareas = [];
  this.tareasFiltradas = [];
  this.obtenerTareas();

  this.tareasAgregadas = [];
  this.mostrarTabla = false;
  this.remainingTime = 'Modo demo';
  this.loadDemoClientesGlobales();
  this.loadMembershipLimits();

  if (this.selectedEmpresaId?.id) {
    this.syncSelectedEmpresaStorage(this.selectedEmpresaId);
    this.cargarDatosEmpresaSeleccionada();
    void this.actualizarImagenEmpresa(this.selectedEmpresaId);
    this.loadDemoClientesGlobales();
  }

  // Restaurar cliente seleccionado al volver del presupuesto
  try {
    const raw = localStorage.getItem('selectedCliente');
    if (raw) {
      this.clienteSeleccionado = JSON.parse(raw);
      void this.loadTareasAgregadas();
    }
  } catch {}
}


  seleccionarCliente(cliente: Cliente): void {
    if (this.trialMode) {
      if (this.clienteSeleccionado?.id === cliente.id) {
        this.clienteSeleccionado = null;
        this.syncSelectedClienteStorage();
      } else {
        this.clienteSeleccionado = cliente;
        this.syncSelectedClienteStorage();
        void this.loadTareasAgregadas();
      }
      return;
    }

    // Modo autenticado: toggle inmediato en estado local + sync al store
    if (Number(this.clienteSeleccionado?.id) === Number(cliente.id)) {
      this.clienteSeleccionado = null;
      this.syncSelectedClienteStorage();
      this.clienteStore.select(null);
    } else {
      this.clienteSeleccionado = cliente;
      this.syncSelectedClienteStorage();
      if (!this.presupuestoSeleccionado) {
        void this.loadTareasAgregadas();
      }
      this.clienteStore.select(cliente);
    }
    this.syncPreferencesToServer();
  }

  cargarDatosEmpresaSeleccionada() {
    if (this.selectedEmpresaId) {
      this.empresaName = this.selectedEmpresaId.name || '';
      this.empresaPhone = this.selectedEmpresaId.phone || '';
      this.empresaEmail = this.selectedEmpresaId.email || '';
      this.additionalDetailsEmpresa = this.selectedEmpresaId.description || '';
      this.empresaWebsite = this.selectedEmpresaId.website || '';
      this.empresaTikTok = this.selectedEmpresaId.tiktok || '';
      this.empresaInstagram = this.selectedEmpresaId.instagram || '';
      this.empresaFacebook = this.selectedEmpresaId.facebook || '';
      this.empresaCuilCuit = this.selectedEmpresaId.cuilCuit || '';
      this.presupuestoColorPrimario = this.selectedEmpresaId.primaryColor || '#0b69a6';
      this.presupuestoColorSecundario = this.selectedEmpresaId.secondaryColor || '#f0f4fa';
      this.presupuestoColorSecundario2 = this.selectedEmpresaId.secondaryColor2 || '#f0f4fa';
      this.presupuestoGradienteAngulo = this.selectedEmpresaId.gradientAngle || 'to bottom';
      this.presupuestoColorTexto = this.selectedEmpresaId.textColor || '#333333';
      this.presupuestoColorTabla = this.selectedEmpresaId.tableColor || '#343a40';
      this.presupuestoColorTablaTexto = this.selectedEmpresaId.tableTextColor || '#ffffff';
      this.presupuestoColorTablaCuerpo = this.selectedEmpresaId.tableBodyColor || '#ffffff';
      this.presupuestoInfoBoxColorHex = this.selectedEmpresaId.infoBoxColorHex || '#f8f9fa';
      this.presupuestoInfoBoxOpacity = this.selectedEmpresaId.infoBoxOpacity ?? 1;
      this.showSocialFields = this.hasSocialData();
      // Si hay logo, actualizar imagen
      this.actualizarImagenEmpresa(this.selectedEmpresaId);
    } else {
      this.empresaName = '';
      this.empresaPhone = '';
      this.empresaEmail = '';
      this.additionalDetailsEmpresa = '';
      this.empresaWebsite = '';
      this.empresaTikTok = '';
      this.empresaInstagram = '';
      this.empresaFacebook = '';
      this.empresaCuilCuit = '';
      this.presupuestoColorPrimario = '#0b69a6';
      this.presupuestoColorSecundario = '#f0f4fa';
      this.presupuestoColorSecundario2 = '#f0f4fa';
      this.presupuestoGradienteAngulo = 'to bottom';
      this.presupuestoColorTexto = '#333333';
      this.presupuestoColorTabla = '#343a40';
      this.presupuestoColorTablaTexto = '#ffffff';
      this.presupuestoColorTablaCuerpo = '#ffffff';
      this.presupuestoInfoBoxColorHex = '#f8f9fa';
      this.presupuestoInfoBoxOpacity = 1;
      this.showSocialFields = false;
      this.actualizarImagenEmpresa(null);
    }
  }

  reiniciarColores() {
    this.presupuestoColorPrimario = '#0b69a6';
    this.presupuestoColorSecundario = '#f0f4fa';
    this.presupuestoColorSecundario2 = '#f0f4fa';
    this.presupuestoGradienteAngulo = 'to bottom';
    this.presupuestoColorTexto = '#333333';
    this.presupuestoColorTabla = '#343a40';
    this.presupuestoColorTablaTexto = '#ffffff';
    this.presupuestoColorTablaCuerpo = '#ffffff';
    this.presupuestoInfoBoxColorHex = '#f8f9fa';
    this.presupuestoInfoBoxOpacity = 1;
    this.appToast.info('Colores reiniciados a valores por defecto');
  }


  expandedDescs = new Set<number>();
  cancelledVerifExpanded = new Set<number>();

  mostrarBotonVerificar(id: number, event: Event): void {
    event.stopPropagation();
    this.cancelledVerifExpanded.add(id);
    this.verifService.descartarCancelacion(id).subscribe({
      next: () => this.empresaStore.refreshFromRemote(),
      error: () => this.cancelledVerifExpanded.delete(id)
    });
  }

  descExceedsLimit(text: string | undefined | null): boolean {
    if (!text) return false;
    return text.trim().split(/\s+/).length > 20;
  }

  toggleDesc(id: number, event: Event): void {
    event.stopPropagation();
    if (this.expandedDescs.has(id)) {
      this.expandedDescs.delete(id);
    } else {
      this.expandedDescs.add(id);
    }
  }

  getEmpresasByUserCode(): void {
    if (this.trialMode) {
      const demoEmpresasRaw = localStorage.getItem('demoEmpresas');
      this.empresas = demoEmpresasRaw ? JSON.parse(demoEmpresasRaw) : [];
      this.updatePaginatedEmpresas();
      return;
    }
    // Los stores reaccionan automáticamente via liveQuery.
    // Este método ahora solo dispara un refresh HTTP en background.
    this.empresaStore.refreshFromRemote();
  }


  private mostrarModalSobrePanel(modalElement: HTMLElement): void {
    const sobrePanel = this.showTareasPanel;
    const elevarBackdrop = (): void => {
      if (!sobrePanel) return;
      const backdrops = Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop'));
      backdrops.at(-1)?.style.setProperty('z-index', '9015');
    };

    if (sobrePanel) {
      modalElement.style.setProperty('z-index', '9020');
      modalElement.addEventListener('hidden.bs.modal', () => {
        modalElement.style.removeProperty('z-index');
      }, { once: true });
    }

    const modal = bootstrap.Modal.getOrCreateInstance(modalElement);
    modal.show();
    setTimeout(elevarBackdrop, 0);
  }

  openListaEmpresasModal(): void {
    this.getEmpresasByUserCode();
    // Cierra el modal de empresa usando la forma nativa de Bootstrap
    const empresaModalEl = document.getElementById('exampleModal');
    if (empresaModalEl && empresaModalEl.classList.contains('show')) {
      const empresaModalInstance = bootstrap.Modal.getInstance(empresaModalEl) || new bootstrap.Modal(empresaModalEl);
      empresaModalInstance.hide();
    }
    // Abre el modal de lista de empresas
    const listaEmpresasModalEl = document.getElementById('listaEmpresasModal');
    if (!listaEmpresasModalEl) {
      this.appToast.error('Error al abrir la lista de empresas');
      return;
    }
    this.mostrarModalSobrePanel(listaEmpresasModalEl);
  }

  abrirFormularioNuevaEmpresa(): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.limpiarEmpresaForm();
    this._reopenListaOnExampleClose = true;

    const listaEmpresasModalEl = document.getElementById('listaEmpresasModal');
    if (listaEmpresasModalEl) {
      const listaEmpresasModalInstance = bootstrap.Modal.getInstance(listaEmpresasModalEl);
      listaEmpresasModalInstance?.hide();
    }

    setTimeout(() => {
      const empresaModalEl = document.getElementById('exampleModal');
      if (!empresaModalEl) {
        this.appToast.error('Error al abrir el formulario de empresa');
        return;
      }

      this.mostrarModalSobrePanel(empresaModalEl);
    }, 450);
  }

  updatePaginatedEmpresas(): void {
    const filtered = this.filtroEmpresa.trim()
      ? this.empresas.filter(e =>
          [e.name, e.email, e.phone, e.description]
            .some(v => (v ?? '').toLowerCase().includes(this.filtroEmpresa.toLowerCase()))
        )
      : this.empresas;
    this.totalEmpresaPages = Math.ceil(filtered.length / this.itemsPerPageEmpresas) || 1;
    if (this.currentEmpresaPage > this.totalEmpresaPages) this.currentEmpresaPage = 1;
    const startIndex = (this.currentEmpresaPage - 1) * this.itemsPerPageEmpresas;
    this.paginatedEmpresas = filtered.slice(startIndex, startIndex + this.itemsPerPageEmpresas);
  }

  onFiltroEmpresaChange(): void {
    this.currentEmpresaPage = 1;
    this.updatePaginatedEmpresas();
  }

  getWhatsAppUrl(phone: string): string {
    if (!phone?.trim()) return '';
    return 'whatsapp://send?phone=' + phone.replace(/\D/g, '');
  }

  getEmpresaPages(): number[] {
    return Array(this.totalEmpresaPages).fill(0).map((_, i) => i + 1);
  }

  setEmpresaPage(page: number): void {
    if (page >= 1 && page <= this.totalEmpresaPages) {
      this.currentEmpresaPage = page;
      this.updatePaginatedEmpresas();
    }
  }

  previousEmpresaPage(): void {
    if (this.currentEmpresaPage > 1) {
      this.currentEmpresaPage--;
      this.updatePaginatedEmpresas();
    }
  }

  nextEmpresaPage(): void {
    if (this.currentEmpresaPage < this.totalEmpresaPages) {
      this.currentEmpresaPage++;
      this.updatePaginatedEmpresas();
    }
  }

  solicitarConfirmacionEliminarEmpresa(id: number): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.uiDialog.confirmDelete('empresa', '¿Deseas eliminar esta empresa? Esta acción no se puede deshacer.').then(confirmed => {
      if (!confirmed) return;

      if (this.trialMode) {
        const demoEmpresasRaw = localStorage.getItem('demoEmpresas');
        const demoEmpresas: Empresa[] = demoEmpresasRaw ? JSON.parse(demoEmpresasRaw) : [];
        const nextEmpresas = demoEmpresas.filter(empresa => Number(empresa.id) !== Number(id));

        localStorage.setItem('demoEmpresas', JSON.stringify(nextEmpresas));
        this.empresas = nextEmpresas;
        this.updatePaginatedEmpresas();
        this.removeEmpresaFromState(id);
        this.cargarDatosEmpresaSeleccionada();
        this.uiDialog.success({
          title: 'Empresa eliminada',
          text: 'La empresa fue eliminada del modo demo.'
        });
        return;
      }

      this.empresaService.deleteEmpresa(id).subscribe({
        next: () => {
          this.removeEmpresaFromState(id);
          this.uiDialog.success({
            title: 'Empresa eliminada',
            text: navigator.onLine
              ? 'La empresa fue eliminada correctamente.'
              : 'Empresa eliminada localmente. Se sincronizará cuando vuelva la conexión.'
          });
        },
        error: (error) => {
          console.error('[EMPRESA] Error al eliminar empresa:', error);
          if (error.status === 404) {
            void this.localStore.markEmpresaDeleteSynced(id);
            this.removeEmpresaFromState(id);
            this.uiDialog.success({ title: 'Empresa eliminada', text: 'La empresa ya había sido eliminada desde otro dispositivo.' });
            return;
          }
          const msg = error?.error?.error || error.message || 'No se pudo eliminar la empresa.';
          const title = error.status === 409 ? 'No se puede eliminar' : 'Error al eliminar';
          this.uiDialog.error({ title, text: msg });
        }
      });
    });
  }



  deleteCliente(id: number): void {
    this.clienteService.deleteCliente(id).subscribe({
      next: () => {
        this.removeClienteFromState(id);
        this.uiDialog.success({
          title: 'Cliente eliminado',
          text: navigator.onLine
            ? 'El cliente fue eliminado correctamente.'
            : 'Cliente eliminado localmente. Se sincronizará cuando vuelva la conexión.'
        });
      },
      error: (error) => {
        console.error('Error al eliminar cliente:', error);
        if (error.status === 404) {
          void this.localStore.markClienteDeleteSynced(id);
          this.removeClienteFromState(id);
          this.uiDialog.success({ title: 'Cliente eliminado', text: 'El cliente ya había sido eliminado desde otro dispositivo.' });
          return;
        }
        this.uiDialog.error({ title: 'Error al eliminar', text: error.message || 'No se pudo eliminar el cliente.' });
      }
    });
  }

  async solicitarConfirmacionEliminar(id: number): Promise<void> {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    const confirmed = await this.uiDialog.confirmDelete('cliente', '¿Deseas eliminar este cliente? Esta acción no se puede deshacer.');
    if (!confirmed) return;

    if (this.trialMode) {
      const key = `demoCliente_${id}`;
      localStorage.removeItem(key);
      this.removeClienteFromState(id);
      this.uiDialog.success({ title: 'Cliente eliminado', text: 'El cliente fue eliminado del modo demo.' });
      return;
    }

    const esClienteSeleccionado = id === this.clienteSeleccionado?.id;
    const cantPresupuestos = esClienteSeleccionado ? this.budgetService.presupuestosActuales.length : 0;
    const cantTareas = esClienteSeleccionado ? (this.tareasAgregadas?.length ?? 0) : 0;

    if (cantPresupuestos > 0 || cantTareas > 0) {
      const partes: string[] = [];
      if (cantPresupuestos > 0) partes.push(`${cantPresupuestos} presupuesto${cantPresupuestos !== 1 ? 's' : ''}`);
      if (cantTareas > 0) partes.push(`${cantTareas} tarea${cantTareas !== 1 ? 's' : ''} asociada${cantTareas !== 1 ? 's' : ''}`);

      const paso2 = await this.uiDialog.confirm({
        title: 'Este cliente tiene datos asociados',
        text: `Si lo eliminás, también dejarás de ver ${partes.join(' y ')}. ¿Querés continuar?`,
        confirmText: 'Eliminar igual',
        cancelText: 'Cancelar',
        tone: 'warning',
        icon: 'warning',
        reverseButtons: true
      });
      if (!paso2) return;
    }

    this.deleteCliente(id);
  }

  cancelarEliminarCliente(): void {
    this.mostrarModalConfirmacion = false;
    this.clienteAEliminar = null;
  }

  onFiltroClienteChange(): void {
    this.currentPage = 1;
    this.updatePaginatedClientes();
  }

  updatePaginatedClientes(): void {
    const base = this.filtroCliente
      ? this.clientes.filter(c =>
          Object.values(c).some(v => v && v.toString().toLowerCase().includes(this.filtroCliente.toLowerCase()))
        )
      : this.clientes;
    this.totalPages = Math.ceil(base.length / this.itemsPerPage) || 1;
    if (this.currentPage > this.totalPages) this.currentPage = 1;
    const startIndex = (this.currentPage - 1) * this.itemsPerPage;
    this.paginatedClientes = base.slice(startIndex, startIndex + this.itemsPerPage);
  }

  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.updatePaginatedClientes();
    }
  }

  previousPage(): void {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.updatePaginatedClientes();
    }
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.updatePaginatedClientes();
    }
  }

  getPages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  updatePaginatedTareasPanel(): void {
    this.tareasTotalPages = Math.ceil(this.tareasAgregadas.length / this.TAREAS_PANEL_PAGE_SIZE) || 1;
    if (this.tareasCurrentPage > this.tareasTotalPages) this.tareasCurrentPage = this.tareasTotalPages;
    const start = (this.tareasCurrentPage - 1) * this.TAREAS_PANEL_PAGE_SIZE;
    this.tareasAgregadasPaginadas = this.tareasAgregadas.slice(start, start + this.TAREAS_PANEL_PAGE_SIZE);
  }

  tareasNextPage(): void {
    if (this.tareasCurrentPage < this.tareasTotalPages) {
      this.tareasCurrentPage++;
      this.updatePaginatedTareasPanel();
    }
  }

  tareasPrevPage(): void {
    if (this.tareasCurrentPage > 1) {
      this.tareasCurrentPage--;
      this.updatePaginatedTareasPanel();
    }
  }




  initQR() {
    if (typeof QRCodeStyling !== 'undefined') {
      this.qrCode = new QRCodeStyling({
        width: 280,
        height: 280,
        type: "svg",
        data: "https://orbitasoftware.com.ar",
        image: "",
        dotsOptions: { color: "#111827", type: "dots" },
        backgroundOptions: { color: "#ffffff", gradient: null },
        cornersSquareOptions: { type: "dot" },
        cornersDotOptions: { type: "dot" },
        imageOptions: { crossOrigin: "anonymous", margin: 10, imageSize: 0.18 }
      });

      const modalEl = document.getElementById('qrModal');
      if (modalEl) {
        modalEl.addEventListener('show.bs.modal', () => {
          const qrContainer = document.getElementById('qrContainer');
          if (qrContainer && !qrContainer.hasChildNodes()) {
            this.qrCode.append(qrContainer);
          }
        });
      }
    }
  }

  abrirGeneradorQR() {
    const modalEl = document.getElementById('qrModal');
    if (modalEl) {
      setTimeout(() => {
        const modal = new bootstrap.Modal(modalEl);
        modal.show();
      }, 400); // Darle tiempo a Offcanvas para cerrar
    }
  }

  updateSizeLabel(e: any) {
    const val = e.target?.value || 280;
    const label = document.getElementById('qrSizeOut');
    if (label) label.innerText = val;
  }

  setQrLogoUrl() {
    const preview = document.getElementById('qrLogoPreview') as HTMLImageElement;
    if (this.qrLogoUrlValue && preview) {
      preview.src = this.qrLogoUrlValue;
      preview.classList.remove('d-none');
    }
  }

  onQrLogoFileChange(event: any) {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e: any) => {
        const preview = document.getElementById('qrLogoPreview') as HTMLImageElement;
        if (preview) {
          preview.src = e.target.result;
          preview.classList.remove('d-none');
        }
      };
      reader.readAsDataURL(file);
    }
  }

  actualizarQR() {
    if (!this.qrCode) return;
    try {
      const dataStr = (document.getElementById('qrDataInput') as HTMLInputElement)?.value || '';
      const sizeStr = (document.getElementById('qrSizeRange') as HTMLInputElement)?.value || '280';
      const ecLevel = (document.getElementById('qrEcLevel') as HTMLSelectElement)?.value || 'M';
      const dotsType = (document.getElementById('qrDotsType') as HTMLSelectElement)?.value || 'dots';
      const dotsColor = (document.getElementById('qrDotsColor') as HTMLInputElement)?.value || '#111827';
      const cornersSquareType = (document.getElementById('qrCornersSquare') as HTMLSelectElement)?.value || 'dot';
      const cornersDotType = (document.getElementById('qrCornersDot') as HTMLSelectElement)?.value || 'dot';
      const selectedBgMode = (document.querySelector('input[name="qrBgMode"]:checked') as HTMLInputElement)?.value || 'solid';
      const bgColor1 = (document.getElementById('qrBgColor') as HTMLInputElement)?.value || '#ffffff';
      const bgColor2 = (document.getElementById('qrBgColor2') as HTMLInputElement)?.value || '#dbeafe';
      const bgDirection = (document.getElementById('qrBgGradientDirection') as HTMLSelectElement)?.value || 'to bottom';
      const logoSizePercent = parseInt((document.getElementById('qrLogoSize') as HTMLInputElement)?.value || '18', 10);
      const previewImg = document.getElementById('qrLogoPreview') as HTMLImageElement;

      let gradientObj: any = null;
      let finalBgColor = bgColor1;

      if (selectedBgMode === 'transparent') {
        finalBgColor = 'transparent';
      } else if (selectedBgMode === 'gradient') {
        finalBgColor = '';
        let offset1 = 0; let offset2 = 1;
        gradientObj = {
          type: 'linear', rotation: bgDirection === 'to bottom' ? 1.5708 : bgDirection === 'to right' ? 0 : 0, // Simplified rotation
          colorStops: [{ offset: offset1, color: bgColor1 }, { offset: offset2, color: bgColor2 }]
        };
      }

      const parsedSize = parseInt(sizeStr, 10);
      let logoUrl = '';
      if (previewImg && !previewImg.classList.contains('d-none') && previewImg.src) {
        logoUrl = previewImg.src;
      }
      const finalLogoSize = logoSizePercent / 100;

      this.qrCode.update({
        width: parsedSize,
        height: parsedSize,
        data: dataStr || 'https://orbitasoftware.com.ar',
        image: logoUrl,
        dotsOptions: { color: dotsColor, type: dotsType as any },
        backgroundOptions: { color: finalBgColor, gradient: gradientObj },
        cornersSquareOptions: { type: cornersSquareType as any },
        cornersDotOptions: { type: cornersDotType as any },
        qrOptions: { errorCorrectionLevel: ecLevel as any },
        imageOptions: { crossOrigin: "anonymous", margin: Math.round(parsedSize * 0.02), imageSize: finalLogoSize }
      });

      const wrap = document.getElementById('qrPreviewWrap');
      if (wrap) {
        if (selectedBgMode === 'transparent') {
          wrap.style.background = 'url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAOklEQVQYV2NkYGAwZmBgOMuAACA+EGxgINSAK8IiM2EaQDRMzEQIY/FchG4csknkGkR2A00TMI0EawAAet0X+flpIfkAAAAASUVORK5CYII=") repeat';
        } else {
          wrap.style.background = 'none';
        }
      }
    } catch (e) {
      console.error(e);
    }
  }

  descargarQRPng() {
    if (this.qrCode) this.qrCode.download({ name: 'qr-generado', extension: 'png' });
  }

  descargarQRSvg() {
    if (this.qrCode) this.qrCode.download({ name: 'qr-generado', extension: 'svg' });
  }

ngAfterViewInit() {
  // Restaurar presupuesto pendiente (con o sin cliente) después de que los stores IDB inicialicen
  if (this.presupuestoPendiente) {
    /*console.log('[PRESUPUESTO] ngAfterViewInit - hay pendiente, programando restauración en 300ms', this.presupuestoPendiente.id);*/
    setTimeout(() => {
      /*console.log('[PRESUPUESTO] ngAfterViewInit timeout - pendiente:', this.presupuestoPendiente?.id, '| seleccionado:', this.presupuestoSeleccionado?.id);*/
      if (this.presupuestoPendiente && !this.presupuestoSeleccionado) {
        void this.aplicarPresupuestoGuardado(this.presupuestoPendiente, { scrollToTable: false, useStoredBaseline: true });
        this.presupuestoPendiente = null;
      }
      this.viewInitDone = true;
    }, 300);
  } else {
    this.viewInitDone = true;
  }
  this.restaurarTamanoFuenteLista();
  const menuBtn = document.getElementById('menuToggleBtn');
  const offcanvasElement = document.getElementById('offcanvasMenu');
  if (menuBtn && offcanvasElement) {
    offcanvasElement.addEventListener('shown.bs.offcanvas', () => {
      menuBtn.style.display = 'none';
    });
    offcanvasElement.addEventListener('hidden.bs.offcanvas', () => {
      menuBtn.style.display = 'flex';
    });
  }




  // Limpiar modal-backdrop y restaurar foco para modales
  const modals = ['exampleModal', 'listaEmpresasModal', 'imageModal', 'clientModal', 'listaClientesModal', 'miModal', 'provinciaModal', 'qrModal', 'recentTasksModal', 'ajustesListaModal', 'faqModalAjustes'];
  modals.forEach(modalId => {
    const modalElement = document.getElementById(modalId);
    if (modalElement) {
      modalElement.addEventListener('show.bs.modal', () => {
        // Limpiar backdrops existentes antes de mostrar uno nuevo si ya hay alguno
        const backdrops = document.querySelectorAll('.modal-backdrop');
        if (backdrops.length > 0) {
          backdrops.forEach(b => b.remove());
          document.body.classList.remove('modal-open');
        }
      });

      modalElement.addEventListener('hidden.bs.modal', () => {
        // Al ocultar, si no hay más modales visibles, limpiar todo
        setTimeout(() => {
          const visibleModals = document.querySelectorAll('.modal.show');
          if (visibleModals.length === 0) {
            document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
            document.body.classList.remove('modal-open');
            document.body.style.paddingRight = '';
            document.body.style.overflow = '';
          }
        }, 100);
      });
    }
  });

  // Reabrir panel de tareas al cerrar listaClientesModal si fue abierto desde él
  const listaClientesModalForPanel = document.getElementById('listaClientesModal');
  if (listaClientesModalForPanel) {
    listaClientesModalForPanel.addEventListener('hidden.bs.modal', () => {
      if (this._reabrirTareasPanelOnClientesClose) {
        this._reabrirTareasPanelOnClientesClose = false;
        setTimeout(() => { this.showTareasPanel = true; }, 300);
      }
    });
  }

  // Lógica para reabrir listaClientesModal al cerrar clientModal
  const clientModal = document.getElementById('clientModal');
  const listaClientesModal = document.getElementById('listaClientesModal');
  if (clientModal && listaClientesModal) {
    clientModal.addEventListener('hidden.bs.modal', () => {
      // Limpiar todos los backdrops al cerrar clientModal
      const backdrops = document.querySelectorAll('.modal-backdrop');
      backdrops.forEach(backdrop => backdrop.remove());

      // Reabrir listaClientesModal si estaba abierto antes
      setTimeout(() => {
        const listaClientesInstance = new bootstrap.Modal(listaClientesModal);
        listaClientesInstance.show();
      }, 300); // Delay para permitir que el DOM se actualice
    });
  }

  // Lógica para reabrir el modal de empresa al cerrar el de imagen
  const imageModal = document.getElementById('imageModal');
  if (imageModal) {
    imageModal.addEventListener('hidden.bs.modal', () => {
      const empresaModal = document.getElementById('exampleModal');
      if (this.reabrirEmpresaModal && empresaModal && !empresaModal.classList.contains('show')) {
        setTimeout(() => {
          const modal = new bootstrap.Modal(empresaModal);
          modal.show();
          this.reabrirEmpresaModal = false;
        }, 300);
      } else {
        this.reabrirEmpresaModal = false;
      }
      // Limpiar backdrops
      const backdrops = document.querySelectorAll('.modal-backdrop');
      backdrops.forEach(backdrop => backdrop.remove());
    });
  }

  // Al cerrar listaEmpresasModal: solo limpiar backdrops.
  const listaEmpresasModal = document.getElementById('listaEmpresasModal');
  if (listaEmpresasModal) {
    listaEmpresasModal.addEventListener('hidden.bs.modal', () => {
      const backdrops = document.querySelectorAll('.modal-backdrop');
      backdrops.forEach(backdrop => backdrop.remove());
    });
  }

  // Al cerrar exampleModal: reabrir listaEmpresasModal solo si se abrió desde ella
  // y NO si se cerró para abrir imageModal (reabrirEmpresaModal === true)
  const exampleModalEl = document.getElementById('exampleModal');
  if (exampleModalEl) {
    exampleModalEl.addEventListener('hidden.bs.modal', () => {
      if (this._reopenListaOnExampleClose && !this.reabrirEmpresaModal) {
        this._reopenListaOnExampleClose = false;
        setTimeout(() => {
          const listaEl = document.getElementById('listaEmpresasModal');
          if (listaEl && !listaEl.classList.contains('show')) {
            (bootstrap.Modal.getInstance(listaEl) || new bootstrap.Modal(listaEl)).show();
          }
        }, 300);
      }
    });
  }

  const saveBudgetModalEl = document.getElementById('saveBudgetModal');
  if (saveBudgetModalEl) {
    saveBudgetModalEl.addEventListener('hidden.bs.modal', () => {
      document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
      document.body.classList.remove('modal-open');
      document.body.style.paddingRight = '';
      document.body.style.overflow = '';
    });
  }

  this.initQR();
  this.cdr.detectChanges();
}



// src/app/componentes/dashboard/dashboard.component.ts shareReplay
obtenerTareas(): void {
  if (!this.provinciaSeleccionada) {
    this.provinciaSeleccionada = localStorage.getItem(`provincia_seleccionada_${this.userCode || 'anon'}`)
      || this.userData?.provincia
      || '';
  }
  if (this.userData?.pais) {
    this.tareaService.getTareasByPaisCached(this.userData.pais).pipe(takeUntil(this.destroy$)).subscribe({
      next: (tareas) => {
        const pais = this.userData!.pais;
        this.tareasCatalogoBase = tareas.map(t => ({ ...t }));
        this.actualizarOpcionesFiltroTareas();
        this.aplicarFactoresCatalogo();
        this.ajustePrecioService.syncFactor(this.userCode, pais);
        this.ajustePrecioService.syncAdminFactor(pais);
      },
      error: () => {
        if (this.tareas.length === 0) {
          this.appToast.error('No se pudieron cargar las tareas. Revisá tu conexión e intentá de nuevo.', 'Error de carga');
        } else {
          this.appToast.warning('No se pudo actualizar el catálogo de tareas. Estás viendo datos guardados anteriormente.', 'Sin conexión');
        }
      }
    });
  }
}

  private aplicarFactoresCatalogo(): void {
    if (!this.userData?.pais || this.tareasCatalogoBase.length === 0) return;
    if (this.trialMode || this.codeExpired) {
      const demo = this.tareasCatalogoBase.map(t => ({ ...t, costo: 1234, totalCost: 1234 }));
      this.tareas = demo;
      this.aplicarFiltrosTareas();
      return;
    }
    const pais = this.userData.pais;
        const adminFactor = this.ajustePrecioService.getAdminFactorLocal(pais);
        const userFactor  = this.ajustePrecioService.getFactorLocal(this.userCode, pais);
    const provinciaFactor = this.getProvinciaFactor();
    const compound = Math.round(adminFactor * userFactor * provinciaFactor * 1_000_000) / 1_000_000;
    const ajustadas = compound !== 1
      ? this.tareasCatalogoBase.map(t => ({ ...t, costo: Math.round(t.costo * compound * 100) / 100 }))
      : this.tareasCatalogoBase.map(t => ({ ...t }));
    this.tareas = ajustadas;
    this.aplicarFiltrosTareas();
  }

  getProvinciaIndice(provincia: string | null | undefined): number {
    return this.provinciaService.getIndiceManoObra(provincia);
  }

  getProvinciaFactor(): number {
    return this.getProvinciaIndice(this.provinciaSeleccionada) / 100;
  }

  seleccionarProvincia(provincia: string): void {
    if (this.trialMode) {
      this.uiDialog.info({
        title: 'Modo demo',
        text: 'Podés consultar las provincias, pero necesitás un código de acceso para seleccionar una.'
      });
      return;
    }
    this.provinciaSeleccionada = provincia;
    this.aplicarFactoresCatalogo();
    localStorage.setItem(`provincia_seleccionada_${this.userCode || 'anon'}`, provincia);
  }

  provinciaAjusteLabel(provincia: string): string {
    const diferencia = this.getProvinciaIndice(provincia) - 100;
    if (diferencia === 0) return 'Base';
    return `${diferencia > 0 ? '+' : ''}${diferencia}%`;
  }










async loadTareasAgregadas(): Promise<void> {
    // Cargar desde localStorage como respaldo inicial

  /*if (this.trialMode) {
    const storedTareas = localStorage.getItem('tareasAgregadas');
    this.tareasAgregadas = storedTareas ? JSON.parse(storedTareas) : [];
    this.mostrarTabla = this.tareasAgregadas.length > 0;
    return;
  }*/

if (this.trialMode) {
  const key = this.demoTareasKey(this.selectedEmpresaId?.id ?? null);
  const stored = localStorage.getItem(key);
  this.tareasAgregadas = stored ? JSON.parse(stored) : [];
  this.mostrarTabla = this.tareasAgregadas.length > 0;
  return;
}

    const storedTasks = await this.getStoredAuthTasksLocal();
    if (storedTasks.length > 0) {
      this.tareasAgregadas = storedTasks;
      this.mostrarTabla = this.tareasAgregadas.length > 0;
    }

    if (!navigator.onLine && storedTasks.length > 0) {
      return;
    }

    // Sincronizar con el backend
    if (this.userCode) {
      this.userTareaService.getTareasByUserCode(this.userCode).pipe(takeUntil(this.destroy$)).subscribe({
        next: (tareas) => {
          this.tareasAgregadas = tareas;
          this.actualizarTablaYStorage();
        },
        error: () => {
          this.appToast.error('Error al cargar las tareas agregadas del backend', 'Error');
        }
      });
    }
  }




  seleccionar(tarea: Tarea): void {
  if (!this.trialMode && !this.userCode) {
    this.uiDialog.warning({ title: 'Sin sesión', text: 'Debe iniciar sesión para agregar tareas.' });
    return;
  }

  this.tareaSeleccionada = {
    ...tarea,
    descripcion: '',
    totalCost: this.calcularTotalCosto(tarea)
  };
  this.abrirModal();
}





    abrirModal(): void {
      this.costoModalTexto = this.formatearPrecioArgentino(this.tareaSeleccionada.costo);
      const modal = new bootstrap.Modal(document.getElementById('miModal') as HTMLElement);
      modal.show();
    }

    actualizarCostoDesdeModal(valor: string): void {
      this.costoModalTexto = valor;
      const normalizado = String(valor ?? '')
        .replace(/\s/g, '')
        .replace(/[^\d,.-]/g, '')
        .replace(/\./g, '')
        .replace(',', '.');
      const numero = Number(normalizado);

      if (Number.isFinite(numero)) {
        this.tareaSeleccionada.costo = Math.round(numero);
        this.tareaSeleccionada.totalCost = this.calcularTotalCosto(this.tareaSeleccionada);
      }
    }

    formatearCostoModal(): void {
      this.costoModalTexto = this.formatearPrecioArgentino(this.tareaSeleccionada.costo);
    }

    private formatearPrecioArgentino(valor: number | null | undefined): string {
      const numero = Number(valor);
      return Number.isFinite(numero)
        ? Math.round(numero).toLocaleString('es-AR', { maximumFractionDigits: 0 })
        : '';
    }






actualizarTarea(): void {
    if (this.tareaSeleccionada?.id) {
      const updatedTarea: UserTarea = {
        ...this.tareaSeleccionada,
        userCode: this.userCode,
        pais: this.userData.pais,
        rubro: this.tareaSeleccionada.rubro || '',
        categoria: this.tareaSeleccionada.categoria || '',
        totalCost: this.calcularTotalCosto(this.tareaSeleccionada)
      };
      this.userTareaService.updateUserTarea(this.tareaSeleccionada.id, updatedTarea).subscribe({
        next: (tareaActualizada) => {
          const index = this.tareasAgregadas.findIndex(t => t.id === this.tareaSeleccionada.id);
          if (index !== -1) {
            this.tareasAgregadas[index] = tareaActualizada;
          }
          this.actualizarTablaYStorage();
          this.resetTareaSeleccionada();
          this.uiDialog.success({ title: 'Tarea actualizada', text: 'Los cambios fueron guardados correctamente.' });
        },
        error: () => {
          const index = this.tareasAgregadas.findIndex(t => t.id === this.tareaSeleccionada.id);
          if (index !== -1) {
            this.tareasAgregadas[index] = updatedTarea;
            this.actualizarTablaYStorage();
          }
          this.resetTareaSeleccionada();
          this.uiDialog.error({ title: 'Error al actualizar', text: 'No se pudo sincronizar con el servidor. La tarea fue actualizada localmente.' });
        }
      });
    }
  }





agregarTarea(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }

if (this.trialMode) {
  const demoEmpresaId = this.selectedEmpresaId?.id ?? null;
  const demoKey = this.demoTareasKey(demoEmpresaId);
  let demoList: UserTarea[];
  try { demoList = JSON.parse(localStorage.getItem(demoKey) || '[]'); } catch { demoList = []; }

  if (demoList.length >= 7) {
    this.uiDialog.warning({ title: 'Límite alcanzado', text: 'En el plan demo solo podés agregar hasta 7 tareas por presupuesto.' });
    return;
  }

  const nuevaTarea: UserTarea = {
    ...this.tareaSeleccionada,
    id: this.tareaSeleccionada.id || Date.now(),
    userCode: this.userCode,
    pais: this.userData?.pais || 'Argentina',
    rubro: this.tareaSeleccionada.rubro || '',
    categoria: this.tareaSeleccionada.categoria || '',
    totalCost: this.calcularTotalCosto(this.tareaSeleccionada)
  };

  demoList.push(nuevaTarea);
  this.tareasAgregadas = demoList;
  this.mostrarTabla = true;

  localStorage.setItem(demoKey, JSON.stringify(demoList));
  localStorage.setItem('tareasAgregadas', JSON.stringify(demoList));

  this.presupuestoService.setTareasAgregadas(this.tareasAgregadas);
  this.updatePaginatedTareasPanel();
  this.uiDialog.success({ title: 'Tarea agregada', text: 'La tarea fue agregada en modo demo.' });
  this.saveToRecent(nuevaTarea); // Save even in demo
  this.resetTareaSeleccionada();
  return;
}



    if (!this.userCode) {
      this.appToast.warning('Debe iniciar sesión para agregar tareas', 'Sin sesión');
      return;
    }

    const nuevaTarea: UserTarea = {
      ...this.tareaSeleccionada,
      id: this.tareaSeleccionada.id || Date.now(),
      userCode: this.userCode,
      pais: this.userData.pais,
      rubro: this.tareaSeleccionada.rubro || '',
      categoria: this.tareaSeleccionada.categoria || '',
      totalCost: this.calcularTotalCosto(this.tareaSeleccionada)
    };

    const guardarLocal = (mensaje?: string) => {
      if (!this.tareasAgregadas.some(t => t.id === nuevaTarea.id)) {
        this.tareasAgregadas.push(nuevaTarea);
      }
      this.mostrarTabla = true;
      localStorage.setItem('tareasAgregadas', JSON.stringify(this.tareasAgregadas));
      localStorage.setItem(this.authTareasKey(this.selectedEmpresaId?.id ?? null), JSON.stringify(this.tareasAgregadas));
      this.presupuestoService.setTareasAgregadas(this.tareasAgregadas);
      this.saveToRecent(nuevaTarea); // Save to recent tasks
      if (mensaje) {
        this.appToast.info(mensaje, 'Informacion');
      }
      this.resetTareaSeleccionada();
    };

    this.userTareaService.addUserTarea(nuevaTarea).subscribe({
      next: (tarea) => {
        // liveQuery effect updates tareasAgregadas; just update secondary state
        this.mostrarTabla = true;
        this.saveToRecent(tarea);
        this.uiDialog.success({ title: 'Tarea agregada', text: 'La tarea fue agregada correctamente.' });
        this.resetTareaSeleccionada();
      },
      error: (error) => {
        console.error('Error al agregar tarea:', error.message, nuevaTarea);
        guardarLocal(error.message || 'Error al sincronizar con el backend, tarea guardada localmente');
      }
    });
  }

  async verPresupuesto(): Promise<void> {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  // Permitir vista previa incluso sin empresa o cliente seleccionados.
    localStorage.removeItem('selectedPresupuestoName');
  if (this.clienteSeleccionado) {
    localStorage.setItem('selectedCliente', JSON.stringify(this.clienteSeleccionado));
  } else {
    localStorage.removeItem('selectedCliente');
  }

  if (this.selectedEmpresaId) {
    localStorage.setItem('selectedEmpresa', JSON.stringify(this.selectedEmpresaId));
  } else {
    localStorage.removeItem('selectedEmpresa');
  }

  localStorage.setItem('selectedTareas', JSON.stringify(this.tareasAgregadas ?? []));
  await this.localStore.setState('budget:active-preview', {
    presupuesto: this.presupuestoSeleccionado,
    empresa: this.selectedEmpresaId ?? null,
    cliente: this.clienteSeleccionado ?? null,
    tareas: this.tareasAgregadas ?? [],
    name: this.presupuestoSeleccionado?.name || '',
    budgetDate: this.budgetDate || new Date().toISOString()
  });
  this.route.navigate(['/presupuesto']);



}






async cargarPresupuestoDesdeLista(presupuesto: SavedPresupuesto): Promise<void> {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  console.debug('[dashboard] cargarPresupuestoDesdeLista', presupuesto.id, presupuesto.name);
  await this.aplicarPresupuestoGuardado(presupuesto, { scrollToTable: true });
}

async confirmarLimpiarPresupuesto(): Promise<void> {
  if (!this.presupuestoSeleccionado) return;
  const confirmed = await this.uiDialog.confirm({
    title: 'Quitar presupuesto cargado',
    text: `¿Querés quitar "${this.presupuestoSeleccionado.name}" del panel? Los datos cargados se borrarán.`,
    confirmText: 'Quitar',
    tone: 'danger',
  });
  if (!confirmed) return;
  this.limpiarPresupuestoCargado();
}

private async aplicarPresupuestoGuardado(
  presupuesto: SavedPresupuesto,
  options: { scrollToTable?: boolean; useStoredBaseline?: boolean } = {}
): Promise<void> {
  const { scrollToTable = true, useStoredBaseline = false } = options;
  const esPrimeraCarga = !this.presupuestoSeleccionado;
  this.presupuestoPendiente = null;
  this.presupuestoSeleccionado = presupuesto;

  /*console.log('[PRESUPUESTO] aplicarPresupuestoGuardado - iniciando', {
    id: presupuesto.id,
    name: presupuesto.name,
    cliente: presupuesto.cliente,
    empresa: presupuesto.empresa,
    tareas: presupuesto.tareas?.map(t => ({ id: t.id, tarea: t.tarea }))
  });*/

  // Todo el estado de UI ANTES del await para evitar race conditions con effects

  // 1. TAREAS
  this.tareasAgregadas = (presupuesto.tareas || []).map(tarea => ({
    ...tarea,
    totalCost: Number(tarea.totalCost) || 0
  }));
  this.mostrarTabla = this.tareasAgregadas.length > 0;
  localStorage.setItem('tareasAgregadas', JSON.stringify(this.tareasAgregadas));
  this.presupuestoService.setTareasAgregadas(this.tareasAgregadas);
  this.tareasCurrentPage = 1;

  // 2. BASELINE: al restaurar tras refresh se usa el guardado en localStorage (IDB aún no cargó)
  if (!useStoredBaseline) {
    const storeTareasSnapshot = this.userTareaStore.tareas();
    this.presupuestoModeBaselineIds = new Set(
      storeTareasSnapshot.map(t => t.id).filter((id): id is number => !!id)
    );
    localStorage.setItem('presupuestoBaselineIds', JSON.stringify([...this.presupuestoModeBaselineIds]));
    /*console.log('[PRESUPUESTO] baseline NUEVO - store tiene', storeTareasSnapshot.length, 'tareas, ids:', [...this.presupuestoModeBaselineIds]);*/
  } else {
    /*console.log('[PRESUPUESTO] baseline RESTAURADO desde localStorage:', [...this.presupuestoModeBaselineIds]);*/
  }

  // 3. CLIENTE — busca en lista local primero, luego en signal del store, fallback al objeto del presupuesto
  if (presupuesto.cliente && presupuesto.cliente.id) {
    const clienteId = presupuesto.cliente.id;
    const clienteEncontrado =
      this.clientes.find(c => c.id === clienteId && c.name) ??
      this.clienteStore.clientes().find(c => c.id === clienteId && c.name);
    this.clienteSeleccionado = clienteEncontrado ?? presupuesto.cliente;
  } else {
    this.clienteSeleccionado = null;
  }
  this.syncSelectedClienteStorage();

  // 4. EMPRESA (guardar la del usuario para restaurar al quitar carga)
  // Solo en la primera carga del presupuesto, no al re-aplicar tras guardar/editar.
  // Si la empresa actual coincide con la del presupuesto, guardamos null: el usuario
  // no la seleccionó explícitamente (vino de preferencias del servidor) y "quitar carga"
  // debe limpiar el logo en lugar de restaurar la misma empresa.
  if (esPrimeraCarga) {
    const presupuestoEmpresaId = presupuesto.empresa?.id != null ? Number(presupuesto.empresa.id) : null;
    const currentEmpresaId = this.selectedEmpresaId?.id != null ? Number(this.selectedEmpresaId.id) : null;
    const mismaEmpresa = presupuestoEmpresaId != null && currentEmpresaId === presupuestoEmpresaId;
    this.empresaBeforePresupuesto = mismaEmpresa ? null : this.selectedEmpresaId;
  }
  const empresaRaw = presupuesto.empresa || null;
  // Preferir la empresa del store local (tiene logoUrl y userCode completos)
  const empresaDelPresupuesto = empresaRaw?.id
    ? (this.empresas.find(e => e.id === empresaRaw.id) ?? empresaRaw)
    : null;
  this.selectedEmpresaId = empresaDelPresupuesto;
  this.syncSelectedEmpresaStorage(empresaDelPresupuesto);
  this.cargarDatosEmpresaSeleccionada();
  void this.actualizarImagenEmpresa(empresaDelPresupuesto);

  this.budgetDate = presupuesto.budgetDate
    ? presupuesto.budgetDate.split('T')[0]
    : (presupuesto.createdAt ? presupuesto.createdAt.split('T')[0] : new Date().toISOString().split('T')[0]);

  // Persistencia IDB (async, no afecta estado de UI)
  localStorage.setItem('presupuestoCargado', JSON.stringify(presupuesto));
  localStorage.setItem('selectedPresupuestoName', presupuesto.name);
  if (presupuesto.id && navigator.onLine) {
    this.authService.saveLastPresupuesto(presupuesto.id).subscribe();
  }
  await this.localStore.setState('budget:active-preview', {
    presupuesto,
    empresa: presupuesto.empresa || null,
    cliente: presupuesto.cliente || null,
    tareas: presupuesto.tareas || [],
    name: presupuesto.name,
    budgetDate: presupuesto.createdAt || new Date().toISOString()
  });

  this.updatePaginatedTareasPanel();

  if (scrollToTable) {
    setTimeout(() => {
      const tabla = document.querySelector('.table-responsive');
      if (tabla) {
        tabla.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  }
}




toggleSavedBudgetsPanel(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  const nextState = !this.showSavedBudgetsPanel;
  this.showSavedBudgetsPanel = nextState;
  if (nextState) {
    this.showTareasPanel = false;
  }
}

openSaveBudgetModal(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  if (this.trialMode) {
    this.uiDialog.info({ title: 'Modo demo', text: 'Guardar presupuestos no está habilitado en el modo de prueba.' });
    return;
  }
  if (!this.tareasAgregadas.length) {
    this.uiDialog.info({ title: 'Tareas requeridas', text: 'Agrega al menos una tarea antes de guardar el presupuesto.' });
    return;
  }
  console.log('[SAVE-MODAL] open → selectedEmpresaId:', this.selectedEmpresaId, '| empresaName:', this.empresaName, '| clienteSeleccionado:', this.clienteSeleccionado, '| presupuestoSeleccionado:', this.presupuestoSeleccionado?.id);
  this.nombrePresupuestoModal = this.presupuestoSeleccionado?.name || '';
  this._presupuestoGuardadoExitosamente = false;
  this.showSaveBudgetModal = true;
}

  closeSaveBudgetModal(): void {
  this.showSaveBudgetModal = false;
  this.nombrePresupuestoModal = '';
  this.budgetDate = '';
  const modalEl = document.getElementById('saveBudgetModal');
  if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
}

guardarPresupuestoDesdeModal(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  const nombre = this.nombrePresupuestoModal.trim();
  if (!nombre || !this.presupuestosGuardadosComponent) return;
  this.showSaveBudgetModal = false;
  this.presupuestosGuardadosComponent.nombreTemporal = nombre;
  this.presupuestosGuardadosComponent.budgetDateTemporal = this.budgetDate || null;
  this.presupuestosGuardadosComponent.guardarPresupuestoActual();
  this._presupuestoGuardadoExitosamente = false;
  this.nombrePresupuestoModal = '';
  setTimeout(() => {
    this.showTareasPanel = false;
    this.showSavedBudgetsPanel = true;
  }, 400);
}

guardarComoNuevoDesdeModal(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  const nombre = this.nombrePresupuestoModal.trim();
  if (!nombre || !this.presupuestosGuardadosComponent) return;
  if (nombre === this.presupuestoSeleccionado?.name) {
    this.appToast.error('Cambiá el nombre para crear un presupuesto nuevo.');
    return;
  }
  this.showSaveBudgetModal = false;
  this.presupuestosGuardadosComponent.nombreTemporal = nombre;
  this.presupuestosGuardadosComponent.budgetDateTemporal = this.budgetDate || null;
  this.presupuestosGuardadosComponent.guardarComoNuevo();
  this.nombrePresupuestoModal = '';
  setTimeout(() => {
    this.showTareasPanel = false;
    this.showSavedBudgetsPanel = true;
  }, 400);
}

toggleTareasPanel(): void {
  // Si el panel ya está abierto, cerrarlo sin validaciones.
  if (this.showTareasPanel) {
    this.showTareasPanel = false;
    return;
  }

  // A partir de aquí: intento de ABRIR el panel.
  if (!this.trialMode) {
    const storeTareas = this.userTareaStore.tareas();
    if (storeTareas.length > 0 && this.tareasAgregadas.length === 0) {
      this.tareasAgregadas = [...storeTareas];
      this.mostrarTabla = true;
      this.presupuestoService.setTareasAgregadas(this.tareasAgregadas);
    }
  }

  this.tareasCurrentPage = 1;
  this.updatePaginatedTareasPanel();
  this.showTareasPanel = true;
}

onPresupuestoEliminado(p: SavedPresupuesto) {
  // si es el que está cargado, limpiar
  if (this.presupuestoSeleccionado?.id === p.id) {
    this.limpiarPresupuestoCargado();
  }
}



async eliminarTodasLasTareas(): Promise<void> {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  const confirmed = await this.uiDialog.confirmDelete(
    'todas las tareas',
    'Se eliminarán todas las tareas del presupuesto actual. Esta acción no se puede deshacer.'
  );
  if (!confirmed) return;

  // 1. Persistir en backend
  if (this.userCode) {
    await lastValueFrom(this.userTareaService.deleteAllByUserCode(this.userCode)).catch(() => {});
  }

  // 2. Limpiar IDB (todas las capas de caché del usuario)
  if (this.userCode) {
    await this.localStore.markAllUserTareasDeletedByUserCode(this.userCode).catch(() => {});
    void this.userTareaService.cacheUserTareas(`user:${this.userCode}`, []).catch(() => {});
  }

  // 3. Limpiar estado local + localStorage
  this.tareasAgregadas = [];
  this.tareasAgregadasPaginadas = [];
  this.tareasCurrentPage = 1;
  this.mostrarTabla = false;
  this.presupuestoService.setTareasAgregadas([]);
  localStorage.removeItem('selectedTareas');
  void this.localStore.removeState('budget:active-preview').catch(() => {});
}

limpiarPresupuestoCargado() {
  if (this.trialMode) {
  this.uiDialog.info({ title: 'Modo demo', text: 'Esta función no está habilitada en el modo de prueba.' });
  return;
}

  // Quitar info del presupuesto cargado
  this.presupuestoSeleccionado = null;
  this.budgetDate = '';
  localStorage.removeItem('presupuestoCargado');
  localStorage.removeItem('selectedPresupuestoName');
  localStorage.removeItem('presupuestoBaselineIds');
  this.localStore.removeState('budget:active-preview');
  if (navigator.onLine) this.authService.saveLastPresupuesto(null).subscribe();

  // Limpiar cliente que venía del presupuesto
  this.clienteSeleccionado = null;
  this.clienteStore.select(null);
  localStorage.removeItem('selectedCliente');
  localStorage.removeItem('selectedClienteId');
  this.localStore.removeState(this.dashboardStateKey('selectedCliente'));

  // Restaurar empresa guardada antes de entrar en modo presupuesto
  const empresaARestore = this.empresaBeforePresupuesto;
  this.empresaBeforePresupuesto = null;
  this.selectedEmpresaId = empresaARestore;
  this.syncSelectedEmpresaStorage(empresaARestore);
  this.empresaStore.select(empresaARestore);
  this.cargarDatosEmpresaSeleccionada();
  void this.actualizarImagenEmpresa(empresaARestore);
  this.presupuestoModeBaselineIds = new Set();

  // Volver a cargar tareas del usuario
  if (this.userCode) {
    const tareasLocales = this.getStoredAuthTasks(this.selectedEmpresaId?.id);
    if (tareasLocales.length > 0) {
      this.applyCurrentTasks(tareasLocales);
      if (!navigator.onLine) {
        localStorage.removeItem('selectedTareas');
        return;
      }
    }

    this.userTareaService.getTareasByUserCode(this.userCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: (tareas) => {
        this.applyCurrentTasks(tareas || []);
      },
      error: () => {
        if (tareasLocales.length === 0) {
          this.applyCurrentTasks([]);
        }
      }
    });
  } else {
    this.applyCurrentTasks([]);
  }

  localStorage.removeItem('selectedTareas');

  // Sincronizar con el servidor para que el siguiente refresh no restaure
  // la empresa del presupuesto desde las preferencias del servidor.
  this.syncPreferencesToServer();
}




onPresupuestoActualizado(p: SavedPresupuesto) {
  console.debug('[dashboard] onPresupuestoActualizado', p.id, p.name);
  // actualizar estado y localStorage
  this.presupuestoSeleccionado = p;
  localStorage.setItem('presupuestoCargado', JSON.stringify(p));
  localStorage.setItem('selectedPresupuestoName', p.name);

  // refrescar tareas y UI usando tu método existente
  void this.aplicarPresupuestoGuardado(p, { scrollToTable: false, useStoredBaseline: true });
}

closeSavedBudgetsPanel(): void {
  this.showSavedBudgetsPanel = false;
}

async triggerManualSync(): Promise<void> {
  if (this.offlineSync.isSyncing()) {
    this.appToast.info('La sincronización ya está en curso.', 'Sincronizando');
    return;
  }

  if (!this.offlineStatus.isOnline()) {
    this.appToast.warning('Necesitas conexión para sincronizar los cambios pendientes.', 'Sin conexión');
    return;
  }

  if (!this.offlineSync.hasPendingOps()) {
    this.appToast.info('No hay cambios pendientes para sincronizar.', 'Todo al día');
    return;
  }

  this.appToast.info('Iniciando sincronización manual...', 'Sincronización');
  await this.offlineSync.syncPendingOps();
}

openColorSchemeModal(): void {
  const empresaModalEl = document.getElementById('exampleModal');
  if (empresaModalEl && empresaModalEl.classList.contains('show')) {
    const empresaModalInstance = bootstrap.Modal.getInstance(empresaModalEl) || new bootstrap.Modal(empresaModalEl);
    empresaModalInstance.hide();
  }
  const colorSchemeModalEl = document.getElementById('colorSchemeModal');
  if (colorSchemeModalEl) {
    const colorSchemeModalInstance = bootstrap.Modal.getInstance(colorSchemeModalEl) || new bootstrap.Modal(colorSchemeModalEl);
    colorSchemeModalInstance.show();
  }
}

  abrirSelectorColor(target: ColorPickerTarget): void {
    const hex = this.normalizarColorHex(this.obtenerColorPickerValue(target), '#ffffff');
    const hsv = this.hexToHsv(hex);
    this.colorPickerTarget = target;
    this.colorPickerDraft = { hex, ...hsv };
    this.colorPickerPointerMode = null;
    this.colorPickerOpen = true;
  }

  cerrarSelectorColor(): void {
    this.colorPickerOpen = false;
    this.colorPickerTarget = null;
    this.colorPickerPointerMode = null;
  }

  aplicarSelectorColor(): void {
    const hex = this.normalizarColorHex(this.colorPickerDraft.hex, '');
    if (!hex) {
      this.appToast.warning('Ingresá un color HEX válido, por ejemplo #409EFF.');
      return;
    }
    if (this.colorPickerTarget) this.asignarColorPickerValue(this.colorPickerTarget, hex);
    this.cerrarSelectorColor();
  }

  async copiarColorPicker(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.colorPickerDraft.hex);
      this.appToast.info('Color copiado al portapapeles.');
    } catch {
      this.appToast.warning('No se pudo copiar el color automáticamente.');
    }
  }

  async copiarCodigoAcceso(): Promise<void> {
    const code = this.userCode?.trim();
    if (!code) {
      this.appToast.warning('No hay un código de acceso disponible.');
      return;
    }

    try {
      await navigator.clipboard.writeText(code);
      this.appToast.info('Código de acceso copiado al portapapeles.');
    } catch {
      this.appToast.warning('No se pudo copiar el código automáticamente.');
    }
  }

  onColorPickerHexChange(value: string): void {
    const hex = this.normalizarColorHex(value, '');
    if (!hex) {
      this.colorPickerDraft = { ...this.colorPickerDraft, hex: value.toUpperCase() };
      return;
    }
    this.colorPickerDraft = {
      hex,
      ...this.hexToHsv(hex)
    };
  }

  iniciarColorPickerSuperficie(mode: 'square' | 'hue', event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.colorPickerPointerMode = mode;
    this.actualizarColorPickerDesdePunto(event, mode);
  }

  @HostListener('document:pointermove', ['$event'])
  onColorPickerPointerMove(event: PointerEvent): void {
    if (this.colorPickerPointerMode) {
      this.actualizarColorPickerDesdePunto(event, this.colorPickerPointerMode);
    }
  }

  @HostListener('document:pointerup')
  onColorPickerPointerUp(): void {
    this.colorPickerPointerMode = null;
  }

  get colorPickerSquareBackground(): string {
    return `linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, hsl(${this.colorPickerDraft.hue} 100% 50%))`;
  }

  get colorPickerHueBackground(): string {
    return 'linear-gradient(to bottom, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)';
  }

  get colorPickerTargetLabel(): string {
    switch (this.colorPickerTarget) {
      case 'primary': return 'Color principal';
      case 'secondary': return 'Fondo del gradiente · Color 1';
      case 'secondary2': return 'Fondo del gradiente · Color 2';
      case 'text': return 'Color de texto general';
      case 'table': return 'Fondo del encabezado de tabla';
      case 'tableBody': return 'Fondo del cuerpo de tabla';
      case 'tableText': return 'Texto del encabezado de tabla';
      case 'infoBox': return 'Fondo de cajas de información';
      default: return 'Seleccionar color';
    }
  }

  get colorPickerRgb(): { red: number; green: number; blue: number } {
    const { red, green, blue } = this.hsvToRgb(
      this.colorPickerDraft.hue,
      this.colorPickerDraft.saturation,
      this.colorPickerDraft.value
    );
    return { red, green, blue };
  }

  private actualizarColorPickerDesdePunto(event: PointerEvent, mode: 'square' | 'hue'): void {
    const elementId = mode === 'square' ? 'colorPickerSquare' : 'colorPickerHue';
    const element = document.getElementById(elementId);
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const next = mode === 'square'
      ? {
          ...this.colorPickerDraft,
          saturation: x,
          value: 1 - y,
          hex: this.hsvToHex(this.colorPickerDraft.hue, x, 1 - y)
        }
      : {
          ...this.colorPickerDraft,
          hue: Math.round(y * 360) % 360,
          hex: this.hsvToHex(Math.round(y * 360) % 360, this.colorPickerDraft.saturation, this.colorPickerDraft.value)
        };
    this.colorPickerDraft = next;
  }

  private obtenerColorPickerValue(target: ColorPickerTarget): string {
    switch (target) {
      case 'primary': return this.presupuestoColorPrimario;
      case 'secondary': return this.presupuestoColorSecundario;
      case 'secondary2': return this.presupuestoColorSecundario2;
      case 'text': return this.presupuestoColorTexto;
      case 'table': return this.presupuestoColorTabla;
      case 'tableBody': return this.presupuestoColorTablaCuerpo;
      case 'tableText': return this.presupuestoColorTablaTexto;
      case 'infoBox': return this.presupuestoInfoBoxColorHex;
    }
  }

  private asignarColorPickerValue(target: ColorPickerTarget, value: string): void {
    switch (target) {
      case 'primary': this.presupuestoColorPrimario = value; break;
      case 'secondary': this.presupuestoColorSecundario = value; break;
      case 'secondary2': this.presupuestoColorSecundario2 = value; break;
      case 'text': this.presupuestoColorTexto = value; break;
      case 'table': this.presupuestoColorTabla = value; break;
      case 'tableBody': this.presupuestoColorTablaCuerpo = value; break;
      case 'tableText': this.presupuestoColorTablaTexto = value; break;
      case 'infoBox': this.presupuestoInfoBoxColorHex = value; break;
    }
  }

  private normalizarColorHex(value: string, fallback: string): string {
    const raw = String(value || '').trim().replace(/^#/, '');
    if (/^[\da-f]{3}$/i.test(raw)) {
      return `#${raw.split('').map(char => char + char).join('').toUpperCase()}`;
    }
    if (/^[\da-f]{6}$/i.test(raw)) return `#${raw.toUpperCase()}`;
    return fallback;
  }

  private hexToHsv(hex: string): Omit<ColorPickerDraft, 'hex'> {
    const normalized = this.normalizarColorHex(hex, '#ffffff').slice(1);
    const red = parseInt(normalized.slice(0, 2), 16) / 255;
    const green = parseInt(normalized.slice(2, 4), 16) / 255;
    const blue = parseInt(normalized.slice(4, 6), 16) / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;
    let hue = 0;

    if (delta !== 0) {
      if (max === red) hue = 60 * (((green - blue) / delta) % 6);
      else if (max === green) hue = 60 * ((blue - red) / delta + 2);
      else hue = 60 * ((red - green) / delta + 4);
    }
    if (hue < 0) hue += 360;

    return {
      hue: Math.round(hue) % 360,
      saturation: max === 0 ? 0 : delta / max,
      value: max
    };
  }

  private hsvToRgb(hue: number, saturation: number, value: number): { red: number; green: number; blue: number } {
    const chroma = value * saturation;
    const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
    const match = value - chroma;
    let red = 0;
    let green = 0;
    let blue = 0;

    if (hue < 60) [red, green, blue] = [chroma, x, 0];
    else if (hue < 120) [red, green, blue] = [x, chroma, 0];
    else if (hue < 180) [red, green, blue] = [0, chroma, x];
    else if (hue < 240) [red, green, blue] = [0, x, chroma];
    else if (hue < 300) [red, green, blue] = [x, 0, chroma];
    else [red, green, blue] = [chroma, 0, x];

    return {
      red: Math.round((red + match) * 255),
      green: Math.round((green + match) * 255),
      blue: Math.round((blue + match) * 255)
    };
  }

  private hsvToHex(hue: number, saturation: number, value: number): string {
    const { red, green, blue } = this.hsvToRgb(hue, saturation, value);
    return `#${[red, green, blue].map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }

saveColorScheme(): void {
  try {
    localStorage.setItem(this.colorSchemeStorageKey, JSON.stringify(this.colorScheme));
    this.colorSchemeMessageVisible = true;
    setTimeout(() => {
      this.colorSchemeMessageVisible = false;
    }, 2000);
  } catch (error) {
    console.error('No se pudo guardar el esquema de colores.', error);
  }
}

private loadColorScheme(): ColorScheme {
  try {
    const storedScheme = localStorage.getItem(this.colorSchemeStorageKey);
    if (storedScheme) {
      const parsedScheme = JSON.parse(storedScheme);
      return { ...this.defaultColorScheme, ...parsedScheme };
    }
  } catch (error) {
    console.error('No se pudo cargar el esquema de colores.', error);
  }
  return { ...this.defaultColorScheme };
}

  private normalizarTextoBusqueda(valor: unknown): string {
    return String(valor ?? '')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase('es')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  private actualizarOpcionesFiltroTareas(): void {
    const fuente = this.tareasCatalogoBase.length > 0 ? this.tareasCatalogoBase : this.tareas;
    const unicos = (valores: Array<string | null | undefined>): string[] => [
      ...new Set(
        valores
          .map(valor => String(valor ?? '').trim())
          .filter(Boolean)
      )
    ].sort((a, b) => a.localeCompare(b, 'es'));

    this.rubrosTareas = unicos(fuente.map(tarea => tarea.rubro));
    this.categoriasTareas = unicos(fuente.map(tarea => tarea.categoria));

    const filtrosDisponibles = new Set([
      ...this.rubrosTareas.map(rubro => `rubro|${rubro}`),
      ...this.categoriasTareas.map(categoria => `categoria|${categoria}`)
    ]);

    if (this.filtroTarea && !filtrosDisponibles.has(this.filtroTarea)) {
      this.filtroTarea = '';
    }
  }

  private aplicarFiltrosTareas(): void {
    const fragmentos = this.normalizarTextoBusqueda(this.busquedaTareas).split(/\s+/).filter(Boolean);
    const [tipoFiltro, ...valorFiltroPartes] = this.filtroTarea.split('|');
    const valorFiltro = this.normalizarTextoBusqueda(valorFiltroPartes.join('|'));

    this.tareasFiltradas = this.tareas.filter(tarea => {
      const valorClasificacion = tipoFiltro === 'rubro' ? tarea.rubro : tarea.categoria;
      const coincideFiltro = !valorFiltro || this.normalizarTextoBusqueda(valorClasificacion) === valorFiltro;
      if (!coincideFiltro) return false;

      if (fragmentos.length === 0) return true;

      const textoBuscable = this.normalizarTextoBusqueda([
        tarea.tarea,
        tarea.descripcion,
        tarea.rubro,
        tarea.categoria,
        tarea.pais,
        tarea.costo,
        tarea.area,
        tarea.descuento,
        tarea.totalCost
      ].join(' '));

      return fragmentos.every(fragmento => textoBuscable.includes(fragmento));
    });
  }

  get filtroTareaLabel(): string {
    if (!this.filtroTarea) return 'Filtrar: todos';
    const [, ...valorPartes] = this.filtroTarea.split('|');
    return valorPartes.join('|') || 'Filtrar: todos';
  }

  toggleFiltroTareasDropdown(): void {
    this.filtroTareasDropdownOpen = !this.filtroTareasDropdownOpen;
  }

  seleccionarFiltroTarea(valor: string): void {
    this.filtroTarea = valor;
    this.filtroTareasDropdownOpen = false;
    this.aplicarFiltrosTareas();
  }

  @HostListener('document:click', ['$event'])
  cerrarFiltroTareasAlHacerClickFuera(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.task-filter-dropdown')) {
      this.filtroTareasDropdownOpen = false;
    }
  }

  buscar(event: Event): void {
    this.busquedaTareas = (event.target as HTMLInputElement).value;
    this.aplicarFiltrosTareas();
  }



abrirModalClientes(): void {
  if (this.showTareasPanel) {
    this._reabrirTareasPanelOnClientesClose = true;
    this.showTareasPanel = false;
  }
  const el = document.getElementById('listaClientesModal');
  if (el) {
    const instance = bootstrap.Modal.getOrCreateInstance(el);
    instance.show();
  }
}

openClientModal(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  if (this.trialMode && this.getDemoClientesCount() >= this.currentClienteLimit) {
    this.uiDialog.info({
      title: 'Límite alcanzado',
      text: 'En modo demo podés guardar hasta ' + this.currentClienteLimit + ' clientes.'
    });
    return;
  }

  if (!this.trialMode && this.totalClientesUsuario >= this.currentClienteLimit) {
    this.uiDialog.info({
      title: 'Límite alcanzado',
      text: 'Tu plan permite guardar hasta ' + this.currentClienteLimit + ' clientes.'
    });
    return;
  }

  const listaModalEl = document.getElementById('listaClientesModal');
  if (listaModalEl) {
    const listaModal = bootstrap.Modal.getInstance(listaModalEl);
    listaModal?.hide();
  }

  setTimeout(() => {
    const modalElement = document.getElementById('clientModal');
    if (!modalElement) {
      return;
    }
    this.mostrarModalSobrePanel(modalElement);
  }, 200);
}





solicitarConfirmacionEliminarTarea(tarea: UserTarea): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  if (!tarea?.id) {
    return;
  }

  const descripcion = tarea.tarea || tarea.descripcion || 'esta tarea';

  this.uiDialog.confirmDelete(descripcion).then(confirmed => {
    if (confirmed) this.eliminarTarea(tarea.id);
  });
}


confirmarEliminarTarea(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  if (this.tareaAEliminar == null) {
    return;
  }
  const id = this.tareaAEliminar;
  this.tareaAEliminar = null;
  this.tareaDescripcionAEliminar = null;
  this.eliminarTarea(id);
  const modalElement = document.getElementById('confirmDeleteTareaModal');
  if (modalElement) {
    const modalInstance = bootstrap.Modal.getInstance(modalElement);
    if (modalInstance) {
      modalInstance.hide();
    }
  }
}

limpiarConfirmacionEliminarTarea(): void {
  this.tareaAEliminar = null;
  this.tareaDescripcionAEliminar = null;
}

eliminarTarea(id: number): void {

  if (this.trialMode) {
  this.tareasAgregadas = this.tareasAgregadas.filter(t => t.id !== id);
  const key = this.demoTareasKey(this.selectedEmpresaId?.id ?? null);
  localStorage.setItem(key, JSON.stringify(this.tareasAgregadas));
  localStorage.setItem('tareasAgregadas', JSON.stringify(this.tareasAgregadas));
  this.mostrarTabla = this.tareasAgregadas.length > 0;

  if (this.tareasAgregadas.length === 0) {
  this.showTareasPanel = false;
}

  this.uiDialog.success({ title: 'Tarea eliminada', text: 'La tarea fue eliminada en modo demo.' });
  return;
}

  this.userTareaService.deleteUserTarea(id).subscribe({
    next: () => {
      // Éxito: tarea eliminada del backend
      this.tareasAgregadas = this.tareasAgregadas.filter(t => t.id !== id);
      this.actualizarTablaYStorage();
      this.uiDialog.success({ title: 'Tarea eliminada', text: 'La tarea fue eliminada correctamente.' });
    },
    error: (err) => {
      console.error('Error completo al eliminar tarea:', err); // Para debug

      // ?? Extraer el mensaje del backend de forma robusta
      let mensajeBackend = 'Error al eliminar la tarea del servidor';

      // Caso 1: Backend devuelve { error: "mensaje" }
      if (err.error && typeof err.error === 'object' && err.error.error) {
        mensajeBackend = err.error.error;
      }
      // Caso 2: Backend devuelve { message: "mensaje" }
      else if (err.error && typeof err.error === 'object' && err.error.message) {
        mensajeBackend = err.error.message;
      }
      // Caso 3: Backend devuelve string plano
      else if (typeof err.error === 'string') {
        mensajeBackend = err.error;
      }
      // Caso 4: Fallback del statusText o message
      else if (err.message) {
        mensajeBackend = err.message;
      }

      // ?? Ahora sí: detectar si la tarea está asociada a presupuestos
      if (
        mensajeBackend.toLowerCase().includes('presupuesto') ||
        mensajeBackend.toLowerCase().includes('asociada') ||
        mensajeBackend.toLowerCase().includes('referenced') ||
        mensajeBackend.toLowerCase().includes('usada')
      ) {
        this.uiDialog.warning({
          title: 'Tarea en uso',
          text: 'No se puede eliminar esta tarea porque está incluida en uno o más presupuestos guardados. Si deseas borrarla permanentemente, elimina primero los presupuestos que la contienen.'
        });
      } else {
        this.uiDialog.error({ title: 'Error al eliminar', text: mensajeBackend });
      }

      // Opcional: mantener consistencia visual aunque no se elimine del backend
      // this.tareasAgregadas = this.tareasAgregadas.filter(t => t.id !== id);
      this.actualizarTablaYStorage();
    }
  });
}



private actualizarTablaYStorage() {
  this.mostrarTabla = this.tareasAgregadas.length > 0;
  this.updatePaginatedTareasPanel();
  localStorage.setItem('tareasAgregadas', JSON.stringify(this.tareasAgregadas));
  localStorage.setItem(this.authTareasKey(this.selectedEmpresaId?.id ?? null), JSON.stringify(this.tareasAgregadas));
  this.presupuestoService.setTareasAgregadas(this.tareasAgregadas);
  // persistCurrentTasksLocal() removido: los servicios ya escriben en IDB
  // al mutar; llamarlo aquí causaría loop liveQuery → effect → IDB → liveQuery

  if (!this.trialMode && this.userCode) {
    void this.userTareaService.cacheUserTareas(`user:${this.userCode}`, this.tareasAgregadas).catch(() => {});
  }

  if (this.tareasAgregadas.length === 0) {
    this.showTareasPanel = false;
  }
}








      calcularTotalCosto(tarea: Tarea | UserTarea): number {
  return Math.round((tarea.area || 0) * (tarea.costo || 0) * (1 - (tarea.descuento || 0) / 100) * 100) / 100;
}

calcularCostoTotal(): number {
  return Math.round(this.tareasAgregadas.reduce((total, tarea) => total + (tarea.totalCost || 0), 0) * 100) / 100;
}





  resetTareaSeleccionada(): void {
  this.tareaSeleccionada = {
    tarea: '',
    costo: 0,
    rubro: '',
    categoria: '',
    pais: this.userData?.pais || '',
    descripcion: '',
    descuento: 0,
    area: 1,
    totalCost: 0,
    userCode: this.userCode
  };
  this.costoModalTexto = this.formatearPrecioArgentino(this.tareaSeleccionada.costo);
}




  logout(): void {
    this.uiDialog.confirmLogout().then(confirmed => {
      if (confirmed) {
        cleanupBootstrapModals();
        this.authService.logout();
        this.route.navigate(['']);
        this.uiDialog.success({ title: 'Sesión cerrada', text: 'Tu sesión fue cerrada correctamente.' });
      }
    });
  }

  salirModoDemo(): void {
    cleanupBootstrapModals();
    this.authService.logout();
    void this.route.navigate(['/login']);
  }




  private paisParaPdf(): string {
    if (this.userData?.pais) return this.userData.pais;
    try {
      const stored = JSON.parse(localStorage.getItem('userData') || '{}');
      if (stored?.pais) return stored.pais;
    } catch {}
    return localStorage.getItem('demoPais') || 'Argentina';
  }

  private iniciarSincronizacionPdf(): void {
    this.sincronizarPdf();
    this.pdfInterval = setInterval(() => {
      if (document.visibilityState === 'visible') this.sincronizarPdf();
    }, 30_000);
    document.addEventListener('visibilitychange', this.onPdfVisibilidad);
    window.addEventListener('focus', this.onPdfFoco);
  }

  private detenerSincronizacionPdf(): void {
    if (this.pdfInterval) clearInterval(this.pdfInterval);
    this.pdfInterval = null;
    this.pdfSub?.unsubscribe();
    if (this.pdfAvisoTimer) clearTimeout(this.pdfAvisoTimer);
    document.removeEventListener('visibilitychange', this.onPdfVisibilidad);
    window.removeEventListener('focus', this.onPdfFoco);
  }

  private sincronizarPdf(forzar = false): void {
    if (this.pdfSincronizando && !forzar) {
      this.pdfPendiente = true;
      return;
    }
    this.pdfSub?.unsubscribe();
    const pais = this.paisParaPdf();
    this.pdfSincronizando = true;
    this.pdfSub = this.adminService.consultarPdfMensual(pais).pipe(
      finalize(() => {
        this.pdfSincronizando = false;
        if (this.pdfPendiente) {
          this.pdfPendiente = false;
          setTimeout(() => this.sincronizarPdf(), 0);
        }
      })
    ).subscribe({
      next: info => this.aplicarPdf(pais, info),
      error: err => {
        console.warn('[PDF mensual] No se pudo consultar', err);
        const estado = this.pdfActual().estado;
        if (estado !== 'ok' && estado !== 'sin-pdf') {
          this.pdfActual.update(a => ({ ...a, estado: 'error' }));
        }
      }
    });
  }

  private aplicarPdf(pais: string, info: PdfMensualInfo): void {
    const anterior = this.pdfActual();
    const version = info.existe ? (info.actualizadoEn ?? '') : '';
    const estado: PdfEstado = info.existe ? 'ok' : 'sin-pdf';
    if (anterior.pais === pais && anterior.version === version && anterior.estado === estado) return;
    this.pdfActual.set({ pais, info, version, estado });
    const modalAbierto = document.getElementById('pdfViviendaModal')?.classList.contains('show');
    if (modalAbierto && anterior.version && anterior.version !== version) {
      this.pdfAvisoActualizado.set(true);
      if (this.pdfAvisoTimer) clearTimeout(this.pdfAvisoTimer);
      this.pdfAvisoTimer = setTimeout(() => this.pdfAvisoActualizado.set(false), 4000);
    }
  }

  reintentarPdf(): void {
    this.pdfActual.update(a => ({ ...a, estado: 'cargando' }));
    this.sincronizarPdf(true);
  }

  descargarPdfVivienda(): void {
    const a = this.pdfActual();
    if (a.estado !== 'ok' || this.pdfDescargando()) return;
    const nombre = this.pdfNombreDescarga();
    this.pdfDescargando.set(true);
    this.adminService.descargarPdfMensual(a.pais, a.version).pipe(
      finalize(() => this.pdfDescargando.set(false))
    ).subscribe({
      next: blob => {
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = nombre;
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      },
      error: () => this.uiDialog.warning({
        title: 'No se pudo descargar',
        text: 'Revisá tu conexión e intentá de nuevo.'
      })
    });
  }

  abrirPdfVivienda() {
    if (this.trialMode) {
      this.uiDialog.warning({
        title: 'Solo disponible con código activo',
        text: 'El PDF Valor Vivienda es exclusivo para usuarios registrados. Adquirí tu código.'
      });
      return;
    }
    const modal = document.getElementById('pdfViviendaModal');
    if (!modal) return;
    const estado = this.pdfActual().estado;
    if (estado === 'inicial' || estado === 'error') {
      this.reintentarPdf();
    } else {
      this.sincronizarPdf();
    }
    this.pdfModalAbierto.set(true);
    modal.addEventListener('hidden.bs.modal', () => this.pdfModalAbierto.set(false), { once: true });
    new (window as any).bootstrap.Modal(modal).show();
  }

  abrirGoogleSheets2() {
    const url = "https://drive.google.com/file/d/1dZcSD_5lt3OsDE44SN91t5NcUyvQtl-N/view?usp=sharing";
    window.open(url, "_blank");
  }

  loadFormData() {
    const empresaData = JSON.parse(localStorage.getItem('empresaData') || '{}');
    this.empresaName = empresaData.empresaName || '';
    this.empresaPhone = empresaData.empresaPhone || '';
    this.empresaEmail = empresaData.empresaEmail || '';
    this.additionalDetailsEmpresa = empresaData.additionalDetailsempresa || '';
    this.empresaWebsite = empresaData.empresaWebsite || '';
    this.empresaTikTok = empresaData.empresaTikTok || '';
    this.empresaInstagram = empresaData.empresaInstagram || '';
    this.empresaFacebook = empresaData.empresaFacebook || '';
    this.empresaCuilCuit = empresaData.empresaCuilCuit || '';
    const uploadedImage = localStorage.getItem('uploadedImage');
    if (uploadedImage) {
      const mainPreview = document.getElementById('fixedImageIcon') as HTMLImageElement;
      const mainPreview2 = document.getElementById('fixedImageIconmodal') as HTMLImageElement;
      mainPreview.src = uploadedImage;
      mainPreview.style.display = 'block';
      mainPreview2.src = uploadedImage;
      mainPreview2.style.display = 'block';
    }
  }

  loadImageFromLocalStorage() {
    const uploadedImage = localStorage.getItem('uploadedImage');
    if (uploadedImage) {
      const modalPreview = this.modalImagePreview.nativeElement as HTMLImageElement;
      modalPreview.src = uploadedImage;
      modalPreview.style.display = 'block';
      const mainPreview = document.getElementById('fixedImageIcon') as HTMLImageElement;
      const mainPreview2 = document.getElementById('fixedImageIconmodal') as HTMLImageElement;
      mainPreview.src = uploadedImage;
      mainPreview.style.display = 'block';
      mainPreview2.src = uploadedImage;
      mainPreview2.style.display = 'block';
    }
  }









 uploadImage(): void {
  if (this.codeExpired) { this.showExpiredMessage(); return; }
  if (this.trialMode) {
  const fileInput = this.imageInput?.nativeElement as HTMLInputElement;
  const file = fileInput?.files?.[0];
  if (!file) {
    this.appToast.error('Selecciona una imagen primero.');
    return;
  }

  const reader = new FileReader();
  reader.onload = async () => {
    const dataUrl = await shrinkImageDataUrl(String(reader.result || ''));
    try {
      localStorage.setItem('demoEmpresaLogo', dataUrl);
    } catch {
      this.appToast.error('No hay espacio en el navegador para guardar la imagen en modo demo.');
      return;
    }
    this.logoUrl = dataUrl;

    if (this.modalImagePreview) {
      this.modalImagePreview.nativeElement.src = dataUrl;
      this.modalImagePreview.nativeElement.style.display = 'block';
    }
    const mainPreview = document.getElementById('fixedImageIcon') as HTMLImageElement;
    if (mainPreview) {
      mainPreview.src = dataUrl;
      mainPreview.style.display = 'block';
    }
    this.uiDialog.success({ title: 'Imagen guardada', text: 'Imagen guardada en modo demo.' });
  };
  reader.readAsDataURL(file);
  return;
}


    const fileInput = this.imageInput?.nativeElement as HTMLInputElement;
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
      this.appToast.error('Por favor, selecciona una imagen.');
      return;
    }

    const file = fileInput.files[0];
    // empresaEditId es null cuando se crea nueva empresa; en ese caso no pasar empresaId
    // para evitar que IDB asocie la imagen nueva con la empresa ya seleccionada
    this.empresaService.uploadImage(file, this.userCode, this.empresaEditId ?? undefined).subscribe({
      next: (url) => {
        localStorage.setItem('uploadedImage', url);
        this.applyImageUrl(url);
        this.uiDialog.success({
          title: 'Imagen guardada',
          text: navigator.onLine
            ? 'Imagen subida con éxito.'
            : 'Imagen guardada localmente. Se subirá cuando vuelva la conexión.'
        });
      },
      error: (err) => {
        this.uiDialog.error({ title: 'Error al subir imagen', text: err.message });
      }
    });
  }



onImageChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.imageSelected = !!(target.files && target.files[0]);
  }





  private async guardarEmpresaDemo(): Promise<void> {
  const demoEmpresasRaw = localStorage.getItem('demoEmpresas');
  const demoEmpresas = demoEmpresasRaw ? JSON.parse(demoEmpresasRaw) : [];

  if (this.isEmpresaCreateLimitReached) {
    this.uiDialog.info({ title: 'Límite alcanzado', text: 'En modo demo podés guardar hasta ' + this.currentEmpresaLimit + ' empresas.' });
    return;
  }

  const demoPhoneResult = validatePhone(this.empresaPrefix, this.empresaPhone);
  if (!demoPhoneResult.valid) {
    this.appToast.error(demoPhoneResult.error || 'El teléfono no es válido');
    return;
  }
  if (this.isEmpresaArgentina && this.empresaCuilCuit?.trim()) {
    const cuitResult = validateCuit(this.empresaCuilCuit);
    if (!cuitResult.valid) {
      this.appToast.error(cuitResult.error || 'CUIT/CUIL inválido');
      return;
    }
  }

  const localLogo = await shrinkImageDataUrl(localStorage.getItem('demoEmpresaLogo') || this.logoUrl || '');

  const nuevaEmpresa: Empresa = {
    id: Date.now(),
    name: this.empresaName,
    phone: demoPhoneResult.e164!,
    email: this.empresaEmail,
    description: this.additionalDetailsEmpresa,
    logoUrl: localLogo,
    userCode: this.userCode,
    website: this.empresaWebsite,
    tiktok: this.empresaTikTok,
    instagram: this.empresaInstagram,
    facebook: this.empresaFacebook,
    cuilCuit: this.empresaCuilCuit,
    primaryColor: this.presupuestoColorPrimario,
    secondaryColor: this.presupuestoColorSecundario,
    secondaryColor2: this.presupuestoColorSecundario2,
    gradientAngle: this.presupuestoGradienteAngulo,
    textColor: this.presupuestoColorTexto,
    tableColor: this.presupuestoColorTabla,
    tableTextColor: this.presupuestoColorTablaTexto,
    tableBodyColor: this.presupuestoColorTablaCuerpo,
    infoBoxColorHex: this.presupuestoInfoBoxColorHex,
    infoBoxOpacity: this.presupuestoInfoBoxOpacity
  };

    // Reduce también los logos guardados antes, que pueden tener el almacenamiento lleno
  for (const empresa of demoEmpresas) {
    if (empresa.logoUrl?.startsWith('data:')) empresa.logoUrl = await shrinkImageDataUrl(empresa.logoUrl);
  }
  demoEmpresas.push(nuevaEmpresa);
  try {
    localStorage.removeItem('demoEmpresaLogo');
    localStorage.removeItem('selectedEmpresa');
    localStorage.setItem('demoEmpresas', JSON.stringify(demoEmpresas));
    localStorage.setItem('selectedEmpresaId', String(nuevaEmpresa.id));
    localStorage.setItem('selectedEmpresa', JSON.stringify(nuevaEmpresa));
    if (localLogo) localStorage.setItem('demoEmpresaLogo', localLogo);
  } catch {
    this.appToast.error('No hay espacio en el navegador para guardar la empresa demo. Probá con un logo más liviano.');
    return;
  }
  this.empresas = demoEmpresas;
  this.updatePaginatedEmpresas();
  this.selectedEmpresaId = nuevaEmpresa;

  this.actualizarImagenEmpresa(nuevaEmpresa);
  this.closeEmpresaModal();
  this.uiDialog.success({ title: 'Empresa creada', text: 'La empresa demo fue creada correctamente.' });
  this.limpiarEmpresaForm();
  }

    saveFormData(): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
 if (this.trialMode) {
  void this.guardarEmpresaDemo();
  return;
}


    if (!this.empresaName.trim()) {
      this.appToast.error('El nombre de la empresa es obligatorio.');
      console.error('[EMPRESA] El nombre de la empresa es obligatorio.');
      return;
    }
    if (!this.userCode.trim()) {
      this.appToast.error('El código de usuario es obligatorio.');
      console.error('[EMPRESA] El código de usuario es obligatorio.');
      return;
    }
    if (!this.logoUrl) {
      this.appToast.error('Por favor, sube una imagen para la empresa.');
      console.error('[EMPRESA] Falta logoUrl.');
      return;
    }

    if (this.isEmpresaCreateLimitReached) {
      this.uiDialog.info({ title: 'Límite alcanzado', text: 'Tu plan permite crear hasta ' + this.currentEmpresaLimit + ' empresa' + (this.currentEmpresaLimit === 1 ? '' : 's') + '.' });
      return;
    }

    const phoneResult = validatePhone(this.empresaPrefix, this.empresaPhone);
    if (!phoneResult.valid) {
      this.appToast.error(phoneResult.error || 'El teléfono no es válido');
      return;
    }
    if (this.isEmpresaArgentina && this.empresaCuilCuit?.trim()) {
      const cuitResult = validateCuit(this.empresaCuilCuit);
      if (!cuitResult.valid) {
        this.appToast.error(cuitResult.error || 'CUIT/CUIL inválido');
        return;
      }
    }

    const syncedUploadedImage = localStorage.getItem('uploadedImage') || '';
    const resolvedLogoUrl = navigator.onLine && this.logoUrl.startsWith('data:image/')
      ? syncedUploadedImage || this.logoUrl
      : this.logoUrl;

    const formData: Empresa = {
      name: this.empresaName,
      phone: phoneResult.e164!,
      email: this.empresaEmail,
      description: this.additionalDetailsEmpresa,
      logoUrl: resolvedLogoUrl,
      userCode: this.userCode,
      website: this.empresaWebsite,
      tiktok: this.empresaTikTok,
      instagram: this.empresaInstagram,
      facebook: this.empresaFacebook,
      cuilCuit: this.empresaCuilCuit,
      primaryColor: this.presupuestoColorPrimario,
      secondaryColor: this.presupuestoColorSecundario,
      secondaryColor2: this.presupuestoColorSecundario2,
      gradientAngle: this.presupuestoGradienteAngulo,
      textColor: this.presupuestoColorTexto,
      tableColor: this.presupuestoColorTabla,
      tableTextColor: this.presupuestoColorTablaTexto,
      tableBodyColor: this.presupuestoColorTablaCuerpo,
      infoBoxColorHex: this.presupuestoInfoBoxColorHex,
      infoBoxOpacity: this.presupuestoInfoBoxOpacity
    };
    if (this.empresaEditId !== null) {
      this.empresaService.updateEmpresa(this.empresaEditId, formData).subscribe({
        next: (empresaActualizada) => {
          this.applySavedEmpresa({ ...formData, ...empresaActualizada, id: this.empresaEditId ?? empresaActualizada.id });
          if (navigator.onLine) {
            this.getEmpresasByUserCode();
          }
          this.closeEmpresaModal();
          this.limpiarEmpresaForm();
          this.uiDialog.success({
            title: 'Empresa actualizada',
            text: Number(empresaActualizada?.id) < 0
              ? 'Empresa actualizada localmente. Se sincronizará cuando vuelva la conexión.'
              : 'Los datos de la empresa fueron actualizados correctamente.'
          });
        },
        error: (err) => {
          console.error('[EMPRESA] Error al actualizar empresa:', err);
          this.uiDialog.error({ title: 'Error al actualizar', text: err.message || 'No se pudo actualizar la empresa.' });
        }
      });
    } else {
      this.empresaService.saveEmpresa(formData).subscribe({
        next: (empresaCreada) => {
          this.applySavedEmpresa(empresaCreada);
          if (navigator.onLine) {
            this.getEmpresasByUserCode();
          }
          this.closeEmpresaModal();
          this.limpiarEmpresaForm();
          this.uiDialog.success({
            title: 'Empresa creada',
            text: Number(empresaCreada?.id) < 0
              ? 'Empresa guardada localmente. Se sincronizará cuando vuelva la conexión.'
              : 'La empresa fue creada correctamente.'
          });
        },
        error: (err) => {
          console.error('[EMPRESA] Error al crear empresa:', err);
          this.uiDialog.error({ title: 'Error al crear', text: err.message || 'No se pudo guardar la empresa.' });
        }
      });
    }
  }
  private closeEmpresaModal(): void {
    const modal = bootstrap.Modal.getInstance(document.getElementById('exampleModal'));
    modal?.hide();
  }

  limpiarEmpresaForm(): void {
    this.empresaEditId = null;
    this.empresaName = '';
    this.empresaPhone = '';
    this.empresaPrefix = '+549';
    this.empresaPhoneInvalid = false;
    this.empresaPhoneInvalidMsg = '';
    this.empresaEmail = '';
    this.additionalDetailsEmpresa = '';
    this.empresaWebsite = '';
    this.empresaTikTok = '';
    this.empresaInstagram = '';
    this.empresaFacebook = '';
    this.empresaCuilCuit = '';
    this.showSocialFields = false;
    this.logoUrl = '';
    localStorage.removeItem('demoEmpresaLogo');
    if (this.modalImagePreview) {
      this.modalImagePreview.nativeElement.style.display = 'none';
    }
    if (this.imageInput) {
      this.imageInput.nativeElement.value = '';
    }
  }






  onDateChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.budgetDate = input.value;
  }

  get selectedCountry(): PhoneCountry | undefined {
    return PHONE_COUNTRIES.find(c => c.code === this.clientPrefix);
  }

  get taxIdConfig(): { label: string; placeholder: string; pattern: string; hint: string } {
    switch (this.clientPrefix) {
      case '+549': case '+54':
        return { label: 'CUIT / CUIL', placeholder: 'XX-XXXXXXXX-X', pattern: '\\d{2}-\\d{8}-\\d{1}', hint: 'Formato: 20-12345678-9' };
      case '+598':
        return { label: 'RUT', placeholder: 'XXXXXXXXXXXX (hasta 12 dígitos)', pattern: '\\d{6,12}', hint: '6 a 12 dígitos numéricos' };
      case '+57':
        return { label: 'NIT', placeholder: 'XXXXXXXXX', pattern: '\\d{8,10}', hint: '8 a 10 dígitos (sin dígito verificador)' };
      case '+53':
        return { label: 'Carné de identidad', placeholder: 'XXXXXXXXXXX (11 dígitos)', pattern: '\\d{11}', hint: '11 dígitos del carné de identidad' };
      case '+595':
        return { label: 'RUC', placeholder: 'XXXXXXXX', pattern: '\\d{6,9}', hint: '6 a 9 dígitos' };
      default:
        return { label: 'Identificación fiscal', placeholder: 'Número de identificación', pattern: '', hint: '' };
    }
  }

  get empresaSelectedCountry(): PhoneCountry | undefined {
    return PHONE_COUNTRIES.find(c => c.code === this.empresaPrefix);
  }

  get empresaTaxIdConfig(): { label: string; placeholder: string; pattern: string; hint: string } {
    switch (this.empresaPrefix) {
      case '+549': case '+54':
        return { label: 'CUIT / CUIL', placeholder: 'XX-XXXXXXXX-X', pattern: '\\d{2}-\\d{8}-\\d{1}', hint: 'Formato: 20-12345678-9' };
      case '+598':
        return { label: 'RUT', placeholder: 'XXXXXXXXXXXX (hasta 12 dígitos)', pattern: '\\d{6,12}', hint: '6 a 12 dígitos numéricos' };
      case '+57':
        return { label: 'NIT', placeholder: 'XXXXXXXXX', pattern: '\\d{8,10}', hint: '8 a 10 dígitos (sin dígito verificador)' };
      case '+53':
        return { label: 'Carné de identidad', placeholder: 'XXXXXXXXXXX (11 dígitos)', pattern: '\\d{11}', hint: '11 dígitos del carné de identidad' };
      case '+595':
        return { label: 'RUC', placeholder: 'XXXXXXXX', pattern: '\\d{6,9}', hint: '6 a 9 dígitos' };
      default:
        return { label: 'Identificación fiscal', placeholder: 'Número de identificación', pattern: '', hint: '' };
    }
  }

  private get isClientArgentina(): boolean {
    return this.clientPrefix === '+549' || this.clientPrefix === '+54';
  }

  private get isEmpresaArgentina(): boolean {
    return this.empresaPrefix === '+549' || this.empresaPrefix === '+54';
  }

  onClientCuitInput(): void {
    if (!this.isClientArgentina) { this.clientCuitError = ''; this.clientCuitWarning = ''; return; }
    const digits = cleanCuit(this.clientClave || '');
    this.clientCuitError = diagnoseCuit(this.clientClave || '', true) ?? '';
    if (digits.length === 11) {
      const result = validateCuit(this.clientClave || '');
      this.clientClave = result.formatted ?? this.clientClave;
      this.clientCuitError = result.error ?? '';
      this.clientCuitWarning = result.warning ?? '';
    } else {
      this.clientCuitWarning = '';
    }
  }

  onClientCuitBlur(): void {
    if (!this.isClientArgentina) { this.clientCuitError = ''; this.clientCuitWarning = ''; return; }
    if (!this.clientClave?.trim()) { this.clientCuitError = ''; this.clientCuitWarning = ''; return; }
    const result = validateCuit(this.clientClave);
    if (result.formatted) this.clientClave = result.formatted;
    this.clientCuitError = result.error ?? '';
    this.clientCuitWarning = result.warning ?? '';
  }

  onEmpresaCuitInput(): void {
    if (!this.isEmpresaArgentina) { this.empresaCuitError = ''; this.empresaCuitWarning = ''; return; }
    const digits = cleanCuit(this.empresaCuilCuit || '');
    this.empresaCuitError = diagnoseCuit(this.empresaCuilCuit || '', true) ?? '';
    if (digits.length === 11) {
      const result = validateCuit(this.empresaCuilCuit || '');
      this.empresaCuilCuit = result.formatted ?? this.empresaCuilCuit;
      this.empresaCuitError = result.error ?? '';
      this.empresaCuitWarning = result.warning ?? '';
    } else {
      this.empresaCuitWarning = '';
    }
  }

  onEmpresaCuitBlur(): void {
    if (!this.isEmpresaArgentina) { this.empresaCuitError = ''; this.empresaCuitWarning = ''; return; }
    if (!this.empresaCuilCuit?.trim()) { this.empresaCuitError = ''; this.empresaCuitWarning = ''; return; }
    const result = validateCuit(this.empresaCuilCuit);
    if (result.formatted) this.empresaCuilCuit = result.formatted;
    this.empresaCuitError = result.error ?? '';
    this.empresaCuitWarning = result.warning ?? '';
  }

  validateEmpresaPhone(live = false): void {
    if (!this.empresaPhone.trim()) {
      this.empresaPhoneInvalid = false;
      this.empresaPhoneInvalidMsg = '';
      return;
    }
    const result = validatePhone(this.empresaPrefix, this.empresaPhone, live);
    this.empresaPhoneInvalid = !result.valid;
    this.empresaPhoneInvalidMsg = result.error ?? '';
  }

  validatePhoneInput(live = false): void {
    if (!this.clientNumber.trim()) {
      this.phoneNumberInvalid = false;
      this.phoneNumberInvalidMsg = '';
      return;
    }
    const result = validatePhone(this.clientPrefix, this.clientNumber, live);
    this.phoneNumberInvalid = !result.valid;
    this.phoneNumberInvalidMsg = result.error ?? '';
  }






    saveClientData(form: NgForm): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    if (!this.validateForm(form)) {
      return;
    }

    if (this.trialMode && this.getDemoClientesCount() >= this.currentClienteLimit) {
      this.uiDialog.info({ title: 'Límite alcanzado', text: 'En modo demo podés guardar hasta ' + this.currentClienteLimit + ' clientes.' });
      return;
    }

    if (!this.trialMode && this.totalClientesUsuario >= this.currentClienteLimit) {
      this.uiDialog.info({ title: 'Límite alcanzado', text: 'Tu plan permite guardar hasta ' + this.currentClienteLimit + ' clientes.' });
      return;
    }

    const phoneResult = validatePhone(this.clientPrefix, this.clientNumber);
    if (!phoneResult.valid) {
      this.phoneNumberInvalid = true;
      this.phoneNumberInvalidMsg = phoneResult.error ?? 'Número inválido';
      return;
    }
    const contactStr = phoneResult.e164!;
    if (this.isClientArgentina && this.clientClave?.trim()) {
      const cuitResult = validateCuit(this.clientClave);
      if (!cuitResult.valid) {
        this.appToast.error(cuitResult.error || 'CUIT/CUIL inválido');
        return;
      }
    }
    const clientData: Cliente = {
      name: this.clientName,
      contact: contactStr || this.clientContact,
      additionalDetails: this.additionalDetailsClient,
      userCode: this.userCode,
      email: this.clientEmail,
      clave: this.clientClave,
      direccion: this.clientDireccion
    };

    if (this.trialMode) {
      const localId = Date.now();
      const localCliente = { ...clientData, id: localId };
      localStorage.setItem(`demoCliente_${localId}`, JSON.stringify(localCliente));

      this.applySavedCliente(localCliente);
      this.totalClientesUsuario = this.getDemoClientesCount();
      this.finishClientSaveFlow('Cliente guardado en modo demo');
      return;
    }

    this.isSavingClient = true;
    this.clienteService.saveCliente(clientData).subscribe({
      next: (cliente) => {
        localStorage.setItem(`clientData_${cliente.id || Date.now()}`, JSON.stringify(cliente));
        this.applySavedCliente(cliente);
        this.refreshClienteCount();
        this.finishClientSaveFlow(
          Number(cliente?.id) < 0
            ? 'Cliente guardado localmente. Se sincronizara cuando vuelva la conexion.'
            : 'Cliente guardado con exito'
        );
      },
      error: (error) => {
        localStorage.setItem(`clientData_temp_${Date.now()}`, JSON.stringify(clientData));
        console.error('Error al guardar cliente:', error.message, clientData);
        this.uiDialog.error({ title: 'Error al guardar', text: error.message || 'No se pudo guardar el cliente.' });
        this.isSavingClient = false;
      }
    });
  }
  validateForm(form: NgForm): boolean {
    if (!form.valid) {
      const nameCtrl = form.controls['clientName'];
      const contactCtrl = form.controls['clientContact'];
      const numberCtrl = form.controls['clientNumber'];
      const emailCtrl = form.controls['clientEmail'];
      const claveCtrl = form.controls['clientClave'];
      const direccionCtrl = form.controls['clientDireccion'];
      if (!nameCtrl?.valid) {
        this.appToast.error(nameCtrl?.errors?.['minlength'] ? 'El nombre debe tener al menos 2 caracteres' : 'El nombre es obligatorio');
      }
      if (numberCtrl && !numberCtrl?.valid) {
        this.appToast.error('El número de teléfono es obligatorio');
      } else if (this.phoneNumberInvalid) {
        this.appToast.error(this.phoneNumberInvalidMsg || 'El número de teléfono es inválido');
      } else if (contactCtrl && !contactCtrl?.valid) {
        this.appToast.error('El contacto es obligatorio');
      }
      if (emailCtrl?.value && !emailCtrl?.valid) {
        this.appToast.error('El email debe tener un formato válido');
      }
      if (this.clientCuitError) {
        this.appToast.error(this.clientCuitError);
      }
      if (!direccionCtrl?.valid) {
        this.appToast.error(direccionCtrl?.errors?.['minlength'] ? 'La dirección debe tener al menos 5 caracteres' : 'La dirección es obligatoria');
      }
      console.error('Formulario inválido:', form.controls);
      return false;
    }
    if (this.phoneNumberInvalid) {
      this.appToast.error(this.phoneNumberInvalidMsg || 'El número de teléfono es inválido');
      return false;
    }
    if (!this.userCode || this.userCode.trim().length === 0) {
      this.appToast.error('El código de usuario es obligatorio');
      console.error('userCode inválido:', this.userCode);
      return false;
    }
    return true;
  }




 abrirModalImagen() {
  this.reabrirEmpresaModal = true;
    // Cierra el modal de empresa si está abierto
    const empresaModal = document.getElementById('exampleModal');
    if (empresaModal && empresaModal.classList.contains('show')) {
      bootstrap.Modal.getInstance(empresaModal)?.hide();
    }
    // Abre el modal de imagen
    const imageModal = document.getElementById('imageModal');
    if (imageModal) {
      const modal = new bootstrap.Modal(imageModal);
      modal.show();
    }
  }





      mostrarAlerta(mensaje: string): void {
        this.appToast.success(mensaje);
      }




  async disminuirPrecios(): Promise<void> {
    const porcentaje = parseFloat(this.porcentajeBajar);
    if (isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 100) {
      this.uiDialog.warning({ title: 'Valor inválido', text: 'Ingresá un porcentaje entre 0.01 y 100.' });
      return;
    }
    const esPersonalizadas = this.activeTaskTab === 'personalizadas';
    const listaObjetivo = esPersonalizadas ? this.tareasPersonalizadas : this.tareas;
    if (!listaObjetivo.length) {
      this.uiDialog.warning({ title: 'Sin tareas', text: `No hay tareas en ${esPersonalizadas ? 'tus tareas' : 'el catálogo'} para ajustar.` });
      return;
    }
    const confirmed = await this.uiDialog.confirm({
      title: `Bajar precios ${porcentaje}%`,
      text: `Todos los precios de ${esPersonalizadas ? 'tus tareas personalizadas' : 'tu lista del catálogo'} se reducirán un ${porcentaje}%. ¿Confirmas?`,
      confirmText: 'Sí, bajar',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    const delta = 1 - porcentaje / 100;
    if (esPersonalizadas) {
      this.tareasPersonalizadas = this.tareasPersonalizadas.map(t => ({ ...t, costo: t.costo * delta }));
      this.ajustePrecioService.aplicarAjustePersonalizada(this.userCode, 'bajar', porcentaje);
    } else {
      this.tareas = this.tareas.map(t => ({ ...t, costo: t.costo * delta }));
      this.tareasFiltradas = this.tareasFiltradas.map(t => ({ ...t, costo: t.costo * delta }));
      this.ajustePrecioService.aplicarAjuste(this.userCode, this.userData?.pais, 'bajar', porcentaje);
    }
    this.porcentajeBajar = null;
    this.uiDialog.success({ title: 'Lista actualizada', text: `Precios ${esPersonalizadas ? 'de tus tareas personalizadas' : 'del catálogo'} reducidos en ${porcentaje}%.` });
  }

  async ajustarPrecios(): Promise<void> {
    const porcentaje = parseFloat(this.porcentajeSubir);
    if (isNaN(porcentaje) || porcentaje <= 0 || porcentaje > 500) {
      this.uiDialog.warning({ title: 'Valor inválido', text: 'Ingresá un porcentaje entre 0.01 y 500.' });
      return;
    }
    const esPersonalizadas = this.activeTaskTab === 'personalizadas';
    const listaObjetivo = esPersonalizadas ? this.tareasPersonalizadas : this.tareas;
    if (!listaObjetivo.length) {
      this.uiDialog.warning({ title: 'Sin tareas', text: `No hay tareas en ${esPersonalizadas ? 'tus tareas' : 'el catálogo'} para ajustar.` });
      return;
    }
    const confirmed = await this.uiDialog.confirm({
      title: `Subir precios ${porcentaje}%`,
      text: `Todos los precios de ${esPersonalizadas ? 'tus tareas personalizadas' : 'tu lista del catálogo'} se incrementarán un ${porcentaje}%. ¿Confirmas?`,
      confirmText: 'Sí, subir',
      cancelText: 'Cancelar',
      tone: 'primary',
      icon: 'question'
    });
    if (!confirmed) return;
    const delta = 1 + porcentaje / 100;
    if (esPersonalizadas) {
      this.tareasPersonalizadas = this.tareasPersonalizadas.map(t => ({ ...t, costo: t.costo * delta }));
      this.ajustePrecioService.aplicarAjustePersonalizada(this.userCode, 'subir', porcentaje);
    } else {
      this.tareas = this.tareas.map(t => ({ ...t, costo: t.costo * delta }));
      this.tareasFiltradas = this.tareasFiltradas.map(t => ({ ...t, costo: t.costo * delta }));
      this.ajustePrecioService.aplicarAjuste(this.userCode, this.userData?.pais, 'subir', porcentaje);
    }
    this.porcentajeSubir = null;
    this.uiDialog.success({ title: 'Lista actualizada', text: `Precios ${esPersonalizadas ? 'de tus tareas personalizadas' : 'del catálogo'} incrementados en ${porcentaje}%.` });
  }

  async reestablecerPreciosOriginalesLista(): Promise<void> {
    const esPersonalizadas = this.activeTaskTab === 'personalizadas';
    const confirmed = await this.uiDialog.confirm({
      title: 'Restablecer precios',
      text: esPersonalizadas
        ? 'Los precios de tus tareas personalizadas volverán a sus valores originales. ¿Confirmas?'
        : 'Se eliminarán todos tus ajustes y los precios volverán a los valores originales del catálogo. ¿Confirmas?',
      confirmText: 'Sí, restablecer',
      cancelText: 'Cancelar',
      tone: 'warning',
      icon: 'warning'
    });
    if (!confirmed) return;
    if (esPersonalizadas) {
      this.ajustePrecioService.aplicarAjustePersonalizada(this.userCode, 'reestablecer');
      this.cargarTareasPersonalizadas();
    } else {
      this.ajustePrecioService.aplicarAjuste(this.userCode, this.userData?.pais, 'reestablecer');
      this.obtenerTareas();
    }
    this.uiDialog.success({ title: 'Precios restablecidos', text: `Se restauraron los precios originales de ${esPersonalizadas ? 'tus tareas personalizadas' : 'el catálogo'}.` });
  }

  cambiarTamanoFuenteLista(accion: 'increase' | 'decrease'): void {
    this.aplicarTamanoFuenteLista(this.fontSizeLista + (accion === 'increase' ? 1 : -1));
  }

  onFontSizeListaChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.aplicarTamanoFuenteLista(Number(input.value));
  }

  private aplicarTamanoFuenteLista(size: number): void {
    if (!Number.isFinite(size)) return;
    this.fontSizeLista = Math.min(this.fontSizeListaMax, Math.max(this.fontSizeListaMin, Math.round(size)));

    const tabla = document.getElementById('tabla');
    if (tabla) {
      tabla.style.setProperty('font-size', `${this.fontSizeLista}px`, 'important');
      const cells = tabla.querySelectorAll('td, th, span, div');
      cells.forEach(cell => {
        (cell as HTMLElement).style.setProperty('font-size', `${this.fontSizeLista}px`, 'important');
      });
    }

    localStorage.setItem(this.fontSizeListaStorageKey(), String(this.fontSizeLista));
  }

  private fontSizeListaStorageKey(): string {
    return `fontSizeLista_${this.userCode || 'anon'}`;
  }

  private restaurarTamanoFuenteLista(): void {
    const stored = Number(localStorage.getItem(this.fontSizeListaStorageKey()));
    this.aplicarTamanoFuenteLista(Number.isFinite(stored) && stored > 0 ? stored : 12);
  }



  loadUserCode(): void {
    this.userCode = localStorage.getItem('userCode') || '';
    if (this.userCode) {
      this.fetchUserData();
      this.cargarTareasPersonalizadas();
    } else {
      this.appToast.error('Código de usuario no encontrado en el localStorage', 'Error');
      this.route.navigate(['']); // Redirigir al login
    }
  }



getClientesByUserCode(): void {
    if (!this.userCode) {
      this.appToast.error('Código de usuario no encontrado', 'Error');
      return;
    }
    this.clienteService.getClienteByUserCode(this.userCode).subscribe({
      next: (clientes) => {
        this.clientes = clientes || [];
          this.updatePaginatedClientes();
      },
      error: (error) => {
        console.error('Error en getClientesByUserCode:', error);
        this.appToast.error(error.message || 'Error al cargar los clientes');
      }
    });
}





openListaClientesModal(): void {
    if (this.trialMode) {
      this.loadDemoClientesGlobales();
    } else {
      this.getClientesByUserCode();
    }
    const modalElement = document.getElementById('listaClientesModal');
    if (!modalElement) {
      console.error('Modal listaClientesModal no encontrado en el DOM');
      this.appToast.error('Error al abrir la lista de clientes');
      return;
    }
    this.mostrarModalSobrePanel(modalElement);
}


fetchUserData(): void {
  const cachedRaw = localStorage.getItem('userData');
  const hasCachedData = !!cachedRaw;

  if (hasCachedData) {
    try {
      this.userData = JSON.parse(cachedRaw!);
      if (this.userData?.fechaVencimiento) {
        this.calculateRemainingTime(this.userData.fechaVencimiento);
      }
      this.loadMembershipLimits();
      this.refreshClienteCount();
      this.loadProvincias();
      this.obtenerTareas();
      this.loadWeather();
    } catch { /* ignore parse error */ }
  }

  this.authService.getUserCode(this.userCode).pipe(takeUntil(this.destroy$)).subscribe({
    next: response => {
      this.userData = response;
      localStorage.setItem('userData', JSON.stringify(this.userData));
      void this.localStore.setState(this.dashboardStateKey('userData'), this.userData).catch(() => {});
      if (this.userData.fechaVencimiento) {
        this.calculateRemainingTime(this.userData.fechaVencimiento);
      }
      this.loadMembershipLimits();
      this.refreshClienteCount();
      if (!hasCachedData) {
        this.loadProvincias();
        this.obtenerTareas();
        this.loadWeather();
      }

      // Restaurar selección empresa/cliente desde el servidor (cross-device)
      const r = response as any;
      const sEmpresaId = r.selectedEmpresaId ? Number(r.selectedEmpresaId) : null;
      const sClienteId = r.selectedClienteId ? Number(r.selectedClienteId) : null;

      if (sEmpresaId) {
        const empresa = this.empresaStore.empresas().find(e => Number(e.id) === sEmpresaId);
        if (empresa) {
          this.empresaStore.select(empresa);
        } else {
          this.empresaStore.selectById(sEmpresaId);
        }
      } else {
        localStorage.removeItem('selectedEmpresaId');
        if (!this.selectedEmpresaId) this.empresaStore.select(null);
      }

      if (sClienteId) {
        const cliente = this.clienteStore.clientes().find(c => Number(c.id) === sClienteId);
        if (cliente) {
          this.clienteStore.select(cliente);
        } else {
          this.clienteStore.selectById(sClienteId);
        }
      } else {
        localStorage.removeItem('selectedClienteId');
        if (!this.clienteSeleccionado) this.clienteStore.select(null);
      }
    },
    error: async error => {
      if (error?.status === 404) {
        this.authService.logout();
        return;
      }
      if (hasCachedData) return;
      console.error('Error al obtener datos del usuario:', error);
      const indexedUserData = await this.localStore.getState<any>(this.dashboardStateKey('userData'));
      if (indexedUserData) {
        this.userData = indexedUserData;
        localStorage.setItem('userData', JSON.stringify(this.userData));
        if (this.userData?.fechaVencimiento) {
          this.calculateRemainingTime(this.userData.fechaVencimiento);
        }
        this.loadMembershipLimits();
        this.refreshClienteCount();
        this.loadProvincias();
        this.obtenerTareas();
        this.loadWeather();
        this.appToast.info('Usando datos locales del usuario mientras no haya conexion.');
        return;
      }
      this.appToast.error('Error al obtener los datos del usuario', 'Error');
      this.route.navigate(['']);
    }
  });
}



  loadProvincias(): void {
    if (this.userData?.pais) {
      this.provinciaService.getProvinciasByPais(this.userData.pais).pipe(takeUntil(this.destroy$)).subscribe(
        provincias => {
          this.provincias = provincias;
          this.cacheProvincias(this.userData?.pais || '', provincias);
        },
        error => {
          const cached = this.getCachedProvincias(this.userData?.pais);
          if (cached.length > 0) {
            this.provincias = cached;
            return;
          }
          this.appToast.error('Error al cargar las provincias', 'Error');
        }
      );
    } else {
      console.warn('No se pudo cargar provincias: userData.pais no está disponible', this.userData); // Depuración
    }
  }




  onEmpresaSeleccionada(empresa: any): void {
    const normalizedEmpresa = this.normalizeEmpresaSelection(empresa);
    if (!normalizedEmpresa) return;

    console.log('[EMPRESA-SEL] empresa:', normalizedEmpresa?.id, '| selectedEmpresaId antes:', this.selectedEmpresaId?.id, '| presupuestoSeleccionado:', this.presupuestoSeleccionado?.id, '| clienteSeleccionado:', this.clienteSeleccionado?.id);

    if (this.trialMode) {
      if (this.selectedEmpresaId?.id === normalizedEmpresa.id) {
        this.selectedEmpresaId = null;
        this.currentEmpresaLogoUrl = '';
        this.logoUrl = '';
        this.syncSelectedEmpresaStorage(null);
        this.cargarDatosEmpresaSeleccionada();
      } else {
        this.selectedEmpresaId = normalizedEmpresa;
        this.syncSelectedEmpresaStorage(normalizedEmpresa);
        this.cargarDatosEmpresaSeleccionada();
        void this.actualizarImagenEmpresa(normalizedEmpresa);
        this.loadDemoClientesGlobales();
      }
      return;
    }

    // Modo autenticado: toggle inmediato en estado local + sync al store
    if (Number(this.selectedEmpresaId?.id) === Number(normalizedEmpresa.id)) {
      this.selectedEmpresaId = null;
      this.currentEmpresaLogoUrl = '';
      this.logoUrl = '';
      this.syncSelectedEmpresaStorage(null);
      this.cargarDatosEmpresaSeleccionada();
      this.empresaStore.select(null);
    } else {
      this.selectedEmpresaId = normalizedEmpresa;
      this.syncSelectedEmpresaStorage(normalizedEmpresa);
      this.cargarDatosEmpresaSeleccionada();
      void this.actualizarImagenEmpresa(normalizedEmpresa);
      this.empresaStore.select(normalizedEmpresa);
    }
    this.syncPreferencesToServer();
  }

  onEmpresaCheckboxChange(empresa: Empresa, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const isSelected = Number(this.selectedEmpresaId?.id) === Number(empresa.id);

    if (checked !== isSelected) {
      this.onEmpresaSeleccionada(empresa);
    }
  }






      calculateRemainingTime(fechaVencimiento: string): void {
        if (!fechaVencimiento) {
          this.remainingTime = 'Fecha de vencimiento no disponible';
          return;
        }
        const now = new Date().getTime();
        const expiryDate = new Date(fechaVencimiento + 'T00:00:00').getTime();
        if (isNaN(expiryDate)) {
          this.remainingTime = 'Fecha inválida';
          return;
        }
        const timeDiff = expiryDate - now;
        if (timeDiff <= 0) {
          this.remainingTime = 'Código expirado';
          this.codeExpired = true;
          this.daysUntilExpiry = 0;
          if (!this.expiryPollInterval && this.userCode) {
            this.expiryPollInterval = setInterval(() => this.checkExpiryRestored(), 60_000);
          }
          return;
        }
        const wasExpired = this.codeExpired;
        this.codeExpired = false;
        if (this.expiryPollInterval) {
          clearInterval(this.expiryPollInterval);
          this.expiryPollInterval = null;
        }
        if (wasExpired) this.aplicarFactoresCatalogo();
        const days = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((timeDiff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((timeDiff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((timeDiff % (1000 * 60)) / 1000);
        this.remainingTime = `${days}d ${hours}h ${minutes}m ${seconds}s restantes`;
        this.daysUntilExpiry = days;
      }

      private showExpiredMessage(): void {
        this.uiDialog.warning({
          title: 'Código vencido',
          text: 'Tu código expiró. Reactivá tu membresía para continuar usando estas funciones.'
        });
      }

      dismissExpiryBanner(): void {
        this.bannerDismissed = true;
      }

      abrirModalPlanesRenovar(): void {
        if (!localStorage.getItem('demoPais') && this.userData?.pais) {
          localStorage.setItem('demoPais', this.userData.pais);
        }
        this.abrirModalPlanes();
      }

      private checkExpiryRestored(): void {
        if (!this.userCode) return;
        this.authService.getCodeStatus(this.userCode).subscribe(res => {
          if (res.fechaVencimiento && new Date(res.fechaVencimiento + 'T00:00:00') > new Date()) {
            clearInterval(this.expiryPollInterval!);
            this.expiryPollInterval = null;
            this.userData = { ...this.userData, fechaVencimiento: res.fechaVencimiento };
            localStorage.setItem('userData', JSON.stringify(this.userData));
            this.calculateRemainingTime(res.fechaVencimiento);
            this.uiDialog.success({ title: '¡Acceso renovado!', text: 'Tu membresía fue activada.' });
          }
        });
      }

  private _logoResolveToken: symbol | null = null;

  async actualizarImagenEmpresa(empresa: any): Promise<void> {
    const token = Symbol();
    this._logoResolveToken = token;
    const resolvedLogoUrl = await this.resolveEmpresaLogoUrl(empresa);
    // Si mientras esperábamos cambió la empresa, descartar el resultado
    if (this._logoResolveToken !== token) return;
    this.currentEmpresaLogoUrl = resolvedLogoUrl || '';
    const logoKey = this.empresaLogoKey(empresa);
    if (logoKey) {
      this.empresaLogoUrls = {
        ...this.empresaLogoUrls,
        [logoKey]: resolvedLogoUrl || String(empresa?.logoUrl || '')
      };
    }
    const imageElement = document.getElementById('fixedImageIcon') as HTMLImageElement;
    if (resolvedLogoUrl && imageElement) {
      imageElement.onerror = () => {
        imageElement.onerror = null;
        imageElement.src = '#';
        imageElement.style.display = 'none';
      };
      imageElement.src = resolvedLogoUrl;
      imageElement.style.display = 'block';
    } else if (imageElement) {
      imageElement.onerror = null;
      imageElement.src = '#';
      imageElement.style.display = 'none';
    }
  }

  toggleSocialFields() {
    this.showSocialFields = !this.showSocialFields;
  }

  private hasSocialData(): boolean {
    return !!(this.empresaTikTok || this.empresaInstagram || this.empresaFacebook || this.empresaWebsite);
  }

  async loadWeather(): Promise<void> {
    const primaryLocation = this.getLocationName();
    if (!primaryLocation) {
      this.weatherError = 'Sin ubicación configurada';
      return;
    }
    const cachedWeather = this.getCachedWeather(primaryLocation);
    if (!navigator.onLine && cachedWeather) {
      this.currentWeather = cachedWeather.currentWeather;
      this.dailyForecast = cachedWeather.dailyForecast;
      this.weatherError = '';
      return;
    }
    this.weatherLoading = true;
    this.weatherError = '';
    // Cadena de fallback: provincia → pais → Buenos Aires
    const fallbacks = [
      this.userData?.provincia,
      this.userData?.pais,
      'Buenos Aires'
    ].filter((v): v is string => !!v?.trim());
    const location = primaryLocation;
    let place: any = null;
    for (const loc of fallbacks) {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(loc)}&count=1&language=es&format=json`;
      const geoResponse: any = await firstValueFrom(this.http.get(geoUrl)).catch(() => null);
      if (geoResponse?.results?.[0]) { place = geoResponse.results[0]; break; }
    }
    try {
      if (!place) {
        throw new Error('Ubicación no encontrada');
      }
      const { latitude, longitude, name, country } = place;
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto`;
      const weatherResponse: any = await firstValueFrom(this.http.get(weatherUrl));
      const current = weatherResponse?.current_weather;
      if (current) {
        this.currentWeather = {
          temperature: current.temperature,
          windspeed: current.windspeed,
          weathercode: current.weathercode,
          location: `${name}${country ? ', ' + country : ''}`
        };
      }
      const daily = weatherResponse?.daily;
      if (daily?.time) {
        this.dailyForecast = daily.time.slice(0, 5).map((dateStr: string, index: number) => ({
          date: new Date(dateStr),
          max: daily.temperature_2m_max?.[index] ?? null,
          min: daily.temperature_2m_min?.[index] ?? null,
          code: daily.weathercode?.[index] ?? 0
        }));
      } else {
        this.dailyForecast = [];
      }
      this.cacheWeather(location, {
        currentWeather: this.currentWeather,
        dailyForecast: this.dailyForecast
      });
    } catch (error) {
      console.error('Error al cargar clima', error);
      if (cachedWeather) {
        this.currentWeather = cachedWeather.currentWeather;
        this.dailyForecast = cachedWeather.dailyForecast;
        this.weatherError = 'Mostrando el ultimo clima guardado localmente.';
      } else {
        this.weatherError = 'No se pudo cargar el clima. Intenta más tarde.';
      }
    } finally {
      this.weatherLoading = false;
    }
  }

  private getLocationName(): string {
    return this.userData?.provincia || this.userData?.pais || 'Buenos Aires';
  }

  formatForecastDate(date: Date | string): string {
    const parsedDate = date instanceof Date ? date : new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return '';
    }

    const calendarDate = new Date(Date.UTC(
      parsedDate.getUTCFullYear(),
      parsedDate.getUTCMonth(),
      parsedDate.getUTCDate(),
      12
    ));
    const formatted = new Intl.DateTimeFormat('es-AR', {
      day: 'numeric',
      month: 'short',
      weekday: 'long',
      timeZone: 'UTC'
    }).format(calendarDate);

    return formatted.charAt(0).toUpperCase() + formatted.slice(1).replace(/\.$/, '');
  }

  weatherIcon(code: number): string {
    if (code === 0) {
      return 'bi-sun-fill';
    }

    if (code === 1 || code === 2) {
      return 'bi-cloud-sun-fill';
    }

    if (code === 3) {
      return 'bi-cloud-fill';
    }

    if (code === 45 || code === 48) {
      return 'bi-cloud-fog2-fill';
    }

    if (code >= 51 && code <= 55) {
      return 'bi-cloud-drizzle-fill';
    }

    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) {
      return 'bi-cloud-rain-fill';
    }

    if (code === 71 || code === 73 || code === 75) {
      return 'bi-snow';
    }

    if (code === 95 || code === 96 || code === 99) {
      return 'bi-cloud-lightning-rain-fill';
    }

    return 'bi-cloud-fill';
  }

  weatherDescription(code: number): string {
    const map: Record<number, string> = {
      0: 'Despejado',
      1: 'Mayormente despejado',
      2: 'Parcialmente nublado',
      3: 'Nublado',
      45: 'Niebla',
      48: 'Niebla con escarcha',
      51: 'Llovizna ligera',
      53: 'Llovizna',
      55: 'Llovizna intensa',
      61: 'Lluvia ligera',
      63: 'Lluvia',
      65: 'Lluvia intensa',
      71: 'Nieve ligera',
      73: 'Nieve',
      75: 'Nieve intensa',
      80: 'Chubascos ligeros',
      81: 'Chubascos',
      82: 'Chubascos intensos',
      95: 'Tormenta',
      96: 'Tormenta con granizo',
      99: 'Tormenta fuerte'
    };
    return map[code] || 'Condición desconocida';
  }

  loadRecentTasks(): void {
    const stored = localStorage.getItem('recentQuotedTasks');
    this.recentTasks = stored ? JSON.parse(stored) : [];
  }

  saveToRecent(tarea: any): void {
    if (!tarea || !tarea.tarea) return;

    const taskToSave = {
      tarea: tarea.tarea,
      costo: tarea.costo,
      rubro: tarea.rubro,
      categoria: tarea.categoria,
      pais: tarea.pais || (this.userData ? this.userData.pais : 'Argentina'),
      descripcion: tarea.descripcion || '',
      area: tarea.area || 1,
      totalCost: tarea.totalCost || tarea.costo
    };

    // Use a unique key combining name and description
    const taskKey = `${taskToSave.tarea}_${taskToSave.descripcion}`;

    const index = this.recentTasks.findIndex(t => `${t.tarea}_${t.descripcion}` === taskKey);
    if (index !== -1) {
      this.recentTasks.splice(index, 1);
    }

    this.recentTasks.unshift(taskToSave);
    this.recentTasks = this.recentTasks.slice(0, 10);
    localStorage.setItem('recentQuotedTasks', JSON.stringify(this.recentTasks));
  }

  cargarTareaReciente(tarea: any): void {
    this.tareaSeleccionada = { ...tarea };
    this.costoModalTexto = this.formatearPrecioArgentino(this.tareaSeleccionada.costo);

    // Close the recent tasks modal
    const modalEl = document.getElementById('recentTasksModal');
    if (modalEl) {
      const modalInstance = bootstrap.Modal.getInstance(modalEl);
      if (modalInstance) modalInstance.hide();
    }

    // Ensure the add task modal is open
    const miModalEl = document.getElementById('miModal');
    if (miModalEl) {
      const miModalInstance = bootstrap.Modal.getInstance(miModalEl) || new bootstrap.Modal(miModalEl);
      miModalInstance.show();
    }

    this.appToast.info('Tarea cargada para editar', 'Historial');
  }

  borrarHistorialReciente(): void {
    this.recentTasks = [];
    localStorage.removeItem('recentQuotedTasks');
    this.appToast.success('Historial de tareas limpiado');
  }

  abrirHistorialDesdeModal(): void {
    // 1. Cerrar el modal actual (Agregar Tarea)
    const miModalEl = document.getElementById('miModal');
    if (miModalEl) {
      const miModalInstance = bootstrap.Modal.getInstance(miModalEl);
      if (miModalInstance) miModalInstance.hide();
    }

    // 2. Esperar un poquito y abrir el de historial
    setTimeout(() => {
      const recentTasksModalEl = document.getElementById('recentTasksModal');
      if (recentTasksModalEl) {
        const recentModalInstance = bootstrap.Modal.getInstance(recentTasksModalEl) || new bootstrap.Modal(recentTasksModalEl);
        recentModalInstance.show();
      }
    }, 150);
  }

  abrirModalPaleta(): void {
    const empresaModalEl = document.getElementById('exampleModal');
    if (empresaModalEl) {
      const inst = bootstrap.Modal.getInstance(empresaModalEl);
      if (inst) inst.hide();
    }

    setTimeout(() => {
      const paletaModalEl = document.getElementById('paletaModal');
      if (paletaModalEl) {
        const paletaModalInstance = new bootstrap.Modal(paletaModalEl);
        paletaModalInstance.show();
      }
    }, 450);
  }

  abrirPaletaDesdeEmpresa(empresa: Empresa, event: Event): void {
    event.stopPropagation();
    if (Number(this.selectedEmpresaId?.id) !== Number(empresa.id)) {
      this.onEmpresaSeleccionada(empresa);
    }
    this.abrirModalPaleta();
  }

  volverAModalEmpresa(): void {
    const paletaModalEl = document.getElementById('paletaModal');
    if (paletaModalEl) {
      const inst = bootstrap.Modal.getInstance(paletaModalEl);
      if (inst) inst.hide();
    }

    setTimeout(() => {
      const empresaModalEl = document.getElementById('exampleModal');
      if (empresaModalEl) {
        const empresaModalInstance = new bootstrap.Modal(empresaModalEl);
        empresaModalInstance.show();
      }
    }, 450);
  }

  aplicarPaletaManual(): void {
    if (!this.selectedEmpresaId) return;

    const updatedEmpresa: Empresa = {
      ...this.selectedEmpresaId,
      primaryColor: this.presupuestoColorPrimario,
      secondaryColor: this.presupuestoColorSecundario,
      secondaryColor2: this.presupuestoColorSecundario2,
      gradientAngle: this.presupuestoGradienteAngulo,
      textColor: this.presupuestoColorTexto,
      tableColor: this.presupuestoColorTabla,
      tableTextColor: this.presupuestoColorTablaTexto,
      tableBodyColor: this.presupuestoColorTablaCuerpo,
      infoBoxColorHex: this.presupuestoInfoBoxColorHex,
      infoBoxOpacity: this.presupuestoInfoBoxOpacity
    };

    this.selectedEmpresaId = updatedEmpresa;
    this.syncSelectedEmpresaStorage(updatedEmpresa);

    const empresaIndex = this.empresas.findIndex(
      empresa => Number(empresa.id) === Number(updatedEmpresa.id)
    );
    if (empresaIndex !== -1) {
      this.empresas[empresaIndex] = updatedEmpresa;
      this.empresas = [...this.empresas];
      this.updatePaginatedEmpresas();
    }

    if (this.trialMode) {
      const demoEmpresasStr = localStorage.getItem('demoEmpresas');
      if (demoEmpresasStr) {
        const demoEmpresas = JSON.parse(demoEmpresasStr);
        const index = demoEmpresas.findIndex((e: any) => e.id === updatedEmpresa.id);
        if (index !== -1) {
          demoEmpresas[index] = updatedEmpresa;
          localStorage.setItem('demoEmpresas', JSON.stringify(demoEmpresas));
        }
      }
      this.uiDialog.success({ title: 'Paleta aplicada', text: 'Colores aplicados en modo demo.' });
      return;
    }

    if (updatedEmpresa.id) {
      this.empresaService.updateEmpresa(updatedEmpresa.id, updatedEmpresa).subscribe({
        next: (empresaActualizada) => {
          const mergedEmpresa: Empresa = { ...updatedEmpresa, ...empresaActualizada };
          this.selectedEmpresaId = mergedEmpresa;
          this.applySavedEmpresa(mergedEmpresa);
          this.syncSelectedEmpresaStorage(mergedEmpresa);
          this.empresaStore.select(mergedEmpresa);
          this.uiDialog.success({ title: 'Paleta guardada', text: 'Colores guardados correctamente.' });
        },
        error: (err) => this.uiDialog.error({ title: 'Error al guardar colores', text: err.message })
      });
    }
  }

  // -- Tareas Personalizadas ------------------------------------------------
  private readonly TP_DEMO_KEY = 'demo_tareas_personalizadas';
  private readonly TP_LIMIT_DEMO = 5;
  private readonly TP_LIMIT_VIP = 500;

  private tpLoadDemo(): TareaPersonalizada[] {
    try { return JSON.parse(localStorage.getItem(this.TP_DEMO_KEY) || '[]'); } catch { return []; }
  }

  private tpSaveDemo(list: TareaPersonalizada[]): void {
    try { localStorage.setItem(this.TP_DEMO_KEY, JSON.stringify(list)); } catch {}
  }

  toggleTareasPersonalizadasPanel(): void {
    this.showTareasPersonalizadasPanel = !this.showTareasPersonalizadasPanel;
    if (this.showTareasPersonalizadasPanel) {
      this.tpMostrarImportar = false;
      this.tpCancelarEdicion();
      this.cargarTareasPersonalizadas();
      if (!this.trialMode) {
        this.tpService.syncPending(this.userCode).subscribe();
      }
    }
  }

  cargarTareasPersonalizadas(): void {
    if (this.trialMode) {
      this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(this.tpLoadDemo());
      return;
    }
    if (!this.userCode) return;
    this.tpService.getByUserCode(this.userCode).subscribe({
      next: list => {
        const factor = this.ajustePrecioService.getPersonalizadaFactorLocal(this.userCode);
        const ajustadas = factor !== 1
          ? list.map(t => ({ ...t, costo: t.costo * factor }))
          : list;
        this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(ajustadas);
        this.ajustePrecioService.syncPersonalizadaFactor(this.userCode);
      },
      error: () => {}
    });
  }

  async tpGuardar(): Promise<void> {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.tpSubmitted = true;
    if (!this.tpForm.tarea.trim()) {
      this.appToast.warning('El nombre de la tarea es obligatorio', 'Campo requerido');
      return;
    }
    if (!this.tpForm.costo || this.tpForm.costo <= 0) {
      this.appToast.warning('El costo debe ser mayor a 0', 'Campo requerido');
      return;
    }

    const isNew = this.tpEditingId == null;
    const limit = this.trialMode ? this.TP_LIMIT_DEMO : this.TP_LIMIT_VIP;
    if (isNew && this.tareasPersonalizadas.length >= limit) {
      this.uiDialog.warning({ title: 'Límite alcanzado', text: `Alcanzaste el límite de ${limit} tareas personalizadas en el plan demo.` });
      return;
    }

    const payload: TareaPersonalizada = {
      userCode: this.userCode,
      tarea: this.tpForm.tarea.trim(),
      descripcion: this.tpForm.descripcion.trim(),
      costo: this.tpForm.costo
    };

    const confirmed = await this.tpConfirmarGuardado(payload.tarea, isNew);
    if (!confirmed) {
      return;
    }

    if (this.trialMode) {
      const list = this.tpLoadDemo();
      if (isNew && list.length >= this.TP_LIMIT_DEMO) {
        this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(list);
        this.uiDialog.warning({ title: 'Límite alcanzado', text: `Alcanzaste el límite de ${this.TP_LIMIT_DEMO} tareas personalizadas en el plan demo.` });
        return;
      }
      if (this.tpEditingId != null) {
        const idx = list.findIndex(t => t.id === this.tpEditingId);
        if (idx !== -1) list[idx] = { ...payload, id: this.tpEditingId };
      } else {
        list.unshift({ ...payload, id: -Date.now() });
      }
      this.tpSaveDemo(list);
      this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(list);
      this.cerrarTpEditor();
      void this.tpMostrarMensajeGuardado(payload.tarea, isNew);
      return;
    }

    if (this.tpEditingId != null) {
      this.tpService.update(this.tpEditingId, payload).subscribe({
        next: updated => {
          const idx = this.tareasPersonalizadas.findIndex(t => t.id === this.tpEditingId);
          if (idx !== -1) this.tareasPersonalizadas[idx] = updated;
          this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(this.tareasPersonalizadas);
          this.cerrarTpEditor();
          void this.tpMostrarMensajeGuardado(updated.tarea, false);
        },
        error: err => this.uiDialog.error({ title: 'Error al actualizar', text: err.message })
      });
    } else {
      this.tpService.create(payload).subscribe({
        next: created => {
          this.tareasPersonalizadas = this.ordenarTareasPersonalizadas([created, ...this.tareasPersonalizadas]);
          this.cerrarTpEditor();
          void this.tpMostrarMensajeGuardado(created.tarea, true);
        },
        error: err => this.uiDialog.error({ title: 'Error al guardar', text: err.message })
      });
    }
  }

  private tpConfirmarGuardado(nombreTarea: string, isNew: boolean): Promise<boolean> {
    const title = isNew ? '¿Crear tarea personalizada?' : '¿Guardar cambios?';
    const text = isNew
      ? `Se agregará "${nombreTarea}" a Mis Tareas.`
      : `Se actualizará "${nombreTarea}" en Mis Tareas.`;
    const confirmButtonText = isNew ? 'Sí, crear tarea' : 'Sí, guardar cambios';

    return this.uiDialog.confirm({ title, text, confirmText: confirmButtonText, cancelText: 'Cancelar', tone: 'primary', icon: 'question' });
  }

  private tpMostrarMensajeGuardado(nombreTarea: string, isNew: boolean): Promise<void> {
    const title = isNew ? 'Tarea creada' : 'Tarea actualizada';
    const text = isNew
      ? `"${nombreTarea}" ya está disponible en tu lista de tareas personalizadas.`
      : `Los cambios de "${nombreTarea}" se guardaron correctamente.`;

    return this.uiDialog.success({ title, text });
  }

  tpEditar(tp: TareaPersonalizada): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.tpEditingId = tp.id ?? null;
    this.tpSubmitted = false;
    this.tpForm = { tarea: tp.tarea, descripcion: tp.descripcion, costo: tp.costo };
    this.tpMostrarImportar = false;
    this.showTpEditorModal = true;
  }

  tpCancelarEdicion(): void {
    this.tpEditingId = null;
    this.tpSubmitted = false;
    this.tpForm = { tarea: '', descripcion: '', costo: 0 };
    this.tpMostrarImportar = false;
    this.tpFiltroCatalogo = '';
  }

  abrirTpEditor(): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.tpCancelarEdicion();
    this.showTpEditorModal = true;
  }

  cerrarTpHero(): void {
    this.showTpHero = false;
    if (!this.trialMode && this.tpHeroDontShowAgain) {
      localStorage.setItem('tpHeroDismissed', 'true');
    }
  }

  onTpHeroDontShowAgainChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.tpHeroDontShowAgain = input.checked;
  }

  cerrarTpEditor(): void {
    this.showTpEditorModal = false;
    this.tpCancelarEdicion();
  }

  tpEliminar(tp: TareaPersonalizada): void {
    if (tp.id == null) return;
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.uiDialog.confirmDelete(tp.tarea, 'Se eliminará de tu lista de tareas personalizadas.').then(confirmed => {
      if (!confirmed) return;
      if (this.trialMode) {
        const list = this.tpLoadDemo().filter(t => t.id !== tp.id);
        this.tpSaveDemo(list);
        this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(list);
        this.uiDialog.success({ title: 'Eliminada', text: `"${tp.tarea}" fue eliminada de tus tareas personalizadas.` });
        return;
      }
      this.tpService.delete(tp.id!, this.userCode).subscribe({
        next: () => {
          this.tareasPersonalizadas = this.tareasPersonalizadas.filter(t => t.id !== tp.id);
          this.uiDialog.success({ title: 'Eliminada', text: `"${tp.tarea}" fue eliminada de tus tareas personalizadas.` });
        },
        error: err => this.uiDialog.error({ title: 'Error al eliminar', text: err.message })
      });
    });
  }

  tpAgregarAlPresupuesto(tp: TareaPersonalizada): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    this.tareaSeleccionada = {
      id: undefined,
      tarea: tp.tarea,
      descripcion: tp.descripcion,
      costo: tp.costo,
      area: 1,
      descuento: 0,
      totalCost: tp.costo,
      rubro: '',
      categoria: '',
      pais: this.userData?.pais || ''
    };
    this.costoModalTexto = this.formatearPrecioArgentino(this.tareaSeleccionada.costo);
    this.showTareasPersonalizadasPanel = false;
    this.abrirModal();
  }

  tpImportarDelCatalogo(tarea: Tarea): void {
    if (this.codeExpired) { this.showExpiredMessage(); return; }
    const limit = this.trialMode ? this.TP_LIMIT_DEMO : this.TP_LIMIT_VIP;
    if (this.tareasPersonalizadas.length >= limit) {
      this.uiDialog.warning({ title: 'Límite alcanzado', text: `Alcanzaste el límite de ${limit} tareas personalizadas.` });
      return;
    }
    this.uiDialog.confirm({
      title: '¿Importar tarea?',
      text: `"${tarea.tarea}" se agregará a tu lista de tareas personalizadas.`,
      confirmText: 'Importar',
      cancelText: 'Cancelar',
      tone: 'primary',
      icon: 'question'
    }).then(confirmed => {
      if (!confirmed) return;
      const payload: TareaPersonalizada = {
        userCode: this.userCode,
        tarea: tarea.tarea,
        descripcion: tarea.descripcion || '',
        costo: tarea.costo
      };
      if (this.trialMode) {
        const list = this.tpLoadDemo();
        if (list.length >= this.TP_LIMIT_DEMO) {
          this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(list);
          this.uiDialog.warning({ title: 'Límite alcanzado', text: `Alcanzaste el límite de ${this.TP_LIMIT_DEMO} tareas personalizadas en el plan demo.` });
          return;
        }
        const created: TareaPersonalizada = { ...payload, id: -Date.now() };
        list.unshift(created);
        this.tpSaveDemo(list);
        this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(list);
        this.uiDialog.success({ title: 'Importada', text: `"${created.tarea}" se agregó a tus tareas personalizadas.` });
        return;
      }
      this.tpService.create(payload).subscribe({
        next: created => {
          this.tareasPersonalizadas = this.ordenarTareasPersonalizadas([created, ...this.tareasPersonalizadas]);
          this.tpMostrarImportar = false;
          this.uiDialog.success({ title: 'Importada', text: `"${created.tarea}" se agregó a tus tareas personalizadas.` });
        },
        error: err => this.uiDialog.error({ title: 'Error al importar', text: err.message })
      });
    });
  }

  exportarTareaAPersonalizadas(): void {
    const nombre = this.tareaSeleccionada.tarea?.trim();
    if (!nombre) {
      this.appToast.warning('Ingresá un nombre de tarea antes de exportar.');
      return;
    }

    const limit = this.trialMode ? this.TP_LIMIT_DEMO : this.TP_LIMIT_VIP;
    if (this.tareasPersonalizadas.length >= limit) {
      this.uiDialog.warning({ title: 'Límite alcanzado', text: `Alcanzaste el límite de ${limit} tareas personalizadas.` });
      return;
    }

    const yaExiste = this.tareasPersonalizadas.some(
      tp => tp.tarea.trim().toLowerCase() === nombre.toLowerCase()
    );
    if (yaExiste) {
      this.uiDialog.info({ title: 'Ya existe', text: `"${nombre}" ya está en tus tareas personalizadas.` });
      return;
    }

    this.uiDialog.confirm({
      title: '¿Guardar en Mis Tareas?',
      text: `"${nombre}" se agregará a tu lista de tareas personalizadas.`,
      confirmText: 'Guardar',
      cancelText: 'Cancelar',
      tone: 'primary',
      icon: 'question'
    }).then(confirmed => {
      if (!confirmed) return;

      const payload: TareaPersonalizada = {
        userCode: this.userCode,
        tarea: nombre,
        descripcion: this.tareaSeleccionada.descripcion || '',
        costo: this.tareaSeleccionada.costo
      };

      if (this.trialMode) {
        const list = this.tpLoadDemo();
        if (list.length >= this.TP_LIMIT_DEMO) {
          this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(list);
          this.uiDialog.warning({ title: 'Límite alcanzado', text: `Alcanzaste el límite de ${this.TP_LIMIT_DEMO} tareas personalizadas en el plan demo.` });
          return;
        }
        const created: TareaPersonalizada = { ...payload, id: -Date.now() };
        list.unshift(created);
        this.tpSaveDemo(list);
        this.tareasPersonalizadas = this.ordenarTareasPersonalizadas(list);
        this.showTareaPersonalizadaNotice('Guardada');
        return;
      }

      this.tpService.create(payload).subscribe({
        next: created => {
          this.tareasPersonalizadas = this.ordenarTareasPersonalizadas([created, ...this.tareasPersonalizadas]);
          this.showTareaPersonalizadaNotice('Guardada');
        },
        error: err => this.uiDialog.error({ title: 'Error al guardar', text: err.message || 'No se pudo exportar la tarea.' })
      });
    });
  }

  private showTareaPersonalizadaNotice(title: string, text?: string): void {
    this.clearTareaPersonalizadaNotice();
    this.tareaPersonalizadaNotice = { title, text };
    this.tareaPersonalizadaNoticeTimeout = setTimeout(() => {
      this.tareaPersonalizadaNotice = null;
      this.tareaPersonalizadaNoticeTimeout = null;
    }, 3200);
  }

  private clearTareaPersonalizadaNotice(): void {
    if (this.tareaPersonalizadaNoticeTimeout) {
      clearTimeout(this.tareaPersonalizadaNoticeTimeout);
      this.tareaPersonalizadaNoticeTimeout = null;
    }
    this.tareaPersonalizadaNotice = null;
  }

  private ordenarTareasPersonalizadas(list: TareaPersonalizada[]): TareaPersonalizada[] {
    return [...list].sort((a, b) => {
      const aKey = Math.abs(Number(a.id ?? 0));
      const bKey = Math.abs(Number(b.id ?? 0));
      return bKey - aKey;
    });
  }

  get tpCatalogoFiltrado(): Tarea[] {
    if (!this.tpFiltroCatalogo.trim()) return this.tareasFiltradas.slice(0, 50);
    const q = this.tpFiltroCatalogo.toLowerCase();
    return this.tareas.filter(t => t.tarea.toLowerCase().includes(q)).slice(0, 50);
  }

  get tpLimitActual(): number {
    return this.trialMode ? this.TP_LIMIT_DEMO : this.TP_LIMIT_VIP;
  }

  get tareasPersonalizadasFiltradas(): TareaPersonalizada[] {
    const fragmentos = this.normalizarTextoBusqueda(this.tpBusquedaPersonalizada)
      .split(/\s+/)
      .filter(Boolean);

    if (fragmentos.length === 0) {
      return this.tareasPersonalizadas;
    }

    return this.tareasPersonalizadas.filter(tp => {
      const textoBuscable = this.normalizarTextoBusqueda([
        tp.tarea,
        tp.descripcion,
        tp.costo,
        tp.id
      ].join(' '));

      return fragmentos.every(fragmento => textoBuscable.includes(fragmento));
    });
  }

  get isEmpresaCreateLimitReached(): boolean {
    return this.empresaEditId === null && this.empresas.length >= this.currentEmpresaLimit;
  }

  get currentEmpresaLimit(): number {
    if (this.trialMode) return this.membershipLimits.demoMaxEmpresas || 3;
    const months = this.resolveCurrentPlanMonths();
    if (months >= 12) return this.membershipLimits.vip12MaxEmpresas || 5;
    if (months >= 6)  return this.membershipLimits.vip6MaxEmpresas  || 3;
    return this.membershipLimits.vip3MaxEmpresas || 1;
  }

  get currentClienteLimit(): number {
    if (this.trialMode) return this.membershipLimits.demoMaxClientes || 6;
    const months = this.resolveCurrentPlanMonths();
    if (months >= 12) return this.membershipLimits.vip12MaxClientes || 1000;
    if (months >= 6)  return this.membershipLimits.vip6MaxClientes  || 500;
    return this.membershipLimits.vip3MaxClientes || 200;
  }

  private loadMembershipLimits(): void {
    const pais = (this.userData?.pais || this.userData?.province || '').toString().trim();
    if (!pais) {
      return;
    }

    this.membershipLimitsService.getByPais(pais).subscribe({
      next: limits => {
        if (limits) {
          this.membershipLimits = { ...this.membershipLimits, ...limits };
        }
      },
      error: () => {
        // Mantener defaults locales si falla la carga.
      }
    });
  }

  private refreshClienteCount(): void {
    if (this.trialMode) {
      this.totalClientesUsuario = this.getDemoClientesCount();
      return;
    }

    if (!this.userCode?.trim()) {
      this.totalClientesUsuario = 0;
      return;
    }

    this.clienteService.getClienteByUserCode(this.userCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: clientes => {
        this.totalClientesUsuario = Array.isArray(clientes) ? clientes.length : 0;
      },
      error: () => {
        // Mantener el último valor conocido si falla la consulta.
      }
    });
  }

  private getDemoDefaultClientes(): Cliente[] {
    const today = new Date().toISOString().split('T')[0];
    return [
      {
        id: 10001,
        name: 'Constructora del Sol S.A.',
        contact: '11-4455-6677',
        email: 'contacto@constructoradelsol.com',
        direccion: 'Av. Libertador 1500, CABA',
        additionalDetails: 'Cliente corporativo - Refaccion de oficinas',
        userCode: this.userCode,
        clave: '30-12345678-9'
      },
      {
        id: 10002,
        name: 'Ing. Ricardo Martinez',
        contact: '221-555-0987',
        email: 'rmartinez@email.com',
        direccion: 'Calle 50 nro 123, La Plata',
        additionalDetails: 'Particular - Proyecto vivienda unifamiliar',
        userCode: this.userCode,
        clave: '20-98765432-1'
      },
      {
        id: 10003,
        name: 'Hotel Costa Azul',
        contact: '341-555-2211',
        email: 'administracion@hotelcostaazul.com',
        direccion: 'Boulevard Costero 88, Mar del Plata',
        additionalDetails: 'Cadena hotelera - Mantenimiento y mejoras',
        userCode: this.userCode,
        clave: '30-45678912-3'
      }
    ];
  }
  private getDemoClientes(): Cliente[] {
    const savedClientes = Object.keys(localStorage)
      .filter(key => key.startsWith('demoCliente_'))
      .map(key => JSON.parse(localStorage.getItem(key) || '{}'))
      .filter(cliente => cliente && cliente.userCode === this.userCode);
    return [...this.getDemoDefaultClientes(), ...savedClientes];
  }
  private loadDemoClientesGlobales(): void {
    this.clientes = this.getDemoClientes();
    this.updatePaginatedClientes();
    this.totalClientesUsuario = this.clientes.length;
    const savedId = localStorage.getItem('selectedClienteId');
    const clienteFinal =
      (savedId ? this.clientes.find(cliente => String(cliente.id) === savedId) : null) ??
      this.clienteSeleccionado ??
      this.clientes[0] ??
      null;
    if (clienteFinal) {
      this.clienteSeleccionado = clienteFinal;
      this.syncSelectedClienteStorage();
    }
  }
  private getDemoClientesCount(): number {
    return this.getDemoClientes().length;
  }

  private resolveCurrentPlanMonths(): number {
    const directCandidates = [
      this.userData?.planMonths,
      this.userData?.membershipPlanMonths,
      this.userData?.durationMonths,
      this.userData?.months,
      this.userData?.plan?.months,
      this.userData?.plan?.planMonths,
      this.userData?.membership?.months,
      this.userData?.membership?.planMonths
    ];

    for (const candidate of directCandidates) {
      const parsed = Number(candidate);
      if (!Number.isNaN(parsed) && parsed > 0) {
        if (parsed >= 12) return 12;
        if (parsed >= 6)  return 6;
        return 3;
      }
    }

    const fechaRegistro = this.userData?.fechaRegistro ? new Date(this.userData.fechaRegistro) : null;
    const fechaVencimiento = this.userData?.fechaVencimiento ? new Date(this.userData.fechaVencimiento) : null;
    if (fechaRegistro && fechaVencimiento && !Number.isNaN(fechaRegistro.getTime()) && !Number.isNaN(fechaVencimiento.getTime())) {
      const diffDays = Math.round((fechaVencimiento.getTime() - fechaRegistro.getTime()) / 86400000);
      if (diffDays >= 330) return 12;
      if (diffDays >= 150) return 6;
      if (diffDays > 0)    return 3;
    }

    const codeLen = this.userCode?.trim().length ?? 0;
    if (codeLen >= 7) return 12;
    if (codeLen >= 6) return 6;
    return 3;
  }
}









