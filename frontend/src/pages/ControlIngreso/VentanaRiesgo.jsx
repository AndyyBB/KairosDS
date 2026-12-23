import { useEffect, useState } from 'react';
import api from '../../api/client';
import { primerError } from '../../api/errores';
import { AlertaIcon } from '../../components/Iconos';
import { CampoEvidencias, ListaEvidencias, paraEnviar } from '../../components/Evidencias';

// Presentacion final (observacion de la licenciada): VENTANA de la central de riesgos.
// Se usa en Control de ingreso y en Incidencias > Registrar incidencia. Se abre
// sola cuando un intento queda registrado (ingreso repetido, estudiante expulsado, no inscrito,
// no habilitado, en otro examen, persona no registrada o QR no valido) y tambien desde la tabla.
// Muestra la incidencia detectada con sus datos y permite registrarla en ese mismo momento.
const TITULOS_RIESGO = {
  'Ingreso ya registrado': 'El estudiante ya registró su ingreso',
  'Estudiante expulsado': 'Estudiante expulsado de este examen',
  'No inscrito en el examen': 'Estudiante no inscrito en el examen',
  'No habilitado': 'Estudiante no habilitado',
  'No registrado en el sistema': 'Persona no registrada en el sistema',
  'Código QR no válido': 'Código QR no válido',
  'Ya está rindiendo otro examen': 'El estudiante ya está rindiendo otro examen',
  'Registro duplicado en la importación': 'Estudiante duplicado en la importación',
  'Situación excepcional registrada': 'El estudiante tiene una situación excepcional registrada',
  'Situación excepcional': 'Situación excepcional registrada en el examen',
  'Expulsión del examen': 'Estudiante expulsado del examen',
  // Ventana de ingreso.
  'Ingreso tardío': 'El estudiante ingresó después de la hora de inicio',
  'Llegó después del inicio': 'Llegó después del inicio y el examen no acepta tardíos',
  'Ingreso cerrado': 'Intentó ingresar con el ingreso cerrado',
};

// Datos del registro de la importacion desde Excel en el que el estudiante quedo como duplicado.
export function CajaDuplicado({ duplicado }) {
  return (
    <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
      <p className="font-semibold">
        Quedó como DUPLICADO al importar la lista de este examen ({duplicado.fecha} {duplicado.hora}
        {duplicado.registrado_por ? `, por ${duplicado.registrado_por}` : ''}).
      </p>
      {duplicado.detalle && <p className="mt-0.5">{duplicado.detalle}</p>}
      <p className="mt-1 font-semibold">No se puede registrar su ingreso a este examen.</p>
    </div>
  );
}

// Datos de la situacion excepcional (HU-25) registrada para el estudiante en el examen.
export function CajaSituacion({ situacion }) {
  return (
    <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-semibold">
        Situación excepcional: {situacion.tipo} — registrada a las {situacion.hora}
        {situacion.registrado_por ? ` por ${situacion.registrado_por}` : ''}.
      </p>
      {situacion.descripcion && <p className="mt-0.5">Descripción: {situacion.descripcion}</p>}
      {situacion.ambiente_destino && <p className="mt-0.5">Ambiente de destino: {situacion.ambiente_destino}</p>}
      {situacion.bloquea_ingreso && (
        <p className="mt-1 font-semibold text-red-700">No se puede registrar su ingreso mientras tenga esta situación excepcional.</p>
      )}
    </div>
  );
}

function FilaVentana({ etiqueta, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4 py-1 text-sm">
      <dt className="sm:w-40 sm:shrink-0 text-gray-500">{etiqueta}</dt>
      <dd className="text-gray-800 break-words min-w-0">{children}</dd>
    </div>
  );
}

