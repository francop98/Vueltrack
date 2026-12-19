# Vueltrack v12.0

Armá la vuelta. Seguila parada por parada.

App web instalable (PWA) para fleteros y comisionistas: cargás direcciones o clientes habituales, Vueltrack ordena la vuelta, la reparte entre fleteros y cada uno la sigue desde el celular.

Hecha en HTML, CSS y JavaScript sin frameworks, con Firebase (cuentas y datos), Vercel (publicación y servidor) y OpenRouteService + OpenStreetMap (mapas y rutas). Todo con planes gratuitos.

---

## Estructura

```
vueltrack/
├── index.html          Inicio: pantalla principal (menú)
├── styles.css          Estilos generales de todas las pantallas
├── manifest.json       Datos de la app instalable
├── sw.js               Service worker (funciona con poca señal)
├── vercel.json         Redirecciones de direcciones viejas
├── firestore.rules     Reglas de seguridad de Firestore
├── package.json
├── README.md
├── pages/              Todas las pantallas (menos Inicio)
│   ├── hoy.html        La vuelta del día: mapa, próxima parada, navegar
│   ├── login.html      Ingresar / crear cuenta (mail o Google)
│   ├── bienvenida.html Trabajar solo, armar equipo o sumarse con código
│   ├── armar.html      Cargar direcciones y clientes, salida y orden
│   ├── repartir.html   Repartir entre fleteros
│   ├── clientes.html   Clientes habituales
│   ├── equipo.html     Modo de trabajo, integrantes y roles
│   ├── parada.html     Modo fletero: navegar, avisar, entregado / no estaba
│   └── vehiculo.html   Mi vehículo: consumo y gasto estimado
├── css/                Estilos propios de cada pantalla
│   ├── mapa.css · ingreso.css · inicio.css · parada.css · equipo.css · repartir.css
├── js/                 Toda la lógica (un archivo por pantalla + módulos compartidos)
├── api/                Servidor en Vercel (buscar, optimizar, lugar)
└── assets/             Íconos de la app
```

Todas las rutas son absolutas desde la raíz (`/styles.css`, `/js/...`, `/pages/...`), así funcionan igual desde `index.html` y desde `pages/`.

---

## Puesta en marcha

### 1. Firebase
1. Creá un proyecto nuevo en Firebase (por ejemplo `vueltrack-app`).
2. **Authentication → Método de acceso**: activá **Correo electrónico/contraseña** y **Google**.
3. **Firestore Database**: creala en modo producción (ubicación `southamerica-east1`).
4. **Firestore → Reglas**: pegá el contenido de `firestore.rules` y publicá.
5. **Configuración del proyecto → Tus apps → Web**: registrá la app y copiá los datos en `js/firebase-config.js`.
6. **Authentication → Configuración → Dominios autorizados**: agregá el dominio de Vercel (ej. `vueltrack.vercel.app`).

### 2. OpenRouteService (rutas y direcciones)
1. Creá una cuenta gratis en <https://account.heigit.org> (HeiGIT es quien hace OpenRouteService).
2. La cuenta trae una clave del plan **Standard** (gratis). Copiala desde el panel.
3. La app usa la dirección nueva `api.heigit.org` (la vieja `api.openrouteservice.org` se apagó en septiembre de 2026).

### 3. GitHub + Vercel
1. Subí la carpeta a un repo `vueltrack` en GitHub.
2. En Vercel: **Add New → Project** → importá el repo (sin framework, sin comando de build).
3. **Settings → Environment Variables** (Production y Preview):
   - `ORS_API_KEY` → la clave de OpenRouteService
   - `FIREBASE_API_KEY` → la misma `apiKey` de `js/firebase-config.js`
4. Volvé a publicar (Redeploy) para que tome las variables.

---

## Cómo funciona

- **Cuentas**: cada persona tiene su cuenta (mail o Google).
- **Trabajo solo**: sos organizador y fletero a la vez.
- **En equipo**: el que crea el equipo es organizador. Los demás se suman con el código (`VT-0000`) y entran como fleteros. Un organizador puede darle a otro el rol de organizador, y una persona puede tener los dos roles.
- **Organizador**: carga clientes, arma y reparte vueltas, ve todo el equipo.
- **Fletero**: ve su vuelta del día y marca cada parada.
- **Ordenar**: el orden lo calcula OpenRouteService respetando punto de salida, hora de salida, demora por parada, “recibe hasta” y urgentes.
- **Repartir**: por zona (cada uno su zona del mapa), parejo (cantidades parejas) o a mano. Tocando un pin en el mapa se pasa la parada a otro fletero.
- **Navegar**: cada parada se abre en Google Maps o Waze.
- **Ubicaciones**: si un pin cae corrido, se arrastra al lugar correcto o el fletero toca “Estoy en la puerta”. En los clientes habituales queda guardada para siempre.
- **Diseño**: solo modo oscuro, pensado para usar desde el celular.
- **Orden de la vuelta**: más conveniente, de la más cercana a la más lejana, de la más lejana a la más cercana o por horario de cierre (las que no tienen horario quedan al final). Las urgentes siempre primero. Desde Hoy se puede reordenar arrancando desde donde estás.
- **Navegar**: “Toda la vuelta” abre Google Maps con las próximas paradas (hasta 10 por tramo) o “Solo esta” para una sola. Waze va de a una.
- **Mi vehículo**: rinde y precio del combustible para calcular el gasto estimado de cada vuelta.

