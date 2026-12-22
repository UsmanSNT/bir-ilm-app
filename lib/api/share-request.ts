/**
 * Bir vaqtda bir nechta ekran bitta ma'lumotni so'rasa, serverga bitta so'rov ketadi.
 * Javob keshlanmaydi: so'rov tugagach keyingisi yangidan yuboriladi. `reset` — o'zgarishdan keyin
 * eski (hali tugamagan) so'rov javobi ishlatilmasin.
 */
export function shareRequest<T>(request: () => Promise<T>): { load: () => Promise<T>; reset: () => void } {
  let pending: Promise<T> | null = null;
  return {
    load() {
      if (pending) return pending;
      const current = request().finally(() => { if (pending === current) pending = null; });
      pending = current;
      return current;
    },
    reset() { pending = null; },
  };
}
