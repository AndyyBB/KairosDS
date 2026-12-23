<?php

use App\Http\Controllers\Api\ConsultaController;
use App\Http\Controllers\Api\HistorialController;
use App\Http\Controllers\Api\IncidenciaController;
use App\Http\Controllers\Api\ReporteController;
use App\Http\Controllers\Api\RespaldoController;
use App\Http\Controllers\Api\AmbienteController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CarreraController;
use App\Http\Controllers\Api\ControlIngresoController;
use App\Http\Controllers\Api\CuentaController;
use App\Http\Controllers\Api\DominioCorreoController;
use App\Http\Controllers\Api\EstudianteController;
use App\Http\Controllers\Api\ExamenController;
use App\Http\Controllers\Api\HabilitacionController;
use App\Http\Controllers\Api\InscripcionController;
use App\Http\Controllers\Api\ImportacionController;
use App\Http\Controllers\Api\MateriaController;
use App\Http\Controllers\Api\MotivoInhabilitacionController;
use App\Http\Controllers\Api\PermisoController;
use App\Http\Controllers\Api\RecuperacionController;
use App\Http\Controllers\Api\UsuarioController;
use Illuminate\Support\Facades\Route;

// HU-16: Autenticacion de usuarios
Route::post('/login', [AuthController::class, 'login']);