## Límites del plan gratis de OpenRouteService

- La cantidad diaria de cálculos y búsquedas figura en tu panel de account.heigit.org.
- Georef es gratis y sin clave. Nominatim (último respaldo) es gratis con uso moderado: hasta 1 búsqueda por segundo.
- Hasta 48 paradas por fletero en una vuelta (límite de 50 ubicaciones por cálculo).
- “Parejo” calcula todo junto hasta 3 fleteros y 48 paradas; con más, reparte por zonas parejas.

## Versiones

### v12.0 — Todo el día desde Inicio
- **Se saca "Preparar"**: todo pasa en Inicio. Arriba, el día con ‹ › para ir a mañana u otro día. Si hay destinos sin ordenar (o sin fletero), aparece **"Ordenar y salir"** (con varios fleteros, primero los reparte). La barra queda en Inicio, Clientes e Historial.
- **Perfiles por fletero**: los chips de "Salen hoy" son pestañas (Todos · Daniel · Martín · + Sumar). En el perfil de un fletero se ve su vuelta, su próxima, su mapa y sus números; lo que se agrega va directo a él. Sus opciones, en ⋯.
- **Viendo a Todos**: "Próxima de cada uno" con la próxima parada de cada fletero (sumar a uno ya no hace parecer que el otro terminó).
- **Hora de cierre bien visible**: etiqueta "Cierra 12:00" en Inicio, en la próxima parada y en Clientes; naranja si se llega con menos de 30 min y roja si se llega tarde.
- **No se pierden destinos** al agregar seguido o mientras se recalcula una ruta: cada cambio se guarda sobre la vuelta como está en ese momento.
- **Cerrar el día**: lo pendiente pasa a mañana (o al día que elijas) con un toque, y el resumen del día queda listo para mandar por WhatsApp.
- **Deshacer** después de borrar un destino (marcar hecho ya lo tenía).
- **Aviso en Inicio** cuando un fletero marca "Todavía no se pudo".
- **Aviso de destino repetido** al agregar un cliente o una dirección que ya está pendiente.
- **Inicio vacío con atajos**: los que les toca ese día, repetir una vuelta anterior (ayer o la semana pasada) y, en el perfil de un fletero, pasarle destinos.
- **"Va primero"**: en las opciones de un destino; queda primero en la vuelta de su fletero sí o sí.
- **Ubicación en vivo**: el fletero de un equipo la comparte sola mientras tiene destinos ese día (con el aviso a la vista para cortarla); quien organiza la ve en el mapa de Inicio.
- **Números del período en Historial**: por fletero (hechos, %, no se pudo, km), destinos por día y clientes donde más veces no se pudo.
- **Demora aprendida**: la app estima cuánto se tarda en cada cliente y, con 3 visitas o más, la usa al ordenar.
- **Equipo → "Cómo se calcula la vuelta"** suma la hora de salida habitual y el orden de las paradas.

### v11.4
- **Mapa de Inicio**: los destinos hechos salen del mapa, los pendientes se numeran de nuevo (1, 2, 3…) en el orden en que se van a hacer y el recorrido arranca desde el último hecho.
- **Agregar destino**: la pantalla completa se ve desde que se abre (no recién al elegir la dirección). Al elegir el cliente o la dirección se completan sus datos sin pisar lo que ya escribiste. El botón dice "Agregar retiro" o "Agregar entrega".

### v11.3
- **Agregar destino abre directo** la pantalla: Retiro/Entrega, el buscador ("Nombre o dirección del cliente") y, al elegir, el resto de los datos. Se sacó el menú intermedio.
- **Elegir de mis clientes con varios**: se tildan uno o varios. Con uno se completan sus datos (guía, nota, fletero); con varios se suman todos juntos, cada uno a su fletero.
- **Se sacó "Pegar varias direcciones"** (de Inicio y de Preparar): dejaba mucho margen de error.

### v11.2
- **Clientes · el + funciona como interruptor**: un toque lo suma a la vuelta de hoy (con su tipo habitual, asignado al fletero que corresponde y metido en su ruta); otro toque en el tilde lo saca (si todavía no se hizo).
- **Clientes · "Van seguido y no son clientes"**: las direcciones sueltas que se cargaron 3 días o más en el último mes aparecen arriba para guardarlas como clientes con un toque (o descartarlas).

### v11.1
- **Guía de uso actualizada** a cómo se trabaja ahora: Preparar una vez por día, ajustes de la vuelta en Equipo (volver al punto de salida, demora por parada y pausa), el resto del día desde Inicio, Buscar en Maps con la app que elijas, y "Todavía no se pudo".

### v11.0 — Todo el día desde Inicio
- **"Armar" pasa a llamarse "Preparar"** (la salida del día). Se usa para la primera vuelta o para dejar listo otro día; todo lo que pasa después se hace desde Inicio.
- **Agregar destino (Inicio) es un menú**: *Un destino*, *Varios clientes* (tildando) o *Pegar varias direcciones*. Cada uno con Retiro/Entrega arriba. Los nuevos se asignan solos al fletero que corresponde y entran en su ruta.
- **Tocando un fletero en "Salen hoy"**: Pasarle destinos, **Hora y punto de salida** (recalcula sus horarios sin cambiarle el orden), **Vehículo y carga de hoy** y No sale hoy.
- **Avisos en rojo en Inicio**: los destinos que el fletero asignado no puede llevar (vehículo o mercadería), para reasignarlos.
- **Ajustes de la vuelta a Equipo**: vuelvo al punto de salida, demora por parada y pausa ("Cómo se calcula la vuelta"). En Preparar quedan salgo desde, hora de salida y orden.

