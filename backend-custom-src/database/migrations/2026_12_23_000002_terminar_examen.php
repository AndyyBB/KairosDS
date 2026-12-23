<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// "Terminar examen" en Control de ingreso: el examen se puede dar por terminado antes de que se
// cumpla su duracion (por ejemplo, cuando todos entregaron). Desde ese momento ya no se registran
// ingresos y los que no entraron quedan como ausentes.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('examenes', function (Blueprint $table) {
            $table->timestamp('terminado_en')->nullable();
            $table->foreignId('terminado_por')->nullable()->constrained('usuarios')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('examenes', function (Blueprint $table) {
            $table->dropConstrainedForeignId('terminado_por');
            $table->dropColumn('terminado_en');
        });
    }
};
