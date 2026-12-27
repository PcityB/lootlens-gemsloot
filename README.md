# LootLens for Gemsloot

A Chromium extension (Manifest V3) that finds profitable in-app purchase cash-back milestones on [Gemsloot](https://gemsloot.com) and filters Ascend offers by platform.

## Install

1. Open `chrome://extensions` in Chrome, Edge, Brave, or another Chromium browser.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder (the one containing `manifest.json`).
4. Open or refresh `https://gemsloot.com`.

Click the **LootLens** pill in the bottom-right corner, or click the extension toolbar icon, to open the drawer. No build step is needed.

## What it does

- **Scans the full offer catalog** (about 4,400 offers) through Gemsloot's own API, reads each offer's steps, and keeps the purchase milestones.
- **Finds "make any purchase" milestones** and ranks them from highest to lowest payout.
- **Calculates profit** for milestones with a stated price: `profit = payout - spend`, plus ROI.
  - Example: `Spend $1.99` that pays `$2.42` shows spend `$1.99`, payout `$2.42`, profit `+$0.43`, ROI `22%`.
  - Amounts are read from milestone names (`$1.99`, `US$1.99`, `USD 1.99`, `1.99 USD`), including ranges and multi-purchase requirements such as `Purchase 3 times (each ≥$5)` (spend `$15.00`).
  - Repeatable steps are counted once per completion, not multiplied.
  - Payouts include step or offer boosts when Gemsloot shows one.
- **Sorts by** best profit, highest payout, best ROI, lowest spend, or offer name. Choosing “'Make any purchase' milestones” switches the sort to highest payout, since those milestones have no stated spend.
- **Filters by** offer type (all offers, or games and apps only), boost (all offers, or boosted offers only), platform (Android, iOS, Windows, Mac), milestone type, minimum profit/ROI, maximum spend, minimum payout, profitable only, and saved offers.
- **"Games & apps" offer type** hides casino/gambling offers and finance/deposit offers. Example: with "Games & apps" on, the top profit result is a game milestone (FarmVille 3, +$26.00) instead of SoFi deposit offers or Spree Casino. The chip is in the drawer's controls and in the native Ascend bar.
- **"Boosted only" boost filter** keeps offers where Gemsloot shows a boost: a non-empty `boost_display` badge on the offer, a `boost_full` value, or any step with a `boost` value above zero. Boosted offers also show a gold **Boosted** tag (for example `Boosted +50%`) on their cards. The chip is in the drawer's controls and in the native Ascend bar, and it works together with the other filters.
- **Search examples** (combine freely in the search box):
  - `monopoly` — offer or provider text
  - `"any purchase"` — exact phrase
  - `profit>2`, `roi>=50`, `spend<=5`, `payout>10` — numeric guards
  - `platform:ios` or `os:android,ios`
  - `-android` — exclude a word
- **Saves offers** with the star button, and opens the real Gemsloot offer window from any card.
- **Ascend tab and native Ascend page**
  - The Ascend tab lists every Ascend offer across all pages, with platform, offer type (all or games and apps), boost (all or boosted only), and rank filters (Gold, Silver, Bronze), sorting, and purchase-profit data.
  - On `/rewards/ascend`, a **LootLens bar** is added directly above the native offer grid. Its platform chips hide native cards that do not match. Select two chips to show cards for either platform. The offer type chips also hide casino and finance cards, and the boost chips show only boosted cards. The same filters are shared with the drawer's Ascend tab.
  - Native Ascend cards get a small badge with the best known profit (for example `+$4.01`) or the best "any purchase" payout (for example `ANY $20.00`).
  - The native grid filters the cards already loaded on the page. Scroll down to load more, or open the LootLens drawer to see the complete Ascend list.

## How the numbers work

- **Pays** is the milestone payout in USD, with any boost applied.
- **Spend** is parsed from the milestone name in USD. If the name has no price but Gemsloot provides a spend amount in the step data, that amount is used.
- **Profit** = Pays - Spend. **ROI** = Profit / Spend × 100.
- Milestones without a stated spend (most "make any purchase" steps) show **Spend not stated**. They can still be sorted by payout, but they cannot be ranked by profit.
- Specific packs, Nth-purchase milestones, subscription steps, and multi-day purchase requirements without a price go to **Milestones with no price** instead of "make any purchase".
- Some offers have boosted steps or a total that differs by a cent from the listed prize. The card's **Offer total** is the sum of all effective steps.
- **Boosted offers** are offers that Gemsloot marks with a boost badge or gives a `boost` / `boost_full` value. The **Boosted only** filter keeps them and hides the rest. The boosted payout is already included in **Pays**, **Profit**, and **Offer total**.
- Ads, surveys, and other non-purchase offers are not treated as purchase milestones.
- **Games & apps classification** — each offer gets a kind: game/app, casino, or finance.
  - Gemsloot category tags decide first: `casino` and `sweepstake` mean casino; `save` means finance.
  - Then LootLens checks the offer name, description, "to know" text, and step names for keywords. Casino examples: casino, slots, wager, sweepstakes, sportsbook, jackpot, real money. Finance examples: bank, checking, savings, deposit, credit card, credit score, loan, invest, crypto, insurance.
  - Offers that match nothing stay in games and apps. The check is a keyword estimate, not a perfect label. The "Games & apps" filter is off by default.

## Data, cache, and privacy

- Data comes from Gemsloot's public in-page API (`/_api/offer/list`, `/_api/offer/get_offer/...`, `/_api/cpi_rewards/init/...`) using the browser session you already have on `gemsloot.com`.
- The catalog is cached in `chrome.storage.local` for 6 hours. Use **Rescan** for fresh data.
- Saved offers and filter settings stay in local extension storage.
- The extension sends nothing to any other server, adds no analytics, and does not change or automate offers.

## Permissions

- `storage` — cache scanned offers, saved offers, and filter settings.
- `https://gemsloot.com/*` — run on Gemsloot and call its API from the page.
- `action` click handling uses the existing host access to toggle the drawer.

## Development

No dependencies are needed for the extension itself.

```bash
npm test          # 17 parser, filter, sorting, and formatting tests
npm run check     # syntax checks + tests
```

Files:

- `manifest.json`
- `src/core.js` — pure parsing, normalization, filtering, sorting
- `src/app.js` — content-script part 1: shared state, API scanning, cache, root UI shell and banner
- `src/ui.js` — content-script part 2: drawer controls, results and offer cards
- `src/ascend.js` — content-script part 3: native Ascend bar, card filtering, routing and init
- `src/background.js` — toolbar button toggle
- `content.css` — drawer/bar styles and native Ascend badge/filter styles
- `icons/` — toolbar and store icons
- `tests/core.test.js` — Node test suite

## Known limits

- The extension reads the rendered Gemsloot page and API. If Gemsloot changes its page markup or API, selectors may need an update.
- The native Ascend bar only hides cards that the page has loaded; it cannot force the page to fetch more. The LootLens Ascend list is complete.
- Profit is only calculated for USD amounts written in milestone names or supplied by Gemsloot's spend field. Other currencies, token counts, and unstated pack prices are left unranked.
- The "Games & apps" filter uses keywords, so a game that talks like a casino or bank can be hidden, and an unusual finance or casino offer with none of the keywords can stay visible. Search terms such as `-casino` or `-bank` can add your own exclusions.
- Not affiliated with Gemsloot. Check each offer's steps, time limit, and requirements on Gemsloot before starting it.
