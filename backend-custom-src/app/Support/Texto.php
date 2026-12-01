<?php

namespace App\Support;

// Presentacion final (observacion de la licenciada): filtro de texto para que los datos
// queden registrados con mayusculas correctas.
// - Nombres de personas: solo la primera letra de cada nombre y apellido en mayuscula
//   ("MANUEL andronico PEREZ" -> "Manuel Andronico Perez").
// - Otros textos (descripciones, motivos, observaciones, ambientes): la primera letra en
//   mayuscula y el resto como se escribio ("se sintio mal" -> "Se sintio mal").
class Texto
{
    public static function nombrePropio(?string $texto): ?string
    {
        if ($texto === null) {
            return null;
        }
        $t = trim(preg_replace('/\s+/u', ' ', $texto));

        return mb_convert_case(mb_strtolower($t, 'UTF-8'), MB_CASE_TITLE, 'UTF-8');
    }

    public static function primeraMayuscula(?string $texto): ?string
    {
        if ($texto === null) {
            return null;
        }
        $t = trim($texto);
        if ($t === '') {
            return $t;
        }

        return mb_strtoupper(mb_substr($t, 0, 1, 'UTF-8'), 'UTF-8').mb_substr($t, 1, null, 'UTF-8');
    }
}
