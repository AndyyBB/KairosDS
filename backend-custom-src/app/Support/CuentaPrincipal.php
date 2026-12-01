<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Presentacion final: cuenta principal del sistema (cuenta oficial del equipo, administrador).
// Se crea (o se repara) con la migracion y con el comando:
//     php artisan kairos:cuenta-principal
// Queda activa, como administrador, sin bloqueo y con la contrasena inicial.
class CuentaPrincipal
{
    // Contrasena inicial, solo cifrada (bcrypt). Cambiarla despues de la presentacion.
    public const HASH_INICIAL = '$2y$12$9ulfEDRUNJB34YVtZopCe./Hf8Y5cF6ySPT6ZtDqaDXthGer1YOP.';

    public static function asegurar(): array
    {
        $correo = mb_strtolower((string) config('kairos.admin_principal'));
        $rolAdmin = DB::table('roles')->where('nombre', 'administrador')->value('id');
        if (! $rolAdmin) {
            throw new \RuntimeException('No existe el rol administrador.');
        }

        $datos = [
            'rol_id' => $rolAdmin,
            'activo' => true,
            'contrasena_hash' => self::HASH_INICIAL,
            'intentos_fallidos' => 0,
            'bloqueado_hasta' => null,
            'updated_at' => now(),
        ];
        if (Schema::hasColumn('usuarios', 'eliminado_en')) {
            $datos['eliminado_en'] = null;
        }

        $existente = DB::table('usuarios')->whereRaw('lower(trim(correo_electronico)) = ?', [$correo])->first();
        if ($existente) {
            DB::table('usuarios')->where('id', $existente->id)->update([...$datos, 'correo_electronico' => $correo]);
            $id = $existente->id;
            $accion = 'actualizada';
        } else {
            $id = DB::table('usuarios')->insertGetId([
                ...$datos,
                'nombres' => 'Kairos Digital',
                'apellidos' => 'Systems',
                'nombre_completo' => 'Kairos Digital Systems',
                'correo_electronico' => $correo,
                'created_at' => now(),
            ]);
            $accion = 'creada';
        }

        if (Schema::hasTable('usuario_rol_vigencia')) {
            DB::table('usuario_rol_vigencia')->where('usuario_id', $id)->whereNull('vigente_hasta')
                ->where('rol_id', '!=', $rolAdmin)->update(['vigente_hasta' => now()]);
            if (! DB::table('usuario_rol_vigencia')->where('usuario_id', $id)->where('rol_id', $rolAdmin)->whereNull('vigente_hasta')->exists()) {
                DB::table('usuario_rol_vigencia')->insert(['usuario_id' => $id, 'rol_id' => $rolAdmin, 'vigente_desde' => now()]);
            }
        }

        return [$id, $correo, $accion];
    }
}
