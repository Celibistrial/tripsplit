import { createContext, useContext } from 'react';
import type { TripData } from '../lib/useTrip';
import type { Expense, Member, Trip } from '../lib/types';

export interface ExpensePreset {
  kind?: 'expense' | 'settlement';
  isFixed?: boolean;
  paidBy?: string;
  to?: string;
  amount?: number;
  title?: string;
}

export interface TripCtx extends TripData {
  trip: Trip;
  /** open the add/edit expense sheet */
  openExpense: (e?: Expense | null, preset?: ExpensePreset) => void;
  memberById: Map<string, Member>;
  myName: string;
  closed: boolean;
}

export const TripContext = createContext<TripCtx | null>(null);

export function useTripCtx(): TripCtx {
  const c = useContext(TripContext);
  if (!c) throw new Error('useTripCtx outside TripContext');
  return c;
}
