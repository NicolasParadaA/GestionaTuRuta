# Historia 1 — Fletes por fecha y actualización progresiva

**Estado:** historia implementada y verificada. Los tres criterios de aceptación están probados por la suite E2E (17 pruebas en verde en `Frontend/e2e/`, re-ejecutadas en Windows el 07/12/2026). Se trabajó test-first con la dinámica de `/pair`.

## Historia

Como camionero, quiero registrar y consultar mis fletes por fecha, pudiendo guardarlos incompletos y actualizarlos durante el viaje, para llevar el control de cada flete desde la carga hasta su término.

## Criterios de aceptación

- [x] **CA1.** **Dado** que estoy registrando un flete, **cuando** lo guardo con campos vacíos, **entonces** queda disponible en “Mis fletes” con la información ingresada, sin exigirme completar el resto.
- [x] **CA2.** **Dado** que tengo fletes guardados en este navegador, **cuando** recargo o vuelvo a abrir la aplicación y consulto “Mis fletes”, **entonces** recupero sus datos y los fletes con fecha aparecen del más reciente al más antiguo.
- [x] **CA3.** **Dado** un flete incompleto guardado, **cuando** lo abro, completo o corrijo información y guardo, **entonces** ese mismo flete conserva los cambios sin crear un duplicado.

Los casilleros indican verificación de la implementación, no aprobación de la especificación.

Incluye los datos principales: fecha, guía, origen, destino, producto, kilos, horas de salida y llegada, y observaciones.

## Plan aprobado

- Preparar la aplicación con React, TypeScript, Vite y Tailwind CSS, usando los tokens de `design/system.md`.
- Implementar el inicio con “Nuevo flete” y “Ver mis fletes”, respetando el diseño aprobado.
- Conectar el formulario, el listado y la edición con el guardado local.
- Verificar creación incompleta, recuperación al recargar y actualización mediante pruebas.
- Revisar visualmente el resultado en mobile y desktop.

## Fuera de alcance

- Autenticación y recuperación real de contraseña.
- Backend, respaldo, sincronización y funcionamiento sin conexión.
- Abonos, gastos, saldo y combustible: corresponden a las siguientes historias.
- Cálculo de km/L y reglas obligatorias para finalizar un flete.

## Decisiones aprobadas

- Guardado en este navegador para el primer prototipo: los fletes se conservan al recargar, pero no se comparten entre dispositivos ni cuentan con respaldo. Borrar los datos del navegador puede eliminarlos.
- Los fletes sin fecha se muestran al final del listado, bajo **“Fecha por completar”**, sin asignarles una fecha automáticamente.
- Referencias visuales: `design/trucker-notebook/06-material-mobile.html` para mobile y `design/trucker-notebook/07-material-desktop.html` para desktop, en Material Design 3. `04` y `05` quedan como referencia histórica del lenguaje visual anterior. El diseño del login está en `design/login/` (versión MD3 en `03` y `04`), sin autenticación real dentro de esta historia.

## Decisiones posteriores (29/11/2026)

- **Sin migración de framework.** Se evaluó TanStack Start (1.0 estable el 13/10/2026) frente a Next.js y se decidió seguir con **Next.js 16 + React + TypeScript**, que es lo que ya está montado en `Frontend/gestiona-tu-ruta`. La comparación completa y sus motivos quedan en memoria del proyecto. **(Superado el 30/11/2026: ver «Decisiones posteriores (30/11/2026)». El scaffold Next.js se eliminó y el stack pasó a Vite + Tailwind + Express.)**
- **Avance sin pruebas.** Los tests se implementan más adelante, cuando el usuario ya entienda el código y los componentes.
- **Se revirtió el intento P1** (páginas `/nuevo` y `/fletes`, test E2E y adaptación de `app/page.tsx`) para volver al estado inmediatamente anterior al código. El intento quedó archivado en `odd/archive/intento-p1-nextjs.patch`; su stash se descartó el 30/11/2026 y su scaffold Next.js se eliminó.
- **Base del avance: el diseño ya aprobado** en `design/trucker-notebook/04-progressive-trip-list.html` (mobile) y `design/trucker-notebook/05-desktop-trip-workspace.html` (desktop). **(Superado el 30/11/2026: la base vigente es `06-material-mobile.html` y `07-material-desktop.html` en Material Design 3; `04` y `05` pasan a histórico.)**
- **Sistema de componentes pendiente.** Material Design 3 con `m3you` está en evaluación y la decisión queda para después; por eso los componentes nombrados en el plan aprobado (Mantine, Módulos CSS) no rigen hoy. **(Resuelto el 30/11/2026: se adopta Material Design 3 con tokens propios en `design/system.md`, sin librería. `m3you` queda descartado.)**

## Decisiones posteriores (30/11/2026)

