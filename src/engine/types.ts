export type Role = 'BAT' | 'WK' | 'AR' | 'FST' | 'SPN'
export type Tier = 'A*' | 'A' | 'B' | 'C' | 'D'
/** Marquee (every A* player) plus the five roles. Each has its own time limit. */
export type Category = 'MQ' | Role
export const ROLES: Role[] = ['BAT', 'WK', 'AR', 'FST', 'SPN']
export const TIERS: Tier[] = ['A*', 'A', 'B', 'C', 'D']
export const CATEGORIES: Category[] = ['MQ', ...ROLES]

export interface Player {
  id: string; name: string; role: Role; tier: Tier; points: number
  /** Drawn at random. Hidden from teams, the auctioneer and the public until the player comes up. */
  no?: number
  status: 'pool' | 'sold' | 'unsold'
  soldTo?: string; price?: number; soldAt?: number
  /** Given to a team at base price when the auction finished. */
  filled?: boolean
}
export interface Team {
  id: string; code: string; name: string; color: string; owner: string
  breaksUsed: number
  pitch: [number, number, number, number] | null
}
export interface Rules {
  purse: number; squad: number
  roleMin: Record<Role, number>; roleMax: Record<Role, number>
  capAStar: number; capA: number
  base: Record<Tier, number>
  /** Seconds allowed for each player. */
  clock: Record<Category, number>; sealedSecs: number
  breaks: boolean; breakCount: number; breakSecs: number
  fillSquads: boolean
}
export interface Bid { team: string; amount: number; at: number }
export interface Offer { team: string; amount: number }
export interface Limit { max: number; block: string | null }
export interface Lot {
  playerId: string; sealed: boolean; phase: 'bidding' | 'revealed' | 'sold' | 'unsold'
  bids: Bid[]; startedAt: number; deadline: number; window: number; took: number
  limits: Record<string, Limit>
  /** Sealed amounts. They stay on the server: `viewer` in server/access.ts removes them for everyone. */
  offers?: Record<string, number>
  /** Teams that have answered, without their amounts. */
  submitted: string[]
  /** This viewer's own sealed amount. 0 means no bid. Added by the server for that team only. */
  mine?: number
  /** Highest first. Exists only once revealed. */
  results?: Offer[]; revealedAt?: number
  /** After a tie: the only teams bidding again, and the amount they tied on. */
  among?: string[]; floor?: number
}
export type Status = 'setup' | 'live' | 'paused' | 'break' | 'complete'
export interface LogItem { id: number; at: number; kind: 'sold' | 'unsold' | 'break' | 'admin'; team?: string; text: string }
export interface User { id: string; name: string; email: string; role: 'Admin' | 'Operator' | 'Auctioneer' | 'Team'; team?: string; canBid?: boolean; active: boolean; joined: boolean }
export interface EventSummary { id: string; name: string; date: string; skin: AuctionEvent['skin']; status: Status; teams: number; sold: number }
export interface AuctionEvent {
  id: string; name: string; date: string; skin: 'cricket' | 'business'
  status: Status
  rules: Rules; teams: Team[]; players: Player[]
  lot: Lot | null
  screen: 'auction' | 'leaderboard'
  heldMs: number; breakTeam?: string; breakEnds?: number
  playedMs: number; lotsPlayed: number
  log: LogItem[]; seq: number
  /** Set on a practice copy: the event it was copied from. */
  practice?: string
  /** Teams that can send a sealed bid and are connected right now. */
  online: string[]
  /** Numbers still to be called, and those that went unsold. Added by the server for each viewer. */
  numbers?: { left: number[]; again: number[] }
}
export interface Db { activeId: string; events: Record<string, AuctionEvent> }
