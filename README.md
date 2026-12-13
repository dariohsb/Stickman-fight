# Huesos Rotos

Juego de pelea 1 contra 1 con siete luchadores y armas cuerpo a cuerpo, en un solo archivo HTML (canvas + Web Audio, sin dependencias). Abre `index.html` en el navegador.

- **Armas:** espada, katana, hacha, martillo, bate con clavos, lanza y dagas dobles.
- **Huesos rotos:** los golpes fuertes rompen el hueso que tocan, con crujido, cámara lenta y rayos X. El miembro queda doblado y cambia cómo pelea el luchador.
- **Sangre (Normal / Extrema):** chorros que laten, heridas en el cuerpo, niebla de sangre, salpicaduras en pantalla, charcos y amputaciones o decapitaciones en el K.O. con armas de filo.
- **Arenas:** Luna, Ocaso, Tormenta (lluvia, rayos y suelo mojado con reflejos), Mazmorra (paredes con pinchos) Fragua (rejillas que escupen fuego y hornos que queman) y Osario (se desbloquea al completar la Historia).
- **Modos:** Historia, contra la CPU (3 dificultades), 2 jugadores en el mismo teclado, Torneo, Supervivencia o Entrenamiento. Al mejor de 3 rondas, con 140 de vida por luchador.
- **Móvil:** cruceta deslizable, botones grandes (Ligero, Fuerte, Dash y Técnica, que pasa a Furia con la barra llena), vibración en los impactos, pantalla completa y modo vertical con los controles bajo la arena.

## Historia: la Corona de Hueso
El primer modo del menú. Una campaña de seis capítulos con escenas dibujadas en directo (barras de cine, grano, viñeta, luz de contorno), texto que se escribe solo y diálogos antes de cada combate.

- **Prólogo:** el Rey Hueso, un tirano que no quiso morir, vuelve a levantarse bajo el eclipse y su corona llama a los mejores guerreros. Cada luchador tiene su propio motivo para acudir.
- **Seis capítulos:** *El umbral*, *Ocaso de sangre*, *La tormenta* (tres rivales), *Viejas cuentas* (tu rival personal: Kenji y Nyx, Valka/Tigre y Brakk, Cuervo y Nyx), *Tu reflejo* (la Sombra) y *El trono de huesos*. Cada rival lleva su arma característica y cada pareja tiene su conversación.
- **Cuervo**, el médico de la peste, sube al Osario a buscar el origen de la fiebre que vuelve de cristal los huesos de su ciudad. Todos los luchadores se cruzan con él en algún capítulo, y su final termina con un amanecer sin máscara.
- **El Rey Hueso:** 235 de vida, a una sola ronda y sin reloj, con una maza de fémur y cráneo. Al bajar de la mitad **despierta**: se cura 15 puntos, te empuja, ataca un 15 % más fuerte y un 12 % más rápido, y hace brotar huesos del suelo bajo tus pies. Una marca roja avisa 1,3 segundos antes: basta con apartarte o saltar. Los huesos quitan 6 puntos y te lanzan un momento por los aires, pero el Rey no aprovecha para rematarte con un combo, y nunca salen mientras estás aturdido o en el suelo. Suena su propio tema.
- **El Rey Hueso como luchador:** fuera de la Historia se puede elegir en todos los modos (1 y 2 jugadores, Torneo, Supervivencia, Entrenamiento y Tutorial) y también aparece como rival. En la Historia no se puede elegir, porque es el jefe final: al pasar a Historia, si lo tenías elegido, el menú vuelve a Kenji.
- **Entre capítulos:** una escena de victoria con la frase de tu luchador y el mapa del viaje, que marca los capítulos superados y el siguiente, y se pasa sola al próximo capítulo.
- **Continuar:** si caes, una cuenta atrás de 10 segundos te deja reintentar el combate.
- **Finales:** seis finales distintos, uno por luchador, y créditos. El récord guarda los continues y el tiempo.
- La dificultad sube con cada capítulo y depende de la que elijas en el menú.
- **Controles:** `Intro`, `Espacio` o los botones de ataque avanzan; `Esc` salta la escena. En móvil, toca para avanzar o pulsa *Saltar*. Con mando: A avanza, B salta.
- **Recompensas:** desbloquea la arena **Osario** y el traje **Real**, y tres logros.

## Luchadores

Elige luchador y arma por separado en el menú. Cada uno tiene cuerpo, cara y ropa propios. El Jugador 1 viste de rojo y el Jugador 2 de azul.

| Luchador | Aspecto |
|---|---|
| Kenji | Ronin con kimono de combate, coleta y cinta en la frente |
| Valka | Guerrera del norte con trenza rubia, cuello de piel y brazales de cuero |
| Tigre | Luchador enmascarado, sin camiseta y con mallas |
| Brakk | Bárbaro calvo con barba, correa de cuero y pinturas de guerra |
| Nyx | Asesina encapuchada, con la cara tapada por un embozo y un tahalí de cuchillos al pecho |
| Cuervo | Médico de la peste: máscara de pico con gafas redondas, sombrero de ala ancha, capa corta, abrigo largo con faldón, guantes de cuero y una bandolera con frascos de veneno |
| Rey Hueso | El jefe final de la Historia, ahora jugable: esqueleto con corona de huesos, ojos rojos encendidos, manto carmesí (oscuro con tu color de equipo), brazales dorados y cinturón de oro |

### Entradas

Antes del primer asalto, cada luchador sale a escena con su propia coreografía. La cámara se acerca a él, aparece un rótulo abajo con su nombre, su título y su arma, y suelta una frase. Primero sale el Jugador 1 y después el rival; luego llegan **Ronda 1** y **¡Pelea!**.

| Luchador | Título | Entrada | Frase |
|---|---|---|---|
| Kenji | El ronin sin señor | Medita de rodillas en un remolino de pétalos, abre los ojos con un destello y desenvaina de un tajo que corta el aire y los pétalos | «Mi hoja no tiene amo.» |
| Valka | La furia del norte | Salta desde detrás, cae como una avalancha (polvo, escarcha y onda en el suelo) y ruge al cielo echando vaho | «¡Por mis ancestros!» |
| Tigre | El enmascarado | Doble mortal desde lo alto, aterrizaje con el puño en el suelo y pose de forzudo entre flashes de cámara y aplausos | «¡Que empiece el espectáculo!» |
| Brakk | El bárbaro de la estepa | Llega andando y cada paso hace temblar la pantalla; se golpea el pecho dos veces y ruge tan fuerte que agrieta el suelo | «¡Te partiré en dos!» |
| Nyx | La sombra | Un remolino de sombra violeta se cierra en un punto, estalla y ella aparece agachada, girando la hoja entre los dedos | «Ni me verás llegar.» |
| Cuervo | El médico de la peste | Una bandada de cuervos gira entre miasma verde, sale volando de golpe y él queda tocándose el sombrero con una reverencia | «Vengo a curarte… de la vida.» |
| Rey Hueso | El señor del Osario | El suelo se abre con una grieta roja, brotan pinchos de hueso y él sube de la tumba con los brazos en alto hasta que cae un rayo rojo | «Arrodíllate ante tu rey.» |

- **Cuándo salen:** en el primer asalto de cada combate a 1 o 2 jugadores, Torneo y Supervivencia. En Torneo y Supervivencia, a partir del segundo rival solo sale el rival. No salen en la Historia (allí ya hay escenas y diálogos), ni en Entrenamiento ni en el Tutorial. La Sombra del Torneo surge de un remolino como Nyx.
- **Saltarlas:** pulsa un ataque, la Técnica o saltar (también en el mando), o toca la pantalla, y empieza directamente la ronda. Con la pausa se congelan.
- **Ajustes › Entradas:** Sí / No.

Las caras reaccionan: fruncen el ceño al atacar, abren la boca de dolor al recibir y quedan con los ojos en X al caer.

## Heridas que se quedan