- **Reinicio del repositorio.** Se versionaron `plan.md`, `backlog.md` y `design/`; se eliminó el scaffold Next.js `Frontend/gestiona-tu-ruta`; el intento P1 quedó archivado en `odd/archive/intento-p1-nextjs.patch` antes de descartar su stash. El trabajo arranca de nuevo bajo `odd/tasks/reinicio-md3-vite-express.md`.
- **Stack definitivo.** `Frontend/` con React + TypeScript + Vite + Tailwind CSS. `Backend/` con Express + TypeScript. Ambas carpetas con `strict: true`. Mantine, Módulos CSS, `m3you` y Material Tailwind quedan descartados.
- **Material Design 3 antes del scaffold.** Se generó `design/system.md` con los tokens MD3 y dos artboards nuevos: `design/trucker-notebook/06-material-mobile.html` y `07-material-desktop.html`, más el login en `design/login/03` y `04`. Los artboards 01–05 y el login 01–02 se conservan como histórico. El rediseño recupera lo que 04/05 habían reducido a filas estáticas: formulario propio de abono del jefe, formulario propio de gasto general y cierre de saldo por día.
- **El backend existe como carpeta, no como funcionalidad de esta historia.** «Fuera de alcance» sigue describiendo la Historia 1: el primer prototipo persiste en el navegador. `Backend/` se crea vacío de lógica de dominio y el prototipo no lo consume todavía.

## Lista de pruebas propuesta para /pair

**Activa desde el 02/12/2026.** El usuario aprobó test-first: cada folio se escribe antes de su código, se observa RED y luego se implementa el mínimo. Nombres y nivel de prueba. Todavía no hay pruebas ni código de la aplicación escritos. Las pruebas de interfaz deben usar un contexto de navegador aislado, sin datos personales.

| ID | Nombre de la prueba | Dónde se verifica | Cobertura |
| --- | --- | --- | --- |
| P0 | El inicio ofrece «Nuevo flete» y «Ver mis fletes» | Interfaz, navegador (E2E) | prerequisito del plan |
| P1 | Guardar un flete con todos sus campos vacíos y verlo en Mis fletes | Interfaz, navegador (E2E) | CA1 |
| P2 | Guardar un flete parcialmente completo y mostrar los datos ingresados | Interfaz, navegador (E2E) | CA1 |
| P3 | Recuperar los fletes y sus datos después de recargar | Interfaz, navegador (E2E) | CA2 |
| P4 | Mostrar los fletes con fecha del más reciente al más antiguo | Interfaz, navegador (E2E) | CA2 |
| P5 | Mostrar los fletes sin fecha al final bajo Fecha por completar sin asignarles fecha | Interfaz, navegador (E2E) | Decisión sobre fecha vacía |
| P6 | Completar o corregir un flete conservando sus otros datos sin duplicarlo y recuperar los cambios al recargar | Interfaz, navegador (E2E) | CA3, CA2 |

**Verificación manual:** fidelidad al diseño aprobado, legibilidad, distribución y uso de controles en mobile y desktop.

## Dinámica de /pair

Primero se aprueba la lista de pruebas. Luego se trabaja un ciclo por vez: una prueba, observar RED, mínimo código y observar GREEN. Se espera la indicación del usuario antes del siguiente ciclo. No se hacen commits automáticamente.

Este archivo se llama `plan.md` y está versionado en Git junto con `backlog.md` y `PRODUCT.md` desde el 30/11/2026. Las carpetas de proceso (`odd/`, `.pi/`, `.atl/`, `.impeccable/`) siguen fuera de Git. Los folios P1–P6 quedaron activos el 02/12/2026: se ejecutan en orden, uno por ciclo, sobre la rama `frontend-design`.

# Historia 2 — Abonos del flete

**Estado:** historia implementada y verificada. Los cuatro criterios están probados por la suite E2E (13 pruebas `A1`–`A13` en verde el 09/12/2026, en `Frontend/e2e/trip-advances.spec.ts`, junto con las 17 de la Historia 1). Se trabajó test-first con la dinámica de `/pair`. Cuatro de las siete pruebas del plan original —`A3`, `A4`, `A6` y `A7`— no necesitaron código de producción: el mecanismo construido para `A1` y `A2` ya las cumplía, y quedan como pruebas de fijación. Las cinco últimas (`A8`–`A12`) salieron de una revisión independiente, que encontró tres huecos: `A4` solo corregía el monto cuando CA3 habla de fecha, concepto **o** monto; la compatibilidad con los fletes ya guardados no la fijaba ninguna prueba; y la mitad de CA4 que dice «Cancelar y Escape no borran» tenía la rama de Escape sin probar.

## Historia

Como camionero, quiero anotar los abonos que la empresa me hace para un flete, para saber con cuánto dinero conté en ese viaje.

## Criterios de aceptación

