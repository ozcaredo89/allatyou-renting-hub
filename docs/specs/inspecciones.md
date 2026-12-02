# Especificación Técnica: Sistema de Inspecciones y Auditoría

**Fecha:** 01-Dic-2026  
**Ticket:** #12, #28, #44, #46, #47, #51, #57, #97, #99  
**Autor:** AllAtYou Renting Hub  
**Estado:** Implementado ✅  

---

## 1. Resumen Ejecutivo
Este módulo gestiona el ciclo de vida de la revisión física y técnica de activos de la flota.
1. **Captura Móvil Optimizada:** Diseñada para realizarse a pie de vehículo desde un celular, con registro de odómetro (kilometraje), indicador visual de nivel de combustible (vacío, 1/4, 1/2, 3/4, full), croquis 3D 360° interactivo de daños y compresión automática de fotografías en el navegador antes de subir al bucket Cloudflare R2 / Supabase Storage.
2. **Distribución Instantánea por WhatsApp:** Al completar o consultar la inspección, se genera un mensaje preformateado con enlace a un visor público ligero para enviar inmediatamente al conductor o cliente.
3. **Gestión y Auditoría (Admin):** Interfaz para visualizar odómetro, combustible, croquis 3D y fotos, con capacidad de corrección controlada respaldada por logs inmutables (`inspection_logs`).

---

## 2. Alcance Funcional

