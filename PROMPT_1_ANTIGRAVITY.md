# PROMPT 1 PARA ANTIGRAVITY — JAQUE EN PR (pegar tal cual)

---

Construye **JAQUE EN PR**, un juego de ajedrez político de Puerto Rico para la
web. Lee primero `INSTRUCCIONES_ANTIGRAVITY.md` en esta carpeta: ahí están las
premisas del autor marcadas [RAFY], que son intocables. Los rosters de los 6
equipos están en `tabla_piezas.md` y `piezas.csv`.

## Stack (decidido, no lo cambies)

- **Vite + TypeScript**, sitio estático (se despliega en Render.com desde
  GitHub; sin servidor ni base de datos).
- **Three.js** para el tablero 3D rotable (OrbitControls con límites de
  ángulo y zoom).
- **chess.js** para las reglas: movimientos legales, jaque, jaque mate,
  tablas, enroque, captura al paso y coronación. Nada de reglas inventadas.
- **GSAP** para todas las animaciones de piezas y cámara.
- Sin frameworks de UI pesados; HTML/CSS propio, texto en español de Puerto
  Rico.

## Assets

Las piezas son imágenes recortadas con fondo transparente en
`Equipos/<EQUIPO>/Look/Recortes/` (PNG): `*_look.png` es el frente y
`*_espalda.png` la espalda de cada pieza. Equipos: PPD, PNP, PIP,
REVOLUCIONARIO, GRINGO, Politologos. Cópialas a `public/piezas/<equipo>/` en
el repo. Cada pieza se representa en el tablero como un plano vertical
(billboard cilíndrico: siempre mira a la cámara en el eje Y) sobre una base
circular con el color de su equipo; si la cámara pasa al otro lado del
tablero, se muestra la imagen de espalda. Todas a la misma altura según su
rango (Rey y Dama un poco más altos que los peones).

## Alcance de esta primera versión

1. Pantalla inicial: escoger equipo 1 y equipo 2 entre los 6 (tarjetas con
   Rey y Dama), modo 2 jugadores o contra la computadora (nivel fácil con
   jugadas al azar ponderadas por captura; deja la estructura lista para
   niveles mejores), y el interruptor **BONO** apagado por defecto.
2. Tablero 3D 8×8 rotable con coordenadas, resaltado de movimientos legales
   al tocar una pieza, último movimiento marcado.
3. Partida completa y legal con chess.js: turnos, captura, enroque, captura
   al paso, coronación con selector, jaque, jaque mate y tablas.
4. Animaciones de movimiento por pieza según las instrucciones (peón pasitos,
   caballo salta en arco, alfil patina en diagonal, torre marcha, dama gira
   al llegar, rey paso pesado).
5. Animaciones de captura según las instrucciones, sin excepción:
   - **Peón:** se para de frente, dos bofetadas y un uppercut que tira a la
     víctima de espaldas.
   - **Dama:** agarra la pieza, la sube sobre su cabeza y la tira fuera del
     tablero.
   - **Rey:** empujón con el pecho/cabezazo, la víctima sale rodando.
   - **Torre:** embestida de locomotora con el hombro, víctima volando.
   - **Alfil:** patada giratoria, víctima gira como trompo.
   - **Caballo:** salto y coz con las dos piernas, víctima disparada.
   La pieza capturada desaparece del tablero y **reaparece golpeada en la
   banca de capturados al lado del tablero** (estrellitas girando sobre la
   cabeza). Cámara con acercamiento breve al pleito; tocar la pantalla salta
   la animación. Sonidos de caricatura con botón de silencio.
6. Jaque: el Rey amenazado tiembla. Jaque mate: celebración del equipo
   ganador, confeti y titular «¡JAQUE MATE!». Botones de nueva partida,
   rendirse y deshacer (solo contra la computadora).
7. **BONO** (solo si el jugador lo activa antes de la partida; al activarlo,
   una pantalla explica cada habilidad): una habilidad por equipo, un solo
   uso — PPD voto mixto (intercambiar dos piezas propias sin capturar, cuenta
   como jugada), PNP voto íntegro (peón avanza dos casillas aunque ya se
   movió), PIP resistencia (peón capturado regresa a su casilla inicial si
   está vacía), Revolucionario emboscada (peón captura hacia atrás en
   diagonal una vez), Gringo veto PROMESA (congelar una pieza enemiga un
   turno), Politologos primicia (la computadora sugiere la mejor jugada una
   vez). Con el BONO apagado, ajedrez puro.

## Entrega

- Proyecto en la raíz del repo, listo para `npm run build` y despliegue
  estático en Render (incluye `render.yaml` o deja anotado el build command
  `npm run build` y publish directory `dist`).
- README breve con cómo correrlo local y cómo desplegar.
- Verifica que una partida completa se puede jugar sin errores antes de
  entregar, y dime qué quedó fuera de alcance.

---
