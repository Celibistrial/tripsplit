export type Role = 'admin' | 'member';

export interface Member {
  id: string;
  name: string;
  /** Firebase auth uid of the person who claimed this member. null = placeholder added by an admin. */
  uid: string | null;
  role: Role;
  /** ms epoch — when this person joined the trip */
  joinedAt: number;
  /** ms epoch — from this moment on they are inactive and not charged. null = still on the trip */
  leftAt: number | null;
  color: string;
  upi?: string;
  createdAt?: number;
}

export const CATEGORIES = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export type SplitType = 'equal' | 'exact' | 'shares' | 'percent';

export interface Expense {
  id: string;
  kind: 'expense' | 'settlement';
  title: string;
  /** Amount in the trip base currency, integer minor units (paise / cents). */
  amount: number;
  /** Original amount (minor units of originalCurrency) if entered in a foreign currency */
  originalAmount?: number | null;
  originalCurrency?: string | null;
  /** base units per 1 unit of originalCurrency */
  fxRate?: number | null;
  category: Category;
  /** ms epoch — when the expense happened */
  date: number;
  paidBy: string;
  splitType: SplitType;
  participants: string[];
  /** exact: minor units per member. shares: weight per member. percent: percent per member (may be fractional). */
  splitValues?: Record<string, number> | null;
  /** Members included even though they were inactive on the expense date (admin override). */
  overrides?: string[];
  isFixed?: boolean;
  notes?: string;
  createdBy?: string;
  createdAt?: number;
  updatedAt?: number;
  version?: number;
}

export const TRAVEL_MODES = ['car', 'bus', 'train', 'flight', 'bike', 'walk'] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

export interface Stop {
  id: string;
  name: string;
  /** fractional ordering key — lets anyone insert between two stops by touching only one document */
  order: number;
  arrival?: number | null;
  departure?: number | null;
  /** planned stay in hours (optional, derived from arrival/departure when both are set) */
  stayHours?: number | null;
  notes?: string;
  lat?: number | null;
  lng?: number | null;
  updatedAt?: number;
}

export interface Leg {
  /** `${fromStopId}__${toStopId}` */
  id: string;
  from: string;
  to: string;
  mode: TravelMode;
  notes?: string;
  updatedAt?: number;
}

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: number;
  endDate: number;
  currency: string;
  joinCode: string;
  status: 'open' | 'closed';
  closedAt?: number | null;
  memberUids: string[];
  adminUids: string[];
  budget?: number | null;
  createdBy: string;
  createdAt: number;
  isDemo?: boolean;
}

export interface Activity {
  id: string;
  at: number;
  actor: string;
  text: string;
  icon?: string;
}
