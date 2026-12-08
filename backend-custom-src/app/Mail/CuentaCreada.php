<?php

namespace App\Mail;

use App\Models\Usuario;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

// Sprint 4 (observacion 4) y presentacion final: correo que avisa al usuario que se creo su
// cuenta en Kairos, con todos sus datos: nombres, apellidos, correo de acceso, rol, estado,
// fecha de creacion y la contrasena (la que escribio el administrador o una generada por el
// sistema). Se le recomienda cambiarla al ingresar.
class CuentaCreada extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public Usuario $usuario,
        public ?string $creadoPor = null,
        public ?string $contrasena = null,
        public bool $generada = false,
    ) {
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Tu cuenta en Kairos Digital Systems fue creada');
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.cuenta-creada',
            with: [
                'nombre' => $this->usuario->nombres ?: $this->usuario->nombre_completo,
                'nombres' => $this->usuario->nombres,
                'apellidos' => $this->usuario->apellidos,
                'correo' => $this->usuario->correo_electronico,
                'rol' => ucfirst((string) $this->usuario->rol?->nombre),
                'estado' => $this->usuario->activo === false ? 'Inactiva' : 'Activa',
                'fecha' => ($this->usuario->created_at ?? now())->timezone('America/La_Paz')->format('d/m/Y H:i'),
                'creadoPor' => $this->creadoPor,
                'contrasena' => $this->contrasena,
                'generada' => $this->generada,
                'url' => rtrim((string) config('app.frontend_url', env('FRONTEND_URL', 'http://localhost:5173')), '/').'/login',
            ],
        );
    }
}
