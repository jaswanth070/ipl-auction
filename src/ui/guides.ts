import type { AuctionEvent } from '../engine/types.ts'
import { clockText, minutes } from '../engine/rules.ts'

export type GuideRole = 'admin' | 'operator' | 'auctioneer' | 'team'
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
const breaks = (ev: AuctionEvent, yes: string) => (ev.rules.breaks ? [yes] : [])
const admin = (path: string, title: string, target: string, ...text: string[]): Step => ({ section: 'Admin', path: '/admin/' + path, title, target, text: () => text })

export const GUIDES: Record<GuideRole, Step[]> = {
  operator: [
    { section: 'Each player', title: 'Your work area', target: '.desk > .work', text: () => ['You enter everything the auctioneer calls, and every other screen follows. This area always shows only the step you are on.', 'First type the number the auctioneer calls. Check the name, then choose Open bidding or Sealed bid.'] },
    { section: 'Each player', title: 'Open bidding', target: '.desk > .work', text: () => ['Set the amount, then press the team that bid it. The amount moves up by itself after each bid, and you can type any higher amount.', 'Keys 1 to 8 press a team. Plus and minus change the amount. When the auctioneer sells, press Sold.', 'A greyed team cannot pay that amount, and its button says why.'] },
    { section: 'Each player', title: 'Sealed bid', target: '.desk > .work', text: () => ['All screens turn purple. Teams type their bids on their own screens, and a dot fills for each one that arrives. Nobody can see the amounts, including you.', 'Press Reveal when the auctioneer says so. The amounts open one by one on every screen, and you then press Sold. If two teams tie at the top, they bid again.'] },
    { section: 'Running the auction', title: 'Auction controls', target: '.side > section:first-child', text: (ev) => ['Pause stops the clock. Undo last result takes back the last sale or unsold result.', ...breaks(ev, `Time break stops the clock for a team for up to ${minutes(ev.rules.breakSecs)}.`), 'Buttons that are hard to take back ask for a second press.'] },
    { section: 'Running the auction', title: 'Public screen', target: '.side .seg', text: () => ['Switch the public screen between the auction and the leaderboard. It goes back to the auction when you call the next player.', 'If the room has a second screen, open the Leaderboard page on it. That one stays on the leaderboard.'] },
    { section: 'Running the auction', title: 'Working in pairs', target: '.topbar .status', text: () => ['Two operators can work at once and see the same thing. If you both enter the same bid, it counts once.'] },
  ],
  auctioneer: [
    { section: 'Your screen', title: 'The player', target: '.stage', text: () => ['Between players, this shows every number still in the draw. Call one, and the console operator brings that player up.', 'It then shows the player, the current bid and the time left. You have nothing to press: the operator enters what you say.'] },
    { section: 'Your screen', title: 'Teams', target: '.sheet', text: () => ['Money left, and the most each team can pay for this player while still being able to finish its squad.', 'On the right is how many of each role a team has bought, out of the minimum it needs. Green means it has enough.'] },
    { section: 'Your screen', title: 'Players available', target: '.strip', text: () => ['How many players of each role can still be bought.'] },
  ],
  team: [
    { section: 'Your screen', title: 'Your money', target: '.purse', text: () => ['What you have left, how many players you have bought, and the average you can spend on each place still open.'] },
    { section: 'Your screen', title: 'The player on sale', target: '.now', text: () => ['Who is being sold, the current bid and the most you can pay. Bid out loud or with your paddle: you do not bid on this screen.', 'The exception is a sealed bid. The screen turns purple and asks for your amount. Nobody else can see it until the operator reveals all the bids. Until then you can change it.'] },
    { section: 'Your screen', title: 'My players', tab: 0, target: '.sheet', text: () => ['The players you have bought in each role, and how many more you need.'] },
    { section: 'Your screen', title: 'All teams', tab: 1, target: '.sheet', text: () => ['Every team’s money and players, with your row tinted.'] },
  ],
  admin: [
    admin('overview', 'Overview', '.page', 'A checklist of what is left to do before the auction, and what has happened so far.'),
    { section: 'Admin', path: '/admin/overview', title: 'Screens', target: '.admin > nav', text: () => ['The top links are for setting up. The bottom ones open the screens used on the day, each in its own tab.', 'Practice runs everything on a copy, so you can try it without touching the real event.'] },
    { section: 'Admin', path: '/admin/settings', title: 'Time for each player', target: '.rulegrid .panel:nth-child(1)', text: (ev) => [`Each category has its own time. Type minutes, such as 5 or 4:30. Marquee is ${clockText(ev.rules.clock.MQ * 1000)} now.`, 'You can change times and breaks even during the auction. They apply from the next player.'] },
    admin('settings', 'Time breaks', '.rulegrid .panel:nth-child(2)', 'Turn breaks on or off. When they are on, set the longest break and how many each team gets.'),
    admin('settings', 'Money, squad and prices', '.rulegrid .panel:nth-child(n+4)', 'Every event keeps its own settings. These lock when the auction starts, so every team plays by the same rules.'),
    admin('players', 'Players and numbers', '.poolsplit > .panel:first-child', 'Each player has a random number across all categories. Only you and the console operators can see which number is whose.', 'Shuffle numbers gives everyone a new one. Number list downloads them for printing slips.'),
    admin('people', 'People', '.page .panel', 'Add someone to get a link, and send it to them yourself. The link works once, for 7 days, and they choose their own password.', 'There can be at most two console operators. Each team needs one person who can send sealed bids.'),
    { ...admin('results', 'Scores', '.leaderboard'), wide: true, text: () => ['Strength, 35: points compared with the strongest squad. Coverage, 15: every role minimum met, minus 4 for each gap. Depth, 5: one for each role with a B or better player.', 'Value, 15: starts at 7.5 and moves half a mark for each ₹1 Cr saved or overpaid against fair price. Money left, 10: full marks for finishing with ₹5 to 15 Cr. Pitch, 20: from the judges.'] },
    admin('events', 'Events', '.page .panel', 'Opening an event moves every screen to it. A new event can start with standard settings or copy the current one.'),
  ],
}