### v10.0
- **Hojas con opciones, prolijas en toda la app**: "¿Con qué app?" (Buscar en Maps) ahora muestra cada app con su descripción y un ícono chico. Se arregló lo mismo en "Orden de las paradas" (Reordenar), que también tenía íconos gigantes.
- **Red de seguridad**: ningún ícono dentro de un botón, link u opción puede agrandarse solo. Se revisaron todas las hojas de opciones (orden, apps de mapas, opciones del destino, reasignar, otro día, todavía no se pudo, sumar fletero, pasar destinos, agregar y editar destino) en celular y compu.

### v9.9
- **Inicio**: "Toda la vuelta" y "Mandarle el recorrido a X por WhatsApp" van debajo de Reordenar / Editar vuelta (uno por fletero). En la próxima parada quedan solo Buscar en Maps, Mandar este destino por WhatsApp, Entregado/Retirado y Todavía no se pudo.
- **Mapa de Inicio arreglado**: al abrirlo se veían flechas gigantes porque el estilo del mapa llegaba tarde. Ahora el estilo viene con la página y el mapa se arma recién con el desplegable abierto.
- **Computadora**: botones un poco más chicos y avisos centrados al lado del menú.
- **Sumar fletero con salida**: al sumarlo se elige de dónde sale (queda como su punto de salida) y a qué hora sale ese día. Su ruta se arma desde ese punto y a esa hora (si la hora ya pasó, desde ahora).

### v9.8
- **Inicio · "Salen hoy"**: tocando un fletero aparecen "Pasarle destinos" y **"No sale hoy"**. Con "No sale hoy" se saca de la vuelta del día (no del equipo): sus destinos pendientes se reparten por zona entre los demás y, si la vuelta estaba ordenada, se recalculan sus rutas. Lo que ya hizo queda en el historial.
- **Agregar destino · "Elegir de mis clientes"**: además de buscar escribiendo, se abre la lista de clientes (con filtro) y se elige con un toque.
- **Inicio · mapa desplegable** debajo de "Salen hoy", cerrado de entrada: al abrirlo muestra los destinos de hoy con el color de cada fletero (para ver distancias o moverse por el mapa). Tocando un destino se abren sus opciones. El mapa se carga recién al abrirlo, así Inicio sigue rápido.
- **Botones del destino** (próxima parada, detalle y modo manejo), solo estos: *Toda la vuelta*, *Mandarle el recorrido a X por WhatsApp*, *Buscar en Maps* y *Mandar este destino por WhatsApp*. Se sacaron "Solo esta", Waze, Llamar y Avisar.
- **Buscar en Maps** pregunta con qué app abrir (Google Maps, Waze o Mapas de Apple) y se puede dejar una fija ("Abrir siempre con esta app"). Se cambia en Mi perfil → Navegación.
- **Un solo botón de hecho**: si es entrega, "Entregado"; si es retiro, "Retirado".
- **"Todavía no se pudo entregar/retirar"**: qué pasó (no estaba, cerrado, rechazado, no llegué, otro) y qué se hace: *más tarde hoy* (va al final), *otro fletero*, *otro día* o *dejarlo así*. El fletero de equipo puede dejarlo para más tarde o avisar; reasignar y pasar de día lo decide quien organiza.

### v9.7
- **Menú lateral (compu)**: Inicio, Armar y Clientes fijos arriba; Historial en su propia sección; "Tu trabajo", "Tu cuenta" y "Ayuda" se despliegan (se recuerda cuáles dejaste abiertos). Más aire entre íconos, iniciales y nombre.
- **Inicio · "Salen hoy"**: tarjeta compacta con los fleteros del día (color, nombre y cuántos destinos les quedan) y "+ Sumar fletero". Tocando un fletero le pasás destinos; "Pasar destinos" arriba a la derecha.
- **Sumar fletero**: cada fletero del equipo se ve con su nombre y un botón chico "Sumar" (antes se veía un "+" gigante que tapaba el nombre).

### v9.6
- **Fletero habitual, sin obligar días**: en cada cliente, "Fletero habitual" + "¿Cuándo va?": *Cuando lo pido* (no aparece solo; cuando lo cargás se le asigna a ese fletero si sale y puede llevarlo), *Días marcados* o *Todos los días*. Los que ya tenías sin días quedan en "Cuando lo pido" (antes contaban como todos los días).
- **Un fijo que borrás no vuelve**: si sacás de la vuelta un destino fijo, ese día ya no se ofrece en "Cargar los fijos de hoy". Y el botón tiene "Hoy no" para no cargar ninguno ese día.
- **Sumar fletero desde Inicio**: para cuando de la nada sale otro. Elegís uno del equipo o uno nuevo (solo por hoy o frecuente) y enseguida tildás qué destinos se lleva de los otros: la app ya trae tildados los que le quedan por zona. Si la vuelta estaba ordenada, se arma su ruta y se recalcula la de los demás.
- **Pasar varios**: en Inicio, tildás varios destinos pendientes y se los pasás juntos a otro fletero (los retiros con su entrega viajan juntos).
- **Computadora**: un solo menú lateral fijo con todo: Inicio, Armar, Clientes e Historial arriba, después Fleteros, Tipos de bultos, Equipo, tu cuenta, ayuda y Cerrar sesión. Ya no hay ☰ ni barra de abajo en la compu. En el celular queda igual.

