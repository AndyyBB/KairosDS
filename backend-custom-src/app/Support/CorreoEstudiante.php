<?php

namespace App\Support;

use App\Mail\EstudianteRegistrado;
use App\Mail\HabilitadoEnExamen;
use App\Models\Estudiante;
use App\Models\Examen;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

// Presentacion final: envio del correo "te registramos en Kairos" (con el QR) a estudiantes.
class CorreoEstudiante
{
    // Envia el correo a un estudiante. Devuelve true si se envio.
    public static function enviar(Estudiante $estudiante, ?Examen $examen = null, ?string $registradoPor = null): bool
    {
        if (blank($estudiante->correo_institucional)) {
            return false;
        }
        try {
            Mail::to($estudiante->correo_institucional)->send(new EstudianteRegistrado($estudiante, $examen, $registradoPor));

            return true;
        } catch (\Throwable $e) {
            Log::warning('No se pudo enviar el correo de registro a '.$estudiante->correo_institucional.': '.$e->getMessage());

            return false;
        }
    }

    // Habilitacion manual ("Habilitar estudiantes"): correo con los datos del examen y su QR.
    // Se envia despues de responder, para que la pantalla no espere al servidor de correo.
    public static function enviarHabilitacionDespues(Estudiante $estudiante, Examen $examen, ?string $habilitadoPor = null): bool
    {
        if (blank($estudiante->correo_institucional)) {
            return false;
        }
        app()->terminating(function () use ($estudiante, $examen, $habilitadoPor) {
            @ignore_user_abort(true);
            try {
                Mail::to($estudiante->correo_institucional)->send(new HabilitadoEnExamen($estudiante, $examen, $habilitadoPor));
            } catch (\Throwable $e) {
                Log::warning('No se pudo enviar el correo de habilitación a '.$estudiante->correo_institucional.': '.$e->getMessage());
            }
        });

        return true;
    }

    // Importacion desde Excel: los correos se envian DESPUES de responder, para que la pantalla
    // no se quede esperando mientras se envian (pueden ser cientos). El resultado queda en el log.
    public static function enviarDespues(array $estudianteIds, ?Examen $examen, ?string $registradoPor): void
    {
        if (! $estudianteIds) {
            return;
        }
        app()->terminating(function () use ($estudianteIds, $examen, $registradoPor) {
            @ignore_user_abort(true);
            @set_time_limit(0);
            $enviados = 0;
            Estudiante::with('carreras', 'carrera')->whereIn('id', $estudianteIds)->orderBy('id')
                ->chunk(50, function ($lote) use (&$enviados, $examen, $registradoPor) {
                    foreach ($lote as $estudiante) {
                        $enviados += self::enviar($estudiante, $examen, $registradoPor) ? 1 : 0;
                    }
                });
            Log::info("Importación: se enviaron {$enviados} de ".count($estudianteIds).' correos de registro a estudiantes.');
        });
    }
}
