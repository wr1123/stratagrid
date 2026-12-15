#!/usr/bin/env bash
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
PASS="${1:-}"
BASE="${2:-http://127.0.0.1:8196}"
CONTAINER="${3:-stratagrid-v2-test}"

if [ -z "$PASS" ]; then
  echo "Uso: $0 <ADMIN_PASSWORD> [BASE_URL] [CONTAINER]"
  exit 2
fi

LOG="$DIR/last_dev_run.log"
: > "$LOG"

SUITES=(
  "qa_security_persistence.py"
  "forensic_audit.py"
  "qa_advanced_dev.py"
  "stress_stratagrid.py"
)

RESULTS=()
OVERALL=0

for s in "${SUITES[@]}"; do
  echo "" | tee -a "$LOG"
  echo "########################################################" | tee -a "$LOG"
  echo ">>> EJECUTANDO: $s" | tee -a "$LOG"
  echo "########################################################" | tee -a "$LOG"
  python3 "$DIR/$s" --base "$BASE" --container "$CONTAINER" --user admin --password "$PASS" 2>&1 | tee -a "$LOG"
  rc=${PIPESTATUS[0]}
  if [ "$rc" -eq 0 ]; then
    RESULTS+=("[PASS] $s")
  else
    RESULTS+=("[FAIL] $s (exit=$rc)")
    OVERALL=1
  fi
done

echo "" | tee -a "$LOG"
echo "========================================================" | tee -a "$LOG"
echo "RESUMEN GLOBAL SUITE DEV ($BASE · $CONTAINER)" | tee -a "$LOG"
echo "========================================================" | tee -a "$LOG"
for r in "${RESULTS[@]}"; do
  echo "  $r" | tee -a "$LOG"
done
echo "Log completo: $LOG" | tee -a "$LOG"
exit "$OVERALL"