- Los tajos abren cortes que siguen sangrando hilillos hacia abajo, y la ropa se rasga y deja ver la piel.
- Los golpes contundentes dejan moratones.
- La sangre va empapando la ropa y la piel de la zona golpeada.
- Los huesos rotos asoman por la piel, astillados y sangrando.
- Los golpes en la cabeza dejan el ojo morado, una brecha en la ceja y sangre por la nariz y la boca. Con las costillas rotas o poca vida, escupe sangre al recibir.

## Daño por zonas

Cabeza, tronco, cada brazo y cada pierna se desgastan con cada golpe que reciben, no solo con los que rompen huesos. Cada zona pasa por fases visibles:

| Fase | Cómo se ve | Efecto |
|---|---|---|
| Tocado | Moratón | — |
| Dañado | Morado oscuro y la piel empieza a abrirse | La zona empieza a fallar |
| Crítico | Carne abierta y la zona late en rojo | **¡Zona débil!**: los golpes ahí hacen un 30 % más de daño y rompen mucho antes |
| Roto | Hueso asomando | Efectos de hueso roto |

Qué falla antes de romperse:

- **Brazo del arma:** ataca más lento y con menos daño, le tiembla el arma y la guardia cede (recibe más daño y aturdimiento al bloquear).
- **Pierna:** cojea, se mueve y esquiva más despacio y los barridos lo tumban más tiempo.
- **Cabeza:** se tambalea, queda más tiempo aturdido con cada golpe y, si es un jugador humano, se le nubla la vista: los bordes se oscurecen al ritmo del pulso y tras los golpes ve doble.
- **Tronco:** se encorva, jadea y carga la Furia más despacio.

Para apuntar: **hacia el rival + Fuerte** es un golpe alto que busca la cabeza, y **abajo + ataque** busca las piernas. La silueta junto a la barra de vida colorea cada zona (verde, amarillo, naranja, rojo parpadeante) y marca las críticas. La CPU también va a por tus zonas débiles.

### La cara se destroza

Moratón en la mejilla, después el ojo hinchado y cerrado, brecha en la ceja y labio partido. En estado crítico, la nariz rota y torcida chorrea sangre y la cara se hincha. Los golpes fuertes en la cabeza hacen saltar dientes, que luego se ven faltar al apretar la mandíbula, y la sangre va cubriendo la parte baja de la cara.

## Reacciones físicas
Cada impacto mueve el cuerpo de verdad: un golpe en la cabeza la echa hacia atrás, uno en el torso dobla al luchador, uno en la pierna le hace flexionar la rodilla y los brazos salen despedidos. Los bloqueos sacuden la guardia y los choques de armas hacen retroceder ambas armas. Al caer de un derribo el cuerpo rueda con física real (ragdoll) por el suelo y después se levanta poco a poco.

## Aguante
La barra fina bajo la vida es el aguante. Atacar (más si cargas), correr, saltar y bloquear golpes lo gastan; se recupera cuando no atacas (más despacio bloqueando y con el torso dañado).
- Por debajo del 30 % estás cansado: caminas y atacas más lento, bajas la guardia y recibes más daño al bloquear. Se nota en la postura encorvada, el sudor y la respiración.
- Sin aguante no puedes correr ni saltar, y bloquear un golpe fuerte te deja aturdido (**¡Sin fuerzas!**).
- La IA también se cansa y retrocede para recuperarse.

## Parar, replicar y desarmar
Bloquea justo cuando llega el golpe para **parar** (¡Parada!): el rival queda aturdido y gasta aguante, tú recuperas aguante y tu siguiente ataque (**¡Réplica!**) sale más rápido y pega un 30 % más.
- Parar un golpe fuerte o cargado puede **desarmar** al rival (¡Desarmado!): el arma sale volando.
- Un golpe fuerte en el brazo que sujeta el arma también puede hacerla soltar.
- Sin arma se pelea a patadas. Mantén **abajo** sobre un arma del suelo para recogerla, aunque sea la del rival. La IA también va a por ella.

## Armas que se desgastan
Cada choque, bloqueo y golpe contra hueso mella el arma: aparecen muescas en el filo y grietas en las armas contundentes, y el nombre del HUD indica si está *mellada*. Un filo mellado corta menos.
- Con el desgaste al máximo, la espada, la katana, la lanza y el bate se **parten**: el trozo cae al suelo y el arma queda más corta y floja. El hacha y el martillo solo se mellan.

## Sangre en el suelo
La sangre que cae durante el combate forma charcos que crecen. Al pisarlos los pies se manchan y dejan **pisadas rojas**. Correr, aterrizar o recibir un golpe fuerte sobre un charco grande puede hacerte **resbalar** (¡Resbala!) y caer de espaldas. Solo pasa en charcos bastante grandes y con poca probabilidad (un 20 % al correr, un 15 % al recibir un golpe fuerte y un 13 % al aterrizar).

## Tutorial
El botón **Tutorial** del menú enseña a pelear en diez lecciones guiadas contra el muñeco, en la arena Luna y con tu luchador y arma:

| Lección | Qué hay que hacer |
|---|---|
| Moverse | Caminar hasta el muñeco |
| Saltar | Saltar dos veces |
| Golpe ligero | Acertar tres golpes ligeros |
| Combo | Encadenar los tres golpes del combo |
| Golpe fuerte | Cargar el golpe fuerte hasta que destelle y acertar |
| Dash | Hacer dos dash |
| Bloquear | Bloquear tres golpes (aquí el muñeco ataca despacio) |
| Parada | Bloquear justo a tiempo una vez, con el anillo de las ayudas como guía |
| Técnica | Acertar con la técnica de tu luchador |
| Furia | Lanzar la Furia, con la barra ya llena |

- Un panel arriba muestra la lección, qué pulsar (con tus teclas o con los botones táctiles), un consejo y el progreso. Cada lección se supera sola al hacerla.
- La vida se recupera como en Entrenamiento. <kbd>N</kbd> o *Saltar lección* en la pausa pasan a la siguiente.
- Al terminar puedes ir a tu **primer combate contra la CPU en Fácil**, al Entrenamiento o al menú.
- La primera vez que abres el juego, el botón *Tutorial* brilla en dorado.

## Entrenamiento
Elige **Entrenamiento** en el menú para practicar contra un muñeco, sin reloj ni rondas.
- **Muñeco:** *Quieto*, *Bloquea* (para todo lo que no sea bajo), *Contraataca* (bloquea y responde con un golpe rápido) o *Pelea* (la CPU en Fácil).
- **Vida que se recupera:** si nadie recibe golpes durante casi 2 segundos, la vida de los dos se rellena. Las heridas y los huesos rotos se quedan hasta que alguien cae.
- **Datos en pantalla:** daño del último golpe (o lo que se come la guardia si lo bloquean) y tu mejor combo, con golpes y daño.
- **Retos:** ocho retos que se superan solos al hacerlos: combo de tres, lanzador, combo aéreo, zancadilla y remate en el suelo, cinco golpes seguidos, romper un hueso dentro de un combo, acertar la técnica de tu luchador y conectar la Furia.
- **Ejecuciones siempre a mano:** cualquier K.O. con la Furia lanza la Ejecución de tu arma, y después vuelve a empezar el entrenamiento.
- **Teclas:** <kbd>R</kbd> reinicia la posición, <kbd>T</kbd> llena la Furia y <kbd>N</kbd> pasa al siguiente reto. En el móvil, el menú de pausa tiene *Llenar Furia* y *Siguiente reto*.

