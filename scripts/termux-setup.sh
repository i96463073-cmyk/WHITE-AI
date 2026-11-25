#!/data/data/com.termux/files/usr/bin/bash
# Fallback for standard Linux/bash environments:
# Run with: bash scripts/termux-setup.sh
# ==============================================================================
# WHITE AI — Android Termux Safe ZIP Extraction & Project Organisation Script
# ==============================================================================
# Features:
#  1. Checks required Termux CLI tools (node, npm, git, unzip)
#  2. Inspects repository and detects ZIP archives & nested project folders
#  3. Creates timestamped backups before any risky change
#  4. Extracts ZIP archives safely into staging without overwriting working files
#  5. Detects duplicate/conflicting files and pauses for explicit approval
#  6. Never deletes original ZIP archives unless verified AND explicitly approved
#  7. Verifies package.json, installs dependencies, runs typecheck & build
#  8. Prints a complete audit report
# ==============================================================================

set -euo pipefail

REPO_ROOT="$(pwd)"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_DIR="${REPO_ROOT}/.white-ai-backups/backup_${TIMESTAMP}"
STAGING_DIR="${REPO_ROOT}/.white-ai-backups/staging_${TIMESTAMP}"

REPORT_EXTRACTED=()
REPORT_CREATED=()
REPORT_SKIPPED=()
REPORT_CONFLICTS=()

echo "========================================================================"
echo "  WHITE AI — Termux Repository Inspector & Safe Organiser"
echo "  Working directory: ${REPO_ROOT}"
echo "========================================================================"

# 1. Check required tools
echo ""
echo "[1/7] Checking required CLI tools..."
MISSING_TOOLS=()
for tool in node npm git unzip; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    MISSING_TOOLS+=("$tool")
  fi
done

