# INSTRUCCIONES PARA ANTIGRAVITY — JAQUE EN PR

Nombre del juego decidido por Rafy (2026-12-29): **JAQUE EN PR**.

Documento de construcción del juego. Las secciones marcadas **[RAFY]** son premisas
decididas por el autor y no se cambian. Las marcadas **[SUGERENCIA]** están
pendientes de su aprobación; impleméntalas solo si él las confirma.

## 1. Concepto [RAFY]

**JAQUE EN PR**: juego de ajedrez político de Puerto Rico, **1 contra 1 escogiendo equipo**,
tablero clásico 8×8, reglas normales de ajedrez. Tono de sátira política
caricaturesca, violencia de caricatura (bofetadas, caídas, estrellas girando),
sin sangre ni gore.

## 2. Equipos [RAFY]

Seis equipos seleccionables desde el principio, balanceados por igual
(mismo material, sin ventajas): **PPD, PNP, PIP (independentistas),
REVOLUCIONARIO, GRINGO y Politologos** (comentaristas políticos).
Rosters completos de 16 piezas por equipo (96 piezas) en `tabla_piezas.md`
y `piezas.csv` de esta carpeta.

## 3. Assets [RAFY]

En `Equipos/<EQUIPO>/` están las fotos de referencia (cara y cuerpo) de cada
pieza. En `Equipos/<EQUIPO>/Look/` están, por pieza:

- `*_look.webp` — figura 3D estilizada de frente (pose neutra).
- `*_espalda.webp` — la misma figura de espaldas.

Frente + espalda se suben a Higgsfield para convertir cada pieza en modelo 3D
(GLB). El juego carga los GLB; si un modelo aún no existe, usa la imagen
`*_look.webp` como sprite temporal sobre una base, sin bloquear el desarrollo.
Todas las piezas a la misma escala, sobre una base circular con el color del
equipo [SUGERENCIA: PPD rojo, PNP azul, PIP verde, Revolucionario negro/rojo,
Gringo azul marino, Politologos amarillo/morado de estudio de TV].

## 4. Tablero y cámara [RAFY + SUGERENCIA]

- **[RAFY] Tablero 3D que se puede rotar** libremente (arrastrar para orbitar,
  rueda/pellizco para zoom), con límites para no perderse bajo el tablero.
- [SUGERENCIA] Botones de cámara: vista del jugador, vista cenital y
  auto-rotación suave al cambiar de turno (opcional, se puede apagar).
- [SUGERENCIA] Casillas con coordenadas, resaltado de movimientos legales al
  seleccionar pieza, y último movimiento marcado.
- [SUGERENCIA] Al capturar, la cámara hace un acercamiento breve a la casilla
  del pleito y regresa; se puede saltar la animación con un toque.

## 5. Reglas [RAFY]

- **[RAFY] Las piezas se mueven de acuerdo a las reglas del ajedrez**:
  movimientos, capturas, jaque, jaque mate, tablas, enroque, captura al paso
  y coronación del peón, todo legal. Nada de movimientos inventados.
- [SUGERENCIA] Modos: 2 jugadores en el mismo equipo y contra la computadora
  (niveles fácil/medio/difícil). Reloj opcional.
- **[RAFY] Modo BONO de habilidades (decidido 2026-12-29): el juego arranca
  en ajedrez puro. Antes de la partida se ofrece activar el BONO; si el
  jugador lo activa, la pantalla explica qué significa la habilidad de cada
  equipo. Una habilidad por equipo, un solo uso por partida:**
  - **PPD — Voto mixto:** intercambiar de sitio dos piezas propias que no
    sean el Rey, sin capturar. Cuenta como tu jugada.
  - **PNP — Voto íntegro:** un peón avanza dos casillas aunque ya se haya
    movido, si el camino está libre.
  - **PIP — Resistencia:** un peón tuyo capturado regresa a su casilla
    inicial si está vacía.
  - **Revolucionario — Emboscada:** un peón captura hacia atrás en diagonal,
    una sola vez.
  - **Gringo — Veto federal (PROMESA):** congelar una pieza enemiga por un
    turno; no se puede mover en la próxima jugada rival.
  - **Politologos — Primicia:** ver el mejor movimiento sugerido por la
    computadora una vez, como si lo anunciaran en televisión.