- [x] **CA1.** **Dado** un flete abierto en el editor, **cuando** anoto uno o más abonos con fecha, concepto y monto, **entonces** al guardar y volver a abrir ese flete aparecen todos, cada uno con sus datos.
- [x] **CA2.** **Dado** un flete con abonos anotados, **cuando** recargo la página, **entonces** los abonos siguen con sus datos al abrir el flete.
- [x] **CA3.** **Dado** un abono ya guardado, **cuando** corrijo su fecha, concepto o monto, **entonces** ese abono queda actualizado y no aparece duplicado.
- [x] **CA4.** **Dado** un abono ya guardado, **cuando** lo elimino y confirmo, **entonces** deja de aparecer, no vuelve al recargar y los demás abonos del flete quedan intactos.

Los casilleros indican verificación de la implementación, no aprobación de la especificación.

Un abono tiene tres datos: fecha, concepto (por ejemplo «peaje y petróleo») y monto recibido en CLP, que puede quedar sin completar.

## Plan aprobado

- El flete guardado pasa a llevar su propia lista de abonos: guardar o corregir el flete los guarda en el mismo movimiento, sin un segundo almacenamiento.
- Un abono es fecha, concepto y monto opcional; el monto vacío es «por completar», nunca cero.
- El monto se lee con la regla chilena ya probada (coma decimal, punto de miles) y se muestra formateado.
- Las filas de abono totalmente vacías no se guardan, para que un flete sin abonos no quede con basura.
- Se reutiliza la forma ya probada de guardar y corregir sin duplicar; lo que hoy funciona de los fletes no se toca.

## Fuera de alcance

- El saldo, los totales y las sumas de dinero (Historia 4).
- Los gastos del flete y los gastos generales (Historia 3).
- La tarjeta «Abonos recibidos» y «Saldo del día» que dibuja el artboard.
- Un abono suelto sin flete: si el flete no se guarda, el abono tampoco existe.
- Backend, sincronización entre dispositivos y login real.

## Decisiones aprobadas

- **El abono vive dentro de un flete**, como dibuja el artboard. No hay abonos sueltos ni una lista global de abonos: consultar el dinero recibido en conjunto es la Historia 4.
- **Un flete puede tener varios abonos**, que se agregan de a uno, se corrigen y se eliminan por separado.
- **El monto es opcional.** El vacío significa «por completar», nunca cero pesos, y un abono sin monto no se puede sumar.
- **Referencia visual:** la sección «Abonos y gastos generales» de `design/trucker-notebook/06-material-mobile.html` para mobile y `07-material-desktop.html` para desktop. Solo la parte de abonos: los gastos generales y el saldo del día son de otras historias.
- **Compatibilidad con lo ya guardado:** los fletes que existen hoy en el navegador se leen sin abonos, así que la Historia 1 no se rompe.

## Lista de pruebas propuesta para /pair

| ID | Nombre de la prueba | Dónde se verifica | Cobertura |
| --- | --- | --- | --- |
| A1 | Anotar un abono en un flete y verlo al volver a abrirlo | Interfaz, navegador (E2E) | CA1 |
| A2 | Anotar dos abonos en el mismo flete y conservar ambos | Interfaz, navegador (E2E) | CA1 |
| A3 | Recuperar los abonos y sus datos después de recargar | Interfaz, navegador (E2E) | CA2 |
| A4 | Corregir el monto de un abono sin duplicarlo | Interfaz, navegador (E2E) | CA3 |
| A5 | Cancelar la eliminación de un abono y conservarlo tal como estaba | Interfaz, navegador (E2E) | CA4 |
| A6 | Eliminar un abono y dejar intactos los demás, sin que vuelva al recargar | Interfaz, navegador (E2E) | CA4 |
| A7 | Guardar un abono sin monto y mostrarlo como «por completar», no como cero | Interfaz, navegador (E2E) | Decisión sobre el monto opcional |
| A8 | Abrir un flete guardado antes de los abonos sin perder sus datos | Interfaz, navegador (E2E) | Decisión sobre compatibilidad |
| A9 | Descartar un abono guardado con datos rotos sin perder los buenos | Interfaz, navegador (E2E) | Robustez del almacenamiento |
| A10 | Escape en la confirmación no elimina el abono | Interfaz, navegador (E2E) | CA4 |
| A11 | Corregir fecha, concepto y monto de un abono deja el flete como estaba | Interfaz, navegador (E2E) | CA3 completo |
| A12 | Anotar un abono en un flete ya guardado lo conserva al volver a abrirlo | Interfaz, navegador (E2E) | CA1, por la puerta del editor |
| A13 | Anotar y guardar un flete en un origen sin `crypto.randomUUID` | Interfaz, navegador (E2E) | Identidad de los registros nuevos |

`A13` viene del mismo detalle de la revisión: `randomUUID` solo existe en contextos seguros, así que la pantalla del flete nuevo se caía al abrir cuando la app se servía por `http` en la red local. La identidad de fletes y abonos ahora sale de `src/lib/id.ts`, que usa `randomUUID` cuando está y `getRandomValues` —disponible en cualquier contexto— cuando no, con la misma forma de UUID v4.