### v9.5
- **Retiro o Entrega, bien visible**: botones grandes de color (Retiro azul ↑, Entrega verde ↓). En Armar se elige una vez arriba ("¿Qué estás cargando?") y vale para todo lo que agregues; se recuerda la última elección. En la lista, un toque en la etiqueta lo cambia. En Inicio cada destino muestra su etiqueta de color.
- **Agregar destino con más datos** (todos opcionales): N° de guía o remito, contacto, teléfono, nota para el fletero y urgente. La guía se ve en Inicio, en el detalle, en el historial, en la hoja de ruta y en el Excel.
- **Un solo botón para avanzar en Armar: "¡Vamos!"**. Con varios fleteros lleva a repartir (ahí se divide por zona, parejo o a mano); con uno, ordena y va a Inicio. Se sacaron "Dividir por zona" y "Repartir entre fleteros", que hacían lo mismo.
- **Editar después de armar**: en Inicio, "Editar vuelta" (vuelve a Armar con ese día) y, tocando un destino, "Editar datos" sin desarmar el orden.

### v9.4
- **Buscar localidad** (zona de trabajo y bienvenida): si el servicio oficial (Georef) no responde o no encuentra, ahora prueba con Google y después con OpenStreetMap. Escribir "bahia blanca" sin tilde funciona. Si falla la conexión lo dice, en vez de "No encontramos esa localidad".

### v9.3
- **Destinos fijos por fletero**: en cada cliente, "Destino fijo de [fletero]" + Entrega o Retiro + los días (sin días = todos). En Inicio y en Armar aparece **"Cargar los fijos de hoy (N)"**: con un toque quedan cargados en la vuelta de cada fletero (si ya estaba ordenada, entran en su ruta donde menos desvío agregan). A mano solo se suman los destinos que no son fijos. En Clientes y en Fleteros se ve de quién es fijo cada uno.

### v9.2
- **Tipos de bultos** (menú lateral): el único lugar donde se crean, renombran o borran (ej.: Tubos de GNC). "General" está siempre. Al renombrar o borrar se actualizan fleteros y clientes. Ya no se pueden escribir tipos sueltos en otras pantallas (evita "tubos" y "Tubos GNC" como cosas distintas).
- **Fletero**: "Qué tipos de bultos lleva", todos tildados de entrada; se destilda lo que no lleva.
- **Cliente**: desplegable "Tipo de bulto habitual" (General de entrada) y "+ Otro tipo" si mezcla. **Destino**: cantidad de bultos + tipo.
- **Candado**: en Armar, las paradas que su fletero no puede hacer quedan en rojo con el motivo y un aviso arriba. Al "Confirmar y mandar", si hay alguna, la app frena y ofrece "Resolver en Armar"; mandarla igual pide una segunda confirmación.

### v9.1
- **Bultos con su mercadería**: en cada cliente (bultos habituales) y en cada destino se carga cantidad y tipo (ej.: 2 Tubos de GNC + 3 General). De ahí salen solos el total de bultos (capacidad del vehículo) y la mercadería, que se cruza con lo que NO lleva cada fletero: la app no se lo asigna y, si nadie de los que salen puede, avisa. Se ve en las filas ("5 bultos: 2 Tubos de GNC, 3 general"), en el detalle, en Modo manejo y en la hoja de ruta.

### v9.0
- **Fleteros** (menú lateral, solo quien organiza): lista de fleteros con su vehículo (moto, auto, utilitario, camioneta, furgón/combi, camión), modelo/patente, capacidad, mercadería que no lleva, punto de salida, frecuente o solo por hoy, invitar por WhatsApp y quitar. También los **tipos de mercadería** (agregar, cambiar nombre, borrar).
- **Vehículo que necesita** cada cliente o destino (cualquiera, utilitario o más, furgón/combi o más, camión). La app solo le asigna esas paradas a quien sale con un vehículo que alcanza; en Armar → "Vehículo y carga de cada uno" se elige en qué sale cada uno ese día.
- **Destinos nuevos en una vuelta ya ordenada** (desde Armar o "+ Agregar destino" en Inicio): entran en la ruta del fletero donde menos desvío agregan; el orden queda guardado al instante y después se recalculan los horarios.
- **Cambiar contraseña solo por correo**; botón para mandar el correo de confirmación de cuenta; al crear la cuenta se manda solo. Correos de Firebase en español.
- **Contacto**: "Escribinos: vueltrack@gmail.com" en el menú.

