<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote')->hourly();

// Presentacion final: crea o repara la cuenta principal del sistema
// (kairosdigitalsystems1@gmail.com, administrador, contrasena inicial).
Artisan::command('kairos:cuenta-principal', function () {
    [$id, $correo, $accion] = \App\Support\CuentaPrincipal::asegurar();
    $this->info("Cuenta principal {$correo} {$accion} (id {$id}). Ya puede iniciar sesión.");
})->purpose('Crea o repara la cuenta principal del sistema');
