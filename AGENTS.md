# AGENTS.md

## Project

Margen is a local-first spatial note-taking application built with Expo, React Native, TypeScript, and SQLite. It combines document editing, spatial organization, and semantic relationships between notes.

The native app lives in [margen/](margen/). Read [DESIGN.md](DESIGN.md) for product behavior and [margen/AGENTS.md](margen/AGENTS.md) for Expo, device, and storage instructions. The root HTML prototype is a historical reference. Make native changes in `margen/src`.

## Engineering Principles

- Prioritize correctness, simplicity, reliability, and maintainability.
- Apply Security by Design, Privacy by Design, and least privilege.
- Protect user data. Never introduce destructive migrations or silent data loss.
- Prefer native platform conventions and accessible interactions.
- Avoid unnecessary dependencies, abstractions, and architectural complexity.
- Preserve existing functionality unless explicitly instructed otherwise.

## Editing and data integrity

- Keep the Markdown source authoritative. Apply formatting in the active native text field as the user types. Saving, losing focus, and opening the preview must never be prerequisites for seeing a heading or an important line.
- Keep the editor, reader, and canvas consistent. When adding syntax, check `domain/markdown.ts`, `features/editor/liveMarkdown.ts`, `features/editor/spanStyle.ts`, and `features/canvas/composition.ts` together. Test incomplete delimiters and literal code.
- Preserve UTF-16 selection offsets, emoji sequences, line endings, undo history, and the order of inline media. Apply a command as one undoable edit in the selected range. Keep the full Markdown source accessible.
- Scope search, suggestions, links, and attachments to the active workspace. Distinguish `# Heading` from `#tag`. Resolve internal references by ID and remap included targets when restoring a Context Pack.
- Derive reference lines from the note body. Keep editable relationships in SQLite. Use the same derived graph for painting, hit testing, counts, and accessible lists. Only persisted relationships expose relationship editing and deletion.
- Keep summaries and suggestions local and user-initiated. Never send note content to a provider or promote a suggestion to a saved relationship without explicit user action.

## Performance

- Treat performance and memory consumption as architectural requirements.
- Virtualize canvas elements and minimize unnecessary rendering.
- Avoid unbounded SVG surfaces, animated nodes, and expensive per-frame calculations.
- Use spatial indexing, caching, progressive rendering, and adaptive detail levels.
- Ensure graceful degradation under resource exhaustion.
- Keep the SVG bounded by the viewport. Batch static paths, animate only affected connections, and reuse routed geometry for hit testing. Recompute obstacle detours after a drag.
- Avoid reading every note on every keystroke. Stream same-workspace candidates, discard obsolete results, and filter the current menu locally.

## Design

- Maintain a minimal, editorial, and intentional visual language.
- Follow Apple Human Interface Guidelines and Android Material Design where appropriate.
- Prioritize typography, spacing, discoverability, gesture consistency, and accessibility.
- Avoid decorative complexity and generic AI-generated aesthetics.
- Keep one canvas as the starting surface. A tap on blank space starts writing. Keep commands, formatting, media, and suggestions contextual.
- Use `Platform.OS` for platform-specific interaction and shared tokens for presentation. Check iOS back navigation and 44 pt targets, Android system back and 48 dp targets, keyboard insets, large text, dark mode, and screen reader labels.

## Workflow

- Inspect existing implementations before making changes.
- Investigate root causes rather than masking symptoms.
- Implement complete, cohesive solutions rather than superficial patches.
- Add regression tests for significant changes.
- Run relevant type checks, linting, tests, and builds.
- Never claim successful validation without evidence.
- Document architectural decisions, limitations, and unresolved risks.

## Verification

Run commands from `margen/` after configuring the storage and cache paths in its local instructions.

```sh
npm run typecheck
npm run lint
npm test
npx expo export --platform ios --platform android --output-dir dist/verification
```

For editing changes, type `# Viaje`, `! Reservar`, and `#viaje` with the keyboard open. Try a slash command, a reference, undo and redo, then reopen the note. For canvas changes, move a note across a connection and check both arrowheads, tap targets, the accessible list, and camera position. Cover one-way and reciprocal references and a manual relationship on the same pair.

Report unit checks, bundle exports, and device observations separately. Identify any platform or assistive technology that could not be exercised. Keep fixtures private and stop only the processes started for the task.

## Definition of Done

A change is complete when it is implemented, integrated, tested, documented where necessary, and does not introduce known security, performance, accessibility, or data integrity regressions.
