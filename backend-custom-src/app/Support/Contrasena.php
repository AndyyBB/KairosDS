<?php

namespace App\Support;

// Presentacion final: contrasena aleatoria segura para un usuario nuevo cuando el
// administrador no escribe una. Tiene 12 caracteres con al menos una mayuscula, una
// minuscula, un numero y un simbolo, sin caracteres que se confunden (0/O, 1/l/I).
class Contrasena
{
    private const MAYUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

    private const MINUSCULAS = 'abcdefghijkmnpqrstuvwxyz';

    private const NUMEROS = '23456789';

    private const SIMBOLOS = '!@#$%*?-_+=';

    public static function aleatoria(int $largo = 12): string
    {
        $grupos = [self::MAYUSCULAS, self::MINUSCULAS, self::NUMEROS, self::SIMBOLOS];
        $todos = implode('', $grupos);
        $c = array_map(fn ($g) => $g[random_int(0, strlen($g) - 1)], $grupos);
        while (count($c) < max($largo, 8)) {
            $c[] = $todos[random_int(0, strlen($todos) - 1)];
        }
        for ($i = count($c) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$c[$i], $c[$j]] = [$c[$j], $c[$i]];
        }

        return implode('', $c);
    }
}