### v8.1
- **Rutas sin depender de OpenRouteService**: el diagnóstico mostró que desde Vercel no responde ninguno de sus servicios (optimizador, trazado ni matriz: todos sin respuesta a los 9 s). Ahora:
  - Mientras se espera al optimizador (7 s como máximo), se piden en paralelo los tiempos por calle a **OSRM** (servidor público gratuito, sin clave).
  - Si el optimizador no responde, la app ordena con esos tiempos reales por calle y pide el trazado a OSRM (y, si no, a OpenRouteService).
  - Si OpenRouteService falla, no se lo vuelve a esperar por 10 minutos (también en la búsqueda de direcciones).
  - Solo si ningún servicio de mapas responde, el orden es aproximado por distancia (y la app lo avisa).
- /api/diagnostico también prueba OSRM.

### v8.0
- **Hoja de ruta en PDF que funciona en el celular**: el PDF se arma en el teléfono (jsPDF, se descarga la primera vez) con el diseño de la app y se comparte (WhatsApp, Archivos, Imprimir) o se descarga. Antes usaba "imprimir", que no existe en la app instalada en iPhone.
- **Armar → "Dividir por zona"** ahora es un botón grande y visible debajo de "¿Quiénes salen?".
- **Orden propio con tiempos reales por calle**: si el optimizador (VROOM) falla, se usa la matriz de tiempos de OpenRouteService (otro servicio) para ordenar; si tampoco responde, se estima. Si el optimizador falla, durante 10 minutos no se lo espera de nuevo.
- **/api/diagnostico**: prueba cada servicio de OpenRouteService (optimizador mínimo, con trazado y completo, trazado y matriz) y muestra qué responde cada uno.

### v7.9
- **Ordenar ya no depende de que OpenRouteService responda**: si su optimizador falla ("There was a problem proxying the request") o tarda (antes terminaba en HTTP 504), el servidor ordena con un método propio (la más cercana + mejora 2-opt; reparto parejo por sectores respetando lo que no lleva cada uno; urgentes primero y retiro antes que su entrega). Los horarios salen del trazado de OpenRouteService y, si tampoco responde, se estiman. La app avisa que el orden es aproximado.
- Cada pedido a OpenRouteService tiene tiempo máximo (8 s el optimizador, 5 s el trazado), para no llegar al límite de Vercel.

### v7.8
- Al ordenar, los destinos **sin ubicación en el mapa** ya no hacen fallar el cálculo: se ordena el resto y esos quedan al final, con aviso.
- Cuando no se puede ordenar, la app dice **el motivo real** (sin conexión, falta o error de la clave ORS_API_KEY, punto de salida, destinos sin ubicación, o el detalle que devuelve OpenRouteService).
- Ordenar desde Armar también conserva quiénes salen, qué lleva cada uno y lo ya marcado.

### v7.7
- **Repartir → "Confirmar y mandar las vueltas"** ya no queda bloqueado: si no se calculó el reparto, lo calcula y manda en un solo toque. Si el recorrido no se puede calcular, explica por qué y ofrece "Mandar sin ordenar" (cada fletero ve sus paradas igual).
- Al mandar se conservan quiénes salen, qué lleva cada uno, la pausa y lo ya marcado.

### v7.6
- **Lo marcado ya no vuelve a pendiente**: cómo le fue a cada parada se guarda aparte (`vuelta.marcas`), con un cambio chico que queda en el celular aunque se salga de la pantalla o no haya señal, y que no pisa lo que marcó otro. Si el servidor rechaza un guardado, aparece un aviso. **Hay que volver a publicar `firestore.rules`.**
- **Interruptores clásicos** (redondos, con la perilla visible también en iPhone).
- **Punto de salida por fletero**: en Equipo → tocar al fletero → "Sale desde". Si no tiene, sale del punto del equipo. Se usa al ordenar y al sumar destinos.
- **Mi perfil** sin "Contraseña y forma de ingreso" ni "Cerrar sesión" (quedan en el menú).
- **Hoja de ruta en PDF con el diseño de la app**: fondo oscuro, tarjetas por fletero y estados en color.
- **Hechas hoy** es un desplegable verde, cerrado de entrada.
- **Agregar destino**: "Recibe desde" y "Cierra (tope)".
- **Inicio abre al instante**: muestra la última pantalla guardada mientras carga la real (al publicar otra versión, subir `data-version` del `<main>` en index.html).

### v7.5
- **Arreglo del tilde verde**: al tocarlo, la fila se pinta de verde y sale de la ruta en el momento (pasa a "Hechas hoy"), sin esperar al servidor. Si el guardado falla, vuelve a su lugar y avisa el motivo. Además, un dato vacío ya no puede hacer fallar un guardado.
- **Inicio más simple**: arriba "Agregar destino", después la próxima parada, la ruta y "Hechas hoy". Los números del día, compartir ubicación y los avisos quedan al final.
- **Cada destino**: el tilde para marcarlo, y tocando la fila se abre una sola hoja con todo: Entregado / Retirado, No se pudo, Maps, Waze, Llamar, Reasignar, Otro día y Borrar. Deslizando a la izquierda, Borrar.

### v7.4
- **Inicio: deslizar un destino a la izquierda** muestra tres acciones: **Reasignar** a otro fletero (respeta lo que lleva cada uno y lo mete en su ruta donde menos desvío agrega, recalculando los horarios de los dos), **Otro día** (mañana, pasado o una fecha, con motivo opcional) y **Borrar** (con confirmación). Solo para quien organiza o el independiente.
- **Quien organiza ya no sale por defecto**: si también es fletero, no se lo cuenta entre los que salen ni se le asignan paradas, salvo que se lo elija en "¿Quiénes salen?", ya tenga paradas ese día o sea el único fletero. En Inicio, la próxima parada ya no muestra la suya primero.

