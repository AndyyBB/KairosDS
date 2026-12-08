// Presentacion final: lectura de la planilla de estudiantes de CUALQUIER docente.
// Cada docente tiene su propio formato (titulos en otra fila, columnas en otro orden, el nombre
// completo en una sola columna, sin CI ni correo, etc.). Este modulo:
// 1. Busca la fila de titulos y reconoce las columnas por su nombre (con sinonimos).
// 2. Si no hay titulos reconocibles, deduce las columnas por los datos (codigo y nombre).
// 3. Convierte cada fila al formato de Kairos (codigo, CI, nombres, apellidos, correo, carrera).
// Obligatorios (indicacion de la ingeniera): codigo SIS, nombres, apellidos y correo institucional.

// Datos de Kairos que se pueden tomar de la planilla.
export const CAMPOS = {
  codigo: 'Código universitario (SIS)',
  completo: 'Nombre completo',
  nombres: 'Nombres',
  apellidos: 'Apellidos',
  paterno: 'Apellido paterno',
  materno: 'Apellido materno',
  ci: 'Documento de identidad (CI)',
  correo: 'Correo institucional',
  carrera: 'Carrera',
};

// Titulos con los que los docentes suelen nombrar cada columna (ya normalizados: sin tildes,
// sin mayusculas y sin signos). El orden importa: se revisan primero los mas especificos.
const SINONIMOS = {
  codigo: [
    'codigo universitario', 'codigo sis', 'cod sis', 'codsis', 'codigo de sis', 'sis', 'nro sis', 'n sis', 'numero sis',
    'codigo', 'cod', 'cu', 'c u', 'registro universitario', 'registro', 'ru', 'r u', 'matricula', 'codigo estudiante',
    'codigo del estudiante', 'codigo de estudiante', 'cod estudiante', 'cod universitario',
  ],
  completo: [
    'apellidos y nombres', 'apellido y nombre', 'apellidos nombres', 'apellidos y nombre', 'nombres y apellidos',
    'nombre y apellido', 'nombre y apellidos', 'nombres apellidos', 'nombre completo', 'nombre completo del estudiante',
    'nombre del estudiante', 'nombres del estudiante', 'estudiante', 'estudiantes', 'alumno', 'alumnos', 'nomina',
    'nomina de estudiantes', 'participante', 'postulante', 'nombre y apellido del estudiante',
  ],
  paterno: ['apellido paterno', 'ap paterno', 'paterno', 'primer apellido', 'apellido 1'],
  materno: ['apellido materno', 'ap materno', 'materno', 'segundo apellido', 'apellido 2'],
  apellidos: ['apellidos', 'apellido'],
  nombres: ['nombres', 'nombre', 'nombre s', 'nombres s'],
  ci: [
    'documento de identidad', 'documento identidad', 'doc identidad', 'documento', 'carnet de identidad', 'carnet',
    'cedula de identidad', 'cedula', 'ci', 'c i', 'nro ci', 'numero de ci', 'n ci', 'ci nro', 'dni', 'nro de carnet',
  ],
  correo: ['correo institucional', 'correo electronico', 'correo', 'email', 'e mail', 'mail', 'email institucional'],
  carrera: ['carrera', 'carrera del estudiante', 'programa', 'carrera profesional'],
};

// Palabras que forman parte de un apellido o nombre compuesto ("De la Cruz", "Del Castillo").
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'da', 'das', 'do', 'dos', 'van', 'von', 'san', 'vda', 'vda.']);

export const normalizar = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();

// Texto de una celda tal como se ve (los numeros enteros sin decimales).
export function textoCelda(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, ' ').trim();
}

