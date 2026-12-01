<?php

namespace App\Models\Concerns;

use App\Support\Texto;

// Presentacion final: antes de guardar, los campos de texto indicados en
// $camposPrimeraMayuscula quedan con la primera letra en mayuscula.
trait PrimeraMayuscula
{
    protected static function bootPrimeraMayuscula(): void
    {
        static::saving(function ($modelo) {
            foreach ($modelo->camposPrimeraMayuscula ?? [] as $campo) {
                if ($modelo->isDirty($campo) && is_string($modelo->{$campo})) {
                    $modelo->{$campo} = Texto::primeraMayuscula($modelo->{$campo});
                }
            }
        });
    }
}