### v7.3
- Cada destino nuevo arranca como **Retiro** (en Armar, "+ Agregar destino", clientes, listas pegadas y editar destino). Se cambia a Entrega con un toque.

### v7.2
- **Historial con hoja de ruta**: períodos Hoy (predeterminado), Esta semana, Este mes, Elegir fecha (un día, rango de fechas o meses) y Todos, más filtro por fletero. Cada día muestra todos los destinos por fletero: qué se hizo, a qué hora, motivo y quién lo marcó. "Imprimir hoja de ruta" baja en PDF exactamente lo elegido; también se comparte por WhatsApp o se exporta a Excel. Hoy se actualiza solo.
- **Inicio**: cada parada pendiente tiene un ✓ para marcarla con un toque (con "Deshacer"). Al marcarla sale de la ruta y pasa a "Hechas hoy", más abajo, en verde (las que no se pudieron, en rojo). La próxima parada tiene Entregado / Retirado.
- **Inicio**: "Agregar destino" es una barra naranja del ancho de la pantalla. El mapa ya no está en Inicio.
- **Armar**: mapa con las paradas de cada fletero (tocar un pin abre el destino) y, el día de hoy, dónde está cada fletero.
- **Entregado y Retirado**: dos botones uno al lado del otro en la parada, Modo manejo e Inicio (campo `realizado`).
- Un cliente ya visitado se puede volver a sumar el mismo día (cuenta como otra visita); solo se evita duplicarlo mientras está pendiente.

### v7.0
- **Tipos de carga**: catálogo del equipo (ej.: "Tubos de GNC"). Cada parada indica lo que lleva (los clientes pueden tener una carga habitual).
- Cada fletero tiene lo que no lleva habitualmente (desde Equipo o al agregarlo). En Armar, "Qué lleva cada uno" permite cambiarlo solo para ese día.
- La sugerencia y el reparto por zona asignan cada parada a alguien que la pueda llevar. Si se asigna a mano a quien no la lleva, se pide confirmación y la parada queda fija con él.
- Al repartir parejo, el optimizador también respeta los tipos de carga.
- **Inicio → "+ Destino"**: suma destinos a una vuelta ya armada. Sugiere el fletero, lo ubica donde menos desvío agrega y recalcula los horarios.
- Los botones responden al instante: el cambio se ve enseguida y, si después falla al guardarse, aparece un aviso. Armar, Clientes, Manejo, Parada, Repartir y Mi vehículo se actualizan solos cuando cambia el equipo (por ejemplo, al agregar un fletero).

- Cambios chicos: v1.1, v1.2…  Cambios grandes: v2.0.
- Al publicar una versión nueva, cambiá `VERSION_APP` en `js/firebase-config.js` y `VERSION` en `sw.js` para que los celulares bajen lo nuevo.

### v6.2
- Agregar fletero: con el nombre alcanza; celular y vehículo opcionales. “Fletero frecuente” lo deja guardado para los próximos días; si no, es solo para ese día (se limpia solo a la semana). La invitación a usar la app queda como opción aparte, con su nombre y a su celular.

### v6.1
- Vista de computadora (960 px o más): menú fijo a la izquierda, Inicio con el mapa al lado de la lista, Armar en dos columnas (cargar | paradas) y las hojas como ventanas centradas.
- Armar: “Borrar todo” para descartar la vuelta del día entera (con confirmación).
- Menú lateral solo en Inicio; se abre deslizando desde el borde izquierdo y se cierra deslizando hacia la izquierda. En las demás pantallas, solo el botón de volver.
- Armar → “¿Quiénes salen este día?” → “+ Agregar fletero”: invitar por WhatsApp (link con el código, se completa solo al crear la cuenta) o cargar un fletero sin la app. Si trabajabas solo, pasa a equipo.
- Fleteros sin la app: se les asignan paradas igual y desde Inicio se les manda el recorrido ordenado (con horarios y links de Google Maps) por WhatsApp.

### v6.0
**Perfiles bien separados**
- Fletero independiente (trabaja solo, maneja sus vueltas), Organizador (asigna, sin vehículo), Organizador y fletero, Fletero de equipo (ve lo asignado y marca cómo le fue).
- El fletero de equipo no puede sumar, sacar, mover, reordenar ni pasar paradas a otro día; reporta "no se pudo" con motivo y decide quien organiza. Reforzado en firestore.rules (no puede cambiar la cantidad de paradas ni el recorrido).
- Nueva página Mi perfil (/pages/perfil.html): datos, tipo de perfil, rol, vehículo y cuenta. Reemplaza "Mis datos" del menú.

**Buscador**
- Google Text Search: nombre del lugar + calle + ubicación exacta en un solo pedido (como Google Maps). Lo elegido se guarda como lugar del equipo.
- Sin etiquetas técnicas: solo "Cliente" y "Guardado"; "Google Maps" chiquito abajo (lo exige Google).

