export function detailFlag(data: unknown): boolean {
  return typeof data === "object" && data !== null && "showErrorDetail" in data && data.showErrorDetail === true;
}