## Mandos y teclas a tu gusto
- **Mando:** conecta uno y pulsa un botón; el juego lo detecta solo. Stick o cruceta para moverte, **A** salta, **X** ligero, **Y** fuerte, **B** furia, **LB/LT** bloquea, **RB/RT** dash (hacia donde apuntes) y **Start** pausa. En los menús, la cruceta mueve el foco, **A** elige, **B** vuelve y **Start** empieza. Los impactos vibran en el mando.
- **Dos jugadores:** con dos mandos, cada uno lleva a un jugador. Con un solo mando, el mando es el Jugador 2 y el Jugador 1 usa el teclado.
- **Controles:** desde el menú o la pausa, cambia cualquier tecla de los dos jugadores. Pulsa la acción y luego la tecla nueva (Esc cancela). Si la tecla ya estaba en uso, se la quita a la otra acción. Se guardan en el navegador, y la guía, la tabla de movimientos y los retos de entrenamiento muestran tus teclas. *Restaurar teclas* vuelve a las de siempre.

## Récords, logros y trajes
El botón **Logros** del menú muestra tus récords (combates ganados, mejor combo, huesos rotos, ejecuciones por arma, Furias, decapitaciones, rondas perfectas y torneos) y 24 logros con su progreso. Cuentan los combates del Jugador 1, salvo en Entrenamiento (allí solo cuenta el logro de superar los retos). Al conseguir un logro aparece un aviso en pantalla y, al acabar el combate, sale en el resumen.

| Logro | Cómo se consigue |
|---|---|
| Primera sangre · Curtido | Gana 1 y 10 combates contra la CPU |
| Sin piedad | Gana en Difícil |
| Rompehuesos · Hueso a hueso | Rompe 25 y 100 huesos |
| Combo salvaje · Masacre | Encadena 7 y 10 golpes |
| Desatado | Conecta 10 Furias |
| Verdugo · Maestro verdugo | Haz una Ejecución, y luego con las 7 armas y sin arma |
| Sin cabeza | Decapita a un rival |
| Intocable | Gana una ronda sin recibir daño |
| Muro | 5 paradas perfectas en un combate |
| Estilo propio | Acierta la técnica de los siete luchadores |
| Desde las sombras | Asesta 15 puñaladas con Nyx |
| Pincho moruno | Clava al rival en los pinchos de la Mazmorra |
| A la parrilla | Haz que el rival se coma un chorro de fuego en la Fragua |
| Campeón | Gana el Torneo |
| Superviviente · Imparable | Supera 5 y 10 oleadas en Supervivencia |
| Alumno aplicado | Supera los 8 retos del Entrenamiento |
| Leyenda del Osario | Completa la Historia |
| Sin mirar atrás | Completa la Historia sin continuar |
| Seis coronas | Completa la Historia con sus seis luchadores |

**Trajes:** cambian la ropa del luchador (el color del equipo sigue en las barras). Se eligen con el botón *Traje* de la ficha de cada luchador.

| Traje | Se desbloquea con |
|---|---|
| Dorado | 5 logros |
| Hueso | Hueso a hueso |
| Carmesí | Masacre |
| Verdugo | Maestro verdugo |
| Sombra | Campeón |
| Real | Leyenda del Osario |

Todo se guarda en el navegador; *Borrar récords y logros* lo pone a cero.

## Torneo
Elige **Torneo** en el menú: cuatro combates seguidos: tres contra otros luchadores elegidos al azar, con armas al azar, en cada arena (Luna, Ocaso, Tormenta) y con dificultad creciente. El último es en la Mazmorra contra **la Sombra**, un reflejo oscuro de tu luchador con 190 de vida y Furia más rápida. Piensa con una IA propia: reacciona y castiga más que en Normal pero menos que en Difícil, y te lee como mucho al 60 %. En las simulaciones gana el 54 % de los combates contra la CPU en Difícil (antes, el 70 %).
- Antes de cada combate, una pantalla VS muestra al rival, su arma, la arena y tu progreso.
- Si caes, puedes reintentar ese combate. Se guarda tu mejor marca y las veces que has sido campeón.

## Supervivencia
Elige **Supervivencia** en el menú: rivales al azar, uno tras otro, a una sola ronda cada uno. Aguanta todo lo que puedas.
- **Vida que se arrastra:** empiezas cada combate con la vida con la que acabaste el anterior, más 35 puntos (sin pasar de tu máximo). Los huesos sí se curan entre combates.
- **Cada vez más duro:** las oleadas 1 y 2 son en Fácil, de la 3 a la 5 en Normal y a partir de la 6 en Difícil. Desde la oleada 7, cada rival tiene 5 puntos más de vida que el anterior.
- **La Sombra vuelve:** en las oleadas 5, 10, 15… te espera tu reflejo oscuro, con 15 puntos más de vida cada vez que regresa.
- **Arenas en rotación:** Luna, Ocaso, Tormenta, Mazmorra y Fragua, y vuelta a empezar.
- Antes de cada combate, la pantalla VS muestra la oleada, la arena, tu vida y tu récord. Al caer se guarda tu mejor marca, que también aparece en **Logros**.

## Rasgos de cada luchador
| Luchador | Rasgo |
|---|---|
| Kenji | Veloz: ataca un 8 % más rápido y recupera antes el dash |
| Valka | Incansable: gasta un 20 % menos de aguante y lo recupera un 25 % más rápido |
| Tigre | Ágil: corre un 18 % más y salta más alto |
| Brakk | Coloso: 148 de vida y recibe un 3 % menos de daño, pero es un 6 % más lento |
| Nyx | Sombra: su dash gasta la mitad de aguante (7 en vez de 14) y, tras un dash hacia atrás, durante 1 s su siguiente golpe es una **puñalada** con un 30 % más de daño |
| Cuervo | Toxina: cada golpe limpio (no bloqueado) añade una dosis de **veneno**, hasta 3. Cada dosis dura 4 s y quita 0,22 de vida por segundo (con 3 dosis, unos 2,6 puntos cada 4 s), pero el veneno **nunca remata** (deja al menos 1). El rival envenenado recupera un 12 % menos de aguante por dosis. Las dosis se ven como gotas verdes sobre su barra de vida y un halo verde a su alrededor. A cambio, Cuervo pega un 7 % más flojo |
| Rey Hueso | Médula: cada hueso que rompe al rival le devuelve **8 de vida** (sin pasar de su máximo; aparece *+8 médula*). A cambio camina un 8 % más lento |

## Técnicas: un movimiento propio por luchador
Cada luchador tiene una **técnica** en el botón de Furia (<kbd>H</kbd> / <kbd>J</kbd>, **B** en el mando, *Técnica* en el móvil) mientras la barra de Furia **no** está llena; con la barra llena, ese botón lanza la Furia. La técnica gasta aguante y se recarga en unos segundos: la barrita de color junto a la Furia se llena y se ilumina cuando está lista. Al lanzarla, el luchador grita su nombre, así que el rival tiene un instante para reaccionar. En la ficha de cada luchador del menú se explica su técnica.

| Luchador | Técnica | Qué hace | Cómo se defiende | Recarga |
|---|---|---|---|---|
| Kenji | **Iai** | Se agacha con el arma envainada y, tras un instante, cruza al rival de un tajo relámpago y queda a su espalda (deja sangrando). Alcanza unos 300 px | Bloquear o parar durante la postura; después del tajo, Kenji queda de espaldas un momento | 7 s |
| Valka | **Carga del norte** | Embestida con el hombro que **aguanta golpes ligeros** sin detenerse (*¡Aguanta!*), rompe la guardia y estampa al rival contra el suelo o la pared | Un golpe fuerte o cargado la frena; una parada perfecta la deja vendida | 7 s |
| Tigre | **Salto del tigre** | Patada voladora que cruza media arena (unos 500 px) y derriba al rival | Bloquearla o apartarse; si falla, aterriza vendido | 5,5 s |
| Brakk | **Pisotón** | Levanta la pierna (aguantando golpes ligeros) y pisa con tal fuerza que tiembla el suelo: tumba a quien esté a menos de 270 px. **No se bloquea** | Saltar en el momento justo; Brakk tarda en recuperarse | 5,5 s |
| Nyx | **Paso sombrío** | Se desvanece en humo, reaparece a la espalda del rival y lo apuñala **sin que pueda bloquear** (cuenta como puñalada, +30 %). Si el rival está contra la pared, aparece delante | Golpearla mientras se desvanece o apartarse antes de la puñalada | 6,5 s |
| Cuervo | **Garfio** | Echa el brazo atrás y lanza un gancho con cadena a la altura del pecho que recorre hasta 620 px. Si engancha, hace un poco de daño, añade una dosis de veneno extra y **arrastra al rival hasta sus pies**, donde queda aturdido un instante: tiempo para empezar un combo. Si falla, la cadena vuelve y Cuervo queda vendido un momento | **Saltarlo**, bloquearlo de frente (rebota y deja a Cuervo vendido más tiempo) o golpear a Cuervo antes de que enganche, lo que corta la cadena | 8 s |
| Rey Hueso | **Marea de huesos** | Golpea el suelo y una hilera de 8 grupos de pinchos de hueso brota uno tras otro avanzando hacia el rival, hasta unos 600 px. Si le pilla en el suelo, quita 8 de vida y lo **lanza por los aires** (*¡Empalado!*), listo para un combo | **No se bloquea**: saltarla o apartarse con un dash hacia atrás. Si falla, se queda un momento vendido | 8 s |

