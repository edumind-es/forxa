#!/usr/bin/env bash
# desplegar.sh — compila Forxa y verifica que el resultado es válido.
#
# Lo llama el lanzador del servidor desde la raíz del repositorio.
# No escribe nada fuera del repositorio, no usa sudo y no toca nginx ni
# enlaces simbólicos: solo instala dependencias y genera dist/.
#
# Uso:
#   bash scripts/desplegar.sh

set -euo pipefail

# --- Comprobaciones previas ---------------------------------------------------

# El script debe ejecutarse desde la raíz del repositorio (donde está package.json).
if [[ ! -f package.json ]]; then
  echo "ERROR: no se encuentra package.json. Ejecuta el script desde la raíz del repositorio." >&2
  exit 1
fi

# --- Instalación de dependencias ---------------------------------------------

echo "→ Instalando dependencias (npm ci)…"
npm ci

# --- Compilación -------------------------------------------------------------

echo "→ Compilando (npm run build)…"
npm run build

# --- Verificación del artefacto ----------------------------------------------

echo "→ Verificando dist/index.html…"
if [[ ! -f dist/index.html ]]; then
  echo "ERROR: dist/index.html no existe tras la compilación." >&2
  exit 1
fi

echo "✓ Compilación completada. Los archivos están en dist/."
