type CoachStudent = {
  grupo: string | null;
  nombre: string;
  apellido?: string | null;
  email?: string | null;
};

export const coachGroupKey = (group: string | null) => (group ?? "").trim().toLocaleLowerCase("es");
const groupOrder = ["g1", "g2", "g3", "g4", "principiante", "aspirantes", "personalizado"];

export function coachGroupOptions(groups: string[]) {
  const rank = (key: string) => {
    const index = groupOrder.indexOf(key);
    return index < 0 ? groupOrder.length : index;
  };
  return Array.from(new Map(groups.map(g => [coachGroupKey(g), g.trim()])).entries())
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "es"));
}

// Filter only the rows already authorized by the coach's existing query/RLS.
export function filterCoachStudents<T extends CoachStudent>(students: T[], group: string | null, search: string): T[] {
  const query = search.trim().toLocaleLowerCase("es");
  return students.filter(student =>
    (group === null || coachGroupKey(student.grupo) === coachGroupKey(group)) &&
    `${student.nombre} ${student.apellido || ""} ${student.email || ""}`.toLocaleLowerCase("es").includes(query)
  );
}