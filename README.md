# NeuroLotería

Juego de lotería educativo en tiempo real sobre el sistema nervioso central y periférico.

## Ejecutar en tu computadora

Necesitas Node.js instalado. Desde la carpeta del proyecto:

```bash
cd backend
npm install
npm run dev
```

Abre `http://localhost:3000`. El servidor entrega la página y mantiene sincronizados los turnos, las cartas y las marcas de cada sala.

## Jugar desde varios dispositivos

- **Misma red Wi-Fi:** inicia el servidor en una computadora y abre `http://IP-DE-Esa-Computadora:3000` en los otros dispositivos. Permite conexiones entrantes al puerto 3000 en el firewall si hace falta.
- **Desde otras redes:** despliega el repositorio completo en un servicio que ejecute Node.js y acepte conexiones WebSocket. La configuración de Render está en `render.yaml`.
- Una persona crea la sala y comparte el código o el enlace. Las demás ingresan su nombre y código. La persona anfitriona inicia la partida y anuncia las cartas; cada jugador marca su propio tablero.

## Publicar con GitHub y Render

1. Crea un repositorio vacío en GitHub. Desde la carpeta del proyecto, inicializa Git y sube el código:

   ```bash
   git init -b main
   git add .
   git commit -m "Preparar NeuroLotería multijugador"
   git remote add origin https://github.com/USUARIO/REPOSITORIO.git
   git push -u origin main
   ```

2. En Render, crea un **Blueprint** y conecta ese repositorio. Render leerá `render.yaml`, instalará las dependencias del backend y arrancará el servidor.
3. Abre la URL HTTPS que Render asigne. Comparte esa URL y el código de sala con los demás jugadores.

GitHub almacena el código; Render mantiene ejecutándose el servidor Socket.IO. No publiques archivos `.env` ni credenciales. Las salas se guardan en memoria y se pierden si Render reinicia el servicio, así que esta configuración usa una sola instancia del servidor.

## Publicar también con GitHub Pages

GitHub Pages puede publicar los archivos estáticos de `frontend/`, pero no puede ejecutar el servidor Socket.IO. Configura Pages para que publiquen el repositorio completo desde la raíz de `main`.

1. En GitHub abre **Settings → Pages**.
2. En **Build and deployment**, selecciona **Deploy from a branch**.
3. Elige `main` y `/ (root)`.
4. Abre `https://USUARIO.github.io/neuroloteria/`. La página raíz redirige al frontend.

El frontend detecta automáticamente que no está ejecutándose en `localhost` y se conecta a `https://neuroloteria.onrender.com`. El sitio de Pages solo muestra la interfaz; las salas y la sincronización permanecen en Render.
