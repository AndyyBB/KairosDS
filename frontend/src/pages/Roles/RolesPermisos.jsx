import { useEffect, useState } from 'react';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import Aviso from '../../components/Aviso';
import { IconoTitulo, ShieldIcon } from '../../components/Iconos';
import { pantallaDePermiso } from '../../components/navegacion';

// "Ver" no se configura: al marcar Registrar, Editar o Eliminar el rol ya puede
// ver la lista del modulo (se calcula al guardar).
const ACCIONES = [
  { id: 'registrar', etiqueta: 'Registrar' },
  { id: 'editar', etiqueta: 'Editar' },
  { id: 'eliminar', etiqueta: 'Eliminar' },
];

// Opcion del menu que habilita cada casilla. Cada accion es una pantalla independiente
// ("Registrar ...", "Editar ...", "Eliminar ..."); habilitar y deshabilitar estudiantes son
// dos pantallas separadas.
const PANTALLAS_EXTRA = {
  'habilitaciones.registrar': 'Inscribir estudiantes, Habilitar estudiantes, Deshabilitar estudiantes',
  'habilitaciones.editar': 'Desinscribir estudiantes y cambiar habilitaciones',
};

function pantalla(modulo, accion) {
  const permiso = `${modulo}.${accion}`;
  return PANTALLAS_EXTRA[permiso] ?? pantallaDePermiso(permiso) ?? null;
}

function nombreRol(nombre) {
  return nombre ? nombre.charAt(0).toUpperCase() + nombre.slice(1) : '';
}