export function VentanaRiesgo({ riesgo, contexto, tipos, puedeRegistrar, onRegistrada, onCerrar }) {
  const sugerido = tipos.find((t) => t.codigo === riesgo.tipo_sugerido) ?? tipos[0];
  // Con una situacion excepcional registrada, el tipo es el de esa situacion y no se cambia.
  const tipoFijo = riesgo.tipo_fijo ?? null;
  const [tipoId, setTipoId] = useState(tipoFijo ? String(tipoFijo.id) : sugerido ? String(sugerido.id) : '');
  const [descripcion, setDescripcion] = useState('');
  // Observacion de la licenciada: evidencia (foto o PDF) distinta de la descripcion.
  const [evidencias, setEvidencias] = useState([]);
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const alto = riesgo.nivel === 'Alto';
  const c = contexto ?? {};

  // Se cierra con la tecla Escape.
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  async function registrar(e) {
    e.preventDefault();
    const nuevos = {};
    if (!tipoId) nuevos.tipo = 'El campo Tipo de incidencia es obligatorio.';
    // Con una situacion excepcional, la descripcion es la de esa situacion (no se escribe otra).
    if (!tipoFijo && !descripcion.trim()) nuevos.descripcion = 'El campo Descripción es obligatorio.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;
    setGuardando(true);
    try {
      const res = await api.post(`/control-ingreso/riesgos/${riesgo.id}/incidencia`, {
        tipo_incidencia_id: Number(tipoId),
        ...(tipoFijo ? {} : { descripcion: descripcion.trim() }),
        ...(evidencias.length ? { evidencias: paraEnviar(evidencias) } : {}),
      });
      onRegistrada(res.data.riesgo, res.data.message);
    } catch (err) {
      setErrores({ general: primerError(err, 'No se pudo registrar la incidencia. Intente nuevamente.') });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 p-3 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-riesgo" className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl my-6">
        <div className={`flex items-start justify-between gap-3 rounded-t-2xl px-5 py-4 ${alto ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900'}`}>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0"><AlertaIcon size={24} /></span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide opacity-90">Central de riesgos, riesgo {riesgo.nivel}</p>
              <h2 id="titulo-riesgo" className="text-lg font-bold">{TITULOS_RIESGO[riesgo.motivo] ?? riesgo.motivo}</h2>
            </div>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-xl leading-none opacity-80 hover:opacity-100">✕</button>
        </div>

        <div className="px-5 py-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-1">Incidencia detectada</h3>
          <dl className="mb-3">
            <FilaVentana etiqueta="Estudiante">{riesgo.nombre ?? <span className="font-medium text-red-700">Persona no registrada</span>}</FilaVentana>
            <FilaVentana etiqueta="Código / documento">{riesgo.codigo}</FilaVentana>
            <FilaVentana etiqueta="Motivo">{riesgo.motivo}</FilaVentana>
            <FilaVentana etiqueta="Fecha y hora">{riesgo.fecha} a las {riesgo.hora}</FilaVentana>
            <FilaVentana etiqueta="Antecedentes">
              {riesgo.antecedentes > 1 ? (
                <span className="font-semibold text-red-700">{riesgo.antecedentes} intentos (reincidente)</span>
              ) : (
                'Primer intento'
              )}
            </FilaVentana>
            <FilaVentana etiqueta="Verificado por">{riesgo.registrado_por}</FilaVentana>
          </dl>

          {/* Detalle segun el caso */}
          {c.expulsion && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <p className="font-semibold">Fue expulsado a las {c.expulsion.hora}{c.expulsion.registrado_por ? ` por ${c.expulsion.registrado_por}` : ''}.</p>
              <p className="mt-0.5">Motivo de la expulsión: {c.expulsion.motivo}</p>
            </div>
          )}
          {c.duplicado && (
            <div className="mb-3">
              <CajaDuplicado duplicado={c.duplicado} />
            </div>
          )}
          {!c.expulsion && c.situacion && (
            <div className="mb-3">
              <CajaSituacion situacion={c.situacion} />
            </div>
          )}
          {!c.expulsion && c.ingreso_previo && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-semibold">Ya registró su ingreso a este examen a las {c.ingreso_previo.hora}.</p>
              <p className="mt-0.5">
                Registrado por {c.ingreso_previo.registrado_por}
                {c.ingreso_previo.ambiente ? `, en el ambiente ${c.ingreso_previo.ambiente}` : ''}. No se puede registrar un segundo ingreso.
              </p>
            </div>
          )}
          {c.otro_examen && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{c.otro_examen.mensaje}</div>
          )}
          {c.estado === 'no_habilitado' && c.motivo && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <span className="font-semibold">Motivo de inhabilitación:</span> {c.motivo}
            </div>
          )}
          {c.mensaje_estado && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{c.mensaje_estado}</div>
          )}
          {c.noEncontrado && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {c.noEncontrado} El código o documento ingresado no pertenece a ningún estudiante registrado.
            </div>
          )}

          {riesgo.incidencia ? (
            <div className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-800">
              <p className="font-semibold">Incidencia registrada: {riesgo.incidencia.tipo} ({riesgo.incidencia.hora})</p>
              {riesgo.incidencia.descripcion && <p className="mt-1 text-green-900">{riesgo.incidencia.descripcion}</p>}
              <ListaEvidencias
                evidencias={riesgo.incidencia.evidencias ?? []}
                incidenciaId={riesgo.incidencia.id}
                puedeAgregar={puedeRegistrar}
                onCambio={(lista, texto) => onRegistrada({ ...riesgo, incidencia: { ...riesgo.incidencia, evidencias: lista } }, texto)}
              />
            </div>
          ) : puedeRegistrar ? (
            <form onSubmit={registrar} noValidate className="rounded-xl border border-gray-200 bg-gray-50 p-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-2">Registrar incidencia</h3>
              <div className="grid gap-3">
                <div>
                  <label htmlFor="tipo-riesgo" className="block text-xs font-medium text-gray-700 mb-1">Tipo de incidencia</label>
                  {tipoFijo ? (
                    <>
                      <input id="tipo-riesgo" className="input bg-gray-100 text-gray-700 cursor-not-allowed" value={tipoFijo.nombre} readOnly disabled />
                      <p className="text-xs text-gray-500 mt-1">Es el tipo de la situación excepcional registrada para el estudiante; no se puede cambiar.</p>
                    </>
                  ) : (
                    <select id="tipo-riesgo" className="input bg-white" value={tipoId} onChange={(e) => setTipoId(e.target.value)}>
                      <option value="">Seleccione un tipo</option>
                      {tipos.map((t) => (
                        <option key={t.id} value={t.id}>{t.nombre}</option>
                      ))}
                    </select>
                  )}
                  {errores.tipo && <p className="text-xs text-red-600 mt-1">{errores.tipo}</p>}
                </div>
                {tipoFijo ? (
                  <p className="text-xs text-gray-600">
                    Se registra con la descripción de la situación excepcional:{' '}
                    <span className="font-medium text-gray-800">{c.situacion?.descripcion ?? 'la registrada para el estudiante'}</span>
                  </p>
                ) : (
                <div>
                  <label htmlFor="descripcion-riesgo" className="block text-xs font-medium text-gray-700 mb-1">Descripción</label>
                  <textarea
                    id="descripcion-riesgo"
                    className="input bg-white"
                    rows={3}
                    maxLength={500}
                    placeholder="Describe lo que ocurrió y qué se hizo (ej.: volvió a presentarse en la puerta; se le negó o permitió el ingreso)."
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                  />
                  <p className="text-xs text-gray-400 mt-0.5">{descripcion.length}/500</p>
                  {errores.descripcion && <p className="text-xs text-red-600 mt-1">{errores.descripcion}</p>}
                </div>
                )}
                <CampoEvidencias valor={evidencias} onCambiar={setEvidencias} id="evidencias-riesgo" />
              </div>
              {errores.general && <p className="text-sm text-red-600 mt-2">{errores.general}</p>}
              {/* Observacion de la licenciada: los botones quedan a la vista sin hacer scroll y en
                  verde (registrar la incidencia es el paso normal; no es una accion de riesgo). */}
              <div className="barra-acciones -mx-4 -mb-4 mt-3 flex flex-wrap justify-end gap-2 rounded-b-xl px-4 py-3">
                <button type="button" onClick={onCerrar} className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
                  Ahora no
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="bg-exito text-white text-sm font-medium rounded-lg px-5 py-2 disabled:opacity-60"
                >
                  {guardando ? 'Registrando...' : 'Registrar incidencia'}
                </button>
              </div>
            </form>
          ) : null}

          {(riesgo.incidencia || !puedeRegistrar) && (
            <div className="flex justify-end mt-3">
              <button type="button" onClick={onCerrar} className="border border-gray-300 bg-white rounded-lg px-5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Cerrar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