**Otros**
- Sugerencia en Armar: direcciones que se repiten (3 días en el último mes) y no son clientes → "Agregar a clientes" con un toque.
- Más rápida: la app se guarda entera en el celular por versión (abre al instante), Firebase y el mapa también; pantalla de carga más corta; el equipo empieza a cargar sin esperar el perfil.
- Barra de abajo más grande y con más margen.
- firestore.rules cambió: volver a publicar.

### v5.2
- Service worker: todo va primero a internet (la copia guardada es solo para sin señal). Antes podía mezclar una pantalla nueva con scripts viejos (barra vieja, Inicio vacío). Al activarse una versión nueva, la app se recarga sola una vez.
- Barra de abajo: ya no flota; va al final de la pantalla y pegada al borde (arreglo para iPhone con la app instalada).
- Buscador: cada resultado de Google lleva la etiqueta “Google” y abajo dice de dónde salen los resultados (Google Maps u OpenStreetMap).
- Mis datos: nombre, teléfono y rol (organizo / salgo a repartir). Se quitó la sección de rol de Equipo.
- Armar: se quitó “Cargar solos los clientes de cada día”.

### v5.1
- Inicio y Hoy en una sola pantalla: saludo y avisos arriba, después el mapa, la próxima parada y la lista. La barra queda: organizador Inicio, Armar, Clientes, Historial; fletero Inicio, Manejo, Historial.
- Ordenar a mano arrastrando (Reordenar → “A mano, arrastrando”): se recalculan los horarios en ese orden.
- Funciona sin señal: marcar paradas, reprogramar y comprobantes se guardan en el celular y se envían al volver la conexión. Aviso “Sin señal” abajo.
- Buscador con Google Places (API nueva) si está la variable GOOGLE_MAPS_API_KEY en Vercel. Para gastar menos: primero tus clientes y lugares guardados (sin consultar a Google), la ubicación se pide recién al elegir, y lo elegido queda guardado para la próxima. Si Google falla o no está configurado, siguen los buscadores gratuitos.
- Archivos eliminados: pages/hoy.html, js/hoy.js.
- Barra de abajo más baja (menos espacio bajo los botones) y aparece al instante al cambiar de pantalla (js/nav.js).
- Orden de la barra del organizador: Inicio, Hoy, Armar, Clientes, Historial.
- Búsqueda que aprende: lo marcado en el mapa, con “Estoy acá”, pegado desde Google Maps o con el pin corregido queda guardado como lugar del equipo y aparece primero la próxima vez.
- En toda búsqueda: “Marcar en el mapa” y “Estoy acá”. Se pueden pegar coordenadas o links de Google Maps (también los cortos de “Compartir”).
- Los clientes y lugares guardados se encuentran por palabras (“RN 3 km 696” encuentra “Ruta Nacional 3 Km 696”).
- Equipo: sección “Tu rol” para que el organizador cambie el suyo (el fletero organizado por otro no puede).
- Armar: texto más claro para “Cargar solos los clientes de cada día”.
- Firestore: reglas nuevas para equipos/{id}/lugares (volver a publicar firestore.rules).

### v5.0
- Scroll: el fondo queda fijo; solo se desplaza el contenido. Con una hoja, el menú o un aviso abiertos, la pantalla de atrás no se mueve.
- Barra de abajo nueva. Organizador: Inicio, Armar, Hoy, Clientes, Historial. Fletero: Inicio, Hoy, Manejo, Historial. Equipo pasa al menú ☰ y al Inicio.
- Botón para volver en todas las pantallas.
- Pantalla de carga al entrar: el punto del logo recorre la línea.
- Se quitó el cotizador de fletes y el cálculo de gasto (rinde y precio). Mi vehículo queda con datos, capacidad, vencimientos y service.
- Perfil solo organizador (sin vehículo): se elige en el onboarding y desde Equipo.
- Armar: “¿Quiénes salen este día?” y cada destino nuevo se asigna solo al fletero de esa zona (se puede cambiar tocando el nombre). Botón “Dividir por zona”.
- Armar: “Elegir clientes” abre la lista completa con buscador para sumar varios de una.
- Clientes: nombre siempre en mayúsculas, sin repetidos y sin doble guardado. Se quitó “Bultos habituales”.
- Búsqueda: esquinas (“Alsina y Chiclana”) y rutas con kilómetro (“Ruta 3 km 696”).
- Archivos eliminados: pages/cotizar.html, js/cotizar.js, css/cotizar.css, js/consumos.js.

### v4.0
**En la calle**
- Resultado de cada parada: Entregado, No estaba, Rechazado u otro motivo. Opción de pasarla a otro día (se suma pendiente a esa vuelta).
- “Avisar que voy”: WhatsApp al cliente con hora estimada y link de seguimiento (página pública /pages/seguimiento.html, sin cuenta).
- Notas fijas y horario en que recibe (desde / hasta) por cliente y por parada.
- Modo manejo (/pages/manejo.html): una parada por vez, botones grandes y pantalla siempre encendida.
- Comprobante de entrega: foto comprimida y firma en pantalla (se guardan en Firestore, sin Storage).

**Carga de la vuelta**
- Los clientes que les toca ese día se suman solos al abrir un día vacío (se puede apagar).
- Repetir una vuelta anterior.
- Pegar varias direcciones de una (una por renglón).
- Retiro y entrega: una parada de retiro se vincula a su entrega; el orden respeta que primero se retira.
- Pausa de la jornada (almuerzo) incluida en el cálculo de horarios.
- Bultos por parada y capacidad del vehículo al ordenar.

