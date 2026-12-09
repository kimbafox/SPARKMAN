# Avenida Global

Juego de mesa web multijugador para 2 a 8 personas, ambientado en sitios históricos latinoamericanos. La moneda interna es OMGACoin (OGC). Incluye un frontend HTML, CSS y JavaScript y un servidor en Node.js sin dependencias externas.

## Iniciar

1. Descomprime el ZIP.
2. Abre una terminal en la carpeta extraída. Necesitas Node.js 18 o posterior.
3. Ejecuta `npm start` y abre `http://localhost:3000`.
4. El anfitrión crea la sala, comparte el código o enlace y espera a los invitados. Cada jugador elige nombre, pieza y un color libre.

Para probar con dos jugadores en la misma computadora, abre una ventana normal y una privada. En la misma red, todos deben usar la dirección IP local de la computadora que ejecuta el servidor, con el puerto 3000. Crea la sala desde esa dirección para que el enlace que copies sea accesible a tus invitados. Para invitar a personas por Internet, despliega el servidor en un alojamiento Node.js con URL pública. El servidor admite la variable de entorno `PORT`.

## Partida

- El anfitrión puede elegir la Ruta histórica de 40 casillas o Patrimonio latinoamericano de 12 casillas. Los grupos de la Ruta histórica recorren pueblos originarios, caminos andinos, ciudades coloniales, rutas marítimas, emancipación, independencias, ciudades republicanas y capitales históricas. Los precios siguen la progresión del juego. Abre una propiedad para ver su país y su reseña. En equipos, cada participante asigna su equipo desde «Editar ficha y equipo».
- Abre las tarjetas del tablero para ver alquileres y precios. En tu turno puedes construir, vender o hipotecar tus propiedades si las reglas y las condiciones del grupo lo permiten.
- Usa «Negociar» para ofrecer efectivo, propiedades y salvoconductos. La otra persona puede aceptar, rechazar o enviar una contraoferta.
- Si te falta dinero para pagar una deuda, vende mejoras, hipoteca, negocia o declara quiebra. Los jugadores que siguen en partida pueden pujar cuando hay una subasta.
- El reloj se aplica en el servidor. Cada jugador empieza con 30 segundos de reserva, hasta un máximo de 60. Cada otro jugador puede regalar un minuto por turno.
- Los datos de juego y los perfiles se conservan en memoria. Reiniciar el servidor los borra. Las salas inactivas vencen después de 12 horas. La amistad y el bloqueo funcionan dentro de cada sala. El navegador puede recuperar su puesto al recargar la misma pestaña.

Ejecuta `npm test` para comprobar la comunicación entre dos clientes y las reglas cubiertas por las pruebas.

## Referencias históricas

- UNESCO, [Tiwanaku](https://whc.unesco.org/en/list/567/), [Qhapaq Ñan](https://whc.unesco.org/en/list/1459/) y [Quebrada de Humahuaca](https://whc.unesco.org/en/list/1116/).
- Instituto Nacional Sanmartiniano, [cronología de las campañas de independencia](https://sanmartiniano.cultura.gob.ar/noticia/cronologia-sanmartiniana/).
