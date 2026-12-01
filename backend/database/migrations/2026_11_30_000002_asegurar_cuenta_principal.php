<?php

use App\Support\CuentaPrincipal;
use Illuminate\Database\Migrations\Migration;

// Presentacion final: asegura que la cuenta principal kairosdigitalsystems1@gmail.com exista,
// sea administrador, este activa, sin bloqueo y con la contrasena inicial.
return new class extends Migration
{
    public function up(): void
    {
        CuentaPrincipal::asegurar();
    }

    public function down(): void
    {
        // La cuenta no se elimina.
    }
};
