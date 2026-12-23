import {
  HomeIcon,
  StudentIcon,
  BuildingIcon,
  ExamIcon,
  ClipboardCheckIcon,
  ShieldIcon,
  UsersIcon,
  BuscarIcon,
  AlertaIcon,
  ReporteIcon,
  HistorialIcon,
  BaseDatosIcon,
  LlaveIcon,
} from './Iconos';

// Menu del sistema. Cada accion es una pantalla independiente del menu de su modulo:
// "Lista de ...", "Registrar ...", "Editar ..." y "Eliminar ...". En la lista no hay botones
// de editar ni eliminar: al hacer clic en el nombre de un registro se abre "Datos de ...",
// que solo muestra la informacion. Al entrar al modulo, el sistema redirige a su primera
// pantalla permitida.
// HU-17 (10): solo se muestran las pantallas que el rol tiene permitidas en "Roles y
// permisos" (Registrar, Editar y Eliminar de cada modulo; la lista se ve con cualquiera).
// Presentacion final: "seccion" agrupa los modulos en el menu lateral (Gestion academica,
// Control y seguimiento, Administracion).
export const MODULOS = [
  { to: '/', label: 'Inicio', icon: HomeIcon, exacto: true },
  {
    base: '/estudiantes',
    modulo: 'estudiantes',
    label: 'Estudiantes',
    seccion: 'Gestión académica',
    icon: StudentIcon,
    descripcion: 'Datos personales y académicos de los estudiantes.',
    items: [
      // "tambien": la pantalla "Datos de ..." se abre desde la lista (clic en el nombre).
      { to: '/estudiantes/lista', label: 'Lista de estudiantes', permiso: 'estudiantes.ver', tambien: ['/estudiantes/datos'] },
      { to: '/estudiantes/registrar', label: 'Registrar estudiante', permiso: 'estudiantes.registrar', hu: 'HU-01' },
      { to: '/estudiantes/editar', label: 'Editar estudiante', permiso: 'estudiantes.editar', hu: 'HU-06' },
      { to: '/estudiantes/eliminar', label: 'Eliminar estudiante', permiso: 'estudiantes.eliminar', hu: 'HU-07' },
    ],
  },
  {
    base: '/ambientes',
    modulo: 'ambientes',
    label: 'Ambientes',
    seccion: 'Gestión académica',
    icon: BuildingIcon,
    descripcion: 'Aulas y laboratorios disponibles para los exámenes.',
    items: [
      { to: '/ambientes/lista', label: 'Lista de ambientes', permiso: 'ambientes.ver', tambien: ['/ambientes/datos'] },
      { to: '/ambientes/registrar', label: 'Registrar ambiente', permiso: 'ambientes.registrar', hu: 'HU-03' },
      { to: '/ambientes/editar', label: 'Editar ambiente', permiso: 'ambientes.editar', hu: 'HU-30' },
      { to: '/ambientes/eliminar', label: 'Eliminar ambiente', permiso: 'ambientes.eliminar', hu: 'HU-31' },
    ],
  },
  {
    base: '/examenes',
    modulo: 'examenes',
    label: 'Exámenes',
    seccion: 'Gestión académica',
    icon: ExamIcon,
    descripcion: 'Programación de exámenes y habilitación de estudiantes.',
    items: [
      { to: '/examenes/lista', label: 'Lista de exámenes', permiso: 'examenes.ver', tambien: ['/examenes/datos'] },
      { to: '/examenes/programar', label: 'Programar examen', permiso: 'examenes.registrar', hu: 'HU-02' },
      { to: '/examenes/editar', label: 'Editar examen', permiso: 'examenes.editar', hu: 'HU-08' },
      { to: '/examenes/eliminar', label: 'Eliminar examen', permiso: 'examenes.eliminar', hu: 'HU-09' },
      // Inscribir (o quitar la inscripcion) y habilitar son pantallas independientes.
      // Presentacion final: importar la lista de estudiantes desde Excel; quedan registrados,
      // inscritos y habilitados en el examen (reemplaza a "Enviar invitaciones"). Solo Administrador y Docente.
      { to: '/examenes/importar', label: 'Importar lista de estudiantes', roles: ['administrador', 'docente'], hu: 'HU-41' },
      { to: '/examenes/inscribir', label: 'Inscribir estudiantes', permiso: 'habilitaciones.registrar', hu: 'HU-04' },
      // Sprint 4 (observacion 3): quitar inscripciones es una pantalla aparte.
      { to: '/examenes/desinscribir', label: 'Desinscribir estudiantes', permiso: 'habilitaciones.editar', hu: 'HU-04' },
      // Sprint 4 (observacion de la licenciada): habilitar y deshabilitar son pantallas separadas.
      { to: '/examenes/habilitar', label: 'Habilitar estudiantes', permiso: 'habilitaciones.ver', hu: 'HU-04' },
      { to: '/examenes/deshabilitar', label: 'Deshabilitar estudiantes', permiso: 'habilitaciones.ver', hu: 'HU-04' },
    ],
  },
  {
    base: '/control-ingreso',
    modulo: 'control_ingreso',
    label: 'Control de ingreso',
    seccion: 'Control y seguimiento',
    icon: ClipboardCheckIcon,
    descripcion: 'Verificación de identidad y registro de ingresos.',
    // Sprint 4: el modulo tiene una sola pantalla, por eso en el menu lateral aparece
    // directamente "Control de ingreso" (sin desplegar un submenu) y abre "Registrar ingreso".
    directo: true,
    items: [
      { to: '/control-ingreso/registrar', label: 'Registrar ingreso', permiso: 'control_ingreso.registrar', hu: 'HU-10' },
      // Sprint 4 (observaciones 19 y 20): los ingresos no se editan ni se eliminan.
    ],
  },
  {
    base: '/incidencias',
    label: 'Incidencias',
    seccion: 'Control y seguimiento',
    // Despues de la prueba con la licenciada: Incidencias va antes que Consultas.
    icon: AlertaIcon,
    descripcion: 'Incidencias de la central de riesgos, expulsiones y situaciones excepcionales.',
    items: [
      // Prueba con la licenciada: las incidencias de la central de riesgos se registran aqui.
      { to: '/incidencias/registrar', label: 'Registrar incidencia', permiso: 'control_ingreso.registrar' },
      { to: '/incidencias/expulsion', label: 'Registrar expulsión', permiso: 'control_ingreso.registrar', hu: 'HU-24' },
      { to: '/incidencias/situacion', label: 'Registrar situación excepcional', permiso: 'control_ingreso.registrar', hu: 'HU-25' },
    ],
  },
  {
    base: '/consultas',
    label: 'Consultas',
    seccion: 'Control y seguimiento',
    icon: BuscarIcon,
    descripcion: 'Motivo de inhabilitación y estudiantes ingresados.',
    items: [
      { to: '/consultas/motivo', label: 'Motivo de inhabilitación', permiso: 'control_ingreso.ver', hu: 'HU-05' },
      // HU-18: Administrador, Docente o roles con permiso sobre Control de ingreso.
      { to: '/consultas/ingresados', label: 'Estudiantes ingresados', permiso: 'control_ingreso.ver', roles: ['administrador', 'docente'], hu: 'HU-18' },
    ],
  },
  {
    base: '/reportes',
    label: 'Reportes',
    seccion: 'Control y seguimiento',
    icon: ReporteIcon,
    descripcion: 'Monitoreo del examen en curso, reporte completo del examen, asistencia, ausentismo, central de riesgos y registrados.',
    items: [
      // Observacion de la licenciada: el examen EN CURSO se ve en Monitoreo (directo, sin volver a
      // elegirlo); "Reporte de examen" queda para un examen ya rendido.
      { to: '/reportes/monitoreo', label: 'Monitoreo del examen en curso', permiso: 'control_ingreso.ver', roles: ['administrador', 'docente'] },
      // Prueba con la licenciada: reporte completo de un examen.
      { to: '/reportes/examen', label: 'Reporte de examen', roles: ['administrador', 'docente'] },
      { to: '/reportes/asistencia', label: 'Reporte de asistencia', roles: ['administrador', 'docente'], hu: 'HU-19' },
      { to: '/reportes/ausentismo', label: 'Reporte de ausentismo', roles: ['administrador', 'docente'], hu: 'HU-20' },
      // Presentacion final: el reporte de intentos de ingreso indebido pasa a llamarse "Central de riesgos".
      { to: '/reportes/intentos', label: 'Central de riesgos', roles: ['administrador', 'docente'], hu: 'HU-21' },
      { to: '/reportes/registrados', label: 'Estudiantes registrados', roles: ['administrador', 'docente'], hu: 'HU-22' },
    ],
  },
  {
    base: '/usuarios',
    modulo: 'usuarios',
    label: 'Usuarios',
    seccion: 'Administración',
    icon: UsersIcon,
    descripcion: 'Cuentas de docentes y personal de control de ingreso.',
    items: [
      { to: '/usuarios/lista', label: 'Lista de usuarios', permiso: 'usuarios.ver', tambien: ['/usuarios/datos'] },
      { to: '/usuarios/registrar', label: 'Registrar usuario', permiso: 'usuarios.registrar', hu: 'HU-15' },
      { to: '/usuarios/editar', label: 'Editar usuario', permiso: 'usuarios.editar', hu: 'HU-32' },
      { to: '/usuarios/eliminar', label: 'Eliminar usuario', permiso: 'usuarios.eliminar', hu: 'HU-33' },
      // Presentacion final: dominios de correo permitidos. Solo la cuenta principal del sistema
      // (ADMIN DE ADMINS) ve estas opciones: una para agregar y otra para quitar.
      { to: '/usuarios/dominios/agregar', label: 'Agregar dominios de correo', soloPrincipal: true },
      { to: '/usuarios/dominios/quitar', label: 'Quitar dominios de correo', soloPrincipal: true },
    ],
  },
  {
    to: '/roles-permisos',
    label: 'Roles y permisos',
    seccion: 'Administración',
    icon: ShieldIcon,
    soloAdmin: true,
    descripcion: 'Permisos de cada rol sobre los módulos del sistema.',
  },
  {
    to: '/historial-permisos',
    label: 'Historial de permisos',
    seccion: 'Administración',
    icon: LlaveIcon,
    soloAdmin: true,
    descripcion: 'Desde cuándo y hasta cuándo cada rol tuvo cada permiso (HU-36).',
  },
  {
    to: '/historial',
    label: 'Historial de operaciones',
    seccion: 'Administración',
    icon: HistorialIcon,
    soloAdmin: true,
    descripcion: 'Operaciones realizadas en el sistema, con su usuario, fecha y hora.',
  },
  {
    // Presentacion final: dos pantallas, "Generar respaldo" y "Registros pasados".
    base: '/respaldos',
    label: 'Respaldar registros',
    seccion: 'Administración',
    icon: BaseDatosIcon,
    descripcion: 'Copia de seguridad de todos los registros del sistema y respaldos anteriores (HU-28).',
    items: [
      { to: '/respaldos/generar', label: 'Generar respaldo', soloAdmin: true, hu: 'HU-28' },
      { to: '/respaldos/pasados', label: 'Registros pasados', soloAdmin: true },
    ],
  },
];

