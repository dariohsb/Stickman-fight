# Huesos Rotos

Juego de pelea 1 contra 1 de stickmen con armas cuerpo a cuerpo, en un solo archivo HTML (canvas + Web Audio, sin dependencias). Abre `index.html` en el navegador.

- **Armas:** espada, katana, hacha, martillo, bate con clavos y lanza.
- **Huesos rotos:** los golpes fuertes rompen el hueso que tocan, con crujido, cámara lenta y rayos X. El miembro queda doblado y cambia cómo pelea el luchador.
- **Sangre (Normal / Extrema):** chorros que laten, heridas en el cuerpo, niebla de sangre, salpicaduras en pantalla, charcos y amputaciones o decapitaciones en el K.O. con armas de filo.
- **Arenas:** Luna, Ocaso y Tormenta (lluvia, rayos y suelo mojado con reflejos).
- **Modos:** contra la CPU (3 dificultades) o 2 jugadores en el mismo teclado. Al mejor de 3 rondas, con 140 de vida por luchador.
- **Móvil:** cruceta deslizable, botones grandes (Ligero, Fuerte, Dash, Furia), vibración en los impactos, pantalla completa y modo vertical con los controles bajo la arena.

## Movimientos

| Movimiento | Jugador 1 | Jugador 2 | Efecto |
|---|---|---|---|
| Combo | F F F | K K K | 3 golpes; el tercero puede romper huesos |
| Golpe fuerte | Mantén G | Mantén L | Cuanto más cargas, más rompe |
| Barrido bajo | S + G | ↓ + L | A las piernas; no se bloquea |
| Patada baja | S + F | ↓ + K | Zancadilla; no se bloquea |
| Dash | A A · D D | ← ← · → → | Hacia atrás esquiva golpes |
| Embestida | F o G durante el dash | K o L durante el dash | Estocada a toda velocidad |
| Ataque aéreo | F en el aire | K en el aire | |
| Caída en picado | G en el aire | L en el aire | Onda expansiva al caer |
| Parada | S justo antes del golpe | ↓ justo antes | Desvía y aturde al rival |
| Furia | H | J | Con la barra llena: embestida que, si conecta, lanza el remate cinematográfico de tu arma (ver abajo). Se puede bloquear, parar o esquivar, y si falla quedas vendido |

## Cada arma pelea a su manera

Cada arma tiene sus propias animaciones de ataque (la katana encadena un desenvaine, un tajo descendente y un corte ascendente; el hacha y el martillo rematan con golpes verticales que se hunden en el suelo; la espada y la lanza cierran el combo con una estocada) y un rasgo propio:

| Arma | Rasgo |
|---|---|
| Espada | El tercer golpe es una estocada que atraviesa; bloquea con más aplomo (menos daño y retroceso) |
| Katana | Ventana de parada más amplia |
| Hacha | Los golpes fuertes dejan al rival sangrando unos segundos |
| Martillo | Cargado al máximo hace temblar el suelo aunque falle |
| Bate con clavos | Los golpes fuertes lanzan mucho más lejos |
| Lanza | Estocada final de largo alcance y golpes ligeros que alejan al rival |

Animación: los golpes siguen su trayectoria tras impactar y rebotan si los bloquean. El rival reacciona según dónde le das (cabeza hacia atrás, se dobla por el torso, se le dobla la rodilla), flota agitado si sale despedido y se levanta apoyando la rodilla. Además, se flexiona al aterrizar, deja estelas de color según el arma y cada impacto lanza una estrella de choque que empuja y acerca la cámara.

## Furia: un remate por arma

| Arma | Furia | Secuencia |
|---|---|---|
| Espada | Estocada infernal | Le atraviesa el pecho, retuerce la hoja, la arranca, le parte la mandíbula y remata |
| Katana | Mil cortes | Cuatro tajos teletransportándose alrededor del rival; al envainar, todos los cortes estallan a la vez |
| Hacha | Leñador | Se la clava en el hombro, la arranca, se la clava en el cráneo y lo aparta de una patada |
| Martillo | Trituradora | Rodilla, mandíbula y lo aplasta contra el suelo |
| Bate con clavos | Jonrón | Le clava los clavos, desgarra al sacarlos y lo manda volando de un batazo |
| Lanza | Empalador | Lo empala, lo levanta en el aire, lo estampa contra el suelo y le arranca la lanza |
| Sin arma | Paliza bruta | Rodillazo, patada a la pierna y patadón a la cabeza |

La cámara se acerca y se inclina, aparecen franjas de cine con el nombre del remate y el daño acumulado, y cada impacto rompe huesos con rayos X, chorros de sangre y trozos de carne. Si el rival no tiene vida suficiente, el último golpe lo deja K.O. (las armas de filo pueden decapitar).

## Claves de juego

- Bloquear corta el combo del rival y lo deja más tiempo vulnerable: es tu turno de contraatacar.
- Un golpe fuerte fallado tiene más recuperación y se puede castigar.
- Tras un golpe que conecta puedes cancelar con dash.
- Los lanzamientos y la zancadilla derriban; al levantarte eres invulnerable un instante.
- Los ataques imbloqueables se avisan con un anillo rojo y un "!".
- Toque corto de salto = salto bajo.
- El daño de un combo disminuye con cada golpe.

Moverse: A/D o ←/→ · Saltar: W o ↑ · Bloquear: S o ↓ · Pausa: Esc.
