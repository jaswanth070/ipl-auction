import type { AuctionEvent } from '../engine/types.ts'
import { COMFORT_PER_SLOT } from '../engine/rules.ts'

export type GuideRole = 'admin' | 'auctioneer' | 'team'
export interface Step {
  section: string; title: string
  /** Everything matching this is outlined together. */
  target: string
  text: (ev: AuctionEvent) => string[]
  path?: string
  tab?: number
  /** For longer text, so the card stays short. */
  wide?: boolean
}
const column = (from: number, to = from) => Array.from({ length: to - from + 1 }, (_, i) => `.teams tr > :nth-child(${from + i})`).join(', ')

const player: Omit<Step, 'section'> = { title: 'Player on sale', target: '.board .who', text: () => ['The player being sold now, with their set and place in the running order.', 'Tier runs from A* (best) to D. Points count towards squad strength. Base is the opening price. Fair is what those points are worth, so paying less than Fair earns value marks and paying more loses them.'] }
const bid: Omit<Step, 'section'> = { title: 'Current bid', target: '.board .bid', text: () => ['The highest bid and the team holding it. Before anyone bids, this shows the base price.', 'Bids rise by ₹0.25 Cr below ₹5 Cr, by ₹0.5 Cr from ₹5 Cr, and by ₹1 Cr from ₹10 Cr. When a player is sold, this area turns the winning team’s colour.'] }
const clock: Omit<Step, 'section'> = { title: 'Countdown', target: '.board .clock, .board .fuse', text: (ev) => [`There are ${ev.rules.openSecs} seconds for the first bid. Each new bid resets the clock to ${ev.rules.resetSecs} seconds, or ${ev.rules.lateSecs} once there have been more than ${ev.rules.lateAfter} bids. Fast mode shortens this.`, 'It calls Going once, then Going twice in red. At zero the leading team wins the player. With no bids, the player goes unsold.', 'If no other team can still bid, the sale closes almost at once.'] }

const table = (section: string, path?: string): Step[] => [
  { section, path, title: 'Teams table', target: column(1), text: () => ['One row per team, updated with every bid and sale. The row of the leading team is tinted in its colour.', 'The dot beside a name is green when that team’s bidder is connected and a red ring when they are not. Simulated teams always show green.'] },
  { section, path, title: 'Purse and slots', target: column(2, 3), text: (ev) => [`Purse is the money left from ₹${ev.rules.purse} Cr. The bar shows the share remaining.`, `Slots is how many players the team still has to buy to reach ${ev.rules.squad}.`] },
  { section, path, title: 'Max bid', target: column(4), text: () => ['The most this team may pay for the player on sale. It holds back enough for the team to finish a legal squad, and makes sure every other team can still finish too.', `Green is comfortable. Amber means the next bid would leave less than ₹${COMFORT_PER_SLOT} Cr for each remaining slot. Red and struck through means the next bid is over the limit.`, 'If the team cannot bid at all, the reason appears here instead, such as Squad full, A* limit or Needed by others.'] },
  { section, path, title: 'Role coverage', target: column(5, 9), text: () => ['One block for each place in a role. Solid blocks are bought. Red outlines are still required. Grey blocks are optional extras.', 'Every red outline must be filled by the end of the auction.'] },
  { section, path, title: 'Tier limits and score', target: column(10, 12), text: (ev) => [`A* and A count top-tier players against the limits of ${ev.rules.capAStar} and ${ev.rules.capA}. Red means the limit is reached.`, 'Score is the provisional total, followed by the team’s current rank. Pitch marks are added after the auction.'] },
  { section, path, title: 'Time-outs', target: column(13), text: (ev) => [`Dark blocks are time-outs left, out of ${ev.rules.timeouts}. Select them to call a time-out for that team.`, `The clock stops for ${ev.rules.timeoutSecs} seconds and then carries on from where it was.`] },
  { section, path, title: 'Bid for a team', target: column(14), text: () => ['Enters the next bid for that team. Use it when an owner raises a paddle or their device fails.', 'The amount on the button is the exact bid that will be placed. A dash means that team cannot bid right now.', 'On the auctioneer screen, the number on each button is its shortcut: press 1 to bid for the first team, 2 for the second, and so on.'] },
]
const controls = (section: string, keys: boolean, path?: string): Step[] => [
  { section, path, title: 'Main button', target: '.controls > .primary', text: () => ['This always shows the next sensible action: Start auction, Sell now, Mark unsold, Next player, Resume, or Start accelerated round.', 'If some bidders are not connected, Start auction shows how many are and asks for a second press.', 'Sell now closes the sale to the leading team without waiting for the clock. If a new bid lands as you press it, the sale is stopped so you can check.', ...(keys ? ['Shortcuts: S sells, X marks unsold, N brings the next player.'] : [])] },
  { section, path, title: 'Pause and undo', target: '.controls .pair', text: () => ['Pause freezes the clock. Resume continues from the same second.', 'Undo removes the last bid while bidding is open. Otherwise it reverses the last sale: the money is returned and the player comes back first in line. Press Next player to carry on after reversing a sale.', 'Undo sale asks for a second press, so nobody reverses a sale by accident.', ...(keys ? ['Shortcuts: Space pauses and resumes, U undoes.'] : [])] },
  { section, path, title: 'Switches', target: '.controls .switches', text: (ev) => [`Fast mode cuts the clock to ${ev.rules.fastOpenSecs} seconds for the first bid and ${ev.rules.fastResetSecs} after each one.`, 'Auto next brings up the next player by itself after each result. Turn it off to set your own pace.', 'Scores on screen switches the public view from the live sale to the leaderboard.'] },
]
const alerts = (section: string, target: string, path?: string): Step => ({ section, path, title: 'Alerts', target, text: () => ['Things that need attention now. Red is urgent and amber is a warning.', 'You will see blocked bids, a role running short of players, a team with little money for its open slots, bidders who lose connection, and an auction running behind plan.'] })
const scoring = [
  'Strength, 35: points compared with the strongest squad. Coverage, 15: all role minimums met, minus 4 for each gap. Depth, 5: one for each role with a B-tier or better player.',
  'Value, 15: starts at 7.5 and moves by half a mark for every ₹1 Cr saved or overpaid against fair price. Purse, 10: full marks for finishing with ₹5 to 15 Cr. Pitch, 20: from the judges.',
]

