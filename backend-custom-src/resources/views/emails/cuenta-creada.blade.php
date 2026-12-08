<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Tu cuenta en Kairos Digital Systems</title>
</head>
<body style="margin:0;padding:24px;background:#f3f8f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #d5ecea;">
    <tr>
      <td style="background:#0f5e5c;color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;">
        <div style="font-size:20px;font-weight:bold;">Kairos Digital Systems</div>
        <div style="font-size:13px;opacity:.85;">Sistema de Control de Ingreso a Exámenes Masivos</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;font-size:15px;line-height:1.5;">
        <p style="margin-top:0;">Hola, {{ $nombre }}:</p>
        <p>Tu cuenta en el Sistema de Control de Ingreso a Exámenes Masivos se creó correctamente. Estos son los datos con los que se registró:</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:14px;width:100%;">
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;width:45%;">Nombres</td><td style="padding:5px 0;font-weight:bold;">{{ $nombres }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Apellidos</td><td style="padding:5px 0;font-weight:bold;">{{ $apellidos }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Correo de acceso</td><td style="padding:5px 0;font-weight:bold;">{{ $correo }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Rol</td><td style="padding:5px 0;font-weight:bold;">{{ $rol }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Estado de la cuenta</td><td style="padding:5px 0;">{{ $estado }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Fecha de creación</td><td style="padding:5px 0;">{{ $fecha }}</td></tr>
          @if ($creadoPor)
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Creada por</td><td style="padding:5px 0;">{{ $creadoPor }}</td></tr>
          @endif
          @if ($contrasena)
          <tr>
            <td style="padding:5px 12px 5px 0;color:#6b7280;">Contraseña{{ $generada ? ' (generada por el sistema)' : '' }}</td>
            <td style="padding:5px 0;"><span style="font-family:Consolas,Menlo,monospace;font-size:16px;font-weight:bold;background:#eef7f6;border:1px solid #cfe6e4;border-radius:6px;padding:3px 8px;letter-spacing:1px;">{{ $contrasena }}</span></td>
          </tr>
          @endif
        </table>
        @if ($contrasena)
        <p style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:10px 12px;font-size:13px;color:#9a3412;">
          Por seguridad, cambia tu contraseña la primera vez que ingreses (opción <strong>"Contraseña"</strong>, abajo del menú) y no compartas este correo con nadie.
        </p>
        @endif
        <p style="text-align:center;margin:24px 0;">
          <a href="{{ $url }}" style="background:#0f5e5c;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:8px;font-weight:bold;display:inline-block;">Ingresar al sistema</a>
        </p>
        <p style="font-size:12px;color:#6b7280;margin-bottom:0;">Si no esperabas este correo, avisa al administrador del sistema.</p>
      </td>
    </tr>
  </table>
</body>
</html>