Solo `A8` y `A9` escriben el almacenamiento, y únicamente para sembrar datos que la interfaz no puede producir: un flete guardado por la versión anterior y un abono escrito a mano con datos rotos.

**Verificación manual:** fidelidad a la sección de abonos del diseño aprobado, legibilidad del listado de abonos dentro del editor y uso de los controles en mobile y desktop.

# Historia 3a — Gastos del flete

**Estado:** historia implementada y verificada. Los cinco criterios están probados por la suite E2E (8 pruebas `G1`–`G8` en verde el 10/12/2026, en `Frontend/e2e/trip-expenses.spec.ts`, junto con las 17 de la Historia 1 y las 13 de la Historia 2). Se trabajó test-first con la dinámica de `/pair`: **tres ciclos trajeron código** —`G1` (la lista y su guardado), `G2` (el botón «Agregar otro gasto») y `G7` (la fecha del flete en estado)— y **cinco son de fijación** —`G3`, `G5`, `G6` y `G8`, más la rama de borrado de `G4`— porque el mecanismo de `G1` ya las cumplía. La app se migró a shadcn/ui en medio de la historia; las pruebas pasaron sin cambiar una aserción.

Sale de partir la Historia 3 del backlog. La otra mitad, **Historia 3b — Gastos generales**, queda para después: tiene una decisión abierta sobre por dónde se anota un gasto que no es de ningún viaje.

## Historia

Como camionero, quiero anotar los gastos de cada flete con su detalle, para saber cuánto me costó ese viaje.

## Criterios de aceptación

- [x] **CA1.** **Dado** un flete abierto en el editor, **cuando** anoto un gasto con su fecha, su concepto y su monto y guardo, **entonces** al volver a abrirlo el gasto está con sus datos.
- [x] **CA2.** **Dado** un flete con un gasto, **cuando** agrego otro, **entonces** los dos quedan guardados y se distinguen entre sí.
- [x] **CA3.** **Dado** un flete con dos gastos, **cuando** corrijo la fecha, el concepto o el monto de uno, **entonces** solo cambia ese; los demás, los abonos y los datos del viaje quedan igual.
- [x] **CA4.** **Dado** un flete con gastos, **cuando** pido eliminar uno, **entonces** la aplicación pregunta antes: cancelar o Escape no borran nada, y confirmar saca solo ese gasto.
- [x] **CA5.** **Dado** un gasto al que todavía le falta el monto, **cuando** guardo, **entonces** el gasto queda anotado con el monto «por completar» y no como cero.

Los casilleros indican verificación de la implementación, no aprobación de la especificación.

Un gasto tiene tres datos: fecha, concepto (por ejemplo «peaje» o «pensión») y monto en CLP, que puede quedar sin completar.

## Plan aprobado

- Un gasto es su propia lista dentro del flete, con identidad propia, fecha propia y un monto que puede ser un número o «por completar».
- El gasto nuevo propone la fecha del flete y se puede cambiar.
- Lo ya guardado se lee sin gastos: ningún flete existente se rompe.
- El editor gana un bloque de gastos con el mismo dibujo que los abonos: agregar, corregir y eliminar con confirmación, con tres campos.
- Los gastos todavía no restan nada: el saldo es la Historia 4.

## Fuera de alcance

- El saldo (abonos menos gastos) y cualquier total: Historia 4.
- El gasto sin flete y la asociación opcional a un flete: Historia 3b.
- El combustible y los kilómetros por litro: Historia 5.
- Categorías o tipos de gasto (peaje, pensión, alimento): el artboard no los dibuja y la historia no los pide.
- Mostrar los gastos en «Mis fletes»: ningún criterio lo pide.

## Decisiones aprobadas

- **El monto es opcional**, igual que el del abono: el vacío significa «por completar», nunca cero pesos.
- **Cada gasto lleva su propia fecha**, aunque el flete tenga la suya: un peaje puede caer al día siguiente del viaje. Esto se aparta del artboard, que dibuja solo concepto y monto.
- **El gasto del flete vive dentro del editor del flete**, como los abonos. No hay por ahora una pantalla de gastos.
- **Un gasto asociado a un flete se ve como gasto de ese flete**: una sola lista por viaje, no dos que se sumen después.
- **La fecha del gasto sigue a la del flete mientras no tenga una propia.** Una fecha vacía en el gasto significa «no la completé», y la pantalla la resuelve con la del viaje; escribir en la casilla desata esa fila y vaciarla la vuelve a atar. Lo propuesto **no se guarda**: se guarda `''`, así que si cambia la fecha del viaje, las filas que no tenían fecha propia muestran la nueva.
- **La fecha del flete vive en estado de React**, y es el único de los nueve campos que lo hace: para que un gasto la siga hay que conocerla antes de enviar el formulario. Los otros ocho se siguen leyendo del `FormData` al guardar.
- **Los rótulos llevan «del gasto»** («Fecha del gasto», «Concepto del gasto», «Monto del gasto») para no chocar con la «Fecha» del flete ni con el «Concepto del abono». Es la misma razón que en la Historia 2.
- **Referencia visual:** el bloque «Gasto del flete · opcional» de `design/trucker-notebook/06-material-mobile.html`, con la fecha agregada.

