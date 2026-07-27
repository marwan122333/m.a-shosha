import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateRandomPin15(): string {
  let pin = '';
  for (let i = 0; i < 15; i++) {
    pin += Math.floor(Math.random() * 10).toString();
  }
  return pin;
}
