/* Trading setups playbook — the content shown on the Setups tab.

   HOW TO ADD CONTENT
   Each setup has three lists: guidelines, notes and reminders.
   Add one line per item, in quotes, separated by commas. Example:

     guidelines: [
       "Mark the range high and low before the open",
       "Wait for a sweep of one side before looking for entry",
     ],

   Empty lists show as "Not added yet" on the Setups tab.
   `chart` is an optional default sample chart in this public repo (img/setups/).
   A chart uploaded on the Setups tab (kept in the private data repo) replaces it.
   `examples` (optional): worked examples, each { title, chart, points }, shown under the sample chart.
   `journalName` is the matching "Trade idea" name for the journal (not wired up yet). */
(function () {
  "use strict";

  ITJ.setups = {
    // General rules shown at the top of the Setups tab.
    rules: [
      "Always start with one setup (cover for both directions).",
    ],

    // Entry types: shared reminders shown under the rules. banned: true makes the card stand out.
    entryTypes: [
      {
        name: "Aggressive entry",
        banned: true,
        badge: "BANNED FOR NOW",
        summary: "Not waiting for a confirmed closed signal candle. May become an edge enhancement later, once there are concrete rules / a playbook.",
        items: [
          "Breakout / breakdown: intra-break entry.",
          "Swing / TFTS: automated or intra buy/sell order at a potential support/resistance level.",
        ],
      },
      {
        name: "Semi-aggressive entry",
        badge: "First Offer",
        summary: "Wait for a confirmed close signal candle (or candles).",
        items: [
          "Breakout / breakdown: box body close + wick close.",
          "Swing / TFTS: pivot close (bullish/bearish hammer or doji) + engulfing close.",
        ],
      },
      {
        name: "Transition entry",
        summary: "Wait for a consolidation / retest structure, or an engulfing candle (break of PCH/PCL).",
        items: [
          "Breakout / breakdown / TFTS: after the confirmed close signal, wait for a consolidation, then buy the intra-candle re-break of the same key level.",
          "Swing: bullish retest close (bullish/bearish hammer or doji) at previous resistance turned support.",
          "Engulfing candle: break of the previous candle high / low (PCH / PCL).",
        ],
      },
    ],

    groups: [
      {
        code: "IR",
        name: "Inside Range",
        description: "", // optional: when price is considered inside the range
        setups: [
          {
            id: "ir-range-trade",
            name: "Range Trade",
            journalName: "IR Range Trade Setup",
            chart: "img/setups/ir-range-trade.svg",
            guidelines: [
              "Prerequisites: multiple reactions at support and resistance; wide range points (a multiple of the 2R TP); easy navigation inside the range (VA).",
              "Buy on support: box breakout or fib support.",
              "Sell on resistance: box breakdown or fib resistance.",
              "Strong stacks at support (or resistance): key level, pivots, recent liquidity raid, psych level (whole number).",
              "Before entry, check there is an easy 1R to the midpoint and an easy 2R before the box top (box bottom for shorts).",
              "Only trade if there are clear volatility areas inside the range. Otherwise wait for price to go outside the range, or no trade.",
            ],
            notes: [
              "Can come with a raid to TSA, then a fib pullback or MA remount move.",
              "If price sets a trap and goes back into the range, watch the price action inside the range for a potential entry.",
              "Sometimes a swing transition forms inside the range trade.",
              "Navigation: support to midpoint to reverse fib; resistance to midpoint to fib.",
              "Breakdown transition: price either continues lower to fill a lower imbalance area, shifts into a sideways range, or breaks the trend shift line into a downtrend.",
            ],
            reminders: [
              "No clear volatility areas inside the range = no range trade.",
            ],
          },
          {
            id: "ir-fade-bounce",
            name: "Fade / Bounce (mean reversion)",
            journalName: "IR Fade / Bounce Setup",
            chart: "img/setups/ir-fade-bounce.svg",
            guidelines: [
              "Context: the macro and micro trend are both sideways (side on side), inside a wide range.",
              "Trigger move: price breaks out of the micro box but stays inside the bigger range.",
              "Trade 1: take the micro box break in its direction (breakout long, breakdown short), SL on the other side of the box.",
              "The break is too fast, too soon: about 1.5–2× your usual TP, covering the range in just a few candles instead of a trending move.",
              "Fade it at the major support or resistance level: sell the rally at strong resistance, buy the drop at strong support.",
              "Trade 2: enter the fade only once a trigger shows at that level.",
            ],
            notes: [
              "It works because price is still inside the range and the move happened too fast, so it tends to revert.",
              "Mark where price starts from (the micro box) so you can judge how far and how fast the move went.",
            ],
            reminders: [
              "No trigger at the major level = no fade.",
              "Only while price is still inside the bigger range.",
            ],
            examples: [
              {
                title: "Fade short, US30, 9 Dec 2026 US open (M15 + M1)",
                chart: "img/setups/ir-fade-short-example-us30.svg",
                points: [
                  "M15 context: price was rotating sideways before the open. At the session open it ran about 400 points in a few M1 candles (VA move). That's an extended move: too fast, too soon.",
                  "Raid high into a stack (tricon): reverse fib 0.618 to 0.786 of the move, the H1 parallel / trend shift line and the R3 pivot all sat around 50,925 to 50,950. Price spiked to 50,978 and got rejected.",
                  "Why the rejection was strong: the extended move ran straight into the H1 trend shift level.",
                  "M1 signal: price made a trend shift low (broke the last higher low at 50,844), then printed EOC signals on the lower high that failed under the stack.",
                  "Entry: market entry at 50,866 once price closed below the M1 MAs.",
                  "SL stack: above the MAs, the structure high and the parallel level (about 50,936, roughly 70 points of risk).",
                  "TP navigation: 1R toward R2 (about 50,796), 2R toward the fib 0.618 of the VA move (about 50,716), filling the M1 VA / imbalance.",
                  "Result: 2R was reached at about 50,726 before the session ended.",
                ],
              },
            ],
          },
          {
            id: "ir-fvg-inversion",
            name: "FVG Inversion",
            journalName: "IR FVG Inversion Setup",
            chart: "img/setups/ir-fvg-inversion.svg",
            guidelines: [
              "Range trade to potential continuation.",
              "Only take it with strong confluence inside the inversion levels: fib 0.618 to 0.786 lining up with the imbalance and value area (VA).",
              "Wait for price to break back through the FVG (inversion), then enter on the test of that zone.",
              "Entry is still inside the range, so the first 1R should sit within the box top area.",
              "Target 2R on the overshoot or a successful breakout of the range.",
            ],
            notes: [
              "FVG (fair value gap): the imbalance left behind when price moves fast in one direction.",
              "Inversion: price later breaks back through the FVG, so the gap flips role (resistance becomes support, or the reverse).",
              "Test: the pullback into the inverted FVG that holds from the other side. That is the entry area.",
              "Sample chart: SL below the 0.382 so that 1R lands near the box top (my reading of the slide).",
            ],
            reminders: [
              "No strong confluence in the inversion zone: wait for an OR transition or a raid high into a range trade.",
            ],
            examples: [
              {
                title: "FVG inversion long, NQ (US Tech 100), 10 Dec 2026 (M15 + M1)",
                chart: "img/setups/ir-fvg-inversion-long-example-nq.svg",
                points: [
                  "M15 context: price drifted down inside the range into M15 support (about 29,495), with an M15 FVG overhead at about 29,600 to 29,632.",
                  "Key level rejection: price swept below M15 support to about 29,468 and got rejected. RSI was oversold (under 30) at the low.",
                  "Why it moved: the M15 support bounce gives momentum. The run back up took only a few M1 candles.",
                  "M1 trigger: price re-broke the M1 FVG and held above the MAs, then an EOC signal printed.",
                  "Entry stacks: KL rejection + RSI oversold + above the MAs + M1 FVG re-break.",
                  "Entry: market entry at about 29,548.5 on the EOC signal.",
                  "SL stack: below the MAs and below the M1 parallel level (about 29,515.1, roughly 33 points of risk).",
                  "TP navigation: 50% sold at 1R (about 29,582), 50% sold at 2R (about 29,616) inside the M15 FVG. Result about 2.03R.",
                  "Agility: momentum moves off an M15 support rejection are very quick. Have the order, SL and 1R/2R ready before the signal; once EOC prints, act at market, don't wait for a better price.",
                ],
              },
            ],
          },
          {
            id: "ir-swing-continuation",
            name: "Swing Continuation (IR entry)",
            journalName: "IR Swing Continuation Setup",
            chart: "img/setups/ir-swing-continuation.svg",
            guidelines: [
              "Continuation of trend. Shown for longs; mirror it for shorts.",
              "Prerequisite: the range is either (a) coming from a previous uptrend that stalled for a while, or (b) showing bullish price action inside the range.",
              "Wait for a confirmed breakout of the range.",
              "Entry 1, Swing Confirmation: confirmed breakout -> swing -> swing confirmation. Used to get better pricing.",
              "Entry 2, Key Level Re-break: confirmed breakout -> swing -> re-break of the key level. A better swing entry because it also has momentum.",
              "Stacks should be present at the swing for the entry and the SL.",
            ],
            notes: [
              "TP navigation: if you get in at the swing, 1R will be easily hit.",
              "SL navigation: buying at the swing retest will lead to a cut at the stacks area.",
              "Sample chart: entry 1 puts the SL under the stacks; entry 2 keeps it at the range low. Targets at 1R and 2R.",
            ],
            reminders: [],
          },
        ],
      },
      {
        code: "OR",
        name: "Outside Range",
        description: "", // optional: when price is considered outside the range
        setups: [
          {
            id: "or-breakout-continuation",
            name: "Breakout / Breakdown Continuation",
            journalName: "OR Breakout / Breakdown Continuation Setup",
            chart: "img/setups/or-breakout-continuation.svg",
            guidelines: [
              "Continuation of trend: breakout continuation (long) or breakdown continuation (short) out of the current box.",
              "Entry 1, BCV (Breakout, Confirmation, Validation) candles:",
              "B: the breakout candle should ALWAYS be a confirmed close.",
              "C: intra confirmation candle, a retest of the strong key level stacks (only if pricing is good and stacks are present).",
              "V: intra validation candle, a break of the candle(s) high (low for shorts). That is the entry.",
              "Entry 2, breakout of the transition structure: after the break, wait for a small transition structure and enter on the box top re-break (box bottom for shorts).",
            ],
            notes: [
              "Use BCV when the breakout close candle already gives good pricing for both SL and TP.",
              "Use the transition break when you need a structure or added stacks for the cut (SL).",
            ],
            reminders: [
              "No confirmed breakout close = no BCV entry.",
            ],
          },
          {
            id: "or-swing-continuation",
            name: "Swing Continuation (OR entry)",
            journalName: "OR Swing Continuation Setup",
            chart: "img/setups/or-swing-continuation.svg",
            guidelines: [
              "Continuation of trend, entered outside the range.",
              "Entry: confirmed breakout -> swing -> swing confirmation.",
              "Use it when the initial breakout candle does not give good pricing to use the SL stacks.",
              "Initial SL at the box bottom (box top for shorts).",
              "After taking 1R, move the SL to the swing stacks.",
            ],
            notes: [
              "Once the SL sits at the swing, the runner can pay far more (slide example: R:R 1:6.7).",
            ],
            reminders: [
              "No confirmed breakout first = no swing continuation entry.",
            ],
          },
          {
            id: "or-extended-reversal",
            name: "Extended Move - Reversal",
            journalName: "OR Extended Move Reversal Setup",
            chart: "img/setups/or-extended-reversal.svg",
            guidelines: [
              "Mean reversion, OR reversal setup: price is trending (normal uptrend or downtrend) and suddenly rallies too fast, too soon.",
              "Look for a strong bearish divergence at the highs (bullish at the lows): price makes higher highs while the oscillator makes lower highs.",
              "Two possible outcomes: a PULLBACK (short-term counter move) or a REVERSAL.",
              "Pullback: no trend shift break yet. Reversal: trend shift in place.",
              "Entry on the trend shift break, SL beyond the extreme (stacks at the high or low).",
            ],
            notes: [
              "Can come with a raid to TSA, then a fib pullback or MA remount move.",
            ],
            reminders: [
              "Difficult trade due to its counter-trend nature.",
              "Timing is difficult: divergence can print at multiple points before it materializes.",
              "No trend shift break = treat it as a pullback only, not a reversal.",
            ],
          },
        ],
      },
    ],
  };
})();
