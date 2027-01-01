# JAQUE EN PR — Ajedrez Político de Puerto Rico (Full 3D)

Juego web 3D de ajedrez político y sátira caricaturesca de Puerto Rico construido con **Vite + TypeScript**, **Three.js** (`GLTFLoader`, `SkeletonUtils`, `AnimationMixer`), **chess.js** y **GSAP**.

## Equipos y Modelos 3D (96 personajes 100 % Full 3D GLB)

- **PPD — Los Populares (`✨ Full 3D GLB`)** — 16 modelos 3D riggeados en `public/modelos/ppd/*.glb` (*BONO: Voto mixto*)
- **PNP — Los Penepés (`✨ Full 3D GLB`)** — 16 modelos 3D riggeados en `public/modelos/pnp/*.glb` (*BONO: Voto íntegro*)
- **PIP — Los Independentistas (`✨ Full 3D GLB`)** — 16 modelos 3D riggeados en `public/modelos/pip/*.glb` (*BONO: Resistencia*)
- **Revolucionario — Los Revolucionarios (`✨ Full 3D GLB`)** — 16 modelos 3D riggeados en `public/modelos/revolucionario/*.glb` (*BONO: Emboscada*)
- **Gringo — Los Gringos (`✨ Full 3D GLB`)** — 16 modelos 3D riggeados en `public/modelos/gringo/*.glb` (*BONO: Veto PROMESA*)
- **Politólogos — Los Politólogos (`✨ Full 3D GLB`)** — 16 modelos 3D riggeados en `public/modelos/politologos/*.glb` (*BONO: Primicia*)

## Modos de Juego (CPU, 2 Local y 🌐 Online Peer-to-Peer)

- **🤖 Contra CPU:** 3 niveles de dificultad + botón de Deshacer.
- **👥 2 Local:** Dos jugadores en el mismo dispositivo.
- **🌐 Online (`PeerJS` / WebRTC):** Dos jugadores desde lugares distintos sin servidor propio ni cuentas. El anfitrión crea una sala de 5 caracteres (`?sala=XXXXX`), comparte el enlace por WhatsApp o copia el enlace, ambos eligen su equipo y juegan en vivo con sincronización completa de movimientos, coronaciones, habilidades **BONO**, rendición y revancha.

## Presentación en Video de Equipos (`public/videos/*.mp4`)

Antes de iniciar cada partida (o revancha), una pantalla de duelo presenta en video a **Equipo 1** arriba, **«CONTRA»** en el centro y **Equipo 2** abajo (`ppd_intro.mp4`, `pnp_intro.mp4`, `pip_intro.mp4`, `revolucionario_intro.mp4`, `gringo_intro.mp4`, `politologos_intro.mp4`), con opción de silenciar audio o saltar directo al tablero 3D.

## Videos de Jaque Mate: Dama y Torres (`public/videos/jaquemate/*.mp4`)

Cuando la **Dama (Reina)** o una **Torre (`Torre 1` locomotora / `Torre 2` bulldozer)** da el **Jaque Mate**, aparece en el centro de la pantalla el video especial definido en [`JaqueMate/INDICE.md`](./JaqueMate/INDICE.md) (`Dama-<GANADOR>-jaque-a-Rey-<PERDEDOR>.mp4`) o [`JaqueMate/indice_torres_60.md`](./JaqueMate/indice_torres_60.md) (`Torre{1,2}-<GANADOR>-jaque-a-Rey-<PERDEDOR>.mp4`), y al terminar regresa al tablero 3D con todas las piezas ganadoras celebrando (con botón en el periódico final para repetir el video). Al ir agregando los videos restantes en `public/videos/jaquemate/` con ese mismo nombre, el juego los detecta y reproduce automáticamente.

## Animaciones Esqueléticas 3D (`public/modelos/animations.glb`)

Las animaciones de caminata (`Walk`, `HappyWalk`, `StrutWalk`, `SwaggerWalk`), combate (`Punch`, `CrossPunch`, `SurpriseUppercut`, `KneeJabsUppercut`, `PunchElbowCombo`, `RoundhouseKick`, `CapoeiraKick`, `HighKick`, `BackKick`, `FrontKick`, `PowerThrust`), nocaut (`KnockedOut`, `KnockedOut2`, `DeathFromBack`, `Dying`), espera (`Idle`) y mareo en la banca (`BenchDazed`) están horneadas en `public/modelos/animations.glb` y se reproducen sobre los esqueletos 3D de cada pieza.

## Cómo correrlo en local

Requisitos: **Node.js 18+** y **npm**.

```bash
npm install
npm run dev
```

Abre la dirección que muestra Vite en la terminal (por defecto `http://127.0.0.1:5173/`).

Para compilar la versión estática de producción:

```bash
npm run build
npm run preview
```

## Cómo desplegar en Render.com

El repositorio incluye [`render.yaml`](./render.yaml) configurado como sitio estático (**Static Site**), sin servidor ni base de datos:

- **Build Command:** `npm install && npm run build`
- **Publish Directory:** `dist`
