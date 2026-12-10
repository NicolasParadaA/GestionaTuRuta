# Backlog — Gestión de rutas

## Contexto

Aplicación web mobile-first para que un camionero registre y consulte sus fletes, el dinero recibido y los gastos del trabajo. La interfaz debe ser simple e instructiva, en español y con montos en pesos chilenos (CLP).

**Stack acordado:** React + TypeScript + Vite + Tailwind CSS en `Frontend/`, y Express + TypeScript en `Backend/`. Ambas carpetas compilan con `strict: true`. El lenguaje visual es **shadcn/ui** (estilo new-york, base `neutral`) sobre Tailwind 4, con los primitivos versionados en `Frontend/src/components/ui/`. Los roles de color de `design/system.md` se conservan como nombres y apuntan a la paleta de shadcn; esa guía documenta la geometría, la tipografía y las reglas de uso, no los valores de color.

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
- Historia #3: **partida en dos el 09/12/2026** al refinararla con `/story`, porque los criterios se pasaban del límite y son dos cosas distintas. **3a — Gastos del flete: implementada y verificada** el 10/12/2026 (8 pruebas E2E `G1`–`G8` en verde; criterios, plan y decisiones en «Historia 3a — Gastos del flete» de [plan.md](plan.md)). **3b — Gastos generales**: pendiente de refinamiento; arrastra una decisión abierta: si el único lugar para anotar un gasto es el editor de un flete, no hay puerta de entrada para un gasto sin viaje.
- Historias #4–#5: pendientes de refinamiento con `/story`.
- El método de cálculo de km/L, el tratamiento de cargas parciales y la relación entre recargas y rutas siguen por definir.
- El diseño del login no constituye una implementación de autenticación ni una historia adicional aprobada del backlog.
- Especificación de origen: `/home/frondus/Proyectos/app-papa/app-papa.txt`. Se mantiene sin modificaciones; este documento incorpora las decisiones posteriores aprobadas para el primer prototipo.

Este archivo y `plan.md` son documentos de planificación versionados en Git desde el 30/11/2026. Las carpetas de proceso (`odd/`, `.pi/`, `.atl/`, `.impeccable/`) quedan fuera de Git.