// Letra de la columna de Excel (0 -> A, 27 -> AB).
export function letraColumna(i) {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// Que campo de Kairos representa un titulo (o null). Primero la coincidencia exacta y despues
// un titulo largo que contiene el sinonimo ("Codigo SIS del estudiante").
function campoDeTitulo(titulo) {
  const t = normalizar(titulo);
  if (!t || t.length > 60) return null;
  for (const [campo, lista] of Object.entries(SINONIMOS)) {
    if (lista.includes(t)) return campo;
  }
  for (const [campo, lista] of Object.entries(SINONIMOS)) {
    if (lista.some((s) => s.length > 3 && ` ${t} `.includes(` ${s} `))) return campo;
  }
  return null;
}

const esCodigo = (t) => /^\d{5,15}$/.test(limpiarCodigo(t));
const esNombre = (t) => /^[\p{L}][\p{L}\s.'’-]+$/u.test(t) && t.trim().split(/\s+/).length >= 2;

export function limpiarCodigo(v) {
  return textoCelda(v).replace(/^'/, '').replace(/\s+/g, '').replace(/\.0+$/, '');
}

// Columnas de la fila de titulos que coinciden con datos de Kairos: { campo: indice }.
function columnasDeTitulos(fila) {
  const columnas = {};
  (fila ?? []).forEach((celda, i) => {
    const campo = campoDeTitulo(textoCelda(celda));
    if (campo && columnas[campo] === undefined) columnas[campo] = i;
  });
  // "Nombre" junto con "Apellidos"/"Paterno" es la columna de nombres, no el nombre completo.
  if (columnas.completo !== undefined && (columnas.apellidos !== undefined || columnas.paterno !== undefined) && columnas.nombres === undefined) {
    const t = normalizar(textoCelda(fila[columnas.completo]));
    if (t.startsWith('nombre') && !t.includes('apellido') && !t.includes('completo')) {
      columnas.nombres = columnas.completo;
      delete columnas.completo;
    }
  }
  // Una sola columna "Nombre" sin columnas de apellidos: es el nombre completo.
  if (columnas.nombres !== undefined && columnas.apellidos === undefined && columnas.paterno === undefined
    && columnas.materno === undefined && columnas.completo === undefined) {
    columnas.completo = columnas.nombres;
    delete columnas.nombres;
  }
  return columnas;
}

const tieneNombre = (c) => c.completo !== undefined || c.nombres !== undefined || c.apellidos !== undefined || c.paterno !== undefined;

// Si la columna de codigo reconocida por el titulo no tiene codigos (por ejemplo "Cod." con el
// numero de orden 1, 2, 3...), se busca la columna que si los tiene.
function columnaConCodigos(datos, desde, columnas) {
  const filas = datos.slice(desde, desde + 60);
  const ancho = Math.max(0, ...filas.map((f) => f?.length ?? 0));
  let mejor = -1;
  let mejorCuenta = 0;
  for (let c = 0; c < ancho; c += 1) {
    const valores = filas.map((f) => textoCelda(f?.[c])).filter(Boolean);
    const cuenta = valores.filter(esCodigo).length;
    if (valores.length && cuenta / valores.length >= 0.6 && cuenta > mejorCuenta) {
      mejor = c;
      mejorCuenta = cuenta;
    }
  }
  if (mejor === -1) return columnas.codigo;
  if (columnas.codigo === undefined) return mejor;
  const actuales = filas.map((f) => textoCelda(f?.[columnas.codigo])).filter(Boolean);
  const buenos = actuales.filter(esCodigo).length;
  return buenos / Math.max(actuales.length, 1) >= 0.6 ? columnas.codigo : mejor;
}

// Orden del nombre completo segun el titulo: "Nombres y apellidos" -> nombres primero; en los
// demas casos (lo comun en las listas de la universidad) primero los apellidos.
function ordenDeTitulo(titulo) {
  const t = normalizar(titulo);
  return /^nombres?\b.*apellidos?/.test(t) ? 'nombres' : 'apellidos';
}

// Detecta en una hoja la fila de titulos y las columnas. Devuelve null si no encuentra ni el
// codigo ni el nombre.
export function detectar(datos) {
  let mejor = null;
  const limite = Math.min(datos.length, 40);
  for (let r = 0; r < limite; r += 1) {
    const columnas = columnasDeTitulos(datos[r]);
    const puntos = Object.keys(columnas).length;
    if (columnas.codigo !== undefined || tieneNombre(columnas)) {
      if (!mejor || puntos > mejor.puntos) mejor = { fila: r, columnas, puntos };
    }
  }

  if (mejor && (tieneNombre(mejor.columnas) || mejor.columnas.codigo !== undefined)) {
    const columnas = { ...mejor.columnas };
    columnas.codigo = columnaConCodigos(datos, mejor.fila + 1, columnas);
    if (columnas.codigo !== undefined) {
      return {
        filaTitulos: mejor.fila,
        columnas,
        orden: columnas.completo !== undefined ? ordenDeTitulo(textoCelda(datos[mejor.fila][columnas.completo])) : 'apellidos',
        porTitulos: true,
      };
    }
  }

  // Sin titulos reconocibles: se deduce por los datos (columna con codigos y columna con nombres).
  const codigo = columnaConCodigos(datos, 0, {});
  if (codigo === undefined || codigo === -1) return null;
  const primera = datos.findIndex((f) => esCodigo(textoCelda(f?.[codigo])));
  const muestra = datos.slice(primera, primera + 60);
  const ancho = Math.max(0, ...muestra.map((f) => f?.length ?? 0));
  let nombre = -1;
  let mejorCuenta = 0;
  for (let c = 0; c < ancho; c += 1) {
    if (c === codigo) continue;
    const cuenta = muestra.filter((f) => esNombre(textoCelda(f?.[c]))).length;
    if (cuenta > mejorCuenta) {
      nombre = c;
      mejorCuenta = cuenta;
    }
  }
  const columnas = nombre === -1 ? { codigo } : { codigo, completo: nombre };
  return { filaTitulos: primera - 1, columnas, orden: 'apellidos', porTitulos: false };
}

// Elige la hoja del libro que mejor parece la lista de estudiantes.
export function detectarEnLibro(hojas) {
  let elegida = null;
  hojas.forEach((h, i) => {
    const d = detectar(h.data);
    if (!d) return;
    const filas = contarDatos(h.data, d);
    if (!elegida || filas > elegida.filas) elegida = { hoja: i, filas, ...d };
  });
  return elegida;
}

function contarDatos(datos, d) {
  return datos.slice(d.filaTitulos + 1).filter((f) => esCodigo(textoCelda(f?.[d.columnas.codigo]))).length;
}

// Separa "PEREZ LOPEZ JUAN CARLOS" en apellidos y nombres. Respeta los apellidos compuestos
// ("DE LA CRUZ") y la coma ("PEREZ LOPEZ, JUAN CARLOS").
export function separarNombre(texto, orden = 'apellidos', cantidadApellidos = 2) {
  const t = textoCelda(texto);
  if (!t) return { nombres: '', apellidos: '' };
  if (t.includes(',')) {
    const [a, ...b] = t.split(',');
    const izquierda = a.trim();
    const derecha = b.join(' ').trim();
    return orden === 'apellidos' ? { apellidos: izquierda, nombres: derecha } : { nombres: izquierda, apellidos: derecha };
  }

  const partes = [];
  let prefijo = [];
  t.split(' ').forEach((p) => {
    if (PARTICULAS.has(p.toLowerCase())) prefijo.push(p);
    else {
      partes.push([...prefijo, p].join(' '));
      prefijo = [];
    }
  });
  if (prefijo.length) partes.push(prefijo.join(' '));
  if (partes.length < 2) return { nombres: '', apellidos: t };

  const k = Math.min(cantidadApellidos, partes.length - 1);
  return orden === 'apellidos'
    ? { apellidos: partes.slice(0, k).join(' '), nombres: partes.slice(k).join(' ') }
    : { nombres: partes.slice(0, partes.length - k).join(' '), apellidos: partes.slice(partes.length - k).join(' ') };
}

// Convierte la hoja al formato que recibe el sistema. config: { filaTitulos, columnas, orden,
// cantidadApellidos }. Devuelve { filas, omitidas } (omitidas = filas sin codigo, por ejemplo
// titulos, totales o firmas, con su numero de fila de Excel).
export function convertir(datos, config) {
  const { filaTitulos, columnas: c, orden = 'apellidos', cantidadApellidos = 2 } = config;
  const celda = (fila, campo) => (c[campo] === undefined || c[campo] === '' ? '' : textoCelda(fila?.[Number(c[campo])]));
  const filas = [];
  const omitidas = [];

  datos.slice(filaTitulos + 1).forEach((fila, i) => {
    const numero = filaTitulos + 2 + i; // numero de fila en Excel
    const codigo = limpiarCodigo(fila?.[Number(c.codigo)]);
    let nombres = '';
    let apellidos = '';
    if (c.completo !== undefined && c.completo !== '') {
      ({ nombres, apellidos } = separarNombre(celda(fila, 'completo'), orden, Number(cantidadApellidos)));
    } else {
      nombres = celda(fila, 'nombres');
      apellidos = [celda(fila, 'apellidos'), celda(fila, 'paterno'), celda(fila, 'materno')].filter(Boolean).join(' ');
    }

    const vacia = !codigo && !nombres && !apellidos;
    // Filas que no son estudiantes: vacias, sin codigo, o con texto sin numeros en la columna
    // del codigo (titulos repetidos, "Total", "Firma del docente", ...).
    const sinNombre = !nombres && !apellidos;
    // Sin nombre, solo se toma como estudiante si el codigo parece un codigo SIS (5 o mas
    // digitos): asi no se importan numeros sueltos como el total de la lista.
    if (vacia || !codigo || !/\d/.test(codigo) || (sinNombre && !/^\d{5,15}$/.test(codigo))) {
      if (!vacia) omitidas.push(numero);
      return;
    }

    filas.push({
      fila: numero,
      codigo_universitario: codigo,
      documento_identidad: celda(fila, 'ci'),
      nombres,
      apellidos,
      // Opcion "completar correos": si la planilla no trae el correo, se arma con el codigo SIS.
      correo_institucional: celda(fila, 'correo') || (config.generarCorreo && /^\d+$/.test(codigo) ? `${codigo}@est.umss.edu` : ''),
      carrera: celda(fila, 'carrera'),
    });
  });

  return { filas, omitidas };
}

// Lee un archivo CSV (separado por coma o punto y coma) como una matriz de celdas.
export function leerCsv(texto) {
  const lineas = texto.replace(/^﻿/, '').split(/\r?\n/);
  const separador = (lineas[0].match(/;/g) || []).length > (lineas[0].match(/,/g) || []).length ? ';' : ',';
  return lineas.map((linea) => {
    const celdas = [];
    let actual = '';
    let comillas = false;
    for (let i = 0; i < linea.length; i += 1) {
      const ch = linea[i];
      if (ch === '"') {
        if (comillas && linea[i + 1] === '"') {
          actual += '"';
          i += 1;
        } else comillas = !comillas;
      } else if (ch === separador && !comillas) {
        celdas.push(actual);
        actual = '';
      } else actual += ch;
    }
    celdas.push(actual);
    return celdas.map((v) => v.trim());
  });
}
