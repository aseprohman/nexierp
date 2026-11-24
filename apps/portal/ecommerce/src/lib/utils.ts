/** Gabung kelas kondisional — clsx + tailwind-merge (pola shadcn ringkas). */
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
