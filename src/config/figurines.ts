export const figurineIds = ["hagrid", "dumbledore", "malfoy", "ron", "hermione", "harry"] as const;
export type FigurineId = typeof figurineIds[number];
export const figurines = [
 { id: "hagrid", name: "Хагрид", stock: 2 },
 { id: "dumbledore", name: "Дамблдор", stock: 3 },
 { id: "malfoy", name: "Малфой", stock: 7 },
 { id: "ron", name: "Рон", stock: 8 },
 { id: "hermione", name: "Гермиона", stock: 4 },
 { id: "harry", name: "Гарри", stock: 7 }
] as const;
export function figurineSummary(ids: readonly string[] = []) {
 return figurines.map(f => ({ ...f, count: ids.filter(id => id === f.id).length }))
  .filter(f => f.count).map(f => f.name + " × " + f.count).join(", ") || "Не выбраны";
}
export function figurineAvailability(orders: { status: string; figurines?: string[] }[]) {
 const used = orders.filter(o => o.status === "paid").flatMap(o => o.figurines || []);
 return figurines.map(f => ({ ...f, available: Math.max(0, f.stock - used.filter(id => id === f.id).length) }));
}
export function shortage(ids: readonly string[], stock: { id: string; name: string; available: number }[]) {
 return stock.find(f => ids.filter(id => id === f.id).length > f.available);
}