// Opciones del menu que habilita cada permiso (se muestran en "Roles y permisos").
export function pantallaDePermiso(permiso) {
  const etiquetas = MODULOS.flatMap((m) => (m.items ?? []).filter((i) => [].concat(i.permiso).includes(permiso) && !i.roles).map((i) => i.label));
  return etiquetas.length ? etiquetas.join(', ') : null;
}

// Devuelve el menu filtrado segun los permisos del usuario.
// Una opcion es visible si: es solo para el administrador y el usuario lo es; o su rol esta
// en "roles"; o tiene el permiso indicado. Sin "permiso" ni "roles", es visible para todos.
export function opcionPermitida(e, tiene, esAdministrador, rol, esPrincipal = false) {
  if (e.soloPrincipal) return esPrincipal;
  if (e.soloAdmin) return esAdministrador;
  if (e.roles?.includes(rol)) return true;
  if (e.permiso) return (Array.isArray(e.permiso) ? e.permiso : [e.permiso]).some((p) => tiene(p));
  return !e.roles;
}

export function modulosPermitidos(tiene, esAdministrador, rol, esPrincipal = false) {
  const permitido = (e) => opcionPermitida(e, tiene, esAdministrador, rol, esPrincipal);
  return MODULOS.map((m) => (m.items ? { ...m, items: m.items.filter(permitido) } : m)).filter((m) =>
    m.items ? m.items.length > 0 : permitido(m)
  );
}

// Primera pantalla permitida de un modulo (a donde se entra al hacer clic en el modulo).
export function primeraPantalla(base, tiene, esAdministrador, rol, esPrincipal = false) {
  const modulo = modulosPermitidos(tiene, esAdministrador, rol, esPrincipal).find((m) => m.base === base);
  return modulo?.items?.[0]?.to ?? null;
}

// La opcion del submenu corresponde a la ruta actual (incluye sus pantallas internas).
export function rutaDeItem(pathname, item) {
  const coincide = (r) => pathname === r || pathname.startsWith(`${r}/`);
  return coincide(item.to) || (item.tambien ?? []).some(coincide);
}