## Lista de pruebas propuesta para /pair

| ID | Nombre de la prueba | Dónde se verifica | Cobertura |
| --- | --- | --- | --- |
| G1 | Anotar un gasto en un flete y verlo al volver a abrirlo | Interfaz, navegador (E2E) | CA1 |
| G2 | Anotar dos gastos en el mismo flete y conservar ambos | Interfaz, navegador (E2E) | CA2 |
| G3 | Corregir fecha, concepto y monto de un gasto sin tocar los demás ni los abonos | Interfaz, navegador (E2E) | CA3 |
| G4 | Cancelar y Escape no eliminan el gasto; confirmar lo elimina | Interfaz, navegador (E2E) | CA4 |
| G5 | Eliminar un gasto deja intactos los demás y no vuelve al recargar | Interfaz, navegador (E2E) | CA4 |
| G6 | Guardar un gasto sin monto y mostrarlo por completar, no como cero | Interfaz, navegador (E2E) | CA5 |
| G7 | El gasto nuevo propone la fecha del flete y se puede cambiar | Interfaz, navegador (E2E) | Decisión sobre la fecha propia |
| G8 | Abrir un flete guardado antes de los gastos sin perder sus datos ni inventar gastos | Interfaz, navegador (E2E) | Decisión sobre compatibilidad |

**Verificación manual:** fidelidad al bloque de gastos del diseño aprobado, legibilidad del bloque dentro del editor y uso de los controles en mobile y desktop.

# Historia 3b — Gastos generales

**Estado:** historia implementada, revisada y verificada. Los seis criterios están probados por la suite E2E (14 pruebas nuevas en verde el 10/12/2026: `E1`–`E5` y `E6`–`E8` en `Frontend/e2e/expenses-screen.spec.ts`, `E6`–`E7` en `expenses-migration.spec.ts`, tres en `expenses-migration-recovery.spec.ts` y una en `expenses-storage-full.spec.ts`; la suite pasó de 38 a 53).

**Revisión nativa (`review-658eaf4f61e6a825`, tier alto por escalamiento del ítem 1).** Encontró seis hallazgos críticos y dos bloqueantes, todos reales e introducidos por esta historia, y **ninguno quedó abierto**: el candidato terminó aprobado y el recibo está emitido. Lo que encontró, porque es lo que importa de esta historia:

1. El editor borraba los gastos heredados al guardar si la migración no había podido copiarlos. Ahora el editor los **muestra como filas propias** y guardar los reescribe.
2. `replaceAll` pisaba lo que la migración acababa de mover. Ahora se le pasa **qué filas se borraron** y el resto del almacén se conserva.
3. Borrar un gasto recién guardado en la misma sesión no se persistía: la referencia de «lo que había al abrir» **avanza después de cada guardado**.
4. El alta de un flete hacía dos escrituras y un fallo podía dejar un viaje sin gastos: ahora **los gastos se escriben primero** y la identidad del flete se genera una sola vez.

Quedó **un aviso no bloqueante**: el selector de flete rotula cada opción solo con la fecha del viaje, así que dos fletes del mismo día son indistinguibles en la lista. Es trabajo posterior.

## Historia

Como camionero, quiero anotar los gastos que no son de un viaje, para no perder de vista todo lo que gasto.

## Criterios de aceptación

- [x] **CA1.** **Dado** que no estoy en ningún flete, **cuando** entro a «Gastos» y anoto uno con fecha, concepto y monto, **entonces** al volver aparece en la lista.
- [x] **CA2.** **Dado** un gasto sin flete, **cuando** le asigno un flete, **entonces** aparece también en el editor de ese flete.
- [x] **CA3.** **Dado** un gasto asignado a un flete, **cuando** le quito el flete, **entonces** deja de aparecer ahí y sigue en la lista de gastos.
- [x] **CA4.** **Dado** un gasto sin monto, **cuando** lo guardo, **entonces** queda «por completar» y nunca como cero.
- [x] **CA5.** **Dado** un gasto guardado, **cuando** lo elimino, **entonces** pregunta antes y no borra nada si cancelo o aprieto Escape.
- [x] **CA6.** **Dados** los gastos que hoy viven dentro de los fletes, **cuando** abro la aplicación después del cambio, **entonces** siguen todos y siguen asociados a su viaje.

## Plan aprobado

