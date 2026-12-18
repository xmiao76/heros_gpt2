import { mkdir, writeFile } from "node:fs/promises";
import { controls } from "./controls.mjs";

const url = "http://localhost:4173/";
const root = "evidence/g5";
await mkdir(root, { recursive: true });
const results = [];
for (const channel of ["chrome", "msedge"]) {
  for (const width of [1280, 1920]) {
    const out = `${root}/${channel}-${width}`;
    const row = { channel, width, height: (width * 9) / 16, out };
    results.push(row);
    try {
      const { browser, userAgent, exchangeTicks, checkpoints, errors } =
        await controls({ channel, width, out, url });
      Object.assign(row, {
        status: "pass",
        browser,
        userAgent,
        exchangeTicks,
        checkpoints: checkpoints.length,
        errors,
      });
    } catch (error) {
      console.error(channel, width, error);
      Object.assign(row, {
        status: "fail",
        error: String(error.stack || error),
      });
      process.exitCode = 1;
    }
    await writeFile(
      `${root}/matrix.json`,
      JSON.stringify(
        {
          url,
          method:
            "Headless installed browsers, keyboard exchange and controls, fixture outcomes, retries, records and denied storage.",
          results,
        },
        null,
        2,
      ),
    );
  }
}
