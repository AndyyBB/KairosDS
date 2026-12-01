<?php

use App\Support\DominiosUsuarios;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Presentacion final: los usuarios cuyo correo no tiene un dominio de la lista de dominios
// permitidos quedan inactivos (y vuelven a quedar activos si se agrega su dominio).
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('usuarios', 'inactivo_por_dominio')) {
            Schema::table('usuarios', function (Blueprint $table) {
                $table->boolean('inactivo_por_dominio')->default(false);
            });
        }

        DominiosUsuarios::sincronizar();
    }

    public function down(): void
    {
        Schema::table('usuarios', function (Blueprint $table) {
            $table->dropColumn('inactivo_por_dominio');
        });
    }
};
