export const figurineIds = ["hagrid", "dumbledore", "malfoy", "ron", "hermione", "harry"] as const;
export type FigurineId = typeof figurineIds[number];
export const figurines = [
 { id: "hagrid", name: "Хагрид", stock: 7 },
 { id: "dumbledore", name: "Дамблдор", stock: 7 },
 { id: "malfoy", name: "Малфой", stock: 7 },
 { id: "ron", name: "Рон", stock: 10 },
 { id: "hermione", name: "Гермиона", stock: 10 },
 { id: "harry", name: "Гарри", stock: 10 }
] as const;
export function figurineSummary(ids: readonly string[] = []) {
 return figurines.map(f => ({ ...f, count: ids.filter(id => id === f.id).length }))
  .filter(f => f.count).map(f => f.name + " × " + f.count).join(", ") || "Не выбраны";
}
export function shortage(ids: readonly string[], stock: { id: string; name: string; available: number }[]) {
 return stock.find(f => ids.filter(id => id === f.id).length > f.available);
}