Medido en 4.200 combates simulados de CPU contra CPU (2.100 en Normal y 2.100 en Difícil, todos contra todos), todos los luchadores ganan entre el 43 % y el 57 %. El Rey Hueso gana el 46,5 % en Normal y el 48,5 % en Difícil.

La CPU también usa las técnicas, cada una cuando mejor le va: Brakk y Valka contra un rival que se cubre, Kenji y Tigre a media distancia o tras un fallo tuyo, Nyx cuando te cubres o cargas un golpe, y Cuervo en cuanto te ve a media distancia. Cuando la CPU ve venir un garfio, intenta saltarlo o cubrirse.

## Cada luchador pelea a su manera
Contra la CPU, el luchador rival tiene su propia personalidad además de la dificultad:

- **Kenji** es paciente: ataca menos, castiga más tus fallos y a veces se pone en postura de contraataque cuando te ve venir.
- **Valka** presiona sin parar y encadena combos más largos.
- **Tigre** salta encima del rival y cae en picado a menudo.
- **Brakk** se cubre menos y carga golpes fuertes enormes.
- **Nyx** se aparta con un dash hacia atrás y vuelve al momento con una puñalada.
- **Cuervo** se aleja para tenerte a tiro de garfio y, cuando ya te ha envenenado y va ganando, se cubre y deja que el veneno trabaje.
- **Rey Hueso** lanza su marea de huesos a media distancia, sobre todo cuando caminas o te cubres. Contra él, la CPU salta la marea si la ve venir a tiempo (más a menudo en Difícil).

## Ayudas en pantalla
Con **Ayudas: Sí** (en *Ajustes*, desde el menú o la pausa):
- **Aviso de parada:** cuando el rival lanza un golpe que te va a alcanzar, aparece sobre tu cabeza un anillo que se cierra hasta el momento del impacto. Cuando se vuelve dorado y pone **¡Para!**, bloquea: será una parada perfecta. Si ya estabas bloqueando desde antes, pone **Pronto** (bloqueas, pero no paras). Los ataques que no se pueden bloquear salen en rojo con **¡Esquiva!** o **¡Salta!** (los bajos).
- **La CPU te lee:** bajo la barra de la CPU, un medidor morado muestra cuánto ha aprendido de ti y qué ataque usas demasiado (*Te está leyendo* → *Te tiene calado*). Cambia de ataque para vaciarlo.

## La CPU aprende
En Normal y Difícil, la CPU recuerda tus últimos ataques. Si repites siempre el mismo tipo de golpe, se anticipa: reacciona antes, se cubre de antemano, para más y usa más el contraataque. Cuando te para un golpe que ha aprendido, aparece **Te ha leído**. Varía tus ataques para sorprenderla. En Normal aprende la mitad de rápido que en Difícil.

**Qué pasa cuando te tiene calado:**
- **Memoria:** recuerda tus últimos 14 ataques. Los golpes parecidos cuentan juntos (los tres golpes del combo ligero son «el mismo ataque»; los bajos y los cargados van aparte).
- **Lectura:** empieza a leerte cuando un tipo de ataque supera el 20 % de esos 14, y llega al máximo cuando supera el 70 %. Ese máximo es del 100 % en Difícil, del 60 % con la Sombra y del 50 % en Normal (en Fácil no aprende).
- **Qué gana con esa lectura** (con lectura total, en Difícil):
  - Reacciona hasta un 30 % más rápido cuando vuelves a usar ese ataque.
  - Lo bloquea mucho más: del 45 % al 75 % de las veces en Difícil (en Normal, del 28 % al 43 %).
  - Más a menudo se aparta y contraataca con un golpe fuerte en vez de solo bloquear.
  - Si estás cerca y no atacas, puede cubrirse de antemano esperando ese golpe.
- **El medidor:** *Te está leyendo* aparece cuando su lectura pasa del 15 %. *Te tiene calado* sale cuando su lectura pasa del 44 %. En Normal solo llega a calarte si repites casi siempre lo mismo.
- **Cómo librarte:** cambia de ataque. Con 5 o 6 golpes distintos la lectura baja y el medidor se vacía.

**Cómo bloquea:** decide una sola vez por ataque si lo para o no, así que un golpe que no ha leído suele entrar. En Fácil reacciona tarde y casi nunca hace paradas perfectas; en Normal reacciona algo más rápido y para con menos acierto que antes; en Difícil es la más rápida, pero también falla bloqueos y paradas.

## Escenario vivo
- **Objetos que se rompen:** cada arena tiene cajas, barriles o ánforas. Se hacen pedazos si un luchador sale despedido o rueda contra ellos (le cuesta 5 de vida), con un golpe fuerte o con un arma lanzada. Las tablas y los trozos de barro quedan en el suelo, y los barriles y ánforas derraman agua o vino.
- **Ropa y pelo con física:** las cintas y el cinturón de Kenji, la trenza de Valka, los cordones de la máscara de Tigre y el taparrabos de Brakk se mueven con el cuerpo, con el viento y en la caída.
- **Luz dinámica:** cada arena tiene su nivel de oscuridad. Las antorchas y braseros iluminan su zona y proyectan las sombras de los luchadores, que se alargan y cambian de lado al moverse. Los choques de armas, las paradas, los huesos rotos y la Furia iluminan la escena un instante, y los relámpagos lo aclaran todo.
- **Sonido por material:** el filo en la carne, el golpe contra el hueso, la madera del bate, el metal contra el metal, la madera y el barro al romperse, el líquido derramado y los pasos sobre tierra, piedra, charcos o sangre suenan distinto.

