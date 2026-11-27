# Auth and collab hardening

Status: resolved

- server/auth.ts:77 clientIp trusts x-forwarded-for unconditionally; spoof bypasses 50/IP login cap. Trust only behind configured proxy.
- server/auth.ts:189 /logout deletes session but never calls revoke(); open /collab sockets keep write access. Also GET logout (CSRF logout).
- server/auth.ts:20,25 scryptSync on event loop for every login; use async scrypt.
- server/auth.ts:194-227 async form callbacks have no catch; DB error = unhandled rejection, request hangs.
- server/collab.ts:57 maxPayload 32MB; viewer filter (collab.ts:30) passes awareness messages. Cut to ~1MB.
- server/monitor.ts:62, versions.ts:192 body overflow req.destroy() never settles promise (needs repro).
- Username lockout (10/15min) lets anyone lock out a known admin; prefer backoff.

## Comments

- Fixed: clientIp trusts x-forwarded-for only if socket peer is loopback/private (NETMAP_TRUST_PROXY=1 force, =0 never); pure tests in tests/auth.test.ts.
- Fixed: /logout now calls revoke() so open /collab sockets close (integration test added). GET kept for existing links; POST also works (Origin check applies). UI links unchanged: SameSite=Strict cookie already blocks cross-site logout CSRF.
- Fixed: login and /account use async scrypt; the failed-attempt counter is charged before the await (else parallel guesses would race past the cap) and refunded on success. hashPass stays sync (users.add/setPass, CLI/seed; rare, not the login path).
- Fixed: login/account/admin callbacks catch errors and answer 500.
- Fixed: collab maxPayload 32MB -> 8MB (real doc ~200KB; validate.ts entity caps keep legit syncs far below). Not 1MB: no evidence a full sync of a grown doc fits.
- Fixed: body() overflow hang confirmed (req.destroy() emits no 'end'). monitor.ts probe report now 413 on >2MB; versions.ts 413 on >10KB; form() settles on close.
- Skipped (as decided): viewer awareness passthrough (viewer cursors are a feature).
- Wontfix-for-now: username lockout (10/15min) can lock out a known admin; revisit with backoff.
