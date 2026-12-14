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
use Illuminate\Queue\SerializesModels;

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

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Tu registro en Kairos Digital Systems y tu código QR de ingreso');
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