## 6. Animaciones de movimiento [RAFY — aprobadas 2026-12-29]

- Peón: camina dando pasitos con balanceo; al salir dos casillas, trota.
- Caballo: salta en arco sobre las piezas, con relincho corto opcional.
- Alfil: se desliza en diagonal inclinándose como patinando.
- Torre: avanza recta con paso firme, como marchando.
- Dama: se desliza elegante, gira sobre sí misma al llegar.
- Rey: paso lento y pesado, un paso a la vez.
- Enroque: Rey y Torre se cruzan con una reverencia mutua.
- Coronación: el peón salta, cae con confeti y se convierte en la pieza
  escogida (por defecto Dama, con selector).

## 7. Animaciones de captura [RAFY + SUGERENCIA]

**[RAFY] Cuando se da el intercambio de una pieza, se genera una animación
de acuerdo a la pieza que captura.** La pieza capturada desaparece del tablero
y **reaparece golpeada al lado del tablero** (sentada en la banca de
capturados, con estrellitas girando, ojo morado de caricatura, vendaje o
hielo en la cabeza), en orden de captura.

### Peón captura [RAFY]
Se para de frente a la víctima, **le da dos bofetadas y después un uppercut
que la tira de espaldas**; la víctima desaparece y reaparece golpeada al lado
del tablero.

### Dama captura [RAFY]
**Agarra la otra pieza, la sube sobre su cabeza y la tira fuera del tablero**
(la víctima vuela girando y aterriza en la banca de capturados).

### Rey captura [RAFY — aprobada 2026-12-29]
Se acerca con calma, le da un empujón con el pecho / cabezazo de caricatura
y la víctima sale rodando hacia atrás hasta la banca. Si captura a la Dama
enemiga, antes hace una reverencia burlona.

### Torre captura [RAFY — aprobada 2026-12-29]
Corre en línea recta como locomotora y embiste con el hombro; la víctima sale
volando de espaldas con efecto de bolos. Campanazo de boxeo al impacto.

### Alfil captura [RAFY — aprobada 2026-12-29]
Llega patinando en diagonal, da una vuelta completa y barre a la víctima con
una patada giratoria estilo artes marciales de caricatura; la víctima gira
como trompo hasta la banca.

### Caballo captura [RAFY — aprobada 2026-12-29]
Salta en arco y cae justo frente a la víctima, le da una coz / patada hacia
atrás con las dos piernas y la víctima sale disparada por encima del tablero
hasta la banca.

### Detalles [RAFY — aprobados 2026-12-29]
- Sonidos de caricatura: bofetada, uppercut, silbido de caída, campana,
  estrellitas. Botón de silencio.
- La víctima en la banca de vez en cuando se soba la cabeza o suspira.
- Jaque: el Rey amenazado tiembla y mira a los lados; suena una alarma corta.
- Jaque mate: el Rey perdedor se sienta en el suelo, se quita la corona (si
  aplica) y el equipo ganador celebra saltando; confeti y titular estilo
  periódico: «¡JAQUE MATE!».
- Tablas: ambos Reyes se dan la mano de mala gana.

## 8. Interfaz [SUGERENCIA]

- Pantalla inicial: escoger equipo 1 y equipo 2 (tarjetas con Rey y Dama de
  cada equipo), modo de juego y nivel.
- Durante la partida: nombre y foto de la pieza seleccionada, piezas
  capturadas a cada lado, historial de jugadas, botones de deshacer (solo
  contra computadora), rendirse y nueva partida.
- Todo el texto en español de Puerto Rico, tono jocoso pero claro.

## 9. Tecnología [SUGERENCIA]

Web (Three.js) para que corra en navegador de computadora y teléfono;
modelos GLB optimizados (una pieza por archivo, nombre igual al de su imagen
`*_look.webp`). Animaciones por huesos si el modelo viene riggeado; si no,
animación de la pieza completa (salto, giro, caída, escala) — el juego no
debe depender del rig para funcionar.

## 10. Orden de construcción [SUGERENCIA]

1. Tablero 3D rotable + reglas completas con piezas temporales (imágenes).
2. Carga de modelos GLB por equipo.
3. Animaciones de movimiento y captura (peón y Dama primero, son las de Rafy).
4. Banca de capturados golpeados, sonidos, jaque/mate.
5. Modos de juego, interfaz final y pulido.
