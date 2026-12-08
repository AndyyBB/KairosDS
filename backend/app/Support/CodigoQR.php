<?php

namespace App\Support;

// Presentacion final: codigo QR del estudiante para el correo de "cuenta creada".
// Es el mismo QR que muestra la pantalla de estudiantes (frontend/src/vendor/qrcode.js):
// contenido = codigo universitario, modo Byte, correccion de errores M, version automatica.
// Adaptado de qrcode-generator de Kazuhiko Arase (licencia MIT), solo con lo necesario
// (versiones 1 a 10, nivel M), para no agregar dependencias al servidor. El PNG se arma
// sin la extension GD (solo zlib).
class CodigoQR
{
    // Version => bloques Reed-Solomon del nivel M: [cantidad, total, datos, ...].
    private const BLOQUES_M = [
        1 => [1, 26, 16],
        2 => [1, 44, 28],
        3 => [1, 70, 44],
        4 => [2, 50, 32],
        5 => [2, 67, 43],
        6 => [4, 43, 27],
        7 => [4, 49, 31],
        8 => [2, 60, 38, 2, 61, 39],
        9 => [3, 58, 36, 2, 59, 37],
        10 => [4, 69, 43, 1, 70, 44],
    ];

    private const POSICIONES = [
        1 => [], 2 => [6, 18], 3 => [6, 22], 4 => [6, 26], 5 => [6, 30],
        6 => [6, 34], 7 => [6, 22, 38], 8 => [6, 24, 42], 9 => [6, 26, 46], 10 => [6, 28, 50],
    ];

    private const NIVEL_M = 0; // codigo del nivel M en la informacion de formato

    private const PAD0 = 0xEC;

    private const PAD1 = 0x11;

    private static array $exp = [];

    private static array $log = [];

    private int $version;

    private int $n;

    private array $m;

    private ?array $datos = null;

    private function __construct(private string $bytes)
    {
    }

    // Matriz de modulos (true = negro).
    public static function matriz(string $texto): array
    {
        $qr = new self($texto);
        $qr->elegirVersion();
        $qr->construir(false, $qr->mejorMascara());

        return $qr->m;
    }

    // Imagen PNG del QR (escala = pixeles por modulo, margen en modulos).
    public static function png(string $texto, int $escala = 8, int $margen = 4): string
    {
        $matriz = self::matriz($texto);
        $n = count($matriz);
        $lado = ($n + 2 * $margen) * $escala;

        $filas = '';
        for ($y = 0; $y < $lado; $y++) {
            $r = intdiv($y, $escala) - $margen;
            $fila = "\0"; // filtro "None"
            for ($x = 0; $x < $lado; $x++) {
                $c = intdiv($x, $escala) - $margen;
                $negro = $r >= 0 && $r < $n && $c >= 0 && $c < $n && $matriz[$r][$c];
                $fila .= $negro ? "\x00" : "\xFF";
            }
            $filas .= $fila;
        }

        $bloque = fn (string $tipo, string $d) => pack('N', strlen($d)).$tipo.$d.pack('N', crc32($tipo.$d));

        return "\x89PNG\r\n\x1a\n"
            .$bloque('IHDR', pack('NNCCCCC', $lado, $lado, 8, 0, 0, 0, 0)) // 8 bits, escala de grises
            .$bloque('IDAT', gzcompress($filas, 9))
            .$bloque('IEND', '');
    }

    private function elegirVersion(): void
    {
        foreach (self::BLOQUES_M as $version => $_) {
            if (4 + ($version >= 10 ? 16 : 8) + 8 * strlen($this->bytes) <= 8 * $this->datosTotales($version)) {
                $this->version = $version;

                return;
            }
        }
        throw new \InvalidArgumentException('El texto es demasiado largo para el código QR.');
    }

    private function bloques(int $version): array
    {
        $t = self::BLOQUES_M[$version];
        $lista = [];
        for ($i = 0; $i < count($t); $i += 3) {
            for ($k = 0; $k < $t[$i]; $k++) {
                $lista[] = ['total' => $t[$i + 1], 'datos' => $t[$i + 2]];
            }
        }

        return $lista;
    }

