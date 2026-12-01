// Presentacion final (observacion de la licenciada): filtro de texto.
// - nombrePropio: solo la primera letra de cada nombre y apellido en mayuscula
//   ("MANUEL andronico PEREZ" -> "Manuel Andronico Perez").
// - primeraMayuscula: la primera letra del texto en mayuscula.
// El backend aplica las mismas reglas al guardar (App\Support\Texto).
export function nombrePropio(texto) {
  return String(texto ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('es')
    .replace(/(^|[\s-])(\p{L})/gu, (_, sep, letra) => sep + letra.toLocaleUpperCase('es'));
}

export function primeraMayuscula(texto) {
  const t = String(texto ?? '').trimStart();
  return t ? t.charAt(0).toLocaleUpperCase('es') + t.slice(1) : t;
}
