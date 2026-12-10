export function tangled(a: number, b: number, c: number): number {
  let total = 0;
  for (let i = 0; i < a; i++) {
    if (i % 2 === 0) {
      for (let j = 0; j < b; j++) {
        if (j % 2 === 0) {
          for (let k = 0; k < c; k++) {
            if (k % 2 === 0 && j > 1) {
              total += i + j + k;
            } else if (k % 3 === 0 || i > 2) {
              total -= 1;
            }
          }
        }
      }
    }
  }
  return total;
}
