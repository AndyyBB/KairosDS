<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Presentacion final:
// 1. Dominios de correo permitidos para registrar usuarios (antes estaban fijos en el codigo).
//    Solo la cuenta principal los administra desde "Usuarios > Dominios de correo".
// 2. Cuenta principal del sistema (cuenta oficial del equipo, administrador):
//    kairosdigitalsystems1@gmail.com. La contrasena se guarda solo cifrada.
// 3. Nombres de personas ya registrados con la primera letra de cada palabra en mayuscula.
return new class extends Migration
{
    private const DOMINIOS = [
        'gmail.com', 'googlemail.com',
        'outlook.com', 'outlook.es', 'hotmail.com', 'hotmail.es', 'live.com', 'msn.com',
        'yahoo.com', 'yahoo.es', 'ymail.com',
        'icloud.com', 'me.com',
        'proton.me', 'protonmail.com',
        'umss.edu', 'est.umss.edu', 'umss.edu.bo',
    ];

    private const PRINCIPAL = 'kairosdigitalsystems1@gmail.com';

    // Contrasena inicial de la cuenta principal, cifrada (bcrypt). Cambiarla despues de la
    // presentacion desde "Cambiar contrasena".
    private const HASH_PRINCIPAL = '$2y$12$9ulfEDRUNJB34YVtZopCe./Hf8Y5cF6ySPT6ZtDqaDXthGer1YOP.';

    public function up(): void
    {
        if (! Schema::hasTable('dominios_correo')) {
            Schema::create('dominios_correo', function (Blueprint $table) {
                $table->id();
                $table->string('dominio', 100)->unique();
                $table->foreignId('registrado_por')->nullable()->constrained('usuarios')->nullOnDelete();
                $table->timestamp('created_at')->useCurrent();
                $table->timestamp('updated_at')->useCurrent();
            });
        }
        foreach (self::DOMINIOS as $d) {
            DB::table('dominios_correo')->insertOrIgnore(['dominio' => $d]);
        }

        // Cuenta principal (administrador).
        $rolAdmin = DB::table('roles')->where('nombre', 'administrador')->value('id');
        $existente = DB::table('usuarios')->whereRaw('lower(correo_electronico) = ?', [self::PRINCIPAL])->first();
        if ($existente) {
            DB::table('usuarios')->where('id', $existente->id)->update([
                'rol_id' => $rolAdmin,
                'activo' => true,
                'contrasena_hash' => self::HASH_PRINCIPAL,
                'updated_at' => now(),
            ]);
            $id = $existente->id;
        } else {
            $id = DB::table('usuarios')->insertGetId([
                'nombres' => 'Kairos Digital',
                'apellidos' => 'Systems',
                'nombre_completo' => 'Kairos Digital Systems',
                'correo_electronico' => self::PRINCIPAL,
                'contrasena_hash' => self::HASH_PRINCIPAL,
                'rol_id' => $rolAdmin,
                'activo' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        // Periodo de su rol (Sprint 4: roles por periodo).
        if (Schema::hasTable('usuario_rol_vigencia')
            && ! DB::table('usuario_rol_vigencia')->where('usuario_id', $id)->where('rol_id', $rolAdmin)->whereNull('vigente_hasta')->exists()) {
            DB::table('usuario_rol_vigencia')->insert(['usuario_id' => $id, 'rol_id' => $rolAdmin, 'vigente_desde' => now()]);
        }

        // Nombres ya registrados: primera letra de cada nombre y apellido en mayuscula.
        $propio = fn (?string $t) => $t === null ? null
            : mb_convert_case(mb_strtolower(trim(preg_replace('/\s+/u', ' ', $t)), 'UTF-8'), MB_CASE_TITLE, 'UTF-8');
        foreach (['estudiantes', 'usuarios'] as $tabla) {
            DB::table($tabla)->select(['id', 'nombres', 'apellidos', 'nombre_completo'])->orderBy('id')
                ->chunkById(500, function ($filas) use ($tabla, $propio) {
                    foreach ($filas as $f) {
                        $nombres = $propio($f->nombres);
                        $apellidos = $propio($f->apellidos);
                        $completo = ($nombres || $apellidos)
                            ? mb_substr(trim($nombres.' '.$apellidos), 0, 100)
                            : $propio($f->nombre_completo);
                        if ($nombres !== $f->nombres || $apellidos !== $f->apellidos || $completo !== $f->nombre_completo) {
                            DB::table($tabla)->where('id', $f->id)->update([
                                'nombres' => $nombres, 'apellidos' => $apellidos, 'nombre_completo' => $completo,
                            ]);
                        }
                    }
                });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('dominios_correo');
    }
};
