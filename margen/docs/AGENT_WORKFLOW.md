# Flujo de trabajo con agentes — Margen

Resumen operativo de cómo se construyó la app por olas y de las reglas que deben seguir futuros agentes. Los scripts de orquestación viven en `docs/workflows/*.js` (herramientas de coordinación, **no** código de la aplicación) y no se despliegan.

## Fases

1. **Auditoría / base**
   Lectura de `../DESIGN.md`, `../goal.txt`, `AGENTS.md`, `README.md` y del árbol. Auditorías de solo lectura en `docs/ACCESSIBILITY_AUDIT.md`, `docs/PERFORMANCE_AUDIT.md`, `docs/DESIGN_REVIEW.md` y `docs/PLATFORM_AUDIT.md`; su contraste posterior con el código está en `docs/AUDIT_RESOLUTION.md`.
2. **Fundación (`docs/workflows/foundation.js`)**
   Tokens de diseño, kit propio de diálogos/hojas/menús, dominio, endurecimiento de SQLite/FTS, arranque y recuperación, export/import y motores de lienzo/boceto. Se fijaron las APIs públicas que las olas siguientes debían conservar.
3. **Olas paralelas (`micro1.js`, `micro2.js`, `micro3.js`, `vertical.js`, `features.js`, `burst.js`)**
   - **Micro:** taxonomía y documentación, pruebas extra, pulido de búsqueda/lista, benchmark, plantillas de dominio, dialog propio.
   - **Vertical:** split de archivos grandes en `features/*/screen/*` y `db/repositories/*`, adopción de hojas/diálogos propios, tokens y componentes.
   - **Features:** centro de herramientas (`features/tools`), utilidades de nota/lienzo/boceto, activos de marca monocromáticos, auditorías.
   - **Burst:** muchos micro-agentes disjuntos para adoptar el kit compartido (`Checkbox`, `RadioRow`, `ChoiceChip`, `SectionLabel`, `StatTile`, `FloatingPanel`, `BusyOverlay`), `useAnnounce`, accesibilidad, rendimiento y utilidades pequeñas.
4. **Fixes (`fix.js`)**
   Resolución de hallazgos de las auditorías: diálogo anidado sobre hoja (`dialogHost` + `ModalSurface` embebido), `usePreventRemove` condicional, anuncios iOS/Android, mapeo de hápticas Android, optimizaciones de rutas calientes y cableado de `ToolsSheet`/herramientas.
5. **Final (`final.js`)**
   Actualización de documentación, revisión de regresiones, verificación de cobertura extra y comprobaciones finales. El trabajo se agrupa en commits por ola (`git log --oneline`).

## Reglas de propiedad y convivencia

- **Propiedad estricta de archivos:** cada agente edita solo los archivos/rutas asignados. Otros agentes trabajan en paralelo sobre el resto del árbol.
- **Leer lo último antes de editar**; no revertir cambios ajenos ni reformatear el repositorio completo (nada de formatters o autofixers globales).
- **Compatibilidad:** conservar nombres/firmas exportadas y props existentes (cambios aditivos) salvo que la tarea permita romperlos; si se extrae código, mantener re-exports/fachadas.
- **Sin dependencias nuevas** salvo autorización explícita. Para añadir/actualizar una librería Expo usar `npx expo install`.
- **Diseño:** estética editorial minimalista de `DESIGN.md`; tokens de `src/design/tokens.ts` (nada de colores/tamaños literales); UI en español (tú, sin voseo), sin `Alert.alert` del sistema; comentarios concisos.
- **Verificación antes de declarar terminado:** `npm run typecheck` y `npm test` (o el test dirigido durante la edición, y la suite completa al cerrar). Comunicar números reales de la ejecución y no inventar resultados de dispositivo.
- **Sin tocar lo no verificado:** lo que requiere build nativo/dispositivo se marca como pendiente de verificación en `docs/PLATFORM_NOTES.md` y `docs/DESIGN_QUALITY_GATES.md`.
- **Informe estructurado:** cada agente devuelve resumen, archivos cambiados/nuevos, cambios de API, hallazgos/fixes, pruebas ejecutadas y riesgos.
- **Entorno (ver `AGENTS.md`):** nada de builds/cachés en `C:`; usar `L:` (ruta corta si Ninja/Reanimated falla por MAX_PATH); no usar el emulador del usuario sin indicación; no dejar procesos en segundo plano.

## Comandos de referencia

```bash
cd margen
npm run typecheck                 # tsc --noEmit
npm test                          # bun test tests/unit (suite completa)
bun test tests/unit/<archivo>.test.ts   # prueba dirigida durante la edición
npm run lint                      # expo lint
npx expo-doctor                   # diagnóstico de proyecto/dependencias
bun run tests/benchmarks/spatial.ts     # benchmark de dominio (manual; ver docs/BENCHMARKS.md)
```

## Al añadir o mover código

- Colocar cada archivo en la capa correcta según `docs/ARCHITECTURE.md` (dominio puro sin RN; adaptadores en `infrastructure/`; componentes sin dominio; features por capacidad).
- Actualizar `docs/FILE_TAXONOMY.md` (inventario completo de `src/` y `tests/`) y `docs/ARCHITECTURE.md` si cambian capas, deps o splits.
- Añadir pruebas de lógica pura en `tests/unit/` con `bun:test`; evitar tests que dependan de React Native (usar helpers puros o comprobaciones estáticas de contrato como en `tools-sheet.test.ts`).
- Fechar cualquier estado verificado en `docs/DESIGN_QUALITY_GATES.md` con los números reales de la última ejecución.
