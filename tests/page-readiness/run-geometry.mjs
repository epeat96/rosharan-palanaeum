import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isolatedDevServer } from "../helpers/isolated-dev-server.mjs";
const root = fileURLToPath(new URL("./fixture/", import.meta.url));
for (const base of process.argv.includes("--root-only")
  ? ["/"]
  : ["/", "/palanaeum/"]) {
  const server = await isolatedDevServer(root, {
    ...process.env,
    READINESS_BASE: base,
  });
  try {
    console.log(await server.start());
    execFileSync(
      process.execPath,
      ["tests/page-readiness/geometry-browser.mjs"],
      {
        stdio: "inherit",
        env: { ...process.env, READINESS_URL: server.origin + base },
      },
    );
  } finally {
    await server.close();
  }
}
