<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Examen extends Model
{
    protected $table = 'examenes';

    // Presentacion final: tipos de examen (codigo => nombre que se muestra).
    // Nombre del rol del personal que hace el control de ingreso en la puerta.
    public const ROL_PERSONAL_CONTROL = 'personal de control de ingreso';

    public const TIPOS = [
        'primer_parcial' => 'Primer parcial',
        'segundo_parcial' => 'Segundo parcial',
        'examen_final' => 'Examen final',
        'segunda_instancia' => 'Segunda instancia',
        'ingreso_primera_opcion' => 'Examen de ingreso - primera opción',
        'ingreso_segunda_opcion' => 'Examen de ingreso - segunda opción',
    ];

    protected $fillable = [
        'materia_id',
        'carrera_id',
        'tipo',
        'ambiente_id',
        'fecha',
        'hora_inicio',
        'duracion_min',
        'estado',
        'creado_por',
        // Ventana de ingreso (Control de ingreso).
        'permitir_tardios',
        'ingreso_cerrado_en',
        'ingreso_cerrado_por',
        // Iniciar examen (Control de ingreso).
        'iniciado_en',
        'iniciado_por',
        // "Terminar examen": hora en que se dio por terminado antes de cumplir su duracion.
        'terminado_en',
        'terminado_por',
    ];

    protected $casts = [
        'fecha' => 'date',
        'permitir_tardios' => 'boolean',
        'ingreso_cerrado_en' => 'datetime',
        'iniciado_en' => 'datetime',
        'terminado_en' => 'datetime',
    ];

    // Se envia siempre junto al examen para que el estado mostrado coincida
    // con la fecha y hora reales (el campo `estado` guardado solo se usa para
    // distinguir los cancelados).
    protected $appends = ['estado_actual', 'tipo_nombre'];

    // programado / en curso / finalizado segun la hora actual (La Paz);
    // cancelado se respeta tal cual.
    protected function estadoActual(): Attribute
    {
        return Attribute::get(function () {
            if ($this->estado === 'cancelado') {
                return 'cancelado';
            }
            if (! $this->fecha || ! $this->hora_inicio) {
                return $this->estado;
            }

            $tz = 'America/La_Paz';
            $inicio = Carbon::parse($this->fecha->format('Y-m-d').' '.substr($this->hora_inicio, 0, 5), $tz);
            // Observacion de la licenciada: el tiempo efectivo corre desde "Iniciar examen".
            $fin = $this->finEfectivo();
            $ahora = Carbon::now($tz);

            if ($ahora->lt($inicio)) {
                return 'programado';
            }

            return $ahora->lt($fin) ? 'en curso' : 'finalizado';
        });
    }

    // Observacion de la licenciada: el tiempo efectivo del examen corre recien desde que se toca
    // "Iniciar examen". Iniciado, termina a la hora de inicio real + duracion; sin iniciar, a la
    // hora programada + duracion.
    // "Terminar examen": si se dio por terminado antes, termina a esa hora.
    public function finEfectivo(): Carbon
    {
        $tz = 'America/La_Paz';
        if ($this->terminado_en) {
            return Carbon::parse($this->terminado_en)->setTimezone($tz);
        }

        return $this->finPorDuracion();
    }

    // Fin por la duracion (sin contar "Terminar examen"): inicio real (o programado) + duracion.
    public function finPorDuracion(): Carbon
    {
        $tz = 'America/La_Paz';
        $inicio = $this->iniciado_en
            ? Carbon::parse($this->iniciado_en)->setTimezone($tz)
            : Carbon::parse($this->fecha->format('Y-m-d').' '.substr((string) $this->hora_inicio, 0, 5), $tz);

        return $inicio->copy()->addMinutes((int) $this->duracion_min);
    }

    // Nombre del tipo de examen ("Segundo parcial"); vacio si el examen no tiene tipo.
    protected function tipoNombre(): Attribute
    {
        return Attribute::get(fn () => self::TIPOS[$this->tipo] ?? null);
    }

    // Presentacion final: docentes o administradores con quienes el creador compartio el examen.
    public function responsables(): BelongsToMany
    {
        return $this->belongsToMany(Usuario::class, 'examen_responsable', 'examen_id', 'usuario_id')
            ->orderBy('usuarios.nombre_completo');
    }

    // Puede editar el examen, inscribir, desinscribir, habilitar, deshabilitar e importar la
    // lista: el creador, los usuarios con quienes se compartio y cualquier administrador.
    public function puedeGestionar(?Usuario $usuario): bool
    {
        if (! $usuario) {
            return false;
        }
        if ($usuario->esAdministrador() || (int) $this->creado_por === (int) $usuario->id) {
            return true;
        }

        // En la lista de examenes la relacion ya viene cargada: se evita una consulta por examen.
        return $this->relationLoaded('responsables')
            ? $this->responsables->contains('id', $usuario->id)
            : $this->responsables()->where('usuarios.id', $usuario->id)->exists();
    }

    // Presentacion final: personal de control de ingreso asignado al examen.
    public function personalControl(): BelongsToMany
    {
        return $this->belongsToMany(Usuario::class, 'examen_personal_control', 'examen_id', 'usuario_id')
            ->orderBy('usuarios.nombre_completo');
    }

    // Control de ingreso, incidencias y consultas del examen: el administrador, el personal de
    // control asignado y quienes gestionan el examen (creador y docentes con quienes se compartio).
    // Un examen sin personal asignado no lo controla ningun personal de control.
    public function puedeControlar(?Usuario $usuario): bool
    {
        if (! $usuario) {
            return false;
        }
        if ($this->puedeGestionar($usuario)) {
            return true;
        }

        return $this->relationLoaded('personalControl')
            ? $this->personalControl->contains('id', $usuario->id)
            : $this->personalControl()->where('usuarios.id', $usuario->id)->exists();
    }

    // Filtro de los examenes que el usuario puede controlar (ver puedeControlar).
    public function scopeControlablesPor($query, ?Usuario $usuario)
    {
        if (! $usuario) {
            return $query->whereRaw('1 = 0');
        }
        if ($usuario->esAdministrador()) {
            return $query;
        }

        return $query->where(function ($q) use ($usuario) {
            $q->where('creado_por', $usuario->id)
                ->orWhereHas('responsables', fn ($r) => $r->where('usuarios.id', $usuario->id))
                ->orWhereHas('personalControl', fn ($r) => $r->where('usuarios.id', $usuario->id));
        });
    }

    // Eliminar el examen: solo el creador o un administrador (no los usuarios con quienes se compartio).
    public function puedeEliminar(?Usuario $usuario): bool
    {
        return $usuario && ($usuario->esAdministrador() || (int) $this->creado_por === (int) $usuario->id);
    }

    // Filtro de los examenes que el usuario puede gestionar ("editar") o eliminar ("eliminar").
    public function scopeGestionablesPor($query, ?Usuario $usuario, string $accion = 'editar')
    {
        if (! $usuario) {
            return $query->whereRaw('1 = 0');
        }
        if ($usuario->esAdministrador()) {
            return $query;
        }

        return $query->where(function ($q) use ($usuario, $accion) {
            $q->where('creado_por', $usuario->id);
            if ($accion !== 'eliminar') {
                $q->orWhereHas('responsables', fn ($r) => $r->where('usuarios.id', $usuario->id));
            }
        });
    }

    public function materia(): BelongsTo
    {
        return $this->belongsTo(Materia::class, 'materia_id');
    }

    // Usuario que cerro a mano el ingreso al examen ("cerrar la puerta").
    public function cerradoPor(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'ingreso_cerrado_por');
    }

    // Quien toco "Iniciar examen" en Control de ingreso.
    public function iniciadoPor(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'iniciado_por');
    }

    // Quien toco "Terminar examen".
    public function terminadoPor(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'terminado_por');
    }

    // Carrera principal del examen (la primera elegida).
    public function carrera(): BelongsTo
    {
        return $this->belongsTo(Carrera::class, 'carrera_id');
    }

    // Carreras para las que se programo el examen (todas llevan la misma materia).
    public function carreras(): \Illuminate\Database\Eloquent\Relations\BelongsToMany
    {
        return $this->belongsToMany(Carrera::class, 'examen_carrera', 'examen_id', 'carrera_id')->withTimestamps();
    }

    public function ambiente(): BelongsTo
    {
        return $this->belongsTo(Ambiente::class, 'ambiente_id');
    }

    // HU-02: todos los ambientes donde se toma el examen.
    public function ambientes(): BelongsToMany
    {
        return $this->belongsToMany(Ambiente::class, 'examen_ambiente', 'examen_id', 'ambiente_id')
            ->orderBy('ambientes.nombre');
    }

    public function creador(): BelongsTo
    {
        return $this->belongsTo(Usuario::class, 'creado_por');
    }

    public function normas(): HasMany
    {
        return $this->hasMany(NormaExamen::class, 'examen_id');
    }

    public function inscripciones(): HasMany
    {
        return $this->hasMany(InscripcionExamen::class, 'examen_id');
    }

    public function habilitaciones(): HasMany
    {
        return $this->hasMany(Habilitacion::class, 'examen_id');
    }

    public function intentosIngreso(): HasMany
    {
        return $this->hasMany(IntentoIngreso::class, 'examen_id');
    }

    public function incidencias(): HasMany
    {
        return $this->hasMany(Incidencia::class, 'examen_id');
    }
}
