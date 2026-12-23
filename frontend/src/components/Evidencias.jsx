import { useEffect, useRef, useState } from 'react';
import api from '../api/client';
import { primerError } from '../api/errores';

// Observacion de la licenciada: al registrar una incidencia tambien se registra una EVIDENCIA,
// distinta de la descripcion: una foto (por ejemplo del carnet o de la situacion) o un PDF.
// Las fotos se reducen en el navegador (lado mayor de 1280 px, JPG) antes de enviarse, asi
// pesan poco (unos 150 KB) aunque se tomen con la camara del celular. Los PDF, hasta 1 MB.
export const MAXIMO_EVIDENCIAS = 3;
const BYTES_PDF = 1024 * 1024;

function leerComoDataURL(archivo) {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => mal(new Error('No se pudo leer el archivo.'));
    r.readAsDataURL(archivo);
  });
}

async function reducirFoto(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error('No se pudo abrir la foto.'));
      i.src = url;
    });
    const lado = 1280;
    const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
    lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL('image/jpeg', 0.75);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function nombreJpg(nombre) {
  return /\.(jpe?g)$/i.test(nombre) ? nombre : `${nombre.replace(/\.[^.]+$/, '') || 'foto'}.jpg`;
}

// Campo para adjuntar evidencias. "valor" es la lista [{nombre, datos, vista}] que se envia
// como "evidencias" (sin "vista").
export function CampoEvidencias({ valor, onCambiar, maximo = MAXIMO_EVIDENCIAS, id = 'evidencias' }) {
  const entrada = useRef(null);
  const [error, setError] = useState('');
  const [leyendo, setLeyendo] = useState(false);

  async function elegir(e) {
    const archivos = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!archivos.length) return;
    setError('');
    if (valor.length + archivos.length > maximo) {
      setError(`Puedes adjuntar hasta ${maximo} evidencias.`);
      return;
    }
    setLeyendo(true);
    const nuevas = [];
    try {
      for (const a of archivos) {
        if (a.type === 'application/pdf' || /\.pdf$/i.test(a.name)) {
          if (a.size > BYTES_PDF) throw new Error(`El PDF ${a.name} supera 1 MB. Mejor toma una foto del documento.`);
          nuevas.push({ nombre: a.name, datos: await leerComoDataURL(a), vista: null });
        } else if (a.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(a.name)) {
          const datos = await reducirFoto(a);
          nuevas.push({ nombre: nombreJpg(a.name), datos, vista: datos });
        } else {
          throw new Error(`${a.name} no es una foto ni un PDF.`);
        }
      }
      onCambiar([...valor, ...nuevas]);
    } catch (err) {
      setError(err.message || 'No se pudo leer el archivo.');
    } finally {
      setLeyendo(false);
    }
  }

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-gray-700 mb-1">
        Evidencia <span className="font-normal text-gray-400">(opcional, foto o PDF, hasta {maximo})</span>
      </label>
      <input ref={entrada} id={id} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={elegir} />
      {valor.length > 0 && (
        <ul className="mb-2 grid gap-2 sm:grid-cols-2">
          {valor.map((e, n) => (
            <li key={`${e.nombre}-${n}`} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white p-2">
              {e.vista ? (
                <img src={e.vista} alt="" className="h-11 w-11 shrink-0 rounded object-cover" />
              ) : (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-red-50 text-[11px] font-bold text-red-700">PDF</span>
              )}
              <span className="min-w-0 flex-1 break-all text-xs text-gray-700">{e.nombre}</span>
              <button
                type="button"
                onClick={() => onCambiar(valor.filter((_, i) => i !== n))}
                className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                aria-label={`Quitar ${e.nombre}`}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {valor.length < maximo && (
        <button
          type="button"
          disabled={leyendo}
          onClick={() => entrada.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg border border-dashed border-kairos-400 bg-white px-4 py-2 text-sm font-medium text-kairos-700 hover:bg-kairos-50 disabled:opacity-60"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          {leyendo ? 'Preparando...' : valor.length ? 'Agregar otra evidencia' : 'Tomar foto o adjuntar archivo'}
        </button>
      )}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}

// Lo que se envia al servidor.
export const paraEnviar = (lista) => lista.map(({ nombre, datos }) => ({ nombre, datos }));

// Abre la evidencia (el archivo se pide con la sesion del usuario).
async function abrir(evidencia, ventana) {
  const { data } = await api.get(`/incidencias/evidencias/${evidencia.id}`, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  if (ventana) ventana.location.href = url;
  else window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function Miniatura({ evidencia }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let vigente = true;
    let creado = null;
    if (evidencia.es_imagen) {
      api
        .get(`/incidencias/evidencias/${evidencia.id}`, { responseType: 'blob' })
        .then(({ data }) => {
          if (!vigente) return;
          creado = URL.createObjectURL(data);
          setUrl(creado);
        })
        .catch(() => {});
    }
    return () => {
      vigente = false;
      if (creado) URL.revokeObjectURL(creado);
    };
  }, [evidencia.id, evidencia.es_imagen]);
  if (!evidencia.es_imagen) {
    return <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-red-50 text-[11px] font-bold text-red-700">PDF</span>;
  }
  return url ? <img src={url} alt="" className="h-12 w-12 shrink-0 rounded object-cover" /> : <span className="h-12 w-12 shrink-0 rounded bg-gray-100" />;
}

// Evidencias ya registradas de una incidencia; con "incidenciaId" y "puedeAgregar" se pueden
// agregar mas (por ejemplo a un ingreso tardio, que el sistema registra solo).
export function ListaEvidencias({ evidencias = [], incidenciaId, puedeAgregar, onCambio }) {
  const [nuevas, setNuevas] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [agregando, setAgregando] = useState(false);

  async function ver(e) {
    setError('');
    // En el iPhone la ventana se abre antes de pedir el archivo (si no, la bloquea).
    const ventana = window.open('', '_blank');
    try {
      await abrir(e, ventana);
    } catch (err) {
      ventana?.close();
      setError(primerError(err, 'No se pudo abrir la evidencia.'));
    }
  }

  async function guardar() {
    if (!nuevas.length) return;
    setGuardando(true);
    setError('');
    try {
      const { data } = await api.post(`/incidencias/${incidenciaId}/evidencias`, { evidencias: paraEnviar(nuevas) });
      setNuevas([]);
      setAgregando(false);
      onCambio?.(data.evidencias, data.message);
    } catch (err) {
      setError(primerError(err, 'No se pudo agregar la evidencia.'));
    } finally {
      setGuardando(false);
    }
  }

  const restan = MAXIMO_EVIDENCIAS - evidencias.length;

  return (
    <div className="mt-2">
      <p className="text-xs font-semibold text-gray-700">Evidencias</p>
      {evidencias.length ? (
        <ul className="mt-1 grid gap-2 sm:grid-cols-2">
          {evidencias.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => ver(e)}
                className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white p-2 text-left hover:border-kairos-300"
              >
                <Miniatura evidencia={e} />
                <span className="min-w-0 flex-1">
                  <span className="block break-all text-xs font-medium text-gray-800">{e.nombre}</span>
                  <span className="block text-[11px] text-kairos-700">Ver ({e.tamano})</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-0.5 text-xs text-gray-500">Sin evidencias.</p>
      )}
      {puedeAgregar && incidenciaId && restan > 0 && (
        agregando ? (
          <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <CampoEvidencias valor={nuevas} onCambiar={setNuevas} maximo={restan} id={`evidencias-${incidenciaId}`} />
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAgregando(false);
                  setNuevas([]);
                }}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700"
              >
                Cancelar
              </button>
              <button type="button" disabled={!nuevas.length || guardando} onClick={guardar} className="bg-exito rounded-lg px-5 py-2 text-sm font-medium text-white disabled:opacity-60">
                {guardando ? 'Guardando...' : 'Guardar evidencia'}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAgregando(true)} className="mt-2 text-xs font-semibold text-kairos-700 hover:underline">
            + Agregar evidencia
          </button>
        )
      )}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
