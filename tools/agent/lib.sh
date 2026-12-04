# shellcheck shell=bash
# Shared functions for the tools/agent scripts. Source it; do not run it.
# Contracts: tools/agent/README.md. Every script prints exactly one summary line last:
#   RESULT <script> <ok|fail|blocked> [<key>=<value> ...] log=<path>
# Exit codes: 0 ok, 1 tests or checks failed, 2 bad usage, 3 build failed,
# 4 environment missing something, 5 lock wait timed out, 124 command timed out.

AGENT_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_SCRIPT="${AGENT_SCRIPT:-$(basename "$0")}"
AGENT_LOG="${AGENT_LOG:-}"
AGENT_FINISHED=0

# The repo root.
agent_root() {
  git -C "$AGENT_LIB_DIR" rev-parse --show-toplevel
}

# Exits 4, naming the first command that is not on PATH.
agent_require() {
  local cmd
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || agent_die 4 "missing tool: $cmd (install it or put it on PATH)" missing="$cmd"
  done
}

# Puts dotnet on PATH and loads the host env file (K3).
agent_env() {
  local env_file="${SLIDEWORKS_AGENT_ENV:-$HOME/.config/slideworks/agent.env}"
  if [[ -f "$env_file" ]]; then
    # shellcheck source=/dev/null
    source "$env_file"
  fi
  if [[ -n "${DOTNET_ROOT:-}" && -x "$DOTNET_ROOT/dotnet" ]]; then
    :
  elif [[ -x "$HOME/.dotnet/dotnet" ]]; then
    DOTNET_ROOT="$HOME/.dotnet"
  else
    agent_die 4 "dotnet not found in \$DOTNET_ROOT (${DOTNET_ROOT:-unset}) or \$HOME/.dotnet; set DOTNET_ROOT in $env_file" missing=dotnet
  fi
  export DOTNET_ROOT
  export PATH="$DOTNET_ROOT:$PATH"
  export MSBUILDDISABLENODEREUSE=1 DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
}

# The task key: $AGENT_TASK, or the branch name without wip/.
agent_task() {
  if [[ -n "${AGENT_TASK:-}" ]]; then
    printf '%s\n' "$AGENT_TASK"
    return
  fi
  local branch
  branch="$(git -C "$AGENT_LIB_DIR" rev-parse --abbrev-ref HEAD)"
  printf '%s\n' "${branch#wip/}"
}

# Creates and prints this task's scratch folder.
agent_scratch() {
  local dir
  dir="${AGENT_SCRATCH_ROOT:-${TMPDIR:-/tmp}/slideworks-agent}/$(agent_task)"
  mkdir -p "$dir"
  printf '%s\n' "$dir"
}

# Creates and prints a new log path: <scratch>/<name>-<yyyymmdd-HHMMSS>.log (a -N suffix if that name is taken).
# Creation is atomic (noclobber), so two runs started in the same second never share a log.
agent_log() {
  local name="${1:?agent_log needs a name}" base path n=2
  base="$(agent_scratch)/$name-$(date +%Y%m%d-%H%M%S)"
  path="$base.log"
  until (set -o noclobber; : >"$path") 2>/dev/null; do
    [[ -e "$path" ]] || agent_die 4 "cannot create log: $path" reason=no-log
    path="$base-$n.log"
    n=$((n + 1))
  done
  printf '%s\n' "$path"
}

# The file for lock slot <k>: slot 1 is $AGENT_LOCK itself (so one slot is the old single lock),
# slot k > 1 is $AGENT_LOCK.<k>.
agent_lock_slot() {
  local base="${AGENT_LOCK:-/tmp/slideworks-test.lock}"
  if [[ "$1" -eq 1 ]]; then printf '%s\n' "$base"; else printf '%s.%s\n' "$base" "$1"; fi
}

