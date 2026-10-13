#!/bin/sh
set -eu
deployment_image=${1:?Pass a locally built image tag}
deployment_report=${2:-deployment-image-scan.json}
deployment_archive=$(mktemp "${TMPDIR:-/tmp}/deployment-image-XXXXXX.tar")
trap 'rm -f "$deployment_archive"' EXIT HUP INT TERM
docker image save -o "$deployment_archive" "$deployment_image"
# No Docker socket access. The scanner reads only this exported image archive.
# Reject HIGH/CRITICAL findings rather than treating scanner execution as release approval.
docker run --rm -v "$deployment_archive:/scan/image.tar:ro" \
  aquasec/trivy@sha256:af6acf9a6b85dfe389a1941505c0ce9efef52a4719635e1a962f022a3d855daa \
  image --input /scan/image.tar --scanners vuln --severity HIGH,CRITICAL \
  --exit-code 1 --format json --output /dev/stdout > "$deployment_report"
