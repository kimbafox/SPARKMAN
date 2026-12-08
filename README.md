# Sparkman Survival

## Cuentas y billetera

Se necesita Node.js y una base PostgreSQL de OMEGANETICS con sus tablas y migraciones ya aplicadas, incluidas las migraciones 001, 002, 014 y 018 de `backend\squemas de abse de datos`. No ejecutes migraciones sobre una base existente sin comprobar su estado y hacer una copia de seguridad.

Instala las dependencias con `npm install`. Configura `DATABASE_URL`, `SESSION_SECRET` (al menos 32 bytes) y `PUBLIC_ORIGIN` (por ejemplo, `http://localhost:3000`). Configura también `ADMIN_EMAIL` y `ADMIN_EMAILS` con los mismos correos reservados del sitio OMEGANETICS. En producción usa HTTPS, `NODE_ENV=production` y el origen público HTTPS exacto. `PORT` es opcional; por defecto se usa 3000.

Inicia con `npm start` y abre el origen configurado. No abras el HTML directamente: las cuentas requieren el servidor. El registro crea la cuenta, el perfil de recluta y la billetera; el correo se debe verificar desde OMEGANETICS. Las cuentas existentes pueden iniciar sesión con correo y contraseña. El acceso con Google requiere configuración e interfaz adicionales.

**Las monedas mostradas durante la partida son locales y no se depositan en la billetera.** La simulación se ejecuta en el navegador; hace falta trasladarla o verificarla de forma fiable en el servidor antes de habilitar premios en la billetera compartida.
