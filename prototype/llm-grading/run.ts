// PROTOTYPE 49: throwaway code. Answers issue #49. Do not merge into the app.
const command = process.argv[2] ?? "report";

if (command === "report") {
  const { report } = await import("./report.ts");
  report();
} else if (command === "label") {
  const { buildLabelUi } = await import("./label.ts");
  console.log(`Open this file in a browser:\nfile://${buildLabelUi()}`);
} else if (command === "simulate") {
  const { simulate } = await import("./simulate.ts");
  simulate();
} else if (command === "live") {
  const { live } = await import("./live.ts");
  await live();
} else {
  console.error("Usage: run.ts report | label | simulate | live [--limit=N] [--model=text]");
  process.exit(1);
}