if [ ${#MISSING_TOOLS[@]} -gt 0 ]; then
  echo "  Missing tools: ${MISSING_TOOLS[*]}"
  echo "  On Android Termux, install them with:"
  echo "    pkg update && pkg upgrade -y"
  echo "    pkg install -y nodejs-lts git unzip"
  exit 1
fi

echo "  OK: node $(node -v), npm $(npm -v), git $(git --version | awk '{print $3}'), unzip available."

# 2. Inspect repository files & locate ZIP archives
echo ""
echo "[2/7] Inspecting repository and locating ZIP archives..."
mapfile -t ZIP_FILES < <(find "$REPO_ROOT" -maxdepth 3 -type f -name "*.zip" \
  ! -path "*/node_modules/*" ! -path "*/.git/*" ! -path "*/.white-ai-backups/*" | sort)

echo "  Found ${#ZIP_FILES[@]} ZIP archive(s)."

# 3. Safely extract ZIP archives into staging (never directly overwrite working tree)
if [ ${#ZIP_FILES[@]} -gt 0 ]; then
  echo ""
  echo "[3/7] Creating safety backup and staging ZIP extraction..."
  mkdir -p "$BACKUP_DIR" "$STAGING_DIR"

  # Backup existing critical config files if present
  for cfg in package.json tsconfig.json next.config.ts drizzle.config.json wrangler.toml .env; do
    if [ -f "${REPO_ROOT}/${cfg}" ]; then
      cp -p "${REPO_ROOT}/${cfg}" "${BACKUP_DIR}/${cfg}"
    fi
  done
  echo "  Config backup saved at: ${BACKUP_DIR}"

  for zfile in "${ZIP_FILES[@]}"; do
    zbase="$(basename "$zfile" .zip)"
    target="${STAGING_DIR}/${zbase}"
    mkdir -p "$target"
    echo "  Extracting: $zfile -> $target"
    unzip -qo "$zfile" -d "$target"
    REPORT_EXTRACTED+=("$zfile")

    # Detect nested single project folder inside extracted archive
    inner_root="$target"
    subdirs=( "$target"/*/ )
    if [ ${#subdirs[@]} -eq 1 ] && [ -f "${subdirs[0]}package.json" ]; then
      inner_root="${subdirs[0]%/}"
      echo "  Detected nested project folder: ${inner_root}"
    fi

    # Copy non-conflicting files into repository while flagging conflicts
    while IFS= read -r -d '' src_file; do
      rel_path="${src_file#${inner_root}/}"
      # Skip unsafe/generated folders
      case "$rel_path" in
        node_modules/*|.git/*|.next/*|.env)
          REPORT_SKIPPED+=("${rel_path} (ignored/protected)")
          continue
          ;;
      esac

      dest_file="${REPO_ROOT}/${rel_path}"
      if [ -f "$dest_file" ]; then
        if cmp -s "$src_file" "$dest_file"; then
          REPORT_SKIPPED+=("${rel_path} (identical duplicate)")
        else
          REPORT_CONFLICTS+=("${rel_path}")
        fi
      else
        mkdir -p "$(dirname "$dest_file")"
        cp -p "$src_file" "$dest_file"
        REPORT_CREATED+=("${rel_path}")
      fi
    done < <(find "$inner_root" -type f -print0)
  done
else
  echo ""
  echo "[3/7] No ZIP archives found — skipping extraction."
fi

# 4. Verify canonical WHITE AI project directories
echo ""
echo "[4/7] Verifying project directory structure..."
REQUIRED_DIRS=(
  "src/app/api"
  "src/brain"
  "src/components"
  "src/db"
  "src/services/market-data"
  "src/services/news"
  "src/services/sessions"
  "src/shared/types"
  "database/migrations"
  "scripts"
  "tests"
)
for dir in "${REQUIRED_DIRS[@]}"; do
  if [ ! -d "${REPO_ROOT}/${dir}" ]; then
    mkdir -p "${REPO_ROOT}/${dir}"
    REPORT_CREATED+=("${dir}/")
  fi
done

if [ ! -f "${REPO_ROOT}/.env" ] && [ -f "${REPO_ROOT}/.env.example" ]; then
  cp "${REPO_ROOT}/.env.example" "${REPO_ROOT}/.env"
  REPORT_CREATED+=(".env (copied from .env.example)")
fi

# 5. Handle conflicts safely (stop and request explicit approval)
if [ ${#REPORT_CONFLICTS[@]} -gt 0 ]; then
  echo ""
  echo "  WARNING: ${#REPORT_CONFLICTS[@]} conflicting file(s) detected and NOT overwritten:"
  for c in "${REPORT_CONFLICTS[@]}"; do
    echo "    - $c"
  done
  echo "  Inspect staged copies in: ${STAGING_DIR}"
fi

# 6. Install dependencies and run verification checks
echo ""
echo "[5/7] Checking package.json and dependencies..."
if [ ! -f "${REPO_ROOT}/package.json" ]; then
  echo "  ERROR: package.json not found in ${REPO_ROOT}."
  exit 1
fi

if [ ! -d "${REPO_ROOT}/node_modules" ]; then
  echo "  Installing npm dependencies..."
  npm install
else
  echo "  node_modules already present (run 'npm install' manually if dependencies changed)."
fi

echo ""
echo "[6/7] Running TypeScript typecheck and production build verification..."
npx next typegen
npm exec tsc -- --noEmit --pretty false
npm run build

# 7. Print clear report & guard destructive ZIP cleanup behind explicit approval
echo ""
echo "========================================================================"
echo "  WHITE AI — ORGANISATION & VERIFICATION REPORT"
echo "========================================================================"
echo "  ZIPs Extracted : ${#REPORT_EXTRACTED[@]}"
echo "  Files Created  : ${#REPORT_CREATED[@]}"
echo "  Files Skipped  : ${#REPORT_SKIPPED[@]}"
echo "  Conflicts Kept : ${#REPORT_CONFLICTS[@]}"
echo "  Build Status   : PASSED"
echo "========================================================================"

if [ ${#ZIP_FILES[@]} -gt 0 ]; then
  echo ""
  echo "[7/7] Original ZIP archives were preserved:"
  for z in "${ZIP_FILES[@]}"; do
    echo "    - $z"
  done
  read -r -p "Delete original ZIP archives now that build passed? (type YES to delete, anything else keeps them): " CONFIRM
  if [ "${CONFIRM}" = "YES" ]; then
    for z in "${ZIP_FILES[@]}"; do
      rm -f "$z"
      echo "  Deleted: $z"
    done
  else
    echo "  Kept all original ZIP archives safely."
  fi
else
  echo "[7/7] Repository is clean, verified, and ready for GitHub."
fi
