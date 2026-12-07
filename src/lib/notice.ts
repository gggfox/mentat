type Listener = () => void;

let current: string | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

export function subscribeNotice(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getNotice(): string | null {
  return current;
}

export function showError(message: string) {
  current = message;
  emit();
}

export function clearNotice() {
  if (current === null) return;
  current = null;
  emit();
}

export function mutationFailed(action: string): (err: unknown) => void {
  return (err) => {
    console.error(`Failed to ${action}`, err);
    showError(`Could not ${action}. Your change may not be saved.`);
  };
}
