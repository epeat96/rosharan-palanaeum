#!/bin/sh
set -eu
deployment_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
deployment_scanner=$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).trivy)' "$deployment_root/.github/build-inputs.json")
deployment_image=${1:?Pass a locally built image tag}
deployment_report=${2:-deployment-image-scan.json}
deployment_archive=$(mktemp "${TMPDIR:-/tmp}/deployment-image-XXXXXX.tar")
trap 'rm -f "$deployment_archive"' EXIT HUP INT TERM
docker image save -o "$deployment_archive" "$deployment_image"
# No Docker socket access. The scanner reads only this exported image archive.
# Reject HIGH/CRITICAL findings rather than treating scanner execution as release approval.
docker run --rm -v "$deployment_archive:/scan/image.tar:ro" \
  "$deployment_scanner" \
  image --input /scan/image.tar --scanners vuln --severity HIGH,CRITICAL \
  --exit-code 1 --format json --output /dev/stdout > "$deployment_report"
