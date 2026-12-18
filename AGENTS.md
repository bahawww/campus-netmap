# Campus NetMap - read first

Project memory lives in the vault: /home/bahar/vault

1. Read /home/bahar/vault/INDEX.md, then /home/bahar/vault/projects/campus-netmap/CONTEXT.md.
2. Vault rules: /home/bahar/vault/conventions.md (3 KB per note, one fact one home, INDEX row for every note, CHANGELOG row for machine changes).
3. This checkout is the static-data deployment (port 5173). The v1.0 upgrade line lives in /opt/campus-netmap-beta; do not mix the two checkouts.
4. Never serve /opt/campus-netmap/graphify-out/ over HTTP.
5. `next dev` (`npm run dev`) must not leave changes in this file. If `git status` shows AGENTS.md modified after a dev run, discard that change before committing.

## UI and styling

- Styling is Tailwind CSS v4 only. All tokens live in `app/globals.css` in one `@theme static` block; `@utility` helpers are there too. Do not add a second token file or override tokens elsewhere.
- Build UI from the primitives in `src/ui/` (`Button`, `IconButton`, `Dialog`, `BottomSheet`, `Popover`, `DropdownMenu`, `Tooltip`, `Toast`, `Kbd`, `CommandPalette`, ...). Write `size` (and `variant` on `Button`, `label` on `IconButton`) explicitly.
- 4 px spacing grid, no arbitrary values (`p-[13px]`, `bg-[#fff]`), no hex or rgb in components (map colors come from `src/mapPalette.ts`). The guard tests in `tests/tailwind/rules.ts` enforce this; `npm test` runs them.
- Rules: `docs/design-rules.md`. Tokens and class names: `docs/design-tokens.md`, `docs/tailwind-tokens.md`. Primitive gallery: `/dev/ui` (dev server, or a production build with `NETMAP_DEV_PAGES=1`).
