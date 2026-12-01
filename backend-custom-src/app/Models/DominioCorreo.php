<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

// Presentacion final: dominios de correo permitidos para registrar usuarios.
class DominioCorreo extends Model
{
    protected $table = 'dominios_correo';

    protected $fillable = ['dominio', 'registrado_por'];

    public function registradoPor(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'registrado_por');
    }
}
