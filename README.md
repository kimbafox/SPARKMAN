# Sparkman Survival

## Cuentas y billetera

Se necesita Node.js y una base PostgreSQL de OMEGANETICS con sus tablas y migraciones ya aplicadas, incluidas las migraciones 001, 002, 014 y 018 de `backend\squemas de abse de datos`. No ejecutes migraciones sobre una base existente sin comprobar su estado y hacer una copia de seguridad.

Instala las dependencias con `npm install`. Configura `DATABASE_URL`, `SESSION_SECRET` (al menos 32 bytes) y `PUBLIC_ORIGIN` (por ejemplo, `http://localhost:3000`). Para Google, configura `GOOGLE_CLIENT_ID` con un ID de cliente OAuth de aplicación web y agrega `PUBLIC_ORIGIN` como origen autorizado en Google Cloud. En producción usa HTTPS, `NODE_ENV=production` y el origen público HTTPS exacto, sin barra final. `PORT` es opcional; por defecto se usa 3000.

Inicia con `npm start` y abre el origen configurado. No abras el HTML directamente: las cuentas requieren el servidor. No se crean cuentas desde el juego. Las cuentas existentes pueden iniciar sesión con correo y contraseña o con una cuenta de Google ya vinculada a OMEGANETICS.

Las partidas iniciadas con sesión se simulan también en el servidor. Las recompensas por enemigos se acreditan automáticamente a la billetera y quedan registradas como movimientos; el navegador no determina el importe. La conexión es necesaria durante la partida. Si se interrumpe, vuelve a iniciar sesión y continúa para recuperar el estado guardado. Las partidas de invitado no acreditan monedas.

El usuario de PostgreSQL necesita permiso para crear la tabla `sparkman_games` al iniciar el servidor y leer y actualizar las tablas de cuentas y billeteras. La validación en servidor dificulta modificar premios desde el navegador, pero no garantiza protección contra todos los bots.