    private function datosTotales(int $version): int
    {
        return array_sum(array_column($this->bloques($version), 'datos'));
    }

    private function construir(bool $prueba, int $mascara): void
    {
        $this->n = $this->version * 4 + 17;
        $this->m = array_fill(0, $this->n, array_fill(0, $this->n, null));

        $this->buscador(0, 0);
        $this->buscador($this->n - 7, 0);
        $this->buscador(0, $this->n - 7);
        $this->alineacion();
        $this->temporizacion();
        $this->formato($prueba, $mascara);
        if ($this->version >= 7) {
            $this->infoVersion($prueba);
        }
        $this->datos ??= $this->crearDatos();
        $this->ubicarDatos($this->datos, $mascara);
    }

    private function buscador(int $fila, int $col): void
    {
        for ($r = -1; $r <= 7; $r++) {
            if ($fila + $r <= -1 || $this->n <= $fila + $r) {
                continue;
            }
            for ($c = -1; $c <= 7; $c++) {
                if ($col + $c <= -1 || $this->n <= $col + $c) {
                    continue;
                }
                $this->m[$fila + $r][$col + $c] = (0 <= $r && $r <= 6 && ($c === 0 || $c === 6))
                    || (0 <= $c && $c <= 6 && ($r === 0 || $r === 6))
                    || (2 <= $r && $r <= 4 && 2 <= $c && $c <= 4);
            }
        }
    }

    private function alineacion(): void
    {
        $pos = self::POSICIONES[$this->version];
        foreach ($pos as $fila) {
            foreach ($pos as $col) {
                if ($this->m[$fila][$col] !== null) {
                    continue;
                }
                for ($r = -2; $r <= 2; $r++) {
                    for ($c = -2; $c <= 2; $c++) {
                        $this->m[$fila + $r][$col + $c] = $r === -2 || $r === 2 || $c === -2 || $c === 2 || ($r === 0 && $c === 0);
                    }
                }
            }
        }
    }

    private function temporizacion(): void
    {
        for ($i = 8; $i < $this->n - 8; $i++) {
            $this->m[$i][6] ??= ($i % 2 === 0);
            $this->m[6][$i] ??= ($i % 2 === 0);
        }
    }

    private static function digitos(int $d): int
    {
        $n = 0;
        while ($d !== 0) {
            $n++;
            $d >>= 1;
        }

        return $n;
    }

    private static function bch(int $dato, int $desplazar, int $g): int
    {
        $d = $dato << $desplazar;
        while (self::digitos($d) - self::digitos($g) >= 0) {
            $d ^= ($g << (self::digitos($d) - self::digitos($g)));
        }

        return ($dato << $desplazar) | $d;
    }

    private function formato(bool $prueba, int $mascara): void
    {
        $g15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | 1;
        $bits = self::bch((self::NIVEL_M << 3) | $mascara, 10, $g15) ^ ((1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1));

        for ($i = 0; $i < 15; $i++) {
            $v = ! $prueba && (($bits >> $i) & 1) === 1;
            if ($i < 6) {
                $this->m[$i][8] = $v;
            } elseif ($i < 8) {
                $this->m[$i + 1][8] = $v;
            } else {
                $this->m[$this->n - 15 + $i][8] = $v;
            }

            if ($i < 8) {
                $this->m[8][$this->n - $i - 1] = $v;
            } elseif ($i < 9) {
                $this->m[8][15 - $i - 1 + 1] = $v;
            } else {
                $this->m[8][15 - $i - 1] = $v;
            }
        }
        $this->m[$this->n - 8][8] = ! $prueba;
    }

    private function infoVersion(bool $prueba): void
    {
        $g18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | 1;
        $bits = self::bch($this->version, 12, $g18);
        for ($i = 0; $i < 18; $i++) {
            $v = ! $prueba && (($bits >> $i) & 1) === 1;
            $this->m[intdiv($i, 3)][$i % 3 + $this->n - 8 - 3] = $v;
            $this->m[$i % 3 + $this->n - 8 - 3][intdiv($i, 3)] = $v;
        }
    }