## Gráficos
- **Luz y volumen en los luchadores:** cada luchador se ilumina con el color de la luz que le da: azul con la luna, naranja con el sol del Ocaso o las antorchas, fuego en la Fragua, blanco con los relámpagos y rojo junto al trono del Osario. La luz cambia de lado cuando se mueve. El lado de la luz lleva un borde fino y un brillo suave; el lado contrario, una sombra de volumen dentro de cada brazo, pierna, torso y cabeza. Las capas, abrigos y cintas que ondean también se sombrean, y manos y botas tienen su brillo. En las escenas de la Historia se usa la misma iluminación.
- **Sombras en el suelo:** una sombra suave y difusa bajo el cuerpo y otra bajo cada pie. Se encogen y aclaran al saltar. Además, cada luchador proyecta en el suelo una sombra suave y uniforme hacia el lado contrario de las antorchas, la luna, el sol o los relámpagos, que se aclara a medida que se aleja de los pies.
- **Fondos con profundidad:** varias capas con desplazamiento propio. Luna tiene una fortaleza en ruinas con ventanas encendidas, pinos, luciérnagas y nubes que cruzan la luna; Ocaso, mesetas, árboles secos, pájaros y un sol rayado; Tormenta, acantilados con una torre de baliza y hierba; la Mazmorra, nichos, jaulas colgantes y haces de luz con polvo; la Fragua, brasas y calor.
- **Suelos con material:** piedra con grietas y musgo, arena con ondas y pétalos, losas con charcos y gotas de lluvia, mugre y paja con huesos, y planchas de metal remachadas.
- **Efectos:** estelas de arma con halo de color, chispas y brasas que brillan, destello en los impactos y polvo del color de la arena al hacer un dash o caer.
- **Imagen:** tono de color por arena, viñeta y un grano de película muy leve.
- **Interfaz:** barras de vida biseladas con brillo, daño que se vacía con retardo y pulso rojo cuando queda poca vida, reloj en un medallón y gemas para las rondas ganadas.
- **Ajustes › Gráficos:** *Altos* o *Básicos*. Con *Básicos* se quitan la luz y el volumen de los luchadores, las sombras suaves, los decorados extra, el grano y los halos, para móviles lentos.
- **Pantalla completa:** botón *Pantalla completa* en el menú y en la pausa (vuelve a pulsarlo o `Esc` para salir). En **Ajustes › Pantalla completa**, *Al jugar* (por defecto) la activa sola al pulsar **¡A pelear!**; *Nunca* la deja como esté. Funciona en ordenador y Android; en iPhone Safari no lo permite, así que el botón no aparece: añade el juego a la pantalla de inicio para jugarlo sin barras.
- **Instalar como app:** si el juego está en una web con HTTPS, el menú muestra el botón **Instalar**. En Android, Chrome y Edge abre el aviso de instalación del navegador; en iPhone y iPad explica los pasos (*Compartir › Añadir a pantalla de inicio*). La app lleva un icono de calavera con huesos cruzados, se abre a pantalla completa y funciona sin conexión tras la primera visita. Con conexión carga siempre la versión más nueva, así que basta con subir el `index.html` nuevo para actualizarla. Dentro de Claude, o abriendo el `index.html` suelto, no se puede instalar y el botón no aparece.

### Archivos para instalarlo
Para que se pueda instalar, sube a la misma carpeta de la web, junto a `index.html`:

| Archivo | Para qué sirve |
|---|---|
| `manifest.webmanifest` | Nombre, colores, iconos y modo pantalla completa de la app |
| `sw.js` | Guarda el juego para jugar sin conexión |
| `icon-192.png`, `icon-512.png`, `icon-maskable.png` | Icono de la app (Android y ordenador) |
| `apple-touch-icon.png` | Icono en iPhone y iPad |
| `favicon.png` | Icono de la pestaña |

## Repetición del golpe final

Cuando un golpe gana el combate, antes de la pantalla de resultados vuelve a verse:
- **Qué muestra:** los últimos 2,4 segundos antes del K.O. y el segundo y medio siguiente. Si el combate acaba con una Ejecución, la repetición se centra en el tajo final.
- **Ritmo:** va a velocidad normal, frena a ×0,25 alrededor del impacto, con zoom y el rótulo **GOLPE FINAL**, y acaba a ×0,7.
- **Aspecto de película:** color apagado y tono sepia, grano, rayas, viñeta, franjas negras y el indicador **● REPETICIÓN** con la velocidad.
- **Sonido:** un rebobinado al empezar y un golpe sordo en el momento del impacto.
- **Saltarla:** basta con pulsar cualquier tecla o tocar la pantalla.
- **Ajuste:** se puede apagar en **Repetición** (Sí/No), dentro de *Ajustes* (menú principal o pausa).
- **Rendimiento:** se graba solo el escenario, sin marcador ni rótulos de K.O., a 30 imágenes por segundo y en baja resolución (unos 4 segundos en memoria), así que no afecta al ritmo de juego.

- **Guardar en vídeo:** al acabar el combate, el botón *Guardar la repetición en vídeo* graba la repetición en un vídeo de 1280×720. Empieza con una cabecera, sigue con la cámara lenta y termina con el nombre del ganador. Tarda lo mismo que dura el vídeo (unos 8 segundos), con una barra de progreso. Al terminar se descarga (`huesos-rotos-repeticion.webm`, o `.mp4` en Safari) y se muestra debajo para verlo. Si el navegador bloquea la descarga, se puede guardar con clic derecho sobre el vídeo; en el móvil también se puede compartir. Si juegas dentro de Claude, la descarga no es automática: pulsa *Guardar vídeo* y confirma el guardado.

## Música
El juego compone su propia música en directo, sin archivos de audio:

- **Menú:** un tema lento y oscuro con acordes largos, un arpegio punteado y tambores graves.
- **Combate:** bombo, caja y bajo a 134 pulsaciones con acordes cortantes. Cuando a alguno de los dos le queda menos del 60 % de vida entran los platillos y el bajo se dobla; por debajo del 30 % se acelera un 10 % y aparece un arpegio agudo.
- **Historia:** un tema lento a 62 pulsaciones para las escenas y los diálogos.
- **Rey Hueso:** un tema propio a 146 pulsaciones para el combate final.
- Se apaga en la pausa (queda amortiguada), se ensordece durante la Furia y la repetición, y al acabar el combate suena un remate: en mayor si ganas y descendente si pierdes.
- Se activa o desactiva en **Ajustes › Música**; *Sonido: No* lo apaga todo.

El sonido se prepara con tu primer toque o tecla en el menú, así el primer combate empieza sin tirones.

## Edición PEGI 12 (portales web como CrazyGames)

Portales como CrazyGames solo aceptan juegos aptos para PEGI 12. El juego trae un interruptor que lo convierte en esa edición sin tocar la versión completa:

- **Probarla:** abre el juego con `?pegi=12` al final de la dirección (por ejemplo `index.html?pegi=12`).
- **Generar el archivo para subir:** `./tools/build-crazygames.sh` crea `dist/crazygames/index.html` (**en inglés**, con la edición PEGI 12 y el SDK de CrazyGames siempre activados, y las fuentes metidas dentro del archivo) y `dist/huesos-rotos-crazygames.zip`, con el `index.html` en la raíz, listo para subir. La carpeta `dist/` no se guarda en el repositorio.

Qué cambia en la edición PEGI 12:

| Contenido | Edición completa | Edición PEGI 12 |
|---|---|---|
| Sangre | Chorros, charcos, salpicaduras en pantalla, ropa empapada, armas manchadas, pisadas | Ninguna. Los golpes fuertes sueltan unas chispas de impacto |
| Heridas | Cortes, agujeros, huesos asomando, cara ensangrentada, dientes que saltan | Solo moratones y la silueta de daño por zonas. Los huesos rotos se notan en la postura, en la radiografía y en el aviso *¡CRACK!* |
| Mutilación | Miembros cortados en combate y decapitación en el K.O. | Nunca: el rival cae noqueado entero |
| Estocadas y lanzamientos | El arma atraviesa al rival o se le queda clavada | Golpe normal: el arma lanzada rebota |
| Mazmorra | Ensarta al rival en los pinchos y lo deja colgado | Rebota contra la pared y se lleva el golpe |
| Furia | Remates con empalamientos y cortes | Remates propios de cada arma a base de golpes, tajos y un último golpe que manda al rival por los aires |
| Ejecución | Remate final cuando la Furia gana el combate | No hay: la Furia termina el combate con el K.O. |
| Textos | *¡Empalado!*, *¡Desangrado!*, *¡Cráneo partido!*… | *¡Por los aires!*, *¡Agotado!*, *¡Al casco!*… La lanza llama a su Furia *Lanza veloz*. Brakk dice «¡Te voy a aplastar!» y Cuervo «Te receto una buena paliza.» |
| Ajustes | Sangre: Normal / Extrema | Sin opción de sangre |
| Logros | 24 | 21: salen *Verdugo*, *Maestro verdugo* y *Sin cabeza*. *Primera sangre* pasa a *Primera victoria*, *Masacre* a *Avalancha* y *Pincho moruno* a *Contra la pared*. El traje *Verdugo* pasa a ser *Nocturno* y se gana con el logro *Muro* |
| Ayuda | Habla de sangre, cortes y Ejecuciones | Textos adaptados |