# Prints the number of lock slots: AGENT_LOCK_SLOTS, default 1. Returns 4 when it is not a positive whole number.
agent_lock_slots() {
  local slots="${AGENT_LOCK_SLOTS:-1}"
  if [[ ! "$slots" =~ ^[1-9][0-9]*$ ]]; then
    echo "AGENT_LOCK_SLOTS must be a positive whole number, not '$slots'" >&2
    return 4
  fi
  printf '%s\n' "$slots"
}

# Runs one command under the shared test lock; exits 5 when the lock wait times out.
# Hold the lock for one command only, so other agents can interleave.
#   agent_locked <command...>              takes any one of the AGENT_LOCK_SLOTS slots
#   agent_locked --exclusive <command...>  takes every slot, so nothing else runs beside it
# With more than one slot, an exclusive run first takes the gate ($AGENT_LOCK.gate) and single-slot runs pass
# through the gate before they pick a slot, so a waiting exclusive run is not starved by single-slot runs.
# The command never inherits a lock descriptor: a process it leaves behind (an MSBuild node) cannot hold a slot.
# Each acquisition prints "lock: <time> <task> <script> slot=<k|all> lock_wait_s=<n>" on stderr and appends the same
# line to $AGENT_LOCK.waits, so contention can be measured.
agent_locked() (
  exclusive=0
  if [[ "${1:-}" == --exclusive ]]; then
    exclusive=1
    shift
  fi
  slots="$(agent_lock_slots)" || exit 4
  wait="${AGENT_LOCK_WAIT:-1500}"
  start=$SECONDS
  base="${AGENT_LOCK:-/tmp/slideworks-test.lock}"
  held=()
  left() { local r=$((start + wait - SECONDS)); echo $((r > 0 ? r : 0)); }

  if [[ $slots -eq 1 ]]; then
    exec {fd}>"$base"
    flock -x -w "$(left)" "$fd" || exit 5
    held+=("$fd")
    got=1
  elif [[ $exclusive -eq 1 ]]; then
    exec {fd}>"$base.gate"
    flock -x -w "$(left)" "$fd" || exit 5
    held+=("$fd")
    for ((k = 1; k <= slots; k++)); do
      exec {fd}>"$(agent_lock_slot "$k")"
      flock -x -w "$(left)" "$fd" || exit 5
      held+=("$fd")
    done
    got=all
  else
    exec {gate}>"$base.gate"
    flock -s -w "$(left)" "$gate" || exit 5
    got=""
    # One pass takes the first free slot; after a pass with none free, wait up to 2 s on each slot in turn.
    for ((n = 0; ; n++)); do
      k=$((n % slots + 1))
      exec {fd}>"$(agent_lock_slot "$k")"
      if ((n < slots)); then
        flock -x -n "$fd" && got=$k
      else
        t="$(left)"
        flock -x -w $((t < 2 ? t : 2)) "$fd" && got=$k
      fi
      [[ -z "$got" ]] || break
      exec {fd}>&-
      [[ "$(left)" -gt 0 ]] || exit 5
    done
    held+=("$fd")
    exec {gate}>&-
  fi

  line="$(date +%Y-%m-%dT%H:%M:%S) ${AGENT_TASK:--} $AGENT_SCRIPT slot=$got lock_wait_s=$((SECONDS - start))"
  echo "$line" >>"$base.waits" 2>/dev/null || true
  echo "lock: $line" >&2
  (
    for fd in "${held[@]}"; do exec {fd}>&-; done
    exec "$@"
  )
)