    private static function enmascarar(int $mascara, int $i, int $j): bool
    {
        return match ($mascara) {
            0 => ($i + $j) % 2 === 0,
            1 => $i % 2 === 0,
            2 => $j % 3 === 0,
            3 => ($i + $j) % 3 === 0,
            4 => (intdiv($i, 2) + intdiv($j, 3)) % 2 === 0,
            5 => ($i * $j) % 2 + ($i * $j) % 3 === 0,
            6 => (($i * $j) % 2 + ($i * $j) % 3) % 2 === 0,
            7 => (($i * $j) % 3 + ($i + $j) % 2) % 2 === 0,
        };
    }

    private function ubicarDatos(array $datos, int $mascara): void
    {
        $inc = -1;
        $fila = $this->n - 1;
        $bit = 7;
        $byte = 0;

        for ($col = $this->n - 1; $col > 0; $col -= 2) {
            if ($col === 6) {
                $col--;
            }
            while (true) {
                for ($c = 0; $c < 2; $c++) {
                    if ($this->m[$fila][$col - $c] === null) {
                        $oscuro = $byte < count($datos) && ((($datos[$byte] ?? 0) >> $bit) & 1) === 1;
                        if (self::enmascarar($mascara, $fila, $col - $c)) {
                            $oscuro = ! $oscuro;
                        }
                        $this->m[$fila][$col - $c] = $oscuro;
                        $bit--;
                        if ($bit === -1) {
                            $byte++;
                            $bit = 7;
                        }
                    }
                }
                $fila += $inc;
                if ($fila < 0 || $this->n <= $fila) {
                    $fila -= $inc;
                    $inc = -$inc;
                    break;
                }
            }
        }
    }

    private function crearDatos(): array
    {
        // Bits: modo Byte (0100), longitud (8 bits hasta la version 9, 16 desde la 10) y datos.
        $bits = [];
        $poner = function (int $valor, int $largo) use (&$bits) {
            for ($i = $largo - 1; $i >= 0; $i--) {
                $bits[] = ($valor >> $i) & 1;
            }
        };
        $poner(4, 4);
        $poner(strlen($this->bytes), $this->version >= 10 ? 16 : 8);
        foreach (str_split($this->bytes) as $ch) {
            $poner(ord($ch), 8);
        }

        $capacidad = $this->datosTotales($this->version) * 8;
        if (count($bits) + 4 <= $capacidad) {
            $poner(0, 4);
        }
        while (count($bits) % 8 !== 0) {
            $bits[] = 0;
        }
        while (count($bits) < $capacidad) {
            $poner(self::PAD0, 8);
            if (count($bits) >= $capacidad) {
                break;
            }
            $poner(self::PAD1, 8);
        }

        $buffer = [];
        foreach (array_chunk($bits, 8) as $octeto) {
            $buffer[] = bindec(implode('', $octeto));
        }

        // Correccion de errores por bloque y entrelazado.
        $bloques = $this->bloques($this->version);
        $dc = [];
        $ec = [];
        $offset = 0;
        foreach ($bloques as $r => $b) {
            $dc[$r] = array_slice($buffer, $offset, $b['datos']);
            $offset += $b['datos'];
            $ec[$r] = self::reedSolomon($dc[$r], $b['total'] - $b['datos']);
        }

        $salida = [];
        $maxDc = max(array_map('count', $dc));
        $maxEc = max(array_map('count', $ec));
        for ($i = 0; $i < $maxDc; $i++) {
            foreach ($dc as $d) {
                if ($i < count($d)) {
                    $salida[] = $d[$i];
                }
            }
        }
        for ($i = 0; $i < $maxEc; $i++) {
            foreach ($ec as $e) {
                if ($i < count($e)) {
                    $salida[] = $e[$i];
                }
            }
        }

        return $salida;
    }

    private static function tablas(): void
    {
        if (self::$exp) {
            return;
        }
        for ($i = 0; $i < 8; $i++) {
            self::$exp[$i] = 1 << $i;
        }
        for ($i = 8; $i < 256; $i++) {
            self::$exp[$i] = self::$exp[$i - 4] ^ self::$exp[$i - 5] ^ self::$exp[$i - 6] ^ self::$exp[$i - 8];
        }
        for ($i = 0; $i < 255; $i++) {
            self::$log[self::$exp[$i]] = $i;
        }
    }