Medido en 70 combates de CPU contra CPU en Difícil, con todos los luchadores y armas y la mitad en la Mazmorra: ningún corte, ni una mancha de sangre, ningún charco y ningún texto sangriento.

### Versión en inglés (*Broken Bones*)

La build de CrazyGames sale en inglés, con el título *Broken Bones*; la versión normal sigue en español. La traducción está en `tools/i18n/` y la aplica la propia build:

- `body-en.html`: todo el HTML (menús, ajustes, ayuda, pausa, resultados) en inglés. `body-es.sha256` guarda la huella del HTML en español del que se tradujo: si cambias algún menú o la ayuda en español, la build se para y avisa de que hay que actualizar la traducción.
- `en-*.txt`: los textos del código, uno por línea, con sus comillas: `'Revancha' ⇒ 'Rematch'`. Si un texto en español ya no existe en el código, la build también se para.
- Nombres: Tigre pasa a *Tiger*, Cuervo a *Crow* y el Rey Hueso a *Bone King*; Kenji, Valka, Brakk y Nyx no cambian. Las armas, arenas, logros, trajes, la Historia entera y los avisos para lectores de pantalla están traducidos.

### Carátulas

En `covers/` están las tres carátulas para el formulario de CrazyGames, hechas con fotogramas reales del juego (Kenji contra el Rey Hueso en el Osario, edición PEGI 12, sin interfaz) y el título *Broken Bones* en Bungee:

| Archivo | Tamaño |
|---|---|
| `broken-bones-landscape-1920x1080.png` | 1920 × 1080 (16:9) |
| `broken-bones-portrait-800x1200.png` | 800 × 1200 (2:3) |
| `broken-bones-square-800x800.png` | 800 × 800 (1:1) |
| `broken-bones-preview-landscape-1920x1080.mp4` | vídeo 1920 × 1080, 18 s, sin sonido |
| `broken-bones-preview-portrait-960x1440.mp4` | vídeo 960 × 1440 (2:3), 18 s, sin sonido |

Los vídeos de vista previa montan seis momentos de cuatro combates entre la CPU (Osario, Tormenta, Forja y Mazmorra) grabados fotograma a fotograma con semilla fija, y cierran con la carátula.

### SDK de CrazyGames

La build del portal carga el SDK v3 de CrazyGames (`crazygames-sdk-v3.js`). En la versión normal no se carga nada; para probarlo en cualquier sitio, abre el juego con `?cg=1`. Si el SDK no carga o dice que está desactivado, el juego sigue igual que siempre, sin anuncios.

| Qué | Cómo |
|---|---|
| Carga | Avisa al portal al empezar y al terminar de cargar (`loadingStart` / `loadingStop`) |
| Partida en curso | `gameplayStart` mientras hay un combate en pantalla sin pausa ni ventanas abiertas; `gameplayStop` en menús, pausa, pantalla de resultados, historia, repeticiones y al cambiar de pestaña |
| Anuncio entre combates | Al pulsar *Revancha*, *Siguiente combate*, *Cambiar luchadores*, *Salir* o equivalentes en la pantalla de resultados. Nunca durante un combate, nunca en los 3 primeros minutos y como mucho uno cada 3 minutos. Mientras dura, el juego está quieto y en silencio. Si no hay anuncio, se sigue sin esperar |
| Anuncio con premio | Solo en Supervivencia, al caer: **Revivir con toda la vida** repite la oleada con la vida llena. Una vez por partida |
| Sonido | Respeta el botón de silencio del portal (`muteAudio`) |
| Momentos felices | `happytime` al ganar un torneo, completar la Historia o batir el récord de Supervivencia |
| Partidas guardadas | Ajustes, logros, récords, Historia y teclas se copian en `SDK.data` unos segundos después de cada cambio, para que un jugador con cuenta en CrazyGames los tenga en cualquier equipo. Al abrir el juego, si la copia del portal es distinta de la del navegador, manda la del portal (el juego se recarga una vez para empezar con ella) |
| Fuentes | Bungee y Rubik (licencia SIL OFL) van metidas en el archivo, en `tools/fonts/`; la build no pide nada a Google Fonts |

## Menús y accesibilidad
- **Menú principal** ordenado de arriba abajo: modo de juego (1 jugador, 2 jugadores, Torneo, Supervivencia, Entrenamiento), las fichas enfrentadas de los dos luchadores (retrato, traje, arma, rasgos y estadísticas), los ajustes del combate (dificultad de la CPU o comportamiento del muñeco, y arena) y una barra fija abajo con **¡A pelear!**, *Tutorial*, *Cómo se juega*, *Controles*, *Logros*, *Ajustes*, *Pantalla completa* e *Instalar* (solo cuando se puede instalar). Solo se muestran las opciones que sirven en cada modo (en Torneo y Supervivencia, la arena y la dificultad van por la escalera). La barra siempre queda a la vista, también en el móvil; con el móvil en vertical solo muestra *¡A pelear!* y **Más opciones**, que despliega el resto, para que las fichas de los luchadores se vean enteras.
- **Ajustes** en su propia ventana, desde el menú o la pausa: sangre, sonido, música, efectos (*Suaves* reduce temblores de cámara, destellos y vibración; se activa solo si el sistema pide menos movimiento), ayudas, entradas y repetición, cada uno con una frase que explica qué cambia. Se guardan al cerrar.
- **Pausa** en lista: Continuar, Reiniciar combate, Pantalla completa, Ajustes, Controles, Cómo se juega y Salir al menú (en Entrenamiento, también Llenar Furia y Siguiente reto).
- **Cómo se juega** en pestañas: Controles (teclas, mando y tabla de movimientos), Combate, Modos y Arenas y extras. El combate se pausa solo si cambias de pestaña o minimizas la ventana.
- Todo se maneja con teclado y mando: el foco empieza en el botón principal, se queda dentro de cada ventana, las flechas cambian de opción o de pestaña, y Esc (o **B** en el mando) cierra la ventana y vuelve a la anterior.
- Lector de pantalla: botones con nombre, estadísticas como medidores, avisos de cada cambio de luchador o arma, de las rondas, los K.O. y el ganador.
- Se puede ampliar la página con zoom y los botones táctiles miden al menos 44 px.

## Mutilación en pleno combate

Si un brazo o una pierna ya tienen el hueso roto, un tajo fuerte con espada, katana o hacha lo corta: el golpe cargado a medias o más, el tercer golpe del combo, la embestida o el contraataque. Un tajo fuerte en la cabeza o el tronco también se lleva el brazo roto que cuelga. El miembro sale volando y el rival sigue peleando sin él, pero se desangra poco a poco:

- **Sin el brazo del arma** pasa el arma a la otra mano. Sin ningún brazo sano la suelta y pelea a patadas.
- **Sin una pierna** cojea sobre la otra a media velocidad.
- **Sin las dos piernas** pelea a ras de suelo, sobre los muñones, muy despacio y sin poder saltar ni esquivar.

Cada corte, estocada, hueso roto o choque contra los pinchos arranca un grito de dolor sintetizado.

## Arena letal: la Mazmorra

Cuarta arena, con antorchas en los muros, cadenas y paredes de pinchos a ambos lados. Si el rival sale despedido o recibe un empujón contra una pared, se clava en los pinchos: le hacen 15 de daño, lo dejan sangrando y salpican la pared. Si le quedan 24 de vida o menos, muere ensartado: el cuerpo queda colgando de los pinchos mientras la sangre chorrea por el muro (**¡Clavado en los pinchos!**). La patada frontal (hacia el rival + Ligero) es la mejor forma de mandarlo allí, y la CPU también lo intenta.