### 2.1 Captura en Campo (Mobile-First)
* **Odómetro (Kilometraje):** Input ergonómico numérico (`inputMode="numeric"`) con vista previa con separador de miles y recordatorio del último kilometraje registrado en flota. Si el valor ingresado es menor al de referencia (`#99`), muestra un aviso visual en pantalla para prevenir errores de digitación. Sincroniza automáticamente en `vehicle_mileage_logs` (`source = 'manual'`).
  * **Odómetro de referencia (#51):** última lectura `manual` + suma del recorrido diario GPS (`source = 'protrack_api'`, que es un delta, no un odómetro) registrado después de ella (`src/lib/odometer.ts`, misma fórmula que `get_global_mileage_stats`). Sin lectura manual de base no se muestra km. Aplica también a la columna Odómetro de `/vehicles`.
* **Buscador de vehículo (#46, #51):** filtra por placa (ignora espacios/guiones), conductor, marca o línea, sin distinguir tildes ni mayúsculas. Etiqueta Leasing / Reservado / Mantenimiento / Renting según `vehicles.status`.
* **Nivel de Gasolina Visual:** Barra segmentada interactiva y botones táctiles grandes para los 5 niveles estándar (`empty`, `1/4`, `1/2`, `3/4`, `full`). Sin valor por defecto al iniciar una inspección; obligatorio al finalizar en Control (`type = 'general'`).
* **Compresión Client-Side:** Todas las fotos (tomadas con cámara nativa o cargadas desde la galería) se comprimen automáticamente en el navegador mediante HTML5 Canvas (redimensionamiento a máx 1400px y calidad JPEG 75%), reduciendo el peso de ~5-15MB a <250KB por imagen para evitar saturar memoria y bucket.
* **Compartir por WhatsApp:** Generación instantánea de acta de entrega/recepción con link directo al reporte.

### 2.1.1 Borradores compartibles, cronómetro y prueba de ruta (#28)
* **Guardar avance:** el formulario permite `Guardar avance y pasar a otra persona` en cualquier punto, sin exigir fotos. La inspección queda con `status = 'draft'` y se genera un `continue_token` (UUID).
* **Continuar por enlace:** el enlace `/inspection/continue/:token` (público, sin Basic Auth, disponible en `web` y `www`) abre el mismo formulario con todo lo capturado. La placa queda fija.
* **Reglas de negocio:**
  * El enlace de continuación **no vence**.
  * Los borradores **no se borran**: quedan abiertos indefinidamente y se destacan en `/inspections` (aviso "pendientes de completar y cerrar", badge *Abierta*, filtro *Solo abiertas*).
  * Se puede **pasar en cadena** (A → B → C …) con el mismo enlace, cuantas veces haga falta.
  * Cada guardado exige el nombre de quien lo hace y deja un registro en `inspection_logs`; `inspector_name` queda con el nombre del último que guardó (quien finaliza). Mientras no existan usuarios en la app es texto libre (ver backlog #29).
* **Finalizar:** aplica las validaciones correspondientes, pasa a `status = 'completed'`, fija `completed_at` y `duration_seconds` y sincroniza el km en `vehicle_mileage_logs` (solo al finalizar). Una vez finalizada, el enlace ya no permite editar (responde 409) y muestra el acceso al reporte.
  * **Control (`type = 'general'`) (#97, #99):** al finalizar exige kilometraje (> 0), nivel de gasolina, prueba de ruta respondida, los 6 ítems del Chequeo Mecánico Crítico (incluyendo `obd_scan_status`), la foto `dashboard_running` ("Tablero encendido (testigos y km)", reemplaza la regla de "mín. 1 foto") y la foto `obd_scan` ("Pantalla del escáner") cuando `obd_scan_status ≠ 'no_codes'`.
  * **Entrega / Recepción (`type = 'entrega' | 'recepcion'`):** mantienen la regla original (mín. 1 foto y prueba de ruta respondida).
  * Los borradores (`status = 'draft'`) siguen sin exigir ninguno de estos campos.
* **Cronómetro e inicio explícito:** al abrir `/inspections/new` el cronómetro **no arranca automáticamente**. Primero se solicita la placa del vehículo (junto con el tipo de evento y nombre del inspector) y se muestra una advertencia indicando que al presionar **Empezar Revisión** comenzará a correr el tiempo para estadísticas hasta finalizar. Durante la revisión activa existe la opción de **Pausar / Reanudar** el cronómetro (mientras está en pausa el formulario se bloquea). Al guardar avance como borrador para pasar a otra persona, el cronómetro se pausa y persiste el tiempo efectivo acumulado (`elapsed_seconds` → `duration_seconds`), de modo que quien continúa por enlace retoma desde ese acumulado.
* **Prueba de ruta (`road_test`):** sí/no — indica que se subieron al carro y lo anduvieron para probarlo y escucharlo. Obligatoria para finalizar.
* **Endpoints:** `POST /inspections` con `status: 'draft'` (admin) crea el borrador; `GET` / `PUT /public/inspections/continue/:token` cargan y guardan avance (`finalize: true` para cerrar).

### 2.1.2 Croquis 3D 360° Interactivo de Daños (#44)
* **Silueta 3D 360° (`VehicleDamage3DMapper.tsx`):** Modelo 3D interactivo sobre HTML5 Canvas con giro libre de 360° (arrastre táctil o mouse) y botones de cámara rápida (`360° Libre`, `Frente`, `Izquierda`, `Derecha`, `Atrás`, `Techo`, `Interior / Cabina`).
* **Marcación de puntos y detección automática de sección:** Al tocar cualquier superficie del vehículo en 3D, se calcula la coordenada 3D exacta `(x, y, z)` mediante interpolación baricéntrica y se identifica automáticamente la pieza tocada (*Capó, Bomper Delantero/Trasero, Puertas, Guardafangos, Costados, Parabrisas, Espejos, Farolas, Stops, Llantas/Rines, Tablero, Timón, Sillas*, etc.).
* **Etiquetas rápidas contextuales:** Dependiendo de la categoría de la pieza tocada (`body`, `bumper`, `glass`, `lights`, `wheels`, `interior`), se despliegan etiquetas rápidas de 1 toque (ej. `Rayón`, `Hundido / Abolladura`, `Daño de pintura`, `Picado (Piedra)`, `Rin rayado (Andén)`, `Mancha en tapicería`), selector de severidad (`leve`, `medio`, `grave`), campo de nota libre y captura de foto comprimida del daño.
* **Daños preexistentes:** Permite importar con un toque los daños registrados en la última inspección cerrada de la misma placa.

### 2.1.3 Semáforo de última revisión en flota (#47)
* En `/vehicles` la columna **Últ. Revisión** muestra la fecha de la última inspección **finalizada** (`completed_at`, o `created_at` en inspecciones anteriores a #28) y los días transcurridos. Los borradores abiertos no cuentan como revisión.
* **Verde:** < 10 días · **Amarillo:** 10–14 días · **Rojo:** ≥ 15 días o nunca revisado. Botón "Revisiones pendientes" para filtrar solo amarillos/rojos.
* Los vehículos en rojo entran en el correo diario de alertas de flota (ver `recordatorios.md` §3).

### 2.1.4 Chequeo Mecánico Crítico (#57, #97, #99)
* **Coraza del ramal eléctrico (`electrical_harness_status`):** Selector táctil de 1 toque:
  * `[ ✔ Buen estado ]` (`good`)
  * `[ ✖ Tostada / Dañada ]` (`damaged`)
* **Fugas de refrigerante (`coolant_leaks_status`):** Selector táctil de 1 toque:
  * `[ ✔ Sin fugas ]` (`no_leaks`)
  * `[ ✖ Fuga detectada ]` (`leak_detected`)
* **Nivel y estado del aceite (`oil_level_status`):** Selector táctil de 1 toque (`ok` = Bien, `low` = Bajo, `dirty` = Sucio o quemado).
* **Tarro de refrigerante (`coolant_reservoir_status`):** Selector táctil de 1 toque (`ok` = Bien, `low` = Bajo, `water_rust` = Con agua u oxidado).
* **Tablero / motor en ralentí (`dashboard_idle_status`):** Selector táctil de 1 toque (`normal` = Normal, `check_engine` = Check Engine, `rough_idle` = Tiembla en ralentí, `overheating` = Temperatura alta).
* **Escáner OBD / computadora (`obd_scan_status`, `obd_codes`) (#99):** Selector táctil de 1 toque (`no_codes` = Sin códigos, `pending_codes` = Códigos pendientes, `active_codes` = Códigos activos), campo de texto opcional `obd_codes` (visible solo si hay códigos) y foto `obd_scan` ("Pantalla del escáner", obligatoria al finalizar en Control si `obd_scan_status ≠ 'no_codes'`).
* **Aviso visual "Revisar en taller" (#97, #99):** Se muestra como badge/banner rojo en el resumen de éxito, mensaje de WhatsApp, vista pública (`/inspection/:id`) y listado `/inspections` (sin modificar el estado del vehículo) cuando `oil_level_status = 'dirty'`, `coolant_reservoir_status = 'water_rust'`, `dashboard_idle_status ≠ 'normal'`, `obd_scan_status ≠ 'no_codes'`, `electrical_harness_status = 'damaged'` o `coolant_leaks_status = 'leak_detected'`.
* Integrado en todo el flujo: persistencia en borradores y guardado de avance, modal de resumen de éxito, vista pública (`/inspection/:id`), administración con edición auditada (`/inspections`) y actas enviadas por WhatsApp.
### 2.2 Reporte Público de Inspección
* Ruta pública de visualización (`/inspection/:id` y `/inspections/view/:id`) que permite al conductor, cliente o taller revisar el reporte, girar la silueta 3D 360° para inspeccionar cada punto de daño marcado y ver las fotos en alta resolución con visor fullscreen sin necesidad de credenciales administrativas.
* Endpoint API público: `GET /public/inspections/:id`.

### 2.3 Dashboard Administrativo
* **Listado Maestro:** Visualización tabular cronológica con columnas para Fecha, Vehículo, Conductor, Tipo, Kilometraje, Combustible, Daños 3D e Inspector.
* **Visor de Detalle y Edición:** Muestra métricas de odómetro y combustible, croquis 3D 360° interactivo (con soporte de edición en modo Admin), galería de fotos con zoom (`ImageViewer`), logs de auditoría y botón de compartir WhatsApp.

---

## 3. Modelo de Datos (Base de Datos)

### 3.1 Tabla Principal: `public.inspections`
Almacena el estado actual de la inspección.

| Columna | Tipo | Descripción | Restricciones |
| :--- | :--- | :--- | :--- |
| `id` | `bigint` | Identificador único | PK, Auto-incremental |
| `vehicle_plate` | `text` | Placa del vehículo | FK -> `vehicles(plate)` |
| `driver_id` | `bigint` | Conductor responsable | FK -> `drivers(id)`, Nullable |
| `created_at` | `timestamptz` | Fecha de la revisión | Default `now()` |
| `type` | `text` | Motivo | `entrega`, `recepcion`, `general` |
| `mileage` | `numeric` | Kilometraje / Odómetro en km | Nullable |
| `fuel_level` | `text` | Nivel de gasolina | `'empty'`, `'1/4'`, `'1/2'`, `'3/4'`, `'full'` |
| `photos` | `jsonb` | URLs de las imágenes comprimidas | Estructura JSON (Ver 3.3) |
| `damages` | `jsonb` | Arreglo de puntos de daño 3D marcados | Default `'[]'::jsonb` |
| `comments` | `text` | Reporte escrito / Observaciones | Nullable |
| `inspector_name`| `text` | Quien realizó la revisión (último que guardó) | Nullable |
| `status` | `text` | Estado | `draft`, `completed` (default `completed`) |
| `continue_token` | `uuid` | Token del enlace de continuación de borradores | Único, Nullable |
| `started_at` | `timestamptz` | Inicio de la revisión | Nullable |
| `completed_at` | `timestamptz` | Cierre de la revisión | Nullable |
| `duration_seconds` | `integer` | Duración total inicio → cierre | Nullable |
| `road_test` | `boolean` | Incluye prueba de ruta | Nullable |
| `electrical_harness_status` | `text` | Estado coraza ramal eléctrico | Nullable, `'good'`, `'damaged'` |
| `coolant_leaks_status` | `text` | Estado fugas de refrigerante | Nullable, `'no_leaks'`, `'leak_detected'` |
| `oil_level_status` | `text` | Nivel y estado del aceite | Nullable, `'ok'`, `'low'`, `'dirty'` |
| `coolant_reservoir_status` | `text` | Estado del tarro de refrigerante | Nullable, `'ok'`, `'low'`, `'water_rust'` |
| `dashboard_idle_status` | `text` | Estado del tablero / motor en ralentí | Nullable, `'normal'`, `'check_engine'`, `'rough_idle'`, `'overheating'` |
| `obd_scan_status` | `text` | Resultado del escáner OBD (computadora) | Nullable, `'no_codes'`, `'pending_codes'`, `'active_codes'` |
| `obd_codes` | `text` | Códigos OBD reportados (opcional) | Nullable |

### 3.2 Tabla de Auditoría: `public.inspection_logs`
Almacena el historial de cambios para trazabilidad.

| Columna | Tipo | Descripción |
| :--- | :--- | :--- |
| `id` | `bigint` | PK |
| `inspection_id` | `bigint` | FK -> `inspections(id)` |
| `actor_name` | `text` | Quién realizó el cambio (Admin o persona que guardó avance/finalizó) |
| `change_summary` | `text` | Justificación obligatoria |
| `created_at` | `timestamptz` | Fecha del cambio |

### 3.3 Estructura del Objeto JSON (`photos`)
```json
{
  "front": "https://pub-...r2.dev/inspections/front_17310000.jpg",
  "back": "https://pub-...r2.dev/inspections/back_17310000.jpg",
  "left": "https://pub-...r2.dev/inspections/left_17310000.jpg",
  "right": "https://pub-...r2.dev/inspections/right_17310000.jpg",
  "engine": "https://pub-...r2.dev/inspections/engine_17310000.jpg",
  "dashboard_running": "https://pub-...r2.dev/inspections/dashboard_running_17310000.jpg",
  "obd_scan": "https://pub-...r2.dev/inspections/obd_scan_17310000.jpg",
  "interior_dash": "https://pub-...r2.dev/inspections/interior_dash_17310000.jpg",
  "interior_front": "https://pub-...r2.dev/inspections/interior_front_17310000.jpg",
  "interior_back": "https://pub-...r2.dev/inspections/interior_back_17310000.jpg",
  "tires_front_left": "https://pub-...r2.dev/inspections/tires_front_left_17310000.jpg",
  "tires_front_right": "https://pub-...r2.dev/inspections/tires_front_right_17310000.jpg",
  "tires_back_left": "https://pub-...r2.dev/inspections/tires_back_left_17310000.jpg",
  "tires_back_right": "https://pub-...r2.dev/inspections/tires_back_right_17310000.jpg"
}
```
