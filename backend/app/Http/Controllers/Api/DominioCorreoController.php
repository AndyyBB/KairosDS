<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DominioCorreo;
use App\Models\Usuario;
use App\Rules\CorreoPermitido;
use App\Support\DominiosUsuarios;
use App\Support\Historial;
use Carbon\Carbon;
use Illuminate\Http\Request;

// Presentacion final: dominios de correo permitidos para registrar usuarios. Cualquier usuario
// que inicio sesion puede consultarlos (se muestran en "Registrar usuario"), pero solo la
// cuenta principal del sistema (config/kairos.php) puede agregarlos o quitarlos.
class DominioCorreoController extends Controller
{
    private const SOLO_PRINCIPAL = 'Solo la cuenta principal del sistema puede modificar los dominios de correo.';

    public function index()
    {
        $enUso = $this->dominiosEnUso();
        $principal = $this->dominioPrincipal();

        return DominioCorreo::with('registradoPor')->orderBy('dominio')->get()->map(fn (DominioCorreo $d) => [
            'id' => $d->id,
            'dominio' => $d->dominio,
            'registrado_por' => $d->registradoPor?->nombre_completo ?? 'Configuración inicial',
            'fecha' => Carbon::parse($d->created_at)->setTimezone('America/La_Paz')->format('d/m/Y'),
            'usuarios' => $enUso[mb_strtolower($d->dominio)] ?? 0,
            // El dominio de la cuenta principal no se puede quitar.
            'principal' => mb_strtolower($d->dominio) === $principal,
        ])->values();
    }

    public function store(Request $request)
    {
        if (! $request->user()?->esPrincipal()) {
            return response()->json(['message' => self::SOLO_PRINCIPAL], 403);
        }
        $request->merge(['dominio' => mb_strtolower(trim(ltrim((string) $request->input('dominio'), '@')))]);
        $data = $request->validate([
            'dominio' => ['bail', 'required', 'string', 'max:100',
                'regex:/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/', 'unique:dominios_correo,dominio'],
        ], [
            'dominio.required' => 'El campo Dominio es obligatorio.',
            'dominio.max' => 'El campo Dominio tiene un límite de 100 caracteres.',
            'dominio.regex' => 'El dominio no es válido. Ejemplo: gmail.com',
            'dominio.unique' => 'Este dominio ya está registrado.',
        ]);

        $dominio = DominioCorreo::create(['dominio' => $data['dominio'], 'registrado_por' => $request->user()->id]);
        // Los usuarios con este dominio que estaban inactivos por el dominio vuelven a quedar activos.
        $n = DominiosUsuarios::sincronizar()['activados'];
        Historial::registrar('Registrar', 'Dominios de correo', "Dominio permitido agregado: {$dominio->dominio}"
            .($n ? " ({$n} usuario(s) con ese dominio volvieron a quedar activos)" : ''), $dominio);

        $mensaje = "Dominio {$dominio->dominio} agregado con éxito.";
        if ($n) {
            $mensaje .= $n === 1 ? ' 1 usuario con ese dominio volvió a quedar activo.' : " {$n} usuarios con ese dominio volvieron a quedar activos.";
        }

        return response()->json(['message' => $mensaje, 'activados' => $n], 201);
    }

    public function destroy(Request $request, DominioCorreo $dominio)
    {
        if (! $request->user()?->esPrincipal()) {
            return response()->json(['message' => self::SOLO_PRINCIPAL], 403);
        }
        if (mb_strtolower($dominio->dominio) === $this->dominioPrincipal()) {
            return response()->json(['message' => "No se puede quitar {$dominio->dominio}: es el dominio de la cuenta principal del sistema."], 422);
        }
        if (DominioCorreo::count() <= 1) {
            return response()->json(['message' => 'Debe quedar al menos un dominio permitido.'], 422);
        }

        $nombre = $dominio->dominio;
        $dominio->delete();
        // Los usuarios con este dominio quedan inactivos (no pueden iniciar sesion).
        $n = DominiosUsuarios::sincronizar()['desactivados'];
        Historial::registrar('Eliminar', 'Dominios de correo', "Dominio permitido quitado: {$nombre}"
            .($n ? " ({$n} usuario(s) con ese dominio quedaron inactivos)" : ''));

        $mensaje = "Dominio {$nombre} quitado con éxito.";
        $mensaje .= match (true) {
            $n === 0 => ' Ningún usuario usaba ese dominio.',
            $n === 1 => ' 1 usuario con ese dominio quedó inactivo.',
            default => " {$n} usuarios con ese dominio quedaron inactivos.",
        };

        return response()->json(['message' => $mensaje, 'desactivados' => $n]);
    }

    // Dominio del correo de la cuenta principal del sistema (por ejemplo gmail.com).
    private function dominioPrincipal(): string
    {
        return mb_strtolower((string) substr(strrchr((string) config('kairos.admin_principal'), '@') ?: '', 1));
    }

    // Cantidad de usuarios registrados con cada dominio.
    private function dominiosEnUso(): array
    {
        return Usuario::query()->whereNull('eliminado_en')->pluck('correo_electronico')
            ->map(fn ($c) => mb_strtolower((string) substr(strrchr((string) $c, '@') ?: '', 1)))
            ->countBy()->all();
    }
}
