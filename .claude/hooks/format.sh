#!/bin/sh
file=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const i=JSON.parse(s).tool_input||{};process.stdout.write(i.file_path||"")}catch{}})')
[ -n "$file" ] && [ -f "$file" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
pnpm exec biome check --write --no-errors-on-unmatched --files-ignore-unknown=true "$file" >&2 || true
exit 0
