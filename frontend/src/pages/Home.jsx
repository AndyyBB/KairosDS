import { useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../api/AuthContext';
import logo from '../assets/kairos-logo.png';
import CalendarioExamenes from '../components/CalendarioExamenes';
import { AlertaIcon, ClipboardCheckIcon, IdCardIcon, ReporteIcon, ShieldIcon, StudentIcon } from '../components/Iconos';

// Presentacion final (observacion de la ingeniera): la pantalla de Inicio es una pagina de
// bienvenida de Kairos Digital Systems S.R.L., junto al menu lateral y con fondo blanco para que
// el menu y la pagina se vean como una sola superficie. Es lo primero que se ve al iniciar
// sesion. Incluye el calendario interactivo de examenes (HU-40).

// Lo que hace el sistema (requerimientos de la propuesta tecnica).
const FUNCIONES = [
  { icon: StudentIcon, titulo: 'Gestión académica', texto: 'Estudiantes, ambientes y exámenes, con inscripción, habilitación e importación de listas desde Excel.' },
  { icon: IdCardIcon, titulo: 'Verificación de identidad', texto: 'Por código universitario, documento de identidad o código QR, con validación automática de la habilitación.' },
  { icon: ClipboardCheckIcon, titulo: 'Control de ingreso en tiempo real', texto: 'Ingreso único por examen, verificación del ambiente y registro automático de la fecha y hora.' },
  { icon: AlertaIcon, titulo: 'Central de riesgos', texto: 'Intentos de ingreso indebido con nivel de riesgo y reincidencia, expulsiones y situaciones excepcionales.' },
  { icon: ReporteIcon, titulo: 'Reportes', texto: 'Asistencia, ausentismo, central de riesgos y estudiantes registrados, exportables a PDF y Excel.' },
  { icon: ShieldIcon, titulo: 'Seguridad y trazabilidad', texto: 'Roles y permisos, historial de operaciones, respaldos y dominios de correo permitidos.' },
];

const EQUIPO = [
  { nombre: 'Andy Ortuño Orozco', rol: 'Product Owner' },
  { nombre: 'Maicol Acuña Salazar', rol: 'Scrum Master' },
  { nombre: 'Maria Jose Torrico Arévalo', rol: 'Scrum Team' },
  { nombre: 'David Vasquez Ortuño', rol: 'Scrum Team' },
  { nombre: 'Beyda Skarlet Pizzo Galindo', rol: 'Scrum Team' },
];

// Datos del sistema hoy (solo los que el usuario puede ver segun sus permisos).
const DATOS = [
  {
    permiso: 'estudiantes.ver',
    texto: 'Estudiantes registrados',
    cargar: async () => (await api.get('/estudiantes', { params: { per_page: 1 } })).data.total ?? 0,
  },
  {
    permiso: 'examenes.ver',
    texto: 'Exámenes programados',
    cargar: async () => (await api.get('/examenes', { params: { per_page: 1, estado: 'programado' } })).data.total ?? 0,
  },
  {
    permiso: 'ambientes.ver',
    texto: 'Ambientes disponibles',
    cargar: async () => (await api.get('/ambientes')).data.length,
  },
  {
    permiso: 'usuarios.ver',
    texto: 'Usuarios del sistema',
    cargar: async () => (await api.get('/usuarios')).data.length,
  },
];

const iniciales = (nombre = '') =>
  nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

function Dato({ dato, className = '' }) {
  const [valor, setValor] = useState(null);
  useEffect(() => {
    let vigente = true;
    dato
      .cargar()
      .then((v) => vigente && setValor(v))
      .catch(() => vigente && setValor('—'));
    return () => {
      vigente = false;
    };
  }, [dato]);

  return (
    <div className={`border-gray-100 px-2 py-7 text-center sm:px-6 ${className}`}>
      <p className="texto-kairos text-4xl sm:text-5xl font-bold leading-none tabular-nums">{valor ?? '…'}</p>
      <p className="mt-2 text-sm text-gray-500">{dato.texto}</p>
    </div>
  );
}

function Etiqueta({ children, centro = false }) {
  return <p className={`text-xs font-semibold uppercase tracking-[0.16em] text-kairos-600 ${centro ? 'text-center' : ''}`}>{children}</p>;
}

export default function Home() {
  const { usuario, tiene } = useAuth();
  const nombre = usuario?.nombre_completo?.split(' ')[0] ?? '';
  const datos = DATOS.filter((d) => tiene(d.permiso));

  return (
    <div className="mx-auto max-w-6xl">
      {/* Bienvenida */}
      <section className="grid items-center gap-10 pt-4 pb-14 sm:pt-8 sm:pb-20 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <Etiqueta>Sistema de Control de Ingreso a Exámenes Masivos</Etiqueta>
          <h1 className="mt-4 text-4xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.08] tracking-tight text-gray-800">
            Bienvenido a <span className="texto-kairos">Kairos Digital Systems</span>
          </h1>
          <p className="mt-6 max-w-xl text-base sm:text-lg leading-relaxed text-gray-500">
            Hola{nombre ? `, ${nombre}` : ''}. Este sistema automatiza el registro, la verificación de identidad y el control de
            acceso de los estudiantes a los exámenes masivos, en tiempo real y desde cualquier dispositivo.
          </p>
        </div>

        <div className="relative flex justify-center lg:justify-end">
          <div className="inicio-brillo pointer-events-none absolute left-1/2 top-1/2 h-[min(26rem,90vw)] w-[min(26rem,90vw)] -translate-x-1/2 -translate-y-1/2 rounded-full" aria-hidden="true" />
          <img src={logo} alt="Kairos Digital Systems" className="logo-kairos relative w-full max-w-[260px] sm:max-w-[360px] select-none" draggable="false" />
        </div>
      </section>

      {/* El sistema hoy */}
      {datos.length > 0 && (
        <section
          aria-label="El sistema hoy"
          className={`grid border-y border-gray-100 ${{ 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }[datos.length]}`}
        >
          {datos.map((d, i) => (
            <Dato
              key={d.texto}
              dato={d}
              className={
                datos.length === 4
                  ? `${i % 2 ? 'border-l' : ''} ${i >= 2 ? 'border-t lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`
                  : i > 0
                    ? 'border-l'
                    : ''
              }
            />
          ))}
        </section>
      )}

      {/* HU-40: calendario interactivo de examenes (para quien puede ver los examenes) */}
      {tiene('examenes.ver') && (
        <section className="pt-14 lg:pt-16" aria-label="Calendario de exámenes">
          <CalendarioExamenes />
        </section>
      )}

      {/* Lo que hace el sistema */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <Etiqueta centro>El sistema</Etiqueta>
          <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">Todo el control de un examen masivo, en un solo lugar</h2>
          <p className="mt-3 text-gray-500">Del registro de los estudiantes al reporte final, cada paso queda verificado y registrado.</p>
        </div>
        <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {FUNCIONES.map((f) => (
            <div key={f.titulo} className="flex gap-4">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-kairos-50 text-kairos-700">
                <f.icon size={19} />
              </span>
              <div>
                <h3 className="font-semibold text-gray-800">{f.titulo}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-500">{f.texto}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Quienes somos */}
      <section className="grid gap-10 border-t border-gray-100 py-16 lg:grid-cols-[1fr_1.2fr] lg:py-24">
        <div>
          <Etiqueta>Quiénes somos</Etiqueta>
          <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">Kairos Digital Systems S.R.L.</h2>
          <p className="mt-4 leading-relaxed text-gray-500">
            Somos una empresa especializada en el desarrollo de productos de software. Nos diferenciamos por aplicar un proceso de
            diseño e implementación riguroso, con soluciones de alto valor técnico y funcional orientadas a resolver problemas reales
            de gestión institucional.
          </p>
        </div>
        <div className="grid gap-8 sm:grid-cols-2">
          <div className="border-l-2 border-kairos-400 pl-5">
            <p className="text-sm font-semibold text-gray-800">Misión</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Impulsamos la transformación digital de las organizaciones mediante el desarrollo e implementación de soluciones de
              software estratégicas, confiables y de alto valor, orientadas a automatizar procesos, optimizar recursos y mejorar la
              eficiencia operativa.
            </p>
          </div>
          <div className="border-l-2 border-kairos-400 pl-5">
            <p className="text-sm font-semibold text-gray-800">Visión</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Ser una empresa de referencia en el desarrollo de software, reconocida por la calidad, puntualidad y compromiso de sus
              soluciones, generando valor sostenible para las organizaciones con las que trabajamos.
            </p>
          </div>
        </div>
      </section>

      {/* Equipo */}
      <section className="border-t border-gray-100 py-16 lg:py-24">
        <Etiqueta centro>Nuestro equipo</Etiqueta>
        <h2 className="mt-3 text-center text-2xl sm:text-3xl font-bold tracking-tight text-gray-800">Cinco personas, un producto</h2>
        <ul className="mt-12 grid grid-cols-2 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {EQUIPO.map((p) => (
            <li key={p.nombre} className="flex flex-col items-center px-2 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-kairos-gradient text-lg font-semibold text-white shadow-glow">
                {iniciales(p.nombre)}
              </span>
              <p className="mt-4 text-sm font-semibold leading-snug text-gray-800">{p.nombre}</p>
              <p className="mt-1 text-xs text-kairos-600">{p.rol}</p>
            </li>
          ))}
        </ul>
      </section>

      <footer className="flex flex-col items-center gap-1 border-t border-gray-100 py-8 text-center text-xs text-gray-400 sm:flex-row sm:justify-between sm:text-left">
        <p>© 2026 Kairos Digital Systems S.R.L., Cochabamba, Bolivia</p>
        <p>Desarrollado con Laravel, React y PostgreSQL</p>
      </footer>
    </div>
  );
}