**Negocio**
- Cotizador de fletes: km, tiempo, combustible, amortización, tu hora, peajes y ganancia. Presupuesto por WhatsApp o PDF.
- Historial: días, entregas, km, tiempo y gasto por período y por fletero. Exporta a Excel (CSV) y PDF.

**Equipo y vehículo**
- Ubicación en vivo: cada fletero elige compartirla; el organizador la ve en el mapa de Hoy.
- Vencimientos (VTV, seguro, patente, etc.) y service por km con avisos en Inicio.

**Firestore**: hay reglas nuevas (seguimiento, ubicaciones, comprobantes y vueltas creadas por fleteros). Hay que volver a publicar firestore.rules.

### v3.1
- La parte superior respeta la zona de la hora y la batería del iPhone (también con la app instalada).
- Mapa con OpenStreetMap en versión oscura: sin clave y gratis (CARTO pasó a pedir clave).
- Mi vehículo: rinde aproximado según el modelo, tipo y combustible, con botón Usar.
- Calculadora de amortización: valor del vehículo, años de uso, reventa, km por año y mantenimiento anual.
- Se guarda la fecha del último precio cargado.
- Onboarding: el rinde se completa solo al escribir el modelo.

### v3.0
- Ingreso: “Recordar mis datos en este celular” (guarda el correo y mantiene la sesión) y botón para ver u ocultar la contraseña.
- Instalar como app: en Android/Chrome abre el cartel de instalación; en iPhone muestra los pasos (Compartir → Agregar a pantalla de inicio). Está en Inicio, en el menú y al final del onboarding.
- Guía de uso para nuevos: se muestra sola la primera vez y queda en el menú.
- Onboarding completo: nombre y teléfono, modo de trabajo, zona (provincia y localidad), punto de salida, jornada (hora de salida, demora por destino, volver) y vehículo.
- Búsquedas: priorizan la localidad cargada, después la provincia, y descartan otras provincias si hay resultados en la tuya.
- Zona de trabajo y punto de salida editables desde Equipo (organizador).
- Menú hamburguesa a la izquierda; el panel sale desde la izquierda.
- Reglas de Firestore: cada integrante puede guardar su teléfono (hay que volver a publicarlas).

### v2.3
- Corrige la búsqueda de comercios: Photon marca muchos comercios como “casa” y se estaban descartando. Photon y OpenRouteService se consultan a la vez.
- Destinos: botones para editar (nombre, dirección, pin, teléfono, horario de cierre, nota, urgente) y eliminar, en Armar y en la pantalla de cada parada.
- Inicio queda solo en la barra de abajo (ícono de casa). Arriba a la derecha, menú desplegable con Mis datos, Seguridad (cambiar contraseña), Mi vehículo, Equipo, Clientes y Cerrar sesión.
- Textos de ayuda formales y simples en todos los campos.

### v2.2
- Búsqueda de comercios y empresas por nombre (ej. “Ferretería Don Luis”), además de calle y altura. Usa OpenRouteService, Photon, Nominatim y Overpass (todo OpenStreetMap, gratis).
- Las sugerencias muestran primero tus clientes habituales que coinciden, después los lugares y al final las calles.
- Al elegir un comercio, la parada queda con el nombre del negocio y su dirección.
- Límite: solo aparecen los comercios cargados en OpenStreetMap. Los que no estén, guardalos como clientes habituales.

### v2.1
- Nueva estructura de carpetas: `pages/` para las pantallas, `styles.css` en la raíz y `css/` con los estilos de cada pantalla.
- `vercel.json` redirige las direcciones viejas (ej. `/hoy.html`) a `/pages/`.

### v2.0
- Solo modo oscuro y ajustes para celulares chicos.
- Pantalla principal (Inicio) con botón de menú en todas las pantallas. La vuelta del día pasa a `hoy.html`.
- Orden de las paradas: conveniente, cerca → lejos, lejos → cerca o por horario de cierre. Reordenar desde Hoy, opcionalmente desde tu ubicación.
- Navegar toda la vuelta en Google Maps (de a 10 paradas) o una sola parada.
- Mi vehículo: consumo, precio del combustible y gasto estimado por vuelta.
- Salgo desde: opción “Usar mi ubicación actual”.
- Hora de salida: arranca en la hora actual y se puede cambiar.
- Reglas de Firestore actualizadas (hay que volver a publicarlas).
- Se elimina `js/tema.js`.

### v1.2
- Las direcciones se buscan primero en **Georef** (servicio oficial de direcciones de Argentina, datos.gob.ar), que ubica la altura sobre la cuadra. Busca dentro del partido del punto de salida.

### v1.1
- Búsqueda de direcciones más robusta: si OpenRouteService no encuentra “calle + altura”, prueba con su búsqueda completa y después con Nominatim (OpenStreetMap).
- Si la altura exacta no está en el mapa, la dirección se carga como aproximada y se abre la parada para ubicar el pin en la puerta.

### v1.0
Primera versión: cuentas, trabajo solo o en equipo, roles, clientes habituales, armar y ordenar la vuelta, repartir entre fleteros, modo fletero, modo claro y oscuro, app instalable.
