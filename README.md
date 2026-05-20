# Baby Shower de Gabriel

Página web local para separar regalos del Baby Shower de Gabriel.

## Ejecutar

```bash
npm start
```

Luego abre:

```text
http://localhost:3000
```

Las reservas se guardan en `data/reservations.json`. El inventario inicial está en `data/gifts.json`.

## Railway

El servidor usa `process.env.PORT` y escucha en `0.0.0.0`, que es lo que Railway espera para publicar la app.

Para que las reservas sobrevivan redeploys, crea un Volume en Railway y adjúntalo al servicio. La app detecta automáticamente `RAILWAY_VOLUME_MOUNT_PATH` y guarda allí `reservations.json`.

Despliegue recomendado:

```bash
railway login
railway init
railway up
```
