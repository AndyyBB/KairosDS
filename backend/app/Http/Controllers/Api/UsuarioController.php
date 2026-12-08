<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreUsuarioRequest;
use App\Http\Requests\UpdateUsuarioRequest;
use App\Mail\CuentaCreada;
use App\Models\Role;
use App\Models\Usuario;
use App\Support\Contrasena;
use App\Rules\CorreoPermitido;
use App\Support\Historial;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class UsuarioController extends Controller
{
    // Los usuarios eliminados (baja logica, Sprint 4) ya no aparecen.
    // Con ?incluir_eliminados=1 (Lista de usuarios) tambien se devuelven los usuarios
    // eliminados que se conservaron por tener registros: se muestran como "Inactivo".
    // Sin ese parametro (tablas de seleccion de Editar y Eliminar) solo los no eliminados.
    public function index(Request $request)
    {
        return Usuario::with('rol')
            ->when(! $request->boolean('incluir_eliminados'), fn ($q) => $q->whereNull('eliminado_en'))
            ->orderBy('nombre_completo')
            ->get();
    }

    // Catalogo de roles disponibles, usado por el formulario de HU-15.
    public function roles()
    {
        return Role::orderBy('nombre')->get();
    }

    // HU-15: Registro de usuarios
    public function store(StoreUsuarioRequest $request)
    {
        $data = $request->validated();
        // Presentacion final: sin contrasena, el sistema genera una aleatoria y segura.
        $generada = blank($data['password'] ?? null);
        $contrasena = $generada ? Contrasena::aleatoria() : $data['password'];

        $usuario = Usuario::create([
            'nombres' => trim($data['nombres']),
            'apellidos' => trim($data['apellidos']),
            'correo_electronico' => $data['correo_electronico'],
            'contrasena_hash' => Hash::make($contrasena),
            'rol_id' => $data['rol_id'],
        ]);
        $usuario->load('rol');
        // Sprint 4 (observacion 17): el rol queda vigente desde ahora.
        $this->abrirPeriodoRol($usuario, (int) $usuario->rol_id, $request->user()?->id);

        // Sprint 4 (observacion 4) y presentacion final: se envia al usuario un correo con los
        // datos de su cuenta (incluidos el rol y la contrasena). Si el correo no se puede
        // enviar, la cuenta igual queda creada y se informa.
        $correoEnviado = true;
        try {
            Mail::to($usuario->correo_electronico)->send(new CuentaCreada($usuario, $request->user()?->nombre_completo, $contrasena, $generada));
        } catch (\Throwable $e) {
            $correoEnviado = false;
            Log::warning('No se pudo enviar el correo de cuenta creada a '.$usuario->correo_electronico.': '.$e->getMessage());
        }

        return response()->json([
            ...$usuario->toArray(),
            'correo_enviado' => $correoEnviado,
            'contrasena_generada' => $generada,
            // Solo si el correo no se envio, se muestra la contrasena generada para entregarla
            // personalmente (una sola vez, en esta respuesta).
            'contrasena_temporal' => $generada && ! $correoEnviado ? $contrasena : null,
            'message' => $correoEnviado
                ? 'Usuario registrado con éxito. Se envió un correo a '.$usuario->correo_electronico.' con los datos de su cuenta'
                    .($generada ? ' y una contraseña generada automáticamente.' : '.')
                : 'Usuario registrado con éxito, pero no se pudo enviar el correo con los datos de la cuenta. Revisa la configuración de correo del servidor.',
        ], 201);
    }

    public function show(Usuario $usuario)
    {
        return [...$usuario->load('rol')->toArray(), 'historial_roles' => $this->historialRoles($usuario)];
    }

    // HU-32 (Sprint 4, observacion 17): solo se cambian el rol, el estado y la contrasena
    // (ver UpdateUsuarioRequest). El cambio de rol se guarda por periodos (desde / hasta).
    public function update(UpdateUsuarioRequest $request, Usuario $usuario)
    {
        if ($usuario->eliminado_en) {
            return response()->json(['message' => 'El usuario fue eliminado y ya no se puede editar.'], 422);
        }

        $data = $request->validated();
        $yo = $request->user();

        // Presentacion final: la cuenta principal del sistema solo la modifica ella misma, y su
        // rol y estado no se cambian.
        if ($usuario->esPrincipal()) {
            if (! $yo?->esPrincipal()) {
                return response()->json(['message' => 'La cuenta principal del sistema no se puede modificar.'], 403);
            }
            if ((array_key_exists('rol_id', $data) && (int) $data['rol_id'] !== (int) $usuario->rol_id)
                || (array_key_exists('activo', $data) && ! $data['activo'])) {
                return response()->json(['message' => 'No se puede cambiar el rol ni desactivar la cuenta principal del sistema.'], 422);
            }
        }

        $cambiaRol = array_key_exists('rol_id', $data) && (int) $data['rol_id'] !== (int) $usuario->rol_id;

        if ($cambiaRol && $yo?->id === $usuario->id) {
            return $this->errorCampo('rol_id', 'No puedes cambiar tu propio rol.');
        }
        if ($cambiaRol && $usuario->esAdministrador() && $this->adminsActivos() <= 1) {
            return $this->errorCampo('rol_id', 'No se puede quitar el rol de administrador al único administrador activo.');
        }

        // Al desactivar una cuenta se protege la propia cuenta y al ultimo administrador activo.
        if (array_key_exists('activo', $data) && ! $data['activo'] && $usuario->activo) {
            if ($yo?->id === $usuario->id) {
                return $this->errorCampo('activo', 'No puedes desactivar tu propia cuenta.');
            }
            if ($usuario->esAdministrador() && $this->adminsActivos() <= 1) {
                return $this->errorCampo('activo', 'No se puede desactivar al único administrador activo.');
            }
        }

        // Presentacion final: un usuario cuyo correo no tiene un dominio permitido no se puede activar.
        if (array_key_exists('activo', $data) && $data['activo'] && ! $usuario->activo
            && ! CorreoPermitido::permitido((string) $usuario->correo_electronico)) {
            $dominio = substr(strrchr((string) $usuario->correo_electronico, '@') ?: '', 1);

            return $this->errorCampo('activo', "No se puede activar: el dominio @{$dominio} no está en la lista de dominios permitidos.");
        }
        // Un cambio de estado hecho a mano ya no depende del dominio.
        if (array_key_exists('activo', $data) && (bool) $data['activo'] !== (bool) $usuario->activo) {
            $data['inactivo_por_dominio'] = false;
        }

        if (! empty($data['password'])) {
            $data['contrasena_hash'] = Hash::make($data['password']);
        }
        unset($data['password']);

        DB::transaction(function () use ($usuario, $data, $cambiaRol, $yo) {
            if ($cambiaRol) {
                $this->cerrarPeriodoRol($usuario);
                $this->abrirPeriodoRol($usuario, (int) $data['rol_id'], $yo?->id);
            }
            $usuario->update($data);
        });

        // Un usuario desactivado o con otro rol vuelve a iniciar sesion (sus permisos cambiaron).
        if ((array_key_exists('activo', $data) && ! $data['activo']) || $cambiaRol) {
            $usuario->tokens()->delete();
        }

        return [...$usuario->load('rol')->toArray(), 'historial_roles' => $this->historialRoles($usuario)];
    }

    // HU-33 (Sprint 4, observacion 18): la eliminacion es LOGICA. El usuario no se borra de la
    // base de datos: queda marcado como eliminado y NO ACTIVO, ya no puede iniciar sesion ni
    // aparece en el sistema, y se conservan los examenes, habilitaciones, ingresos e
    // incidencias que registro (y su nombre en el historial). No se puede eliminar la propia
    // cuenta ni al ultimo administrador activo.
    // HU-33: si el usuario no tiene ningun registro en el sistema, se borra definitivamente
    // de la base de datos; si tiene registros, la eliminacion es logica (queda como NO ACTIVO
    // y se conserva todo lo que registro).
    public function destroy(Request $request, Usuario $usuario)
    {
        if ($usuario->eliminado_en) {
            return response()->json(['message' => 'El usuario ya fue eliminado.'], 422);
        }
        if ($request->user()?->id === $usuario->id) {
            return response()->json(['message' => 'No puedes eliminar tu propia cuenta.'], 409);
        }
        // Presentacion final: la cuenta principal del sistema no se elimina.
        if ($usuario->esPrincipal()) {
            return response()->json(['message' => 'La cuenta principal del sistema no se puede eliminar.'], 409);
        }
        if ($usuario->esAdministrador() && $usuario->activo && $this->adminsActivos() <= 1) {
            return response()->json(['message' => 'No se puede eliminar al único administrador activo.'], 409);
        }

        $registros = $this->registrosDelUsuario($usuario);

        if (! $registros) {
            DB::transaction(function () use ($usuario) {
                $usuario->tokens()->delete();
                // Su propio historial de roles se borra junto con la cuenta.
                DB::table('usuario_rol_vigencia')->where('usuario_id', $usuario->id)->delete();
                $usuario->deleteQuietly();
                Historial::registrar(
                    'Eliminar',
                    'Usuarios',
                    "Usuario {$usuario->nombre_completo} ({$usuario->correo_electronico}) eliminado definitivamente: no tenía registros en el sistema",
                    $usuario,
                    ['nombre_completo' => $usuario->nombre_completo, 'correo_electronico' => $usuario->correo_electronico],
                    null
                );
            });

            return response()->json(['message' => 'Usuario eliminado con éxito.', 'definitiva' => true]);
        }

        DB::transaction(function () use ($request, $usuario) {
            $this->cerrarPeriodoRol($usuario);
            $usuario->forceFill([
                'activo' => false,
                'eliminado_en' => now(),
                'eliminado_por' => $request->user()?->id,
            ])->saveQuietly();
            $usuario->tokens()->delete();

            // HU-27: queda en el historial como eliminacion.
            Historial::registrar(
                'Eliminar',
                'Usuarios',
                "Usuario {$usuario->nombre_completo} ({$usuario->correo_electronico}) eliminado: queda como NO ACTIVO y se conserva todo lo que registró",
                $usuario,
                ['activo' => true],
                ['activo' => false]
            );
        });

        return response()->json(['message' => 'Usuario eliminado con éxito.', 'definitiva' => false]);
    }

    // HU-33: indica si el usuario se borrara definitivamente (sin registros) o quedara como
    // NO ACTIVO (con registros), para mostrar el aviso correcto antes de eliminar.
    public function eliminable(Usuario $usuario)
    {
        $registros = $this->registrosDelUsuario($usuario);

        return response()->json(['definitiva' => ! $registros, 'registros' => $registros]);
    }

    // Registros del sistema que hizo o que referencian al usuario (cualquier tabla con una
    // llave foranea a usuarios). Su propio historial de roles no cuenta.
    private function registrosDelUsuario(Usuario $usuario): array
    {
        $nombres = [
            'examenes' => ['examen', 'exámenes'],
            'expulsiones' => ['expulsión', 'expulsiones'],
            'habilitaciones' => ['habilitación', 'habilitaciones'],
            'historial_operaciones' => ['operación en el historial', 'operaciones en el historial'],
            'incidencias' => ['incidencia', 'incidencias'],
            'ingresos' => ['ingreso', 'ingresos'],
            'inscripciones_examen' => ['inscripción', 'inscripciones'],
            'intentos_ingreso' => ['intento de ingreso', 'intentos de ingreso'],
            'respaldos' => ['respaldo', 'respaldos'],
            'usuarios' => ['usuario eliminado', 'usuarios eliminados'],
            'rol_permiso_vigencia' => ['cambio de permisos', 'cambios de permisos'],
            'usuario_rol_vigencia' => ['asignación de rol', 'asignaciones de rol'],
        ];
        $fks = DB::select("SELECT c.conrelid::regclass::text AS tabla, a.attname AS columna
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
            WHERE c.contype = 'f' AND c.confrelid = 'usuarios'::regclass");

        $conteo = [];
        foreach ($fks as $fk) {
            $tabla = trim($fk->tabla, '"');
            if ($tabla === 'usuario_rol_vigencia' && $fk->columna === 'usuario_id') {
                continue;
            }
            $n = DB::table($tabla)->where($fk->columna, $usuario->id)
                ->when($tabla === 'usuarios', fn ($q) => $q->where('id', '!=', $usuario->id))
                ->count();
            if ($n) {
                $conteo[$tabla] = ($conteo[$tabla] ?? 0) + $n;
            }
        }

        $lista = [];
        foreach ($conteo as $tabla => $n) {
            [$uno, $varios] = $nombres[$tabla] ?? [$tabla, $tabla];
            $lista[] = $n.' '.($n === 1 ? $uno : $varios);
        }

        return $lista;
    }

    private function adminsActivos(): int
    {
        return Usuario::where('activo', true)
            ->whereNull('eliminado_en')
            ->whereHas('rol', fn ($q) => $q->where('nombre', 'administrador'))
            ->count();
    }

    private function errorCampo(string $campo, string $mensaje)
    {
        return response()->json(['message' => $mensaje, 'errors' => [$campo => [$mensaje]]], 422);
    }

    private function abrirPeriodoRol(Usuario $usuario, int $rolId, ?int $asignadoPor): void
    {
        DB::table('usuario_rol_vigencia')->insert([
            'usuario_id' => $usuario->id,
            'rol_id' => $rolId,
            'vigente_desde' => now('UTC'),
            'asignado_por' => $asignadoPor,
            'created_at' => now('UTC'),
        ]);
    }

    private function cerrarPeriodoRol(Usuario $usuario): void
    {
        DB::table('usuario_rol_vigencia')
            ->where('usuario_id', $usuario->id)
            ->whereNull('vigente_hasta')
            ->update(['vigente_hasta' => now('UTC')]);
    }

    // Periodos del rol del usuario, del mas reciente al mas antiguo (hora de La Paz).
    private function historialRoles(Usuario $usuario): array
    {
        $tz = 'America/La_Paz';

        return DB::table('usuario_rol_vigencia as v')
            ->join('roles as r', 'r.id', '=', 'v.rol_id')
            ->leftJoin('usuarios as a', 'a.id', '=', 'v.asignado_por')
            ->where('v.usuario_id', $usuario->id)
            ->orderByDesc('v.vigente_desde')
            ->orderByDesc('v.id')
            ->get(['v.id', 'r.nombre as rol', 'v.vigente_desde', 'v.vigente_hasta', 'a.nombre_completo as asignado_por'])
            ->map(fn ($v) => [
                'id' => $v->id,
                'rol' => $v->rol,
                'desde' => Carbon::parse($v->vigente_desde, 'UTC')->setTimezone($tz)->format('d/m/Y H:i'),
                'hasta' => $v->vigente_hasta ? Carbon::parse($v->vigente_hasta, 'UTC')->setTimezone($tz)->format('d/m/Y H:i') : null,
                'asignado_por' => $v->asignado_por,
            ])
            ->all();
    }
}