- El gasto deja de vivir dentro del flete y pasa a una lista propia con un flete opcional; el editor del flete muestra los que lo apuntan.
- La migración de lo guardado corre una sola vez, deduplica por identidad y no borra nada del flete hasta que la copia quedó escrita.
- Una pantalla «Gastos» nueva, cuarto destino de la barra, con la misma fila de gasto que ya existe y un selector de flete opcional.
- La lista ordena por fecha y se puede corregir y eliminar como en el flete, con la misma confirmación.
- El saldo no entra acá: sumar y restar es la Historia 4.

## Decisiones aprobadas

- **Una sola lista de gastos, con flete opcional.** El editor del flete filtra por su identidad; la pantalla «Gastos» los muestra todos. Es el modelo que deja la Historia 4 simple: un solo lugar que sumar.
- **Pantalla propia «Gastos»** como cuarto destino de la navegación.
- **Se conservan** las decisiones de la 3a: monto opcional, fecha propia que sigue a la del flete mientras esté vacía, y confirmación antes de borrar.

## Migración de lo guardado

Lo que hoy vive en `trip.expenses` pasa a `mi-cuaderno-de-ruta.gastos.v1`, con `tripId` igual a la identidad del flete. Reglas, en este orden:

1. Se leen los fletes y la lista de gastos existente. Nada se escribe antes de haber leído las dos cosas.
2. Se **agregan** los gastos de cada flete a la lista nueva, conservando su identidad. Si un `id` ya está en la lista, se saltea: reintentar la migración no puede duplicar nada.
3. Recién cuando la lista nueva quedó escrita se vacía `expenses` en cada flete.
4. Se marca la migración como hecha (`mi-cuaderno-de-ruta.migracion.json`, versión 1). Si la marca no está, se vuelve a intentar: es idempotente por el punto 2.
5. Un flete escrito a mano que traiga gastos rotos se saltea gasto por gasto, con la misma tolerancia que ya tiene el lector de abonos.

Nada de esto borra un flete ni toca los abonos.

## Lista de pruebas propuesta para /pair

| ID | Nombre de la prueba | Dónde se verifica | Cobertura |
| --- | --- | --- | --- |
| E1 | Anotar un gasto sin flete y verlo al reabrir Gastos | Interfaz, navegador (E2E) | CA1 |
| E2 | Asignarle un flete y verlo también en el editor de ese flete | Interfaz, navegador (E2E) | CA2 |
| E3 | Quitarle el flete: sale del editor y sigue en la lista | Interfaz, navegador (E2E) | CA3 |
| E4 | Corregir y eliminar un gasto general, con Cancelar y Escape sin borrar | Interfaz, navegador (E2E) | CA5 |
| E5 | Monto vacío queda por completar, nunca cero | Interfaz, navegador (E2E) | CA4 |
| E6 | Los gastos que hoy viven dentro de los fletes siguen ahí, asociados | Interfaz, navegador (E2E) | CA6 |
| E7 | Un flete guardado sin gastos no inventa ninguno | Interfaz, navegador (E2E) | Compatibilidad |

**Verificación manual:** legibilidad de la lista de gastos con fletes largos, uso del selector de flete en móvil y fidelidad al artboard.

# Historia 4 — Saldo del flete

**Estado:** historia implementada y verificada el 15/12/2026. Los cuatro criterios están probados por la suite E2E (`P1`–`P4` en `Frontend/e2e/trip-balance.spec.ts`); la suite completa tiene 70 pruebas E2E en verde. Se trabajó con `/pair`; `P3` y `P4` quedaron como pruebas de fijación porque el cálculo ya cumplía la regla. La revisión nativa del corte `P3`–`P4` (`review-7c79bb23ca12000f`) quedó aprobada y consumida. Sale del backlog #4, que pedía un saldo acumulado: la historia se **acota al flete** por decisión del usuario, y el acumulado queda como trabajo posterior.

## Historia

Como camionero, quiero ver el saldo de cada flete en «Mis fletes», para saber cuánto me dejó ese viaje o cuánto puse yo de mi bolsillo.

## Criterios de aceptación

- [x] **CA1.** Dado un flete con abonos que suman $300.000 y gastos que suman $98.000, cuando abro «Mis fletes», entonces ese flete muestra un saldo de $202.000.
- [x] **CA2.** Dado un flete cuyos gastos suman más que sus abonos, cuando veo su fila, entonces el saldo aparece en negativo, con su signo, y se distingue de uno positivo.
- [x] **CA3.** Dado un flete con un abono o un gasto sin monto, cuando veo su fila, entonces ese registro cuenta como cero y el saldo se calcula solo con los montos que existen.
- [x] **CA4.** Dado un flete al que le corrijo un abono o un gasto y vuelvo a la lista, entonces el saldo es el nuevo.

## Plan

