<?php

namespace App\Mail;

use App\Models\Estudiante;
use App\Models\Examen;
use App\Support\CodigoQR;
use App\Support\Formato;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Mail\Mailables\Headers;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Str;

// Prueba con la licenciada: correo al estudiante cuando se le HABILITA a mano en un examen
// (pantalla "Habilitar estudiantes"). Lleva los datos del examen y su codigo QR (dentro del
// correo y como archivo adjunto). La importacion desde Excel usa EstudianteRegistrado.
class HabilitadoEnExamen extends Mailable
{
    use Queueable, SerializesModels;

    private ?string $qr = null;

    public function __construct(
        public Estudiante $estudiante,
        public Examen $examen,
        public ?string $habilitadoPor = null,
    ) {
    }

    public function qrPng(): string
    {
        return $this->qr ??= CodigoQR::png((string) $this->estudiante->codigo_universitario, 8, 4);
    }

    public function envelope(): Envelope
    {
        $this->examen->loadMissing('materia');
        // En medio de la frase el tipo va en minusculas ("el examen final de ...").
        $tipo = $this->examen->tipo_nombre ? mb_strtolower($this->examen->tipo_nombre) : 'examen';
        $examen = trim($tipo.' de '.($this->examen->materia?->nombre ?? ''));

        return new Envelope(subject: "Kairos: fuiste habilitado para el {$examen} del ".$this->examen->fecha?->format('d/m/Y'));
    }

    // Identificador unico en cada correo: Gmail no agrupa dos correos aunque tengan el mismo asunto.
    public function headers(): Headers
    {
        return new Headers(text: ['X-Entity-Ref-ID' => (string) Str::uuid()]);
    }

    public function content(): Content
    {
        $e = $this->estudiante;
        $this->examen->loadMissing(['materia', 'ambiente', 'ambientes', 'normas' => fn ($q) => $q->whereNull('estudiante_id')]);

        return new Content(
            view: 'emails.habilitado-examen',
            with: [
                'nombre' => $e->nombres ?: $e->apellidos,
                'e' => $e,
                // No se llama "examen": Laravel pasa a la vista las propiedades publicas del correo.
                'datosExamen' => [
                    ...Formato::examen($this->examen),
                    'tipo' => $this->examen->tipo_nombre,
                    'normas' => $this->examen->normas->pluck('descripcion')->filter()->implode("\n"),
                ],
                'qrPng' => $this->qrPng(),
            ],
        );
    }

    public function attachments(): array
    {
        return [
            Attachment::fromData(fn () => $this->qrPng(), 'QR_'.$this->estudiante->codigo_universitario.'.png')
                ->withMime('image/png'),
        ];
    }
}