export const GUIDES: Record<GuideRole, Step[]> = {
  auctioneer: [
    { section: 'The sale', title: 'Auction status', target: '.topbar .status', text: () => ['Shows whether the auction is live, paused, in a time-out, open for nominations or complete.'] },
    { section: 'The sale', ...player }, { section: 'The sale', ...bid }, { section: 'The sale', ...clock },
    ...controls('Controls', true),
    { section: 'Watching the room', title: 'Pace', target: '.rail .panel:has(.pace)', text: (ev) => [`Dark is time already played, grey is the time still expected, and the red line is the plan of ${ev.rules.planMinutes} minutes.`, 'If the bar passes the red line, turn on Fast mode.'] },
    alerts('Watching the room', '.alertpanel'),
    ...table('Teams'),
    { section: 'Players and results', title: 'Next up', target: '.console .main > .panel:last-child', text: () => ['The next players in order, with role, tier and points, so you can introduce them.', 'Sets run in this order: Marquee, Batters, All-rounders, Wicketkeepers, Fast bowlers, Spinners.'] },
    { section: 'Players and results', title: 'Bids', tab: 0, target: '.rail .panel.fill', text: () => ['Every bid on the current player, newest first. Use it to settle a dispute about who bid what.'] },
    { section: 'Players and results', title: 'Leaderboard', tab: 1, target: '.rail .panel.fill', text: () => ['Provisional ranking out of 100. It moves after every sale.'] },
    { section: 'Players and results', title: 'Sold', tab: 2, target: '.rail .panel.fill', text: () => ['Completed sales, newest first, with the buyer and price.'] },
    { section: 'Ending the auction', title: 'Accelerated round', target: '.controls > .primary', text: (ev) => [`When the last set ends, teams nominate up to ${ev.rules.nominations} unsold players each. Once they are ready, press Start accelerated round here.`, 'After that round, any team still short is given players at base price, so every squad ends complete.'] },
  ],
  team: [
    { section: 'The sale', ...player }, { section: 'The sale', ...bid }, { section: 'The sale', ...clock },
    { section: 'Bidding', title: 'Bid button', target: '.bidbtn', text: () => ['Places the next bid at the amount shown. It counts as soon as you press it, and only the auctioneer can undo it.', 'It reads Sending until the server has your bid, then turns green and reads You lead. If a rival passes you, it gets a red edge and names them. If you cannot bid, it shows the reason.', 'On a keyboard, press B to bid.', 'If a teammate holds the bidding rights, you will see View only.'] },
    { section: 'Bidding', title: 'Jump bids', target: '.bidpad .jumps', text: () => ['Skip one or two steps ahead to put pressure on rivals. A jump above your max bid is switched off.'] },
    { section: 'Bidding', title: 'Your max bid', target: '.maxbid', text: () => ['The most you can pay for this player and still complete a legal squad. The server refuses anything higher.', 'The line below shows the money and slots you would have left after winning at this price.', `It turns amber when that is less than ₹${COMFORT_PER_SLOT} Cr for each remaining slot. You may still bid, but expect to fill up with cheaper players.`] },
    { section: 'Money', title: 'Purse', target: '.pursepanel .figure, .pursepanel .pursebar', text: () => ['Money you have left. Grey is spent and green is free to use.', 'The striped part is held back: the least it would cost to finish your squad at base prices.', 'Aim to finish with ₹5 to 15 Cr. That earns full purse marks.'] },
    { section: 'Money', title: 'Key numbers', target: '.pursepanel .facts', text: (ev) => ['Per slot is your average budget for each player you still need. It is the quickest check on whether you are overspending.', `A* and A show how many top-tier players you have against the limits of ${ev.rules.capAStar} and ${ev.rules.capA}. Rank and Score are provisional.`] },
    { section: 'Money', title: 'Time-out', target: '.pursepanel .wide', text: (ev) => [`Stops the clock for ${ev.rules.timeoutSecs} seconds so your team can talk. You get ${ev.rules.timeouts} for the whole auction.`, 'It asks for a second press, so you cannot use one by accident.', 'You can call one whenever the auction is live. The clock then continues from where it stopped.'] },
    { section: 'Rivals and what is next', title: 'Rivals', target: '.rail .panel:has(.rivals)', text: () => ['Each rival’s purse, open slots and max bid for this player. The tinted row is leading.', 'A dash under Max during bidding means that team cannot buy this player, so you have one less competitor.'] },
    { section: 'Rivals and what is next', title: 'Next up', target: '.rail .panel.fill', text: () => ['The coming players in order. Players on your shortlist are bold with a star, and the top line counts down to the nearest one.'] },
    { section: 'Your squad', title: 'Squad', tab: 0, target: '.squad', text: (ev) => [`Your ${ev.rules.squad} places by role, with the price you paid. Places marked Required must be filled. Optional places are your spare depth.`, 'The line under a role turns from red to green when its minimum is met.'] },
    { section: 'Your squad', title: 'Find players', tab: 1, target: '.filters', text: () => ['Search the full pool, or filter by role and tier. Shortlist shows only the players you have starred. Hide sold is on to start with; turn it off to see who bought whom.'] },
    { section: 'Your squad', title: 'Shortlist players', tab: 1, target: '.console .main .panel.fill tr > :nth-child(-n+2)', text: () => ['Press the star to shortlist a player. Your whole team shares one shortlist, and other teams cannot see it.', 'When a starred player comes up for sale, your bid button says so.'] },
    { section: 'Your squad', title: 'Nominations', tab: 1, target: '.console .main .tabs [role=tab]:nth-child(2)', text: (ev) => [`After the last set, this tab lists unsold players with a Nominate button. Your bidder can pick up to ${ev.rules.nominations} to bring back for the accelerated round.`, 'If you still have gaps after that, players are assigned to you at base price.'] },
    { section: 'Your squad', title: 'Leaderboard', tab: 2, target: '.leaderboard', text: () => ['Every team’s marks, with your row tinted. Scores are provisional until pitches are marked.'] },
    { section: 'Your squad', title: 'How marks work', tab: 2, target: '.leaderboard thead', wide: true, text: () => scoring },
  ],
  admin: [
    { section: 'Live', path: '/admin/live', title: 'Pages', target: '.admin > nav', text: () => ['Live is for running the auction. The rest set up the event, manage people and show results.', 'Auctioneer and Public view open in a new tab. Put Public view on the projector.'] },
    { section: 'Live', path: '/admin/live', title: 'Headline numbers', target: '.kpis', text: () => ['Players sold, unsold and still to come, and the total spent by all teams.', 'Prices against fair shows whether the room is overpaying (plus) or finding bargains (minus). Projected finish turns red when the auction is running over plan.'] },
    { section: 'Live', path: '/admin/live', title: 'Scoreboard', target: '.overview .board', text: () => ['The same scoreboard everyone sees: the player on sale, the current bid and leader, and the countdown.'] },
    ...controls('Live', false, '/admin/live'),
    alerts('Live', '.overview .split:nth-of-type(2) > .panel:last-child', '/admin/live'),
    ...table('Teams table', '/admin/live'),
    { section: 'Charts and activity', path: '/admin/live', title: 'Paid against fair price', target: '.panel:has(.chart)', text: () => ['One dot per sale. Dots above the dashed line cost more than the player was worth, and dots below were bargains.', 'Point at a dot to see the player, the team and the price.'] },
    { section: 'Charts and activity', path: '/admin/live', title: 'Savings by team', target: '.panel:has(.savings)', text: () => ['How far each team’s total spending is below or above the fair price of its squad. This drives the value marks.'] },
    { section: 'Charts and activity', path: '/admin/live', title: 'Activity', target: '.panel:has(.activity)', text: () => ['A running record of sales, unsold players, blocked bids, time-outs and corrections, newest first.'] },
    { section: 'Results', path: '/admin/leaderboard', title: 'Leaderboard', target: '.leaderboard', text: () => ['Marks out of 100 for every team. Ties are split by points, then value, then pitch.', 'Points, Spent and Against fair on the right show what is behind the marks.'] },
    { section: 'Results', path: '/admin/leaderboard', title: 'How marks work', target: '.leaderboard thead', wide: true, text: () => scoring },
    { section: 'Results', path: '/admin/leaderboard', title: 'Export scores', target: '.page > header .btn', text: () => ['Downloads the leaderboard as a CSV file for Excel or your report.'] },
    { section: 'Results', path: '/admin/pitch', title: 'Pitch scores', target: '.page .panel', text: () => ['Enter the judges’ marks after the auction, 0 to 5 for each of the four criteria. The leaderboard updates straight away.', 'A team shows a dash until its first mark is entered. After that, any criterion you have not marked counts as 0.'] },
    { section: 'Event setup', path: '/admin/events', title: 'Events', target: '.page .panel', text: () => ['All your events. The one marked On screen is what every user sees.', 'Opening another event pauses the current one and moves everyone across.'] },
    { section: 'Event setup', path: '/admin/events', title: 'New event', target: '.page > header .btn', text: () => ['Creates an event with 8 teams and 160 players, and opens it for everyone. Cricket uses real cricketers, business uses made-up names.', 'Player names chooses cricket roles or business roles. Simulated teams bid for any team without a connected bidder, which is useful for practice. Leave it off for a real event.'] },
    { section: 'Event setup', path: '/admin/rules', title: 'Clock', target: '.rulegrid .panel:nth-child(1)', text: () => ['Seconds allowed for the first bid and after each later bid. Late bids is the shorter reset used once the number of bids passes Late after.', 'You can change these at any time, even during the auction. They apply from the next bid or player.'] },
    { section: 'Event setup', path: '/admin/rules', title: 'Time-outs and pace', target: '.rulegrid .panel:nth-child(2)', text: () => ['How many time-outs each team gets and how long they last, how many unsold players each team may nominate, and the planned length used for pace warnings.', 'These can also be changed during the auction.'] },
    { section: 'Event setup', path: '/admin/rules', title: 'Purse, squad and tiers', target: '.rulegrid .panel:nth-child(n+3)', text: () => ['Starting purse, squad size, A* and A limits, role minimums and maximums, and base prices.', 'Set these before you start. They lock once the auction begins, so every team plays by the same rules.'] },
    { section: 'Event setup', path: '/admin/teams', title: 'Teams', target: '.page .panel', text: () => ['Edit changes a team’s name, code, owner, colour and time-outs left. Use it to give a time-out back.', 'Open shows that team’s own screen. As an admin you can bid from it, so take care during a live sale.'] },
    { section: 'Event setup', path: '/admin/players', title: 'Player pool', target: '.poolsplit > .panel:first-child', text: () => ['Search, filter, edit or remove players. Sold players and the one on sale are locked.', 'During an auction, a change is refused if it would leave any team unable to finish its squad.'] },
    { section: 'Event setup', path: '/admin/players', title: 'Pool check', target: '.poolsplit > .panel:last-child', text: () => ['Counts players by role and tier. Needed is the minimum for all teams together. A red number means there are too few in that role to start.'] },
    { section: 'People', path: '/admin/users', title: 'Add people', target: '.page > header .btn', text: () => ['Enter a name, email and role to get an invite link. Send it to that person yourself: the site does not send emails.', 'The link works once, for 7 days. They choose their own password, so you never see it.'] },
    { section: 'People', path: '/admin/users', title: 'Roles and access', target: '.page .panel', text: () => ['Admin controls everything. Auctioneer runs the sale but cannot change rules or players. Team sees only its own portal.', 'Can bid gives a team member the bidding rights. Give it to the owner and leave teammates as View only.', 'Select Active to suspend someone, which signs them out at once. The link button makes a new password link if they forget theirs.'] },
  ],
}
