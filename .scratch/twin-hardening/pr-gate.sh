#!/usr/bin/env bash
# Gerbang mekanis satu PR: pr-gate.sh <nomor> "<regex berkas diizinkan>"  (keluar 1 bila gagal)
set -u; N=$1; ALLOW=$2; R=bahawww/campus-netmap; rc=0
BODY=$(gh pr view "$N" -R $R --json title,body,commits -q '[.title,.body,(.commits[]|.messageHeadline+" "+.messageBody)]|join("\n")')
if echo "$BODY" | grep -iEq 'co-authored|generated with|antigravity|gemini|claude|anthropic'; then echo "FAIL atribusi AI di PR/commit"; rc=1; else echo "ok atribusi"; fi
FILES=$(gh pr diff "$N" -R $R --name-only)
BAD=$(echo "$FILES" | grep -Ev "$ALLOW" || true)
if [ -n "$BAD" ]; then echo "FAIL berkas di luar lingkup:"; echo "$BAD"; rc=1; else echo "ok berkas ($(echo "$FILES" | wc -l))"; fi
echo "$FILES" | grep -Eq '^(\.scratch|node_modules|public/data)/' && { echo "FAIL berkas terlarang"; rc=1; }
exit $rc
