# Historia 1 — Fletes por fecha y actualización progresiva

**Estado:** historia, criterios y tratamiento de fletes sin fecha aprobados por el usuario. Implementación pendiente. **El 02/12/2026 se aprobó trabajar test-first** con la dinámica de `/pair`: la lista P1–P6 pasa de criterio diferido a plan de ejecución, empezando por P1. (Decisión previa, ahora superada: «avance sin pruebas por ahora».)

## Historia

Como camionero, quiero registrar y consultar mis fletes por fecha, pudiendo guardarlos incompletos y actualizarlos durante el viaje, para llevar el control de cada flete desde la carga hasta su término.

## Criterios de aceptación

- [ ] **CA1.** **Dado** que estoy registrando un flete, **cuando** lo guardo con campos vacíos, **entonces** queda disponible en “Mis fletes” con la información ingresada, sin exigirme completar el resto.
- [ ] **CA2.** **Dado** que tengo fletes guardados en este navegador, **cuando** recargo o vuelvo a abrir la aplicación y consulto “Mis fletes”, **entonces** recupero sus datos y los fletes con fecha aparecen del más reciente al más antiguo.
- [ ] **CA3.** **Dado** un flete incompleto guardado, **cuando** lo abro, completo o corrijo información y guardo, **entonces** ese mismo flete conserva los cambios sin crear un duplicado.

Los casilleros indican verificación de la implementación, no aprobación de la especificación: todavía no se han ejecutado estas pruebas.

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
