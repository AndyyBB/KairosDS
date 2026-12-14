<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Tu registro en Kairos Digital Systems</title>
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
        <p style="margin-top:0;">Hola{{ $nombre ? ', '.$nombre : '' }}:</p>
        <p>Fuiste registrado correctamente en el Sistema de Control de Ingreso a Exámenes Masivos. Estos son tus datos:</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:14px;width:100%;">
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;width:45%;">Nombres</td><td style="padding:5px 0;font-weight:bold;">{{ $e->nombres ?: '—' }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Apellidos</td><td style="padding:5px 0;font-weight:bold;">{{ $e->apellidos ?: '—' }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Código universitario</td><td style="padding:5px 0;font-weight:bold;">{{ $e->codigo_universitario }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Documento de identidad</td><td style="padding:5px 0;">{{ $e->documento_identidad ?: 'No registrado' }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Correo institucional</td><td style="padding:5px 0;">{{ $e->correo_institucional }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Carrera{{ str_contains($carreras, ',') ? 's' : '' }}</td><td style="padding:5px 0;">{{ $carreras }}</td></tr>
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Fecha de registro</td><td style="padding:5px 0;">{{ $fecha }}</td></tr>
          @if ($registradoPor)
          <tr><td style="padding:5px 12px 5px 0;color:#6b7280;">Registrado por</td><td style="padding:5px 0;">{{ $registradoPor }}</td></tr>
          @endif
        </table>

        <div style="text-align:center;margin:20px 0;padding:16px;border:1px solid #d5ecea;border-radius:12px;background:#f8fcfc;">
          <div style="font-weight:bold;margin-bottom:8px;">Tu código QR de ingreso</div>
          <img src="{{ $message->embedData($qrPng, 'qr.png', 'image/png') }}" width="220" height="220" alt="Código QR {{ $e->codigo_universitario }}" style="display:block;margin:0 auto;">
          <div style="font-size:13px;color:#6b7280;margin-top:8px;">Código {{ $e->codigo_universitario }}. También va adjunto en este correo.</div>
        </div>

        @if ($datosExamen)
        <p style="margin-bottom:6px;font-weight:bold;">Fuiste inscrito y habilitado en este examen:</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:14px;width:100%;background:#f8fcfc;border:1px solid #d5ecea;border-radius:8px;">
          @if ($datosExamen['tipo'])
          <tr><td style="padding:5px 12px;color:#6b7280;width:40%;">Tipo</td><td style="padding:5px 12px;">{{ $datosExamen['tipo'] }}</td></tr>
          @endif
          <tr><td style="padding:5px 12px;color:#6b7280;">Asignatura</td><td style="padding:5px 12px;font-weight:bold;">{{ $datosExamen['asignatura'] }}</td></tr>
          <tr><td style="padding:5px 12px;color:#6b7280;">Fecha y hora</td><td style="padding:5px 12px;">{{ $datosExamen['fecha'] }} a las {{ $datosExamen['hora'] }} ({{ $datosExamen['duracion'] }} min)</td></tr>
          <tr><td style="padding:5px 12px;color:#6b7280;">Ambiente</td><td style="padding:5px 12px;">{{ $datosExamen['ambientes'] }}</td></tr>
          @if ($datosExamen['normas'])
          <tr><td style="padding:5px 12px;color:#6b7280;vertical-align:top;">Normas</td><td style="padding:5px 12px;white-space:pre-line;">{{ $datosExamen['normas'] }}</td></tr>
          @endif
        </table>
        @endif

        <p style="background:#eef7f6;border:1px solid #cfe6e4;border-radius:8px;padding:10px 12px;font-size:13px;">
          El día del examen presenta este código QR (en tu celular o impreso) junto con tu carnet de identidad en el control de ingreso. También pueden verificarte con tu código universitario o tu documento de identidad.
        </p>
        <p style="font-size:12px;color:#6b7280;margin-bottom:0;">Si tus datos no son correctos o no esperabas este correo, comunícate con tu docente o con el administrador del sistema.</p>
      </td>
    </tr>
  </table>
</body>
</html>
