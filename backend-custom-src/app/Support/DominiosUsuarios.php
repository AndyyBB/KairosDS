<?php

namespace App\Support;

use App\Rules\CorreoPermitido;
use Illuminate\Support\Facades\DB;

// Presentacion final: los usuarios cuyo correo NO tiene un dominio de la lista de dominios
// permitidos quedan INACTIVOS (no pueden iniciar sesion y se cierran sus sesiones abiertas).
// Si despues se vuelve a agregar su dominio, vuelven a quedar activos. Solo se reactivan los
// que se desactivaron por el dominio (columna "inactivo_por_dominio"): un usuario que un
// administrador desactivo a mano sigue inactivo. La cuenta principal del sistema no cambia.
class DominiosUsuarios
{
    // Devuelve ['desactivados' => n, 'activados' => n].
    public static function sincronizar(): array
    {
        CorreoPermitido::olvidar();
        $principal = mb_strtolower((string) config('kairos.admin_principal'));

        $usuarios = DB::table('usuarios')
            ->whereNull('eliminado_en')
            ->whereRaw('lower(correo_electronico) <> ?', [$principal])
            ->get(['id', 'correo_electronico', 'activo', 'inactivo_por_dominio']);

        $desactivar = [];
        $activar = [];
        foreach ($usuarios as $u) {
            $permitido = CorreoPermitido::permitido((string) $u->correo_electronico);
            if (! $permitido && $u->activo) {
                $desactivar[] = $u->id;
            } elseif ($permitido && ! $u->activo && $u->inactivo_por_dominio) {
                $activar[] = $u->id;
            }
        }

        if ($desactivar) {
            DB::table('usuarios')->whereIn('id', $desactivar)->update(['activo' => false, 'inactivo_por_dominio' => true]);
            // Se cierran sus sesiones abiertas.
            DB::table('personal_access_tokens')
                ->where('tokenable_type', \App\Models\Usuario::class)
                ->whereIn('tokenable_id', $desactivar)
                ->delete();
        }
        if ($activar) {
            DB::table('usuarios')->whereIn('id', $activar)->update(['activo' => true, 'inactivo_por_dominio' => false]);
        }

        return ['desactivados' => count($desactivar), 'activados' => count($activar)];
    }
}
