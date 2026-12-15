# BlocDeNotas — Margen

Margen es un bloc de notas espacial, local-first: escribe, adjunta archivos, dibuja bocetos con regla y compás, conecta ideas y exporta contexto revisado para IA. Este repositorio contiene el diseño, el prototipo web de referencia y la **aplicación nativa Expo/React Native** que implementa el MVP.

| Lienzo mental | Editor |
|---|---|
| ![Mapa mental de ideas orbitantes](Mapa%20mental%20de%20ideas%20orbitantes.png) | ![Minimal iOS Note Editor](Minimal%20iOS%20Note%20Editor.png) |

## Contenido

- [`DESIGN.md`](./DESIGN.md): documento de producto, sistema de diseño y arquitectura (fuente de verdad).
- [`margen/`](./margen/README.md): aplicación nativa **Expo SDK 58 / React Native 0.88 / TypeScript** con SQLite (WAL + FTS5), archivos locales, bocetos vectoriales, grafo de conexiones, búsqueda, Context Pack v1 exportable/restaurable y sugerencias locales.
- [`margen.html`](./margen.html): prototipo web anterior conservado como laboratorio.
- Imágenes de referencia del diseño.

## Inicio rápido de la app

```bash
cd margen
npm install
npx expo start --android     # Expo Go
# o compilar e instalar la app nativa:
npx expo run:android
npm run typecheck && npm run lint && npm test
```

Consulta [`margen/README.md`](./margen/README.md) para la arquitectura, el alcance P0 implementado (F01–F10, F17), lo pendiente (P1/P2) y las decisiones técnicas.

## Estado

- Lógica de dominio, layout, conectores y documento nativo: **64 pruebas unitarias** (491 aserciones) con `bun test`.
- `tsc --noEmit` y `expo lint` sin errores; `expo-doctor` 20/20.
- Bundle de producción Android exportado correctamente con Hermes.
- Pendiente de validación en dispositivo físico/E2E automatizada y de voz (F11 Hex, P1).