## Arena con peligros: la Fragua
Una fundición en llamas, con hornos al fondo, cadenas y ascuas en el aire.
- **Rejillas de fuego:** dos rejillas en el suelo se ponen al rojo y silban durante un segundo, y luego disparan una columna de fuego. Quien esté encima sale volando, recibe 11 de daño y se prende. Si estaba al borde, puede ser el K.O. (*¡Achicharrado!*). Las rejillas se turnan, y la CPU se aparta cuando ve el aviso (mejor cuanto más difícil).
- **Hornos en las paredes:** si te estampan contra una pared, además del rebote te quemas.
- **Arder:** mientras estás en llamas pierdes vida poco a poco (nunca por debajo de 1), gritas y el fuego te recorre el cuerpo.
- Logro *A la parrilla*: haz que el rival se coma un chorro de fuego.

## Estocadas que atraviesan

Las estocadas de la lanza, el tercer golpe y la embestida de la espada y la embestida de la katana atraviesan al rival si le dan en el tronco o en el muslo. La punta sale por la espalda chorreando sangre y el rival queda ensartado un instante, a cámara lenta. Al sacar el arma brota un chorro a ambos lados y queda un agujero en el cuerpo. Las Furias que clavan el arma (espada, lanza, katana) también muestran la punta saliendo por detrás.

## Movimientos

| Movimiento | Jugador 1 | Jugador 2 | Efecto |
|---|---|---|---|
| Combo | F F F | K K K | 3 golpes; el tercero puede romper huesos |
| Golpe fuerte | Mantén G | Mantén L | Cuanto más cargas, más rompe |
| Golpe alto | D + mantén G (hacia el rival) | → + mantén L | Golpe fuerte dirigido a la cabeza |
| Barrido bajo | S + G | ↓ + L | A las piernas; no se bloquea |
| Patada baja | S + F | ↓ + K | Zancadilla; no se bloquea |
| Dash | A A · D D | ← ← · → → | Hacia atrás te aparta rápido de un golpe (no te hace invulnerable: si el golpe ya te alcanza, entra) |
| Embestida | F o G durante el dash | K o L durante el dash | Estocada a toda velocidad |
| Ataque aéreo | F en el aire | K en el aire | |
| Caída en picado | G en el aire | L en el aire | Onda expansiva al caer |
| Parada | S justo antes del golpe | ↓ justo antes | Desvía y aturde al rival |
| Patada frontal | D + F (hacia el rival) | → + K | Rompe la guardia y lo empuja |
| Tajo en retirada | A + F (alejándote) | ← + K | Golpea mientras retrocedes |
| Lanzador | F y luego G | K y luego L | Si el primer golpe entra, lo lanza por los aires |
| Combo aéreo | W tras el lanzador, luego F F F | ↑ tras el lanzador, luego K K K | Cada golpe aéreo lo mantiene arriba (hasta 4) |
| Contraataque | A + G (alejándote) | ← + L | Postura breve: si te atacan de frente, respondes con un golpe imparable que rompe huesos |
| Agarre | F + G a la vez | K + L a la vez | De cerca y aunque bloquee: lo lanzas por encima y lo estampas (puede romper costillas) |
| Lanzar el arma | F + G a la vez (lejos) | K + L a la vez (lejos) | El arma vuela girando (la lanza, recta). Los filos y la lanza pueden quedarse clavados en el cuerpo hasta que se la arranca. Se puede bloquear, parar o desviar con otro golpe |
| Recoger arma | Mantén S encima | Mantén ↓ encima | Recupera tu arma o la del rival |
| Remate en el suelo | S + G junto al caído | ↓ + L junto al caído | Golpea al rival tumbado y lo hace rebotar |
| Técnica | H sin la Furia llena | J sin la Furia llena | Movimiento propio de cada luchador (ver *Técnicas*). Se recarga en unos segundos |
| Furia | H | J | Con la barra llena: embestida que, si conecta, lanza el remate cinematográfico de tu arma (ver abajo). Se puede bloquear, parar o esquivar, y si falla quedas vendido |

Si un rival que sale despedido choca contra el borde de la arena, rebota envuelto en chispas de las antorchas y se le puede volver a golpear. El contador de combo muestra los golpes y el daño acumulado; los tajos con filo dejan un corte luminoso en el aire.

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
| Dagas dobles | Una en cada mano (la segunda, con agarre invertido). Muy cortas pero las más rápidas: cada golpe que entra desde el suelo corta dos veces (+20 % de daño; en el aire, una sola) y deja al rival sangrando |

### Equilibrio medido
Los valores de las armas y los rasgos se ajustaron simulando miles de rondas de CPU contra CPU (en Normal y en Difícil, con los mismos luchadores a los dos lados y cambiando de lado en cada ronda). Antes del ajuste la espada ganaba solo el 37–41 % de sus combates y la katana y el hacha el 57–59 %; Brakk ganaba el 62 % y Tigre el 43 %. Tras el ajuste, todas las armas quedan entre el 47 % y el 54 % y todos los luchadores entre el 47 % y el 52 % (el margen de ruido de la medición ronda el ±3 %).

| Arma | Daño | Velocidad | Cambio |
|---|---|---|---|
| Espada | 10,7 | 1,18 | Más daño (antes 9) y más rápida (antes 1,05) |
| Katana | 8,2 | 1,22 | Menos daño (antes 9,5) |
| Hacha | 10,6 | 0,85 | Menos daño (antes 12) |
| Martillo | 12,6 | 0,68 | Algo menos de daño (antes 13) |
| Bate con clavos | 9,8 | 1,14 | Más daño (antes 8,5) y algo más rápido (antes 1,1) |
| Lanza | 7,8 | 0,95 | Apenas menos daño (antes 8) |
| Dagas dobles | 6,8 | 1,38 | Nueva |

Luchadores: Brakk pasa de 160 a 148 de vida y de recibir un 7 % a un 3 % menos de daño; Tigre corre un 18 % más (antes un 10 %).

**Cada luchador con cada arma.** Con las técnicas ya en juego se midieron las 35 combinaciones de luchador y arma contra rivales variados. La primera pasada (unos 80 combates por pareja) marcó diez parejas sospechosas; repetidas con unos 135 combates cada una, casi todas volvieron al 44–56 %. Dos cosas resultaron ser reales y se corrigieron:

- **Tigre con dagas** ganaba el 66 %: salta mucho y cada golpe aéreo de las dagas cortaba dos veces. Ahora el segundo corte de las dagas solo sale en golpes desde el suelo (ataques aéreos y caída en picado cortan una vez), y la pareja baja a un 59 %, dentro del margen de error.
- **Katana** ganaba un 57–59 % y la **espada** un 45–46 % en todas las pasadas: la katana baja de 8,5 a 8,2 de daño y la espada sube de 10,5 a 10,7. Ahora todas las armas quedan entre el 44 % y el 56 % tanto en Normal como en Difícil.

Animación: los golpes siguen su trayectoria tras impactar y rebotan si los bloquean. El rival reacciona según dónde le das (cabeza hacia atrás, se dobla por el torso, se le dobla la rodilla), flota agitado si sale despedido y se levanta apoyando la rodilla. Además, se flexiona al aterrizar, deja estelas de color según el arma y cada impacto lanza una estrella de choque que empuja y acerca la cámara.

## Furia: un remate por arma

