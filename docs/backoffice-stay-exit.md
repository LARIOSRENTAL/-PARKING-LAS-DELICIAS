# Editar la salida desde Estancias

El botón **Editar estancia** usa una ficha para reservas pendientes sin movimiento y otra para estancias pagadas o iniciadas. Las dos permiten elegir una fecha y hora de salida sin redondear la hora al guardar. Ambas usan la hora de Málaga. Si solo se modifica la entrada, se conserva la salida prevista y se mantiene la regla anterior de días ya pagados. Si se edita el número de días, vuelve a calcularse la salida como antes.

El cambio no reduce automáticamente días pagados ni realiza devoluciones. Gerencia y administración deben seguir usando el flujo separado de reducción ya publicado; ese flujo no forma parte de este cambio. Las reservas pendientes no cobran ni imprimen. Un ajuste de hora dentro de los mismos días, sin cambiar categoría, conserva el importe. Una ampliación pagada conserva la cotización, comprobación de pago y confirmación de importe del flujo habitual. No se toca la entrada de una estancia ya iniciada. Siguen activos los controles de capacidad, compatibilidad de plaza, turno, roles y cambios concurrentes.

## Prueba sintética

`TZ=America/Los_Angeles node tests/backoffice-stay-exit.cjs`

Usa ambas rutas reales de entrada de la ficha con un DOM simulado y respuestas RPC simuladas. No llama a servicios, no modifica reservas ni genera cobros. No sustituye una prueba de integración con PostgreSQL ni una comprobación visual en el panel autenticado.

## Publicación y reversión

1. Revisar la coincidencia del código del RPC actual en el entorno destino con `20261211120000_keep_stay_exit_when_editing_entry.sql` y los permisos para `authenticated`. Guardar las dos definiciones vigentes de los RPC (`parking_save_stay_changes(uuid,uuid,jsonb)`, `parking_edit_pending_stay(uuid,jsonb)`), no datos de clientes.
2. En un entorno de prueba, aplicar `20261216183000_backoffice_explicit_stay_exit.sql`. La migración no migra filas ni permisos de funciones antiguas; los nombres nuevos son opt-in y sin acceso para `anon`.
3. Probar con reservas sintéticas: fecha/hora exacta, actualización de la sesión cuando proceda, tarifa y cero movimientos para cambios sin coste, bloqueo de salida anterior a entrada, bloqueo de reducción de días pagados, rechazo de concurrencia y de conflicto para la plaza. Verificar los dos roles, una reserva pendiente y una estancia iniciada. Asegurar que un cliente antiguo conserva la salida al modificar solo la entrada.
4. Si las pruebas pasan, aplicar la migración en el destino antes de publicar el front. La versión antigua sigue funcionando con el nuevo servidor; la interfaz nueva usa nombres RPC exclusivos para una salida explícita, de modo que un servidor anterior rechaza esa modificación en lugar de guardarla silenciosamente con otra fecha.
5. Para volver atrás, restaurar primero el front y su referencia versionada, luego restaurar únicamente las dos definiciones SQL guardadas y eliminar `public.parking_save_stay_changes_with_exit(uuid,uuid,jsonb)` y `public.parking_edit_pending_stay_with_exit(uuid,jsonb)` en una transacción. No volver a ejecutar toda la migración del 11/12 ni cambiar datos históricos. Si se opta por volver solo el front, las funciones opcionales pueden permanecer sin uso.