- El saldo no se guarda: se calcula cada vez desde lo que el flete ya tiene anotado, así no puede quedar desfasado.
- «Mis fletes» lee los gastos una sola vez y los reparte por flete; los gastos sin flete no entran, porque no son de ningún viaje.
- Cada fila gana una línea de dinero —rótulo «Saldo» y la cifra— antes del botón «Abrir».
- La cifra usa el formato de pesos que ya usa la app; negativa lleva su signo y color de débito, y cero se muestra como $0.
- Cuatro pruebas E2E: la diferencia, el negativo, los montos vacíos y el recálculo después de corregir.

## Fuera de alcance

- El saldo acumulado de todos los fletes y el «cierre del día» que dibuja el artboard.
- Los gastos generales sin flete: no pertenecen a ningún viaje.
- Totales por día, filtros, exportar.
- El combustible y los km/L (Historia 5).
- Guardar el saldo dentro del flete: sería un número que puede quedar viejo.

## Decisiones aprobadas

- **Saldo por flete**, no acumulado ni por día. El backlog #4 pedía «acumulado» y el artboard dibuja «Saldo del día»; las dos quedan fuera.
- **Se muestra en «Mis fletes»**, dentro de la fila de cada flete, no en una pantalla propia ni en Inicio.
- **Los montos «por completar» cuentan como cero.** Un flete con un abono sin monto muestra $0, y ese $0 se lee como «no me dejó nada» aunque en realidad no se sepa. Se acepta el riesgo; cambiarlo por un aviso es barato.
- **Un gasto pertenece a un flete solo si lo tiene asociado.** Los gastos generales sin flete no restan en el saldo de ningún viaje.

## Lista de pruebas propuesta para /pair

| ID | Nombre de la prueba | Dónde se verifica | Cobertura |
| --- | --- | --- | --- |
| P1 | El saldo de un flete es sus abonos menos sus gastos | Interfaz, navegador (E2E) | CA1 |
| P2 | Un flete que gastó más de lo abonado muestra el saldo en negativo | Interfaz, navegador (E2E) | CA2 |
| P3 | Un abono y un gasto sin monto cuentan como cero | Interfaz, navegador (E2E) | CA3 |
| P4 | Corregir un monto en el editor cambia el saldo al volver a la lista | Interfaz, navegador (E2E) | CA4 |

**Verificación manual:** que el negativo se distinga de un vistazo —color y signo— en mobile y desktop.

# Historia 5 — Combustible y km/L

**Estado:** historia implementada, revisada y verificada el 15/12/2026. Tiene 12 pruebas E2E en `Frontend/e2e/trip-fuel.spec.ts` y la suite completa suma 70 pruebas en verde; `typecheck`, `lint` y `build` también pasaron. Se trabajó con `/pair`; varias pruebas pasaron como fijación porque la lógica ya cubría el caso. La revisión nativa `review-ea5c63b865b777b1` quedó **aprobada y consumida** (tier medio), con cinco avisos no bloqueantes registrados para trabajo posterior. El commit de esta historia es `8f9d5d6`.

## Historia

Como camionero, quiero registrar el kilometraje y las cargas de combustible de cada flete, y ver sus km/L en el editor y en «Mis fletes», para evaluar la eficiencia de la ruta.

## Criterios de aceptación

- [x] **CA1.** Dado un flete, cuando anoto odómetro inicial y final y guardo, entonces ambos valores siguen al reabrir el editor.
- [x] **CA2.** Dado un flete, cuando agrego una o más cargas con odómetro, litros y monto y guardo, entonces se conservan al reabrir; las incompletas también se guardan.
- [x] **CA3.** Dado un flete con cargas, cuando miro el bloque «Combustible», entonces veo el monto de cada carga sin que cambie el saldo del flete.
- [x] **CA4.** Dado un flete con odómetro inicial y final y cargas completas, cuando abro el editor o miro la tarjeta en «Mis fletes», entonces veo los km/L como (odómetro final − inicial) ÷ suma de litros de cargas completas.
- [x] **CA5.** Dado un flete con cargas completas y también una carga incompleta, cuando se calcula km/L, entonces las incompletas no suman litros y tanto el editor como la tarjeta de «Mis fletes» muestran el rendimiento y además «carga incompleta».
- [x] **CA6.** Dado un flete sin cargas con contenido, cuando miro el editor o su tarjeta en «Mis fletes», entonces aparece «no hay registro de cargas» y no se muestra «Rendimiento».
- [x] **CA7.** Dado un flete con cargas pero sin km/L calculable —falta un odómetro, no hay cargas completas, los litros suman cero o la distancia no es positiva—, cuando miro el editor o su tarjeta en «Mis fletes», entonces aparece «carga incompleta» y no se muestra «Rendimiento».
- [x] **CA8.** Dado un flete con una carga de combustible, cuando pido eliminarla, entonces la aplicación pide confirmación; cancelar conserva la carga y confirmar elimina solo esa carga, que no vuelve al guardar y reabrir.

Los casilleros indican verificación de la implementación, no aprobación de la especificación.

