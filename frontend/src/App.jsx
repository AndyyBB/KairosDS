import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import RutaPermiso from './components/RutaPermiso';
import EntrarModulo, { RedirigirConId } from './components/EntrarModulo';
import Login from './pages/Auth/Login';
import RecuperarContrasena from './pages/Auth/RecuperarContrasena';
import Home from './pages/Home';
import EstudianteForm from './pages/Estudiantes/EstudianteForm';
import EstudiantesList from './pages/Estudiantes/EstudiantesList';
import RegistrarAmbiente from './pages/Ambientes/RegistrarAmbiente';
import AmbientesList from './pages/Ambientes/AmbientesList';
import ProgramarExamen from './pages/Examenes/ProgramarExamen';
import ExamenesList from './pages/Examenes/ExamenesList';
import HabilitarEstudiantes from './pages/Habilitaciones/HabilitarEstudiantes';
import InscribirEstudiantes from './pages/Habilitaciones/InscribirEstudiantes';
import ImportarEstudiantes from './pages/Habilitaciones/ImportarEstudiantes';
import ControlIngreso from './pages/ControlIngreso/ControlIngreso';
import UsuarioForm from './pages/Usuarios/UsuarioForm';
import UsuariosList from './pages/Usuarios/UsuariosList';
import RolesPermisos from './pages/Roles/RolesPermisos';
import HistorialPermisos from './pages/Roles/HistorialPermisos';
import RespaldarRegistros from './pages/Respaldos/RespaldarRegistros';
import RegistrosPasados from './pages/Respaldos/RegistrosPasados';
import AgregarDominioCorreo from './pages/Usuarios/AgregarDominioCorreo';
import QuitarDominioCorreo from './pages/Usuarios/QuitarDominioCorreo';
import ConsultaMotivo from './pages/Consultas/ConsultaMotivo';
import EstudiantesIngresados from './pages/Consultas/EstudiantesIngresados';
import RegistrarExpulsion from './pages/Incidencias/RegistrarExpulsion';
import RegistrarSituacion from './pages/Incidencias/RegistrarSituacion';
import RegistrarIncidencia from './pages/Incidencias/RegistrarIncidencia';
import ReporteAsistencia from './pages/Reportes/ReporteAsistencia';
import ReporteExamen from './pages/Reportes/ReporteExamen';
import Monitoreo from './pages/Reportes/Monitoreo';
import ReporteAusentismo from './pages/Reportes/ReporteAusentismo';
import ReporteIntentos from './pages/Reportes/ReporteIntentos';
import ReporteRegistrados from './pages/Reportes/ReporteRegistrados';
import HistorialOperaciones from './pages/Historial/HistorialOperaciones';
import CambiarContrasena from './pages/Cuenta/CambiarContrasena';

