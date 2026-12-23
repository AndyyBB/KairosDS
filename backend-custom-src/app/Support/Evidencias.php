<?php

namespace App\Support;

use App\Models\EvidenciaIncidencia;
use App\Models\Incidencia;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

// Observacion de la licenciada: evidencias de las incidencias (fotos o PDF), distintas de la
// descripcion. Llegan en el JSON como "data URL" (base64): asi no dependen del limite de
// subida de archivos del servidor. Las fotos se reducen en el navegador antes de enviarse.
class Evidencias
{
    public const MAXIMO = 3;

    public const BYTES_MAXIMO = 2 * 1024 * 1024; // Las fotos llegan reducidas (unos 150 KB) y los PDF hasta 1 MB.

    public const TIPOS = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'application/pdf' => 'pdf',
    ];

    // Valida y decodifica las evidencias del pedido. Devuelve [['nombre', 'tipo', 'binario']].
    public static function leer(Request $request, int $yaRegistradas = 0): array
    {
        $lista = $request->input('evidencias', []);
        if (! is_array($lista) || ! $lista) {
            return [];
        }
        if (count($lista) + $yaRegistradas > self::MAXIMO) {
            throw ValidationException::withMessages(['evidencias' => 'Puede adjuntar hasta '.self::MAXIMO.' evidencias por incidencia.']);
        }

        $archivos = [];
        foreach (array_values($lista) as $n => $e) {
            $nombre = trim((string) ($e['nombre'] ?? '')) ?: 'evidencia_'.($n + 1);
            $datos = (string) ($e['datos'] ?? '');
            if (str_contains($datos, ',') && str_starts_with($datos, 'data:')) {
                $datos = substr($datos, strpos($datos, ',') + 1);
            }
            $binario = base64_decode($datos, true);
            if ($binario === false || $binario === '') {
                throw ValidationException::withMessages(['evidencias' => "No se pudo leer la evidencia {$nombre}."]);
            }
            if (strlen($binario) > self::BYTES_MAXIMO) {
                throw ValidationException::withMessages(['evidencias' => "La evidencia {$nombre} supera los 2 MB."]);
            }
            $tipo = (new \finfo(FILEINFO_MIME_TYPE))->buffer($binario) ?: '';
            if (! isset(self::TIPOS[$tipo])) {
                throw ValidationException::withMessages(['evidencias' => "La evidencia {$nombre} debe ser una foto (JPG, PNG o WEBP) o un PDF."]);
            }
            $archivos[] = ['nombre' => mb_substr($nombre, 0, 150), 'tipo' => $tipo, 'binario' => $binario];
        }

        return $archivos;
    }

    public static function guardar(Incidencia $incidencia, array $archivos, ?int $usuarioId): void
    {
        foreach ($archivos as $a) {
            EvidenciaIncidencia::create([
                'incidencia_id' => $incidencia->id,
                'nombre' => $a['nombre'],
                'tipo_mime' => $a['tipo'],
                'tamano' => strlen($a['binario']),
                'contenido' => base64_encode($a['binario']),
                'usuario_id' => $usuarioId,
            ]);
        }
    }

    // Lista de evidencias de la incidencia (sin el contenido).
    public static function datos(?Incidencia $incidencia): array
    {
        if (! $incidencia) {
            return [];
        }

        return EvidenciaIncidencia::where('incidencia_id', $incidencia->id)
            ->orderBy('id')
            ->get(['id', 'nombre', 'tipo_mime', 'tamano', 'created_at'])
            ->map(fn ($e) => [
                'id' => $e->id,
                'nombre' => $e->nombre,
                'tipo' => $e->tipo_mime,
                'es_imagen' => str_starts_with($e->tipo_mime, 'image/'),
                'tamano' => $e->tamano >= 1048576 ? round($e->tamano / 1048576, 1).' MB' : max(1, (int) round($e->tamano / 1024)).' KB',
            ])
            ->all();
    }
}