| Arma | Furia | Secuencia |
|---|---|---|
| Espada | Estocada infernal | Le atraviesa el pecho, retuerce la hoja dentro, la arranca, tres tajos seguidos y remate a la cabeza que lo lanza |
| Katana | Mil cortes | Seis tajos teletransportándose alrededor del rival; envaina de espaldas y todos los cortes estallan a la vez |
| Hacha | Leñador | Se la clava en el hombro, la arranca, le corta la pierna, se la hunde en el cráneo, la empuja hasta dentro y lo aparta de una patada |
| Martillo | Trituradora | Rodilla, mandíbula y costillas; lo aplasta contra el suelo, lo vuelve a machacar y se apoya el martillo en el hombro |
| Bate con clavos | Jonrón | Le clava los clavos, los retuerce, desgarra al sacarlos, mandíbula, pierna y batazo que lo manda volando |
| Lanza | Empalador | Lo empala, lo levanta y lo sacude en el aire mientras se desangra, lo estampa, se la arranca, se la vuelve a clavar en el suelo y la planta en vertical |
| Dagas dobles | Tormenta de acero | Le clava la daga en el vientre, la retuerce y la arranca, seis cortes rapidísimos por brazos y piernas, se la hunde en el muslo hasta el mango y le abre el cuello de un tajo |
| Sin arma | Paliza bruta | Dos rodillazos, patada a la pierna, patada a la cara y patadón final |

Durante la Furia:
- **Entrada:** el atacante lanza un grito de guerra, arde con un aura roja y avanza dejando estelas.
- **Cámara:** se acerca durante cada amago, se inclina y pasa a cámara lenta en los golpes clave.
- **Golpes gordos:** un fotograma de impacto en negro y rojo con las siluetas en blanco.
- **Rótulos:** franjas de cine con el nombre del remate, el daño acumulado y un rótulo por golpe.
- **Sangre:** cada golpe rompe huesos con rayos X, chorros de sangre y trozos de carne, y el atacante va quedando salpicado de sangre.
- **Remate final:** agrieta la pantalla. Si el rival no tiene vida suficiente, queda K.O. (las armas de filo pueden decapitar).
- **Daño:** la Furia quita un 28 % menos de vida que antes (unos 35–45 puntos en total), pero rompe los mismos huesos, deja los mismos cortes y heridas y amputa igual.
- **Carga del golpe:** en los golpes grandes el atacante tiembla de tensión, la cámara se cierra sobre él y un destello en el filo avisa justo antes de soltarlo. El remate final y los golpes clave se ven a cámara superlenta.
- **Peso del impacto:** el atacante se lanza hacia delante al golpear y remata el gesto pasándose de largo. El rival recibe un latigazo: la cabeza se le va hacia atrás, el tronco se dobla y los brazos se le sacuden. Además lo empuja hacia atrás levantando polvo. La cámara da un tirón de zoom y de giro, y los golpes gordos tienen su fotograma de impacto.
- **Dientes fuera:** los golpes contundentes a la cabeza escupen dientes y astillas de hueso.

## Ejecución: cuando la Furia gana el combate

Si la Furia deja K.O. al rival en la ronda que decide el combate, empieza la **Ejecución**: un remate propio de cada arma, distinto de la Furia, con su propia puesta en escena.
- **Escena:** todo se hunde en la oscuridad salvo un foco frío sobre los dos luchadores, con ceniza cayendo. Aparece **EJECUCIÓN** y el nombre del remate.
- **Rendición:** el rival suelta el arma y cae de rodillas suplicando. El verdugo se acerca andando despacio, al ritmo de un latido.
- **Realismo:** el verdugo agarra a la víctima con la mano libre, la víctima reacciona a cada golpe y los cuerpos sin cabeza tiemblan con espasmos antes de caer. Los muñones bombean sangre al ritmo de un corazón que se apaga.
- **Final:** el verdugo hace su gesto, aparece en rojo el sello **¡EJECUTADO!** y el combate termina con la repetición del golpe final.

| Arma | Ejecución | Qué pasa |
|---|---|---|
| Espada | Juicio final | Lo agarra del pelo, le clava la espada desde arriba por la clavícula hasta el corazón, la retuerce, la arranca con un géiser de sangre y lo decapita |
| Katana | Kaishaku | El rival espera de rodillas, en silencio, con la hoja junto al cuello. Un destello lo cruza dos veces y el verdugo aparece al otro lado. Un segundo después, la cabeza resbala y el cuerpo se parte a la altura de las caderas. Limpia la hoja de un golpe seco y la envaina |
| Hacha | El verdugo | Lo obliga a apoyar el cuello como en un tajo. Alza el hacha temblando, la cabeza cae al suelo con el hacha clavada en el piso y luego la arranca. El cuerpo sigue arrodillado, con espasmos |
| Martillo | Pulpa | Con el rival tumbado, le pisa el vientre, le hunde el cráneo de un mazazo (rayos X) y lo revienta con el segundo, abriendo un cráter en el suelo |
| Bate con clavos | A la luna | Le da dos golpecitos en la cabeza («¿Últimas palabras?») y con un golpe de abajo arriba manda la cabeza volando hacia el cielo, entre dientes |
| Lanza | Empalado vivo | Lo ensarta por el vientre, lo levanta por encima de la cabeza y clava la lanza en el suelo: el cuerpo resbala por el asta y queda empalado en vertical, con la punta asomando junto al cuello y la sangre bajando por la madera |
| Dagas dobles | Mil agujeros | Lo sujeta del pelo y le clava la daga cuatro veces seguidas («¡Una!», «¡Dos!», «¡Tres!»…) entre chorros de sangre, y lo degüella |
| Sin arma | Cuello roto | Lo coge del pelo con las dos manos, dos rodillazos en la cara (salen dientes), le parte el cuello (rayos X de las vértebras), lo suelta y le revienta la cabeza de un pisotón |

### La Corona del Osario: la Ejecución del Rey Hueso

Si el luchador que gana es el **Rey Hueso**, da igual el arma que lleve: su Ejecución es siempre **La Corona del Osario**, la más larga y salvaje del juego.
- **Escena real:** el escenario se tiñe de rojo sangre, un eclipse rojo con corona de rayos aparece en lo alto y un foco carmesí cae sobre la víctima. Truena y suena un coro grave. El rótulo dice **EJECUCIÓN REAL**.
- **1. «¡Levantaos, huesos!»:** el Rey alza la mano, sus ojos arden y los huesos del suelo se arrastran solos hacia la víctima.
- **2. «¡El Osario despierta!»:** pisa y descarga la maza contra el suelo: abre un cráter con grietas rojas que brillan y brota una jaula de siete pinchos de hueso alrededor del rival.
- **3. «¡EMPALADO!»:** un pincho gigante sale del suelo, atraviesa a la víctima por el torso (rayos X) y la levanta en el aire, con la sangre corriendo por el hueso.
- **4. «¡Desmembrado!»:** cuatro pinchos en diagonal le arrancan los brazos y, un instante después, las piernas.
- **5. «¡CORONADO!»:** el pincho central da un último estirón, la cabeza sale disparada hacia arriba entre un géiser de sangre y cae ensartada en la punta: **¡La corona del Osario!** Cierra con **¡LARGA VIDA AL REY!**
- **Después:** el bosque de huesos se queda en el escenario con la cabeza clavada en lo alto durante todo el resumen.

**Maza del Rey:** cuando el Rey Hueso lleva el **martillo**, el arma pasa a ser la *Maza del Rey*, la misma maza de fémur y cráneo que usa el jefe de la Historia. Se ve así en el combate y en la vista previa del menú; juega igual que el martillo.

## Claves de juego

- Bloquear corta el combo del rival y lo deja más tiempo vulnerable: es tu turno de contraatacar.
- Un golpe fuerte fallado tiene más recuperación y se puede castigar.
- Tras un golpe que conecta puedes cancelar con dash.
- Los lanzamientos y la zancadilla derriban; al levantarte eres invulnerable un instante. Resbalar en la sangre no protege: en el suelo te pueden rematar.
- Los ataques imbloqueables se avisan con un anillo rojo y un "!".
- Toque corto de salto = salto bajo.
- El daño de un combo disminuye con cada golpe.

Moverse: A/D o ←/→ · Saltar: W o ↑ · Bloquear: S o ↓ · Pausa: Esc.
