# Backlog — Gestión de rutas

## Contexto

Aplicación web mobile-first para que un camionero registre y consulte sus fletes, el dinero recibido y los gastos del trabajo. La interfaz debe ser simple e instructiva, en español y con montos en pesos chilenos (CLP).

**Stack acordado:** React + TypeScript + Vite + Tailwind CSS en `Frontend/`, y Express + TypeScript en `Backend/`. Ambas carpetas compilan con `strict: true`. La interfaz usa **PrimeReact 10** con el tema **Lara Light Blue** y **PrimeIcons**, sobre Tailwind 4 para la distribución y los controles nativos de móvil. No hay dependencias de shadcn/ui, Radix ni Lucide. `design/system.md` documenta la tipografía, la geometría y las reglas de uso; los valores de color vigentes están en `Frontend/src/index.css`.

**Decisiones de alcance:** inicialmente un solo usuario; otros usuarios con datos propios y funcionamiento sin conexión quedan para después. El primer prototipo guardará los fletes en el mismo navegador, sin backend, respaldo, sincronización ni autenticación real. Borrar los datos del navegador puede eliminar esos registros.

## Backlog

1. Como camionero, quiero registrar y consultar mis fletes por fecha, pudiendo guardarlos incompletos y actualizarlos durante el viaje, para llevar el control de cada flete desde la carga hasta su término.
2. Como camionero, quiero registrar y consultar los abonos de la empresa, para controlar el dinero recibido para gastos.
3. Como camionero, quiero registrar y consultar mis gastos con su detalle, estén o no asociados a un flete, para saber cuánto dinero he utilizado y en qué.
4. Como camionero, quiero consultar mi saldo acumulado de abonos menos gastos, para conocer el dinero disponible o cuánto he adelantado. Requiere: #2 y #3.
5. Como camionero, quiero registrar el kilometraje y los litros cargados de combustible, para calcular los kilómetros por litro y evaluar la eficiencia de la ruta.

## Estado y referencias

- Historia #1: implementada y verificada (17 pruebas E2E en verde en Windows el 07/12/2026); refinamiento y plan en [plan.md](plan.md). La lista de pruebas de `/pair` quedó cubierta por la suite E2E.
- Historia #2: implementada y verificada (7 pruebas E2E en verde el 09/12/2026); criterios, plan y pruebas `A1`–`A7` en la sección «Historia 2 — Abonos del flete» de [plan.md](plan.md). El abono vive dentro de un flete, puede haber varios por flete, y el monto es opcional.
- Historia #3: **partida en dos el 09/12/2026** al refinararla con `/story`, porque los criterios se pasaban del límite y son dos cosas distintas. **3a — Gastos del flete: implementada y verificada** el 10/12/2026 (8 pruebas E2E `G1`–`G8`). **3b — Gastos generales: implementada y verificada** el 10/12/2026 (10 pruebas E2E nuevas; el gasto pasó a una lista propia con flete opcional, con migración verificada por un revisor independiente). Criterios, planes y decisiones en [plan.md](plan.md).
- Historia #4: implementada y verificada el 15/12/2026 (4 pruebas E2E `P1`–`P4` en `Frontend/e2e/trip-balance.spec.ts`); se acotó al **saldo por flete** (abonos menos gastos), no al acumulado del backlog. Criterios, plan y decisiones en la sección «Historia 4 — Saldo del flete» de [plan.md](plan.md).
- Historia #5: implementada, revisada y verificada el 15/12/2026 (12 pruebas E2E en `Frontend/e2e/trip-fuel.spec.ts`). El flete guarda odómetros inicial y final y cargas de combustible; el km/L se calcula por flete con la distancia entre los odómetros del viaje y los litros de las cargas completas, se muestra en el editor y en las tarjetas de «Mis fletes», y las cargas se agregan y eliminan con confirmación. Criterios, plan y decisiones en la sección «Historia 5 — Combustible y km/L» de [plan.md](plan.md).
- El alcance del primer prototipo queda cubierto por las Historias #1–#5: la suite completa tiene 70 pruebas E2E en verde y el backend solo expone `GET /health`; no hay autenticación, sincronización ni respaldo.
- El diseño del login no constituye una implementación de autenticación ni una historia adicional aprobada del backlog.
- Especificación de origen: `/home/frondus/Proyectos/app-papa/app-papa.txt`. Se mantiene sin modificaciones; este documento incorpora las decisiones posteriores aprobadas para el primer prototipo.

Este archivo y `plan.md` son documentos de planificación versionados en Git desde el 30/11/2026. Las carpetas de proceso (`odd/`, `.pi/`, `.atl/`, `.impeccable/`) quedan fuera de Git.