// HU-39: recuperacion de contraseña por correo (sin iniciar sesion).
Route::post('/recuperar-contrasena', [RecuperacionController::class, 'solicitar']);

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    // HU-38: cada usuario cambia su propia contrasena.
    Route::post('/cuenta/contrasena', [CuentaController::class, 'cambiarContrasena']);

    Route::apiResource('carreras', CarreraController::class);
    Route::apiResource('materias', MateriaController::class);

    // HU-17: cada accion de un modulo exige el permiso "<modulo>.<accion>" del rol
    // (ver = listar/consultar, registrar = crear, editar = modificar, eliminar = borrar/cancelar).
    // $verTambien: otros permisos que tambien pueden consultar la lista (por ejemplo, quien
    // programa un examen necesita ver los ambientes para elegir el aula).
    $recurso = function (string $uri, string $controller, string $modulo, string $parametro, string $verTambien = '') {
        Route::get($uri, [$controller, 'index'])->middleware("permiso:$modulo.ver".($verTambien ? ",$verTambien" : ''));
        Route::post($uri, [$controller, 'store'])->middleware("permiso:$modulo.registrar");
        Route::get("$uri/{{$parametro}}", [$controller, 'show'])->middleware("permiso:$modulo.ver");
        Route::match(['put', 'patch'], "$uri/{{$parametro}}", [$controller, 'update'])->middleware("permiso:$modulo.editar");
        Route::delete("$uri/{{$parametro}}", [$controller, 'destroy'])->middleware("permiso:$modulo.eliminar");
    };

    // HU-01, HU-06, HU-07
    Route::get('/estudiantes-anios', [EstudianteController::class, 'anios'])->middleware('permiso:estudiantes.ver');
    $recurso('estudiantes', EstudianteController::class, 'estudiantes', 'estudiante');

    // HU-03, HU-30, HU-31
    Route::get('/ambientes/{ambiente}/eliminable', [AmbienteController::class, 'eliminable'])->middleware('permiso:ambientes.eliminar');
    // Presentacion final: el docente (que no administra ambientes) tambien necesita la lista de
    // ambientes para elegir el aula al programar o editar su examen.
    $recurso('ambientes', AmbienteController::class, 'ambientes', 'ambiente', 'examenes.registrar,examenes.editar');

    // HU-02, HU-08, HU-09
    // Sprint 4: aviso de examen duplicado en "Programar examen" (antes de guardar).
    Route::get('/examenes-duplicado', [ExamenController::class, 'duplicado'])->middleware('permiso:examenes.registrar');
    // Sprint 4: indica si el examen se puede eliminar (sin inscritos, ingresos ni incidencias).
    // Presentacion final: docentes y administradores con quienes se puede compartir un examen.
    Route::get('/examenes-responsables', [ExamenController::class, 'responsablesDisponibles'])->middleware('permiso:examenes.registrar,examenes.editar');
    Route::get('/examenes/{examen}/eliminable', [ExamenController::class, 'eliminable'])->middleware('permiso:examenes.eliminar');
    $recurso('examenes', ExamenController::class, 'examenes', 'examen');

    // HU-04, HU-05
    Route::get('/examenes/{examen}/inscritos', [HabilitacionController::class, 'inscritos'])->middleware('permiso:habilitaciones.ver');
    Route::get('/examenes/{examen}/habilitaciones', [HabilitacionController::class, 'index'])->middleware('permiso:habilitaciones.ver');
    Route::post('/examenes/{examen}/habilitaciones', [HabilitacionController::class, 'store'])->middleware('permiso:habilitaciones.registrar,habilitaciones.editar');
    Route::get('/examenes/{examen}/habilitaciones/{estudianteId}', [HabilitacionController::class, 'show'])->middleware('permiso:habilitaciones.ver');

    // Inscripcion de estudiantes en la materia del examen (requisito previo de HU-04).
    Route::get('/examenes/{examen}/inscripciones', [InscripcionController::class, 'index'])->middleware('permiso:habilitaciones.ver');
    Route::post('/examenes/{examen}/inscripciones', [InscripcionController::class, 'store'])->middleware('permiso:habilitaciones.registrar');
    Route::delete('/examenes/{examen}/inscripciones/{estudiante}', [InscripcionController::class, 'destroy'])->middleware('permiso:habilitaciones.editar');
    // Sprint 4: pantalla "Desinscribir estudiantes" (varios estudiantes a la vez).
    Route::post('/examenes/{examen}/inscripciones/quitar', [InscripcionController::class, 'quitar'])->middleware('permiso:habilitaciones.editar');

    // Presentacion final: importar la lista de estudiantes de un examen desde Excel (reemplaza a
    // la invitacion por correo de HU-41). Solo Administrador y Docente.
    Route::middleware('rol:administrador,docente')->group(function () {
        Route::get('/importacion/plantilla', [ImportacionController::class, 'plantilla']);
        Route::post('/examenes/{examen}/importar-estudiantes', [ImportacionController::class, 'importar']);
    });

    Route::get('/motivos-inhabilitacion', [MotivoInhabilitacionController::class, 'index'])->middleware('permiso:habilitaciones.ver');
    Route::post('/motivos-inhabilitacion', [MotivoInhabilitacionController::class, 'store'])->middleware('permiso:habilitaciones.registrar');

    // HU-10, HU-11, HU-12, HU-13, HU-26: Control de ingreso
    Route::prefix('control-ingreso')->group(function () {
        Route::get('/examenes', [ControlIngresoController::class, 'examenes'])->middleware('permiso:control_ingreso.ver');
        Route::get('/examenes/{examen}/ingresos', [ControlIngresoController::class, 'ingresos'])->middleware('permiso:control_ingreso.ver');
        Route::get('/examenes/{examen}/intentos', [ControlIngresoController::class, 'intentos'])->middleware('permiso:control_ingreso.ver');
        // Sprint 4 (observacion 9): central de riesgos del examen e incidencia de un intento.
        Route::get('/examenes/{examen}/riesgos', [ControlIngresoController::class, 'riesgos'])->middleware('permiso:control_ingreso.ver');
        Route::post('/riesgos/{intento}/incidencia', [ControlIngresoController::class, 'registrarIncidenciaRiesgo'])->middleware('permiso:control_ingreso.registrar');
        Route::post('/verificar', [ControlIngresoController::class, 'verificar'])->middleware('permiso:control_ingreso.registrar');
        Route::post('/ingresos', [ControlIngresoController::class, 'registrarIngreso'])->middleware('permiso:control_ingreso.registrar');
        // Ventana de ingreso: cerrar / reabrir el ingreso, llegadas tarde y habilitados que faltan.
        Route::post('/examenes/{examen}/cerrar-ingreso', [ControlIngresoController::class, 'cerrarIngreso'])->middleware('permiso:control_ingreso.registrar');
        Route::post('/examenes/{examen}/reabrir-ingreso', [ControlIngresoController::class, 'reabrirIngreso'])->middleware('permiso:control_ingreso.registrar');
        Route::patch('/examenes/{examen}/tardios', [ControlIngresoController::class, 'tardios'])->middleware('permiso:control_ingreso.registrar');
        Route::post('/examenes/{examen}/iniciar', [ControlIngresoController::class, 'iniciarExamen'])->middleware('permiso:control_ingreso.registrar');
        Route::post('/examenes/{examen}/deshacer-inicio', [ControlIngresoController::class, 'deshacerInicio'])->middleware('permiso:control_ingreso.registrar');
        // "Terminar examen" y "Se termino por error".
        Route::post('/examenes/{examen}/terminar', [ControlIngresoController::class, 'terminarExamen'])->middleware('permiso:control_ingreso.registrar');
        Route::post('/examenes/{examen}/reanudar', [ControlIngresoController::class, 'reanudarExamen'])->middleware('permiso:control_ingreso.registrar');
        Route::get('/examenes/{examen}/buscar-estudiante', [ControlIngresoController::class, 'buscarPorNombre'])->middleware('permiso:control_ingreso.registrar');
        Route::get('/examenes/{examen}/faltantes', [ControlIngresoController::class, 'faltantes'])->middleware('permiso:control_ingreso.ver');

        // Ambientes (ambiente de destino en "Registrar situación excepcional").
        Route::get('/ambientes', [ControlIngresoController::class, 'ambientes'])->middleware('permiso:control_ingreso.ver');

        // Sprint 4 (observaciones 19 y 20): los ingresos registrados no se modifican ni se eliminan.
        Route::match(['put', 'patch', 'delete'], '/ingresos/{ingreso}', [ControlIngresoController::class, 'ingresoInmutable']);

        // HU-26 (9): los intentos registrados no se pueden modificar ni eliminar.
        Route::match(['put', 'patch', 'delete'], '/intentos/{intento}', [ControlIngresoController::class, 'intentoInmutable']);
    });

    // HU-15: catalogo de roles (formulario de usuarios y pantalla de permisos)
    Route::get('/roles', [PermisoController::class, 'roles']);

    // HU-17: Roles y permisos (solo el administrador)
    Route::middleware('rol:administrador')->group(function () {
        Route::get('/roles/{rol}/permisos', [PermisoController::class, 'show']);
        Route::put('/roles/{rol}/permisos', [PermisoController::class, 'update']);
        // HU-36: historial de permisos del rol por periodos de vigencia.
        Route::get('/roles/{rol}/permisos/historial', [PermisoController::class, 'historial']);
        // HU-28: respaldo de registros.
        Route::post('/respaldos', [RespaldoController::class, 'generar']);
        // Presentacion final: "Registros pasados" (respaldos generados antes, para descargarlos).
        Route::get('/respaldos', [RespaldoController::class, 'index']);
        Route::get('/respaldos/{respaldo}/descargar', [RespaldoController::class, 'descargar']);
    });

    // Presentacion final: dominios de correo permitidos. Se consultan con cualquier sesion;
    // solo la cuenta principal del sistema los agrega o quita (lo controla el controlador).
    Route::get('/dominios-correo', [DominioCorreoController::class, 'index']);
    Route::post('/dominios-correo', [DominioCorreoController::class, 'store']);
    Route::delete('/dominios-correo/{dominio}', [DominioCorreoController::class, 'destroy']);

    // HU-15
    $recurso('usuarios', UsuarioController::class, 'usuarios', 'usuario');
    // HU-33: aviso de eliminacion definitiva (sin registros) o logica (con registros).
    Route::get('/usuarios/{usuario}/eliminable', [UsuarioController::class, 'eliminable'])->middleware('permiso:usuarios.eliminar');

    // ---------------- Sprint 3 ----------------
    // HU-05 y HU-18: Consultas.
    Route::get('/consultas/examenes', [ConsultaController::class, 'examenes']);
    Route::post('/consultas/motivo', [ConsultaController::class, 'motivo'])->middleware('permiso:control_ingreso.ver');
    // HU-18: Administrador, Docente o roles con permiso sobre Control de ingreso (se valida en el controlador).
    Route::get('/consultas/examenes/{examen}/ingresados', [ConsultaController::class, 'ingresados']);

    // HU-24 y HU-25: Incidencias (permiso "Registrar" de Control de ingreso).
    Route::middleware('permiso:control_ingreso.registrar')->prefix('incidencias')->group(function () {
        Route::post('/expulsiones/buscar', [IncidenciaController::class, 'buscarParaExpulsion']);
        Route::post('/expulsiones', [IncidenciaController::class, 'registrarExpulsion']);
        Route::get('/tipos', [IncidenciaController::class, 'tipos']);
        Route::post('/estudiante', [IncidenciaController::class, 'buscarEstudiante']);
        Route::post('/situaciones', [IncidenciaController::class, 'registrarSituacion']);
        // Observacion de la licenciada: evidencias (fotos o PDF) de las incidencias.
        Route::post('/{incidencia}/evidencias', [IncidenciaController::class, 'agregarEvidencias'])->whereNumber('incidencia');
    });
    Route::get('/incidencias/evidencias/{evidencia}', [IncidenciaController::class, 'verEvidencia'])->middleware('permiso:control_ingreso.ver');

    // Observacion de la licenciada: monitoreo del examen en curso (reporte en vivo de los examenes
    // de hoy, sin volver a elegirlo desde Examenes). Quien controla el examen.
    Route::middleware('permiso:control_ingreso.ver')->prefix('monitoreo')->group(function () {
        Route::get('/examenes', [ReporteController::class, 'monitoreoExamenes']);
        Route::get('/examenes/{examen}', [ReporteController::class, 'monitoreo']);
    });

    // HU-19, HU-20, HU-21 y HU-22: Reportes (roles Administrador y Docente).
    Route::middleware('rol:administrador,docente')->prefix('reportes')->group(function () {
        Route::get('/examenes', [ReporteController::class, 'examenes']);
        Route::get('/asistencia/{examen}', [ReporteController::class, 'asistencia']);
        Route::get('/ausentismo/{examen}', [ReporteController::class, 'ausentismo']);
        // Reporte de examen (resumen, asistentes, ausentes y central de riesgos).
        Route::get('/examen/{examen}', [ReporteController::class, 'examenCompleto']);
        Route::get('/intentos', [ReporteController::class, 'intentos']);
        Route::get('/registrados', [ReporteController::class, 'registrados']);
    });

    // HU-27: Historial de operaciones (solo el administrador; solo consulta).
    Route::middleware('rol:administrador')->group(function () {
        Route::get('/historial', [HistorialController::class, 'index']);
        Route::get('/historial/filtros', [HistorialController::class, 'filtros']);
    });
});
