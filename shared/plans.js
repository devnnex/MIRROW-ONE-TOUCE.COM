export const plans = Object.freeze({
  mensual: { title: "Mensual", pesos: 20_000, months: 1 },
  anual: { title: "Anual", pesos: 180_000, months: 12 }
});

export function pesos(price) {
  return "$" + new Intl.NumberFormat("es-CO").format(price);
}

// Mantiene la hora y ajusta el día si el mes de destino es más corto.
export function addMonths(ms, months) {
  const date = new Date(ms);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months, 1);
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, end.getUTCDate()));
  return date.getTime();
}