# Builds a project or the solution (default src/SlideWorks.slnx) under the lock.
# Output is appended to $AGENT_BUILD_LOG when set, else to a new log; AGENT_BUILD_LOG names it after.
# Returns 0, 3 (build failed), 4 (post-build step failed), 5 (lock wait) or 124 (timeout).
agent_build() {
  local target="${1:-src/SlideWorks.slnx}" root rc=0 start
  root="$(agent_root)"
  [[ "$target" == /* || -e "$target" ]] || target="$root/$target"
  AGENT_BUILD_LOG="${AGENT_BUILD_LOG:-$(agent_log build)}"
  start="$(wc -l <"$AGENT_BUILD_LOG")"
  agent_locked timeout -k 10 "${AGENT_BUILD_TIMEOUT:-900}" \
    dotnet build "$target" -nodeReuse:false -tl:off >>"$AGENT_BUILD_LOG" 2>&1 || rc=$?
  if [[ $rc -eq 5 || $rc -eq 124 ]]; then
    return "$rc"
  fi
  # Green needs both: dotnet build exited 0 and this build's output has the ' 0 Error(s)' line.
  if [[ $rc -ne 0 ]] || ! tail -n +"$((start + 1))" "$AGENT_BUILD_LOG" | grep -q ' 0 Error(s)'; then
    return 3
  fi
  if [[ -n "${AGENT_POST_BUILD:-}" ]]; then
    # AGENT_POST_BUILD is a command line from the host env file; word splitting is intended.
    # shellcheck disable=SC2086
    $AGENT_POST_BUILD "$root" >>"$AGENT_BUILD_LOG" 2>&1 || return 4
  fi
  return 0
}

# Prints the K1 summary line.
agent_result() {
  local script="$1" status="$2" log="$3"
  shift 3
  local line="RESULT $script $status"
  if [[ $# -gt 0 ]]; then
    line+=" $*"
  fi
  printf '%s log=%s\n' "$line" "$log"
}

# Writes <log>.done with the exit code, after the log is complete.
agent_mark_done() {
  printf '%s\n' "$2" >"$1.done"
}

# The status word for an exit code.
agent_status_for() {
  case "$1" in
    0) echo ok ;;
    2 | 4 | 5) echo blocked ;;
    *) echo fail ;;
  esac
}

# Starts a run: makes its log, prints its path, and makes sure the run always ends with a summary and a .done.
agent_start() {
  AGENT_LOG="$(agent_log "$AGENT_SCRIPT")"
  echo "log: $AGENT_LOG"
  trap 'agent__on_exit $?' EXIT
}

agent__on_exit() {
  local rc="$1"
  if [[ $AGENT_FINISHED -eq 0 && -n "$AGENT_LOG" ]]; then
    AGENT_FINISHED=1
    local line
    line="$(agent_result "$AGENT_SCRIPT" "$(agent_status_for "$rc")" "$AGENT_LOG" "exit=$rc" reason=unexpected-exit)"
    printf '%s\n' "$line" >>"$AGENT_LOG"
    printf '%s\n' "$line"
    agent_mark_done "$AGENT_LOG" "$rc"
  fi
}

# Ends a run: appends the summary to the log, prints it, writes the .done marker and exits.
agent_finish() {
  local rc="$1"
  shift
  AGENT_FINISHED=1
  local line
  line="$(agent_result "$AGENT_SCRIPT" "$(agent_status_for "$rc")" "$AGENT_LOG" "$@")"
  printf '%s\n' "$line" >>"$AGENT_LOG"
  printf '%s\n' "$line"
  agent_mark_done "$AGENT_LOG" "$rc"
  exit "$rc"
}

# Ends a run with a message on stderr (and in the log), a summary line and the exit code.
agent_die() {
  local rc="$1" msg="$2"
  shift 2
  [[ -n "$AGENT_LOG" ]] || AGENT_LOG="$(agent_log "$AGENT_SCRIPT")"
  echo "$AGENT_SCRIPT: $msg" | tee -a "$AGENT_LOG" >&2
  agent_finish "$rc" "$@"
}

# Refuses --repeat-each in any form (exit 2).
agent_refuse_repeat_each() {
  local arg
  for arg in "$@"; do
    case "$arg" in
      --repeat-each*) agent_die 2 "--repeat-each is not allowed: run each test once; CI finds flakes" reason=repeat-each ;;
    esac
  done
}