    private static function gexp(int $n): int
    {
        return self::$exp[(($n % 255) + 255) % 255];
    }

    // Bytes de correccion de errores (residuo de dividir los datos por el polinomio generador).
    private static function reedSolomon(array $datos, int $cantidad): array
    {
        self::tablas();
        $gen = [1];
        for ($i = 0; $i < $cantidad; $i++) {
            $nuevo = array_fill(0, count($gen) + 1, 0);
            foreach ($gen as $j => $coef) {
                $nuevo[$j] ^= $coef;
                if ($coef !== 0) {
                    $nuevo[$j + 1] ^= self::gexp(self::$log[$coef] + $i);
                }
            }
            $gen = $nuevo;
        }

        $resto = array_merge($datos, array_fill(0, $cantidad, 0));
        for ($i = 0; $i < count($datos); $i++) {
            $factor = $resto[$i];
            if ($factor === 0) {
                continue;
            }
            foreach ($gen as $j => $coef) {
                if ($coef !== 0) {
                    $resto[$i + $j] ^= self::gexp(self::$log[$coef] + self::$log[$factor]);
                }
            }
        }

        return array_slice($resto, count($datos));
    }

    // Igual que la biblioteca del frontend: se prueba cada mascara y se elige la de menor penalidad.
    private function mejorMascara(): int
    {
        $mejor = 0;
        $minimo = 0;
        for ($i = 0; $i < 8; $i++) {
            $this->construir(true, $i);
            $puntos = $this->penalidad();
            if ($i === 0 || $minimo > $puntos) {
                $minimo = $puntos;
                $mejor = $i;
            }
        }

        return $mejor;
    }

    private function penalidad(): float
    {
        $n = $this->n;
        $m = $this->m;
        $puntos = 0;

        for ($f = 0; $f < $n; $f++) {
            for ($c = 0; $c < $n; $c++) {
                $iguales = 0;
                $oscuro = $m[$f][$c];
                for ($r = -1; $r <= 1; $r++) {
                    if ($f + $r < 0 || $n <= $f + $r) {
                        continue;
                    }
                    for ($k = -1; $k <= 1; $k++) {
                        if ($c + $k < 0 || $n <= $c + $k || ($r === 0 && $k === 0)) {
                            continue;
                        }
                        if ($oscuro === $m[$f + $r][$c + $k]) {
                            $iguales++;
                        }
                    }
                }
                if ($iguales > 5) {
                    $puntos += 3 + $iguales - 5;
                }
            }
        }

        for ($f = 0; $f < $n - 1; $f++) {
            for ($c = 0; $c < $n - 1; $c++) {
                $cuenta = (int) $m[$f][$c] + (int) $m[$f + 1][$c] + (int) $m[$f][$c + 1] + (int) $m[$f + 1][$c + 1];
                if ($cuenta === 0 || $cuenta === 4) {
                    $puntos += 3;
                }
            }
        }

        $patron = [true, false, true, true, true, false, true];
        for ($f = 0; $f < $n; $f++) {
            for ($c = 0; $c < $n - 6; $c++) {
                $ok = true;
                for ($k = 0; $k < 7 && $ok; $k++) {
                    $ok = $m[$f][$c + $k] === $patron[$k];
                }
                if ($ok) {
                    $puntos += 40;
                }
            }
        }
        for ($c = 0; $c < $n; $c++) {
            for ($f = 0; $f < $n - 6; $f++) {
                $ok = true;
                for ($k = 0; $k < 7 && $ok; $k++) {
                    $ok = $m[$f + $k][$c] === $patron[$k];
                }
                if ($ok) {
                    $puntos += 40;
                }
            }
        }

        $oscuros = 0;
        foreach ($m as $fila) {
            foreach ($fila as $v) {
                $oscuros += $v ? 1 : 0;
            }
        }

        return $puntos + abs(100 * $oscuros / $n / $n - 50) / 5 * 10;
    }
}
