export type Role = 'BAT' | 'WK' | 'AR' | 'FST' | 'SPN'
export type Tier = 'A*' | 'A' | 'B' | 'C' | 'D'
export const ROLES: Role[] = ['BAT', 'WK', 'AR', 'FST', 'SPN']
export const TIERS: Tier[] = ['A*', 'A', 'B', 'C', 'D']

export interface Player {
  id: string; name: string; role: Role; tier: Tier; points: number
  status: 'pool' | 'sold' | 'unsold'
  soldTo?: string; price?: number; soldAt?: number
}
export interface Team {
  id: string; code: string; name: string; color: string; owner: string
  timeoutsUsed: number; nominations: string[]; shortlist: string[]
  pitch: [number, number, number, number] | null
}
export interface Rules {
  purse: number; squad: number
  roleMin: Record<Role, number>; roleMax: Record<Role, number>
  capAStar: number; capA: number
  base: Record<Tier, number>
  openSecs: number; resetSecs: number; lateSecs: number; lateAfter: number
  fastOpenSecs: number; fastResetSecs: number
  timeouts: number; timeoutSecs: number; nominations: number; planMinutes: number
}
export interface Bid { team: string; amount: number; at: number }
export interface Limit { max: number; block: string | null }
export interface Lot {
  playerId: string; phase: 'open' | 'bidding' | 'sold' | 'unsold'
  bids: Bid[]; startedAt: number; deadline: number; window: number
  limits: Record<string, Limit>
}
export type Status = 'setup' | 'live' | 'paused' | 'timeout' | 'nominating' | 'complete'
export interface LogItem { id: number; at: number; kind: 'sold' | 'unsold' | 'blocked' | 'timeout' | 'admin'; team?: string; text: string }
export interface User { id: string; name: string; email: string; role: 'Admin' | 'Auctioneer' | 'Team'; team?: string; canBid?: boolean; active: boolean; joined: boolean }
export interface EventSummary { id: string; name: string; date: string; skin: AuctionEvent['skin']; status: Status; teams: number; sold: number }
export interface AuctionEvent {
  id: string; name: string; date: string; skin: 'cricket' | 'business'
  status: Status; round: 'main' | 'accelerated'
  rules: Rules; teams: Team[]; players: Player[]
  queue: string[]; lot: Lot | null
  fast: boolean; autoNext: boolean; simulate: boolean
  screen: 'auction' | 'leaderboard'
  heldMs: number; timeoutTeam?: string; timeoutEnds?: number
  playedMs: number; lotsPlayed: number
  log: LogItem[]; seq: number
  /** Set on a practice copy: the event it was copied from. */
  practice?: string
  /** Teams whose bidder is connected right now. */
  online: string[]
}
export interface Db { activeId: string; events: Record<string, AuctionEvent> }