Cada carga de combustible tiene tres datos: odómetro, litros y monto en CLP, que pueden quedar sin completar mientras la carga esté incompleta.

## Plan aprobado

- Extender el flete con odómetro inicial, odómetro final y una lista de cargas con identidad propia; los fletes existentes se leen sin datos de combustible (`null` y `[]`).
- Agregar el bloque «Combustible» en el editor con los dos odómetros y filas de carga que se agregan y eliminan con confirmación, sin pantalla nueva.
- Calcular km/L en el dominio con la distancia entre los odómetros del flete y la suma de litros de las cargas completas, excluyendo las incompletas y sin tocar el saldo.
- Mostrar el resumen de combustible en el editor y en las tarjetas de «Mis fletes»: km/L, «no hay registro de cargas» o «carga incompleta» según corresponda.
- Cubrir con E2E el guardado, el cálculo, la exclusión de incompletas, los mensajes, el saldo intacto y el borrado con confirmación.

## Fuera de alcance

- El saldo (abonos − gastos) no incluye el monto de combustible.
- km/L no se acumula entre viajes ni se calcula rendimiento entre recargas; el odómetro de cada carga solo se guarda y la fórmula usa los extremos del flete.
- Sin pantalla propia de combustible ni cambios en el backend.
- No se valida coherencia entre los odómetros de las cargas y los extremos del flete.
- El saldo acumulado de todos los fletes sigue fuera de alcance (Historia 4).

## Decisiones aprobadas

- **Las cargas viven dentro de cada flete**; cada una guarda odómetro, litros y monto. Un flete puede tener varias.
- **Los datos de combustible son opcionales:** una carga incompleta se guarda, pero no suma litros al cálculo hasta estar completa; una fila totalmente vacía no se guarda y la fila vacía inicial del editor no cuenta como registro.
- **km/L por flete:** (odómetro final − odómetro inicial) ÷ suma de litros de las cargas completas. Si falta algún odómetro, no hay cargas completas, los litros suman cero o la distancia no es positiva, no se muestra rendimiento.
- **Mensajes:** sin cargas con contenido se muestra «no hay registro de cargas»; si hay cargas pero no se puede calcular, «carga incompleta». En el caso mixto se muestra el rendimiento y además «carga incompleta» tanto en el editor como en la tarjeta de «Mis fletes».
- **El monto de combustible no modifica el saldo** (abonos − gastos); solo se muestra en el bloque «Combustible».
- **Compatibilidad:** los fletes guardados antes de Historia 5 se leen sin datos de combustible; el formato guardado agrega `startOdometer`, `endOdometer` y `fuelLoads` sin migrar ni reescribir registros existentes.
- **Eliminar una carga pide confirmación** con el diálogo compartido, igual que abonos y gastos: cancelar no borra nada y confirmar elimina solo esa carga.
- **La tarjeta de «Mis fletes» muestra el km/L cuando se puede calcular** y los avisos de estado; no se agrega una pantalla nueva ni se cambia la fórmula del saldo.

## Lista de pruebas propuesta para /pair

| ID | Nombre de la prueba | Dónde se verifica | Cobertura |
| --- | --- | --- | --- |
| F1 | Guardar el odómetro inicial y final y verlos al reabrir el flete | Interfaz, navegador (E2E) | CA1 |
| F2 | Agregar dos cargas de combustible y conservar ambas al reabrir el flete | Interfaz, navegador (E2E) | CA2 |
| F3 | Guardar una carga incompleta y verla al reabrir el flete | Interfaz, navegador (E2E) | CA2 |
| F4 | Mostrar el monto de la carga en «Combustible» sin cambiar el saldo del flete | Interfaz, navegador (E2E) | CA3 |
| F5 | Calcular km/L con la distancia y los litros de las cargas completas | Interfaz, navegador (E2E) | CA4 |
| F6 | Calcular km/L aunque haya una carga incompleta y avisarla | Interfaz, navegador (E2E) | CA5 |
| F7 | Avisar carga incompleta sin km/L cuando falta el odómetro inicial o el final | Interfaz, navegador (E2E) | CA7 |
| F8 | Avisar no hay registro de cargas o carga incompleta sin km/L cuando no hay cargas completas | Interfaz, navegador (E2E) | CA6, CA7 |
| F9 | Mostrar km/L en la tarjeta de «Mis fletes» con una carga completa | Interfaz, navegador (E2E) | CA4 |
| F10 | Mostrar «carga incompleta» cuando las cargas completas suman cero litros | Interfaz, navegador (E2E) | CA7 |
| F11 | Mostrar «carga incompleta» cuando la distancia no es positiva | Interfaz, navegador (E2E) | CA7 |
| F12 | Eliminar una carga de combustible con confirmación | Interfaz, navegador (E2E) | CA8 |

**Verificación manual:** no hay criterios manuales pendientes para esta historia.
