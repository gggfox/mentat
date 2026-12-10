async function check(): Promise<boolean> {
  return true;
}

export async function run(): Promise<string> {
  if (check()) return "yes";
  return "no";
}
