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

// Presentacion final: correo al estudiante registrado en Kairos (desde "Registrar estudiante"
// o al importar la lista de un examen desde Excel). Lleva todos sus datos y su codigo QR
// (el mismo que lee el Control de ingreso), dentro del correo y como archivo adjunto. Si se
// registro al importar la lista de un examen, tambien lleva los datos de ese examen.
class EstudianteRegistrado extends Mailable
{
    use Queueable, SerializesModels;

    private ?string $qr = null;

    public function __construct(
        public Estudiante $estudiante,
        public ?Examen $examen = null,
        public ?string $registradoPor = null,
    ) {
    }

    // PNG del QR (contenido = codigo universitario, igual que en la pantalla de estudiantes).
    public function qrPng(): string
    {
        return $this->qr ??= CodigoQR::png((string) $this->estudiante->codigo_universitario, 8, 4);
    }

    // Asunto propio: con examen lleva el examen y la fecha; asi Gmail no junta los correos en
    // una conversacion (y no esconde partes del correo con "...").
    public function envelope(): Envelope
    {
        if (! $this->examen) {
            return new Envelope(subject: 'Kairos: tu registro y tu código QR de ingreso');
        }
        $this->examen->loadMissing('materia');
        $examen = trim(($this->examen->tipo_nombre ? $this->examen->tipo_nombre.' de ' : 'Examen de ').($this->examen->materia?->nombre ?? ''));

        return new Envelope(subject: "Kairos: {$examen} del ".$this->examen->fecha?->format('d/m/Y').', tu código QR de ingreso');
    }

    // Identificador unico en cada correo: Gmail no agrupa dos correos aunque tengan el mismo asunto.
    public function headers(): Headers
    {
        return new Headers(text: ['X-Entity-Ref-ID' => (string) Str::uuid()]);
    }

    public function content(): Content
    {
        $e = $this->estudiante->loadMissing('carreras', 'carrera');
        $carreras = $e->carreras->pluck('nombre')->filter()->values();
        if ($carreras->isEmpty() && $e->carrera) {
            $carreras = collect([$e->carrera->nombre]);
        }

        $examen = null;
        if ($this->examen) {
            $this->examen->loadMissing(['materia', 'normas' => fn ($q) => $q->whereNull('estudiante_id')]);
            $examen = [
                ...Formato::examen($this->examen),
                'tipo' => $this->examen->tipo_nombre,
                'normas' => $this->examen->normas->pluck('descripcion')->filter()->implode("\n"),
            ];
        }

        return new Content(
            view: 'emails.estudiante-registrado',
            with: [
                // Sin nombre (importado solo con el codigo): el saludo va sin nombre.
                'nombre' => $e->nombres ?: $e->apellidos,
                'e' => $e,
                'carreras' => $carreras->implode(', '),
                'fecha' => ($e->created_at ?? now())->timezone('America/La_Paz')->format('d/m/Y H:i'),
                'registradoPor' => $this->registradoPor,
                // Ojo: no se llama "examen" porque Laravel pasa a la vista las propiedades publicas
                // del correo (public $examen, el modelo) y pisaba estos datos ya formateados.
                'datosExamen' => $examen,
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