// Cada accion es una pantalla independiente: Lista, Registrar, Editar y Eliminar. La lista
// abre "Datos de ..." (solo lectura) al hacer clic en el nombre. Cada ruta exige el permiso
// de su accion (HU-17); la lista y los datos se ven con cualquier permiso del modulo.
const con = (permiso, elemento) => <RutaPermiso permiso={permiso}>{elemento}</RutaPermiso>;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* HU-39: recuperacion de contraseña por correo (sin iniciar sesion) */}
      <Route path="/recuperar-contrasena" element={<RecuperarContrasena />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        {/* Presentacion final: Inicio es la pagina de bienvenida de Kairos, junto al menu lateral.
            Es lo primero que se abre al iniciar sesion. */}
        <Route index element={<Home />} />

        {/* Estudiantes: Lista (clic en el nombre -> Datos, solo lectura), Registrar, Editar y Eliminar */}
        <Route path="estudiantes" element={<EntrarModulo base="/estudiantes" />} />
        <Route path="estudiantes/lista" element={con('estudiantes.ver', <EstudiantesList />)} />
        <Route path="estudiantes/registrar" element={con('estudiantes.registrar', <EstudianteForm key="registrar" modo="registrar" />)} />
        <Route path="estudiantes/datos/:id" element={con('estudiantes.ver', <EstudianteForm key="datos" modo="datos" />)} />
        <Route path="estudiantes/editar" element={con('estudiantes.editar', <EstudianteForm key="editar" modo="editar" />)} />
        <Route path="estudiantes/editar/:id" element={con('estudiantes.editar', <EstudianteForm key="editar" modo="editar" />)} />
        <Route path="estudiantes/eliminar" element={con('estudiantes.eliminar', <EstudianteForm key="eliminar" modo="eliminar" />)} />
        <Route path="estudiantes/eliminar/:id" element={con('estudiantes.eliminar', <EstudianteForm key="eliminar" modo="eliminar" />)} />

        {/* Ambientes */}
        <Route path="ambientes" element={<EntrarModulo base="/ambientes" />} />
        <Route path="ambientes/lista" element={con('ambientes.ver', <AmbientesList />)} />
        <Route path="ambientes/registrar" element={con('ambientes.registrar', <RegistrarAmbiente key="registrar" modo="registrar" />)} />
        <Route path="ambientes/datos/:id" element={con('ambientes.ver', <RegistrarAmbiente key="datos" modo="datos" />)} />
        <Route path="ambientes/editar" element={con('ambientes.editar', <RegistrarAmbiente key="editar" modo="editar" />)} />
        <Route path="ambientes/editar/:id" element={con('ambientes.editar', <RegistrarAmbiente key="editar" modo="editar" />)} />
        <Route path="ambientes/eliminar" element={con('ambientes.eliminar', <RegistrarAmbiente key="eliminar" modo="eliminar" />)} />
        <Route path="ambientes/eliminar/:id" element={con('ambientes.eliminar', <RegistrarAmbiente key="eliminar" modo="eliminar" />)} />

        {/* Examenes: Lista, Programar, Editar, Eliminar, Inscribir, Habilitar y Deshabilitar estudiantes */}
        <Route path="examenes" element={<EntrarModulo base="/examenes" />} />
        <Route path="examenes/lista" element={con('examenes.ver', <ExamenesList />)} />
        {/* El calendario de examenes (HU-40) esta en Inicio. */}
        <Route path="examenes/calendario" element={<Navigate to="/" replace />} />
        <Route path="examenes/programar" element={con('examenes.registrar', <ProgramarExamen key="registrar" modo="registrar" />)} />
        <Route path="examenes/datos/:id" element={con('examenes.ver', <ProgramarExamen key="datos" modo="datos" />)} />
        <Route path="examenes/editar" element={con('examenes.editar', <ProgramarExamen key="editar" modo="editar" />)} />
        <Route path="examenes/editar/:id" element={con('examenes.editar', <ProgramarExamen key="editar" modo="editar" />)} />
        <Route path="examenes/eliminar" element={con('examenes.eliminar', <ProgramarExamen key="eliminar" modo="eliminar" />)} />
        <Route path="examenes/eliminar/:id" element={con('examenes.eliminar', <ProgramarExamen key="eliminar" modo="eliminar" />)} />
        <Route path="examenes/inscribir" element={con('habilitaciones.registrar', <InscribirEstudiantes key="inscribir" modo="inscribir" />)} />
        <Route path="examenes/inscribir/:examenId" element={con('habilitaciones.registrar', <InscribirEstudiantes key="inscribir" modo="inscribir" />)} />
        {/* Presentacion final: importar la lista de estudiantes desde Excel (reemplaza a "Enviar invitaciones") */}
        <Route path="examenes/importar" element={<RutaPermiso roles={['administrador', 'docente']}><ImportarEstudiantes /></RutaPermiso>} />
        <Route path="examenes/importar/:examenId" element={<RutaPermiso roles={['administrador', 'docente']}><ImportarEstudiantes /></RutaPermiso>} />
        <Route path="examenes/desinscribir" element={con('habilitaciones.editar', <InscribirEstudiantes key="desinscribir" modo="desinscribir" />)} />
        <Route path="examenes/desinscribir/:examenId" element={con('habilitaciones.editar', <InscribirEstudiantes key="desinscribir" modo="desinscribir" />)} />
        <Route path="examenes/habilitar" element={con('habilitaciones.ver', <HabilitarEstudiantes key="habilitar" modo="habilitar" />)} />
        <Route path="examenes/habilitar/:examenId" element={con('habilitaciones.ver', <HabilitarEstudiantes key="habilitar" modo="habilitar" />)} />
        <Route path="examenes/deshabilitar" element={con('habilitaciones.ver', <HabilitarEstudiantes key="deshabilitar" modo="deshabilitar" />)} />
        <Route path="examenes/deshabilitar/:examenId" element={con('habilitaciones.ver', <HabilitarEstudiantes key="deshabilitar" modo="deshabilitar" />)} />

        {/* Control de ingreso: Registrar ingreso, Editar ingreso y Eliminar ingreso */}
        <Route path="control-ingreso" element={<EntrarModulo base="/control-ingreso" />} />
        <Route path="control-ingreso/registrar" element={con('control_ingreso.registrar', <ControlIngreso />)} />

        {/* Usuarios */}
        <Route path="usuarios" element={<EntrarModulo base="/usuarios" />} />
        <Route path="usuarios/lista" element={con('usuarios.ver', <UsuariosList />)} />
        <Route path="usuarios/registrar" element={con('usuarios.registrar', <UsuarioForm key="registrar" modo="registrar" />)} />
        <Route path="usuarios/datos/:id" element={con('usuarios.ver', <UsuarioForm key="datos" modo="datos" />)} />
        <Route path="usuarios/editar" element={con('usuarios.editar', <UsuarioForm key="editar" modo="editar" />)} />
        <Route path="usuarios/editar/:id" element={con('usuarios.editar', <UsuarioForm key="editar" modo="editar" />)} />
        <Route path="usuarios/eliminar" element={con('usuarios.eliminar', <UsuarioForm key="eliminar" modo="eliminar" />)} />
        <Route path="usuarios/eliminar/:id" element={con('usuarios.eliminar', <UsuarioForm key="eliminar" modo="eliminar" />)} />

        {/* Sprint 3: Consultas (HU-05, HU-18) */}
        <Route path="consultas" element={<EntrarModulo base="/consultas" />} />
        <Route path="consultas/motivo" element={con('control_ingreso.ver', <ConsultaMotivo />)} />
        <Route
          path="consultas/ingresados"
          element={<RutaPermiso permiso="control_ingreso.ver" roles={['administrador', 'docente']}><EstudiantesIngresados /></RutaPermiso>}
        />

        {/* Sprint 3: Incidencias (HU-24, HU-25) */}
        <Route path="incidencias" element={<EntrarModulo base="/incidencias" />} />
        <Route path="incidencias/registrar" element={con('control_ingreso.registrar', <RegistrarIncidencia />)} />
        <Route path="incidencias/expulsion" element={con('control_ingreso.registrar', <RegistrarExpulsion />)} />
        <Route path="incidencias/situacion" element={con('control_ingreso.registrar', <RegistrarSituacion />)} />

        {/* Sprint 3: Reportes (HU-19, HU-20, HU-21, HU-22): Administrador y Docente */}
        <Route path="reportes" element={<EntrarModulo base="/reportes" />} />
        {/* Observacion de la licenciada: monitoreo del examen en curso. */}
        <Route path="reportes/monitoreo" element={<RutaPermiso permiso="control_ingreso.ver" roles={['administrador', 'docente']}><Monitoreo /></RutaPermiso>} />
        <Route path="reportes/examen" element={<RutaPermiso roles={['administrador', 'docente']}><ReporteExamen /></RutaPermiso>} />
        <Route path="reportes/asistencia" element={<RutaPermiso roles={['administrador', 'docente']}><ReporteAsistencia /></RutaPermiso>} />
        <Route path="reportes/ausentismo" element={<RutaPermiso roles={['administrador', 'docente']}><ReporteAusentismo /></RutaPermiso>} />
        <Route path="reportes/intentos" element={<RutaPermiso roles={['administrador', 'docente']}><ReporteIntentos /></RutaPermiso>} />
        <Route path="reportes/registrados" element={<RutaPermiso roles={['administrador', 'docente']}><ReporteRegistrados /></RutaPermiso>} />

        {/* Sprint 3: Historial de operaciones (HU-27): solo el administrador; otro rol vuelve a Inicio */}
        <Route path="historial" element={<RutaPermiso soloAdmin alInicio><HistorialOperaciones /></RutaPermiso>} />

        {/* HU-38: cambio de contraseña del propio usuario (todos los roles) */}
        <Route path="cambiar-contrasena" element={<CambiarContrasena />} />

        {/* Roles y permisos */}
        <Route path="roles-permisos" element={<RutaPermiso soloAdmin><RolesPermisos /></RutaPermiso>} />

        {/* HU-36: historial de permisos por rol (solo el administrador) */}
        <Route path="historial-permisos" element={<RutaPermiso soloAdmin><HistorialPermisos /></RutaPermiso>} />

        {/* HU-28: respaldo de registros (solo el administrador) */}
        {/* Presentacion final: "Respaldar registros" tiene dos pantallas: Generar respaldo y Registros pasados */}
        <Route path="respaldos" element={<Navigate to="/respaldos/generar" replace />} />
        <Route path="respaldos/respaldar" element={<Navigate to="/respaldos/generar" replace />} />
        <Route path="respaldos/generar" element={<RutaPermiso soloAdmin><RespaldarRegistros /></RutaPermiso>} />
        <Route path="respaldos/pasados" element={<RutaPermiso soloAdmin><RegistrosPasados /></RutaPermiso>} />
        {/* Presentacion final: dominios de correo permitidos (solo la cuenta principal del sistema) */}
        <Route path="usuarios/dominios/agregar" element={<RutaPermiso soloPrincipal><AgregarDominioCorreo /></RutaPermiso>} />
        <Route path="usuarios/dominios/quitar" element={<RutaPermiso soloPrincipal><QuitarDominioCorreo /></RutaPermiso>} />
        <Route path="usuarios/dominios" element={<Navigate to="/usuarios/dominios/agregar" replace />} />

        {/* Rutas anteriores: se redirigen a las pantallas nuevas */}
        <Route path="estudiantes/nuevo" element={<Navigate to="/estudiantes/registrar" replace />} />
        <Route path="estudiantes/:id/editar" element={<RedirigirConId a="/estudiantes/editar/:id" />} />
        <Route path="usuarios/nuevo" element={<Navigate to="/usuarios/registrar" replace />} />
        <Route path="usuarios/:id/editar" element={<RedirigirConId a="/usuarios/editar/:id" />} />
        <Route path="examenes/:examenId/habilitar" element={<RedirigirConId a="/examenes/habilitar/:id" />} />
        <Route path="examenes/cancelar" element={<Navigate to="/examenes/eliminar" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