// HU-17: Configuracion de permisos por rol.
export default function RolesPermisos() {
  const [roles, setRoles] = useState([]);
  const [rolId, setRolId] = useState(null);
  const [edicion, setEdicion] = useState(null); // permisos con los cambios sin guardar
  const [bloqueado, setBloqueado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  // Sprint 4: fecha desde la que rigen los permisos que se marcan y, opcionalmente, hasta cuando.
  const [vigencias, setVigencias] = useState({}); // periodo de cada permiso ya guardado
  const [hoy, setHoy] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [errorFechas, setErrorFechas] = useState('');

  // Sprint 4 (bug HU-17): las fechas se aplican a todos los permisos marcados del rol, por eso
  // el formulario muestra las fechas que el rol ya tiene (si todos sus permisos comparten las
  // mismas). Asi, guardar sin tocar las fechas no borra una fecha final ya puesta.
  function cargarFechas(datos) {
    const aIso = (dma) => (dma ? dma.split('/').reverse().join('-') : '');
    const lista = Object.values(datos.vigencias ?? {});
    const hoyRol = datos.hoy ?? '';
    const comun = (campo) => (lista.length && lista.every((v) => v[campo] === lista[0][campo]) ? aIso(lista[0][campo]) : '');
    const desdeComun = comun('desde');
    setHoy(hoyRol);
    setDesde(desdeComun && desdeComun > hoyRol ? desdeComun : hoyRol);
    setHasta(comun('hasta'));
  }

  // HU-17 (1): roles Administrador, Docente y Personal de control de ingreso.
  useEffect(() => {
    api
      .get('/roles')
      .then((res) => {
        setRoles(res.data);
        if (res.data.length) setRolId(res.data[0].id);
      })
      .catch((err) => setError(primerError(err)));
  }, []);

  // HU-17 (2): al seleccionar un rol se muestra la tabla de modulos y acciones.
  useEffect(() => {
    if (!rolId) return;
    setMensaje('');
    setError('');
    api
      .get(`/roles/${rolId}/permisos`)
      .then((res) => {
        setEdicion(res.data.modulos);
        setBloqueado(res.data.bloqueado);
        setVigencias(res.data.vigencias ?? {});
        cargarFechas(res.data);
        setErrorFechas('');
      })
      .catch((err) => setError(primerError(err)));
  }, [rolId]);

  function alternar(modulo, accion) {
    if (bloqueado) return;
    setMensaje('');
    setEdicion((prev) =>
      prev.map((m) => (m.modulo === modulo ? { ...m, [accion]: !m[accion] } : m))
    );
  }

  // HU-17 (5, 6): Guardar los permisos del rol seleccionado.
  async function guardar() {
    setMensaje('');
    setError('');
    setErrorFechas('');
    if (hasta && desde && hasta < desde) {
      setErrorFechas('La fecha final no puede ser anterior a la fecha de inicio.');
      return;
    }
    if (desde && hoy && desde < hoy) {
      setErrorFechas('La fecha de inicio no puede ser anterior a la fecha actual.');
      return;
    }
    setGuardando(true);
    const permisos = [];
    edicion.forEach((m) => ACCIONES.forEach((a) => m[a.id] && permisos.push(`${m.modulo}.${a.id}`)));
    try {
      const res = await api.put(`/roles/${rolId}/permisos`, {
        permisos,
        vigente_desde: desde || null,
        vigente_hasta: hasta || null,
      });
      setMensaje(res.data.message);
      // Se vuelven a leer los permisos para mostrar las fechas de cada uno.
      const act = await api.get(`/roles/${rolId}/permisos`);
      setVigencias(act.data.vigencias ?? {});
      cargarFechas(act.data);
    } catch (err) {
      setError(primerError(err));
    } finally {
      setGuardando(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <IconoTitulo><ShieldIcon size={22} /></IconoTitulo>
        <h1 className="text-2xl font-semibold text-gray-800">Roles y permisos</h1>
      </div>

      {/* Mensajes arriba, a la vista al guardar. */}
      <Aviso mensaje={mensaje ? `✓ ${mensaje}` : ''} onCerrar={() => setMensaje('')} />
      <Aviso mensaje={error} tipo="error" onCerrar={() => setError('')} />

      <div className="bg-white rounded-xl border border-kairos-100/70 shadow-md p-5 mb-5">
        <p className="text-sm text-gray-600 mb-1">Rol</p>
        <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden mb-5">
          {roles.map((r, i) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRolId(r.id)}
              className={`px-4 py-2 text-sm ${i > 0 ? 'border-l border-gray-300' : ''} ${
                rolId === r.id ? 'bg-kairos-50 text-kairos-700 font-semibold' : 'bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {nombreRol(r.nombre)}
            </button>
          ))}
        </div>

        {/* Sprint 4: las fechas de vigencia van arriba de la tabla de permisos (mas visibles). */}
        {edicion && (
          <div className="mb-5 rounded-lg border border-kairos-200 bg-kairos-50 px-4 py-3">
            <p className="text-sm font-semibold text-kairos-800 mb-2">Vigencia de los permisos del rol</p>
            <div className="flex flex-col sm:flex-row gap-3">
              <div>
                <label htmlFor="vigente-desde" className="block text-sm font-medium text-gray-700 mb-1">Vigente desde</label>
                <input
                  id="vigente-desde"
                  type="date"
                  className="input"
                  min={hoy || undefined}
                  value={desde}
                  disabled={bloqueado}
                  onChange={(e) => {
                    setDesde(e.target.value);
                    setErrorFechas('');
                  }}
                />
              </div>
              <div>
                <label htmlFor="vigente-hasta" className="block text-sm font-medium text-gray-700 mb-1">Vigente hasta (opcional)</label>
                <input
                  id="vigente-hasta"
                  type="date"
                  className="input"
                  min={desde || hoy || undefined}
                  value={hasta}
                  disabled={bloqueado}
                  onChange={(e) => {
                    setHasta(e.target.value);
                    setErrorFechas('');
                  }}
                />
              </div>
            </div>
            <p className="text-xs text-gray-600 mt-2">
              Al guardar, estas fechas se aplican a todos los permisos marcados del rol, también a los que ya estaban
              asignados. Si dejas vacía la fecha final, los permisos no vencen.
            </p>
            {errorFechas && <p className="text-sm text-red-600 mt-1">{errorFechas}</p>}
          </div>
        )}

        {edicion && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-kairos-50/80 text-kairos-800 text-left">
                <tr>
                  <th className="px-3 py-2 font-semibold">Módulo</th>
                  {ACCIONES.map((a) => (
                    <th key={a.id} className="px-3 py-2 font-semibold text-center">{a.etiqueta}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {edicion.map((m) => (
                  <tr key={m.modulo} className="border-t border-gray-100">
                    <td className="px-3 py-3 text-gray-800 font-medium align-top">{m.etiqueta}</td>
                    {ACCIONES.map((a) => (
                      <td key={a.id} className="px-3 py-3 text-center align-top">
                        {/* null: la accion no existe en el modulo (por ejemplo, los ingresos no se editan ni se eliminan). */}
                        {m[a.id] === null ? (
                          <span className="text-gray-300" title="Esta acción no existe en el módulo">—</span>
                        ) : (
                        <input
                          type="checkbox"
                          aria-label={`${a.etiqueta} ${m.etiqueta}`}
                          className="h-5 w-5 rounded accent-kairos-600 disabled:opacity-60"
                          checked={!!m[a.id]}
                          disabled={bloqueado}
                          onChange={() => alternar(m.modulo, a.id)}
                        />
                        )}
                        {m[a.id] !== null && pantalla(m.modulo, a.id) && (
                          <span className={`mt-1 block text-xs ${m[a.id] ? 'text-kairos-700' : 'text-gray-400'}`}>
                            {pantalla(m.modulo, a.id)}
                          </span>
                        )}
                        {m[a.id] && vigencias[`${m.modulo}.${a.id}`] && (
                          <span className="mt-0.5 block text-[11px] text-gray-500">
                            Desde {vigencias[`${m.modulo}.${a.id}`].desde}
                            {vigencias[`${m.modulo}.${a.id}`].hasta
                              ? ` hasta ${vigencias[`${m.modulo}.${a.id}`].hasta}`
                              : ', sin fecha de fin'}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="text-sm text-gray-500 space-y-0.5 mt-5">
          <p>Cada casilla habilita la opción del menú indicada debajo; si no se marca, la opción no aparece en el menú del rol.</p>
          <p>Al marcar Registrar, Editar o Eliminar, el rol también puede ver la lista del módulo.</p>
          <p>Los cambios se aplican en el siguiente inicio de sesión.</p>
        </div>
        {/* Observacion de la licenciada: Guardar queda a la vista sin hacer scroll. */}
        <div className="barra-acciones -mx-5 -mb-5 mt-4 flex justify-end rounded-b-xl px-5 py-3">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={guardar}
              disabled={bloqueado || guardando || !edicion}
              className="bg-exito text-white text-sm font-medium rounded-lg px-5 py-2 disabled:opacity-50"
            >
              Guardar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
