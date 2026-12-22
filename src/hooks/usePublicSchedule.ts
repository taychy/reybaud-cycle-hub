import { useQuery } from "@tanstack/react-query";
import { fetchPublicSchedule } from "@/lib/publicClassSchedule";

export function usePublicSchedule() {
  return useQuery({ queryKey: ["public-class-schedule"], staleTime: 10 * 60_000, queryFn: () => fetchPublicSchedule() });
}
