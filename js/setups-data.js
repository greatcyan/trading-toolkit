/* Trading setups playbook — the content shown on the Setups tab.

   HOW TO ADD CONTENT
   Each setup has three lists: guidelines, notes and reminders.
   Add one line per item, in quotes, separated by commas. Example:

     guidelines: [
       "Mark the range high and low before the open",
       "Wait for a sweep of one side before looking for entry",
     ],

   Empty lists show as "Not added yet" on the Setups tab.
   `journalName` is the matching "Trade idea" name for the journal (not wired up yet). */
(function () {
  "use strict";

  ITJ.setups = {
    // General rules shown at the top of the Setups tab.
    rules: [
      "Always start with one setup (cover for both directions).",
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
            guidelines: [],
            notes: [],
            reminders: [],
          },
          {
            id: "ir-fade-bounce",
            name: "Fade / Bounce",
            journalName: "IR Fade / Bounce Setup",
            guidelines: [],
            notes: [],
            reminders: [],
          },
          {
            id: "ir-fvg-inversion",
            name: "FVG Inversion",
            journalName: "IR FVG Inversion Setup",
            guidelines: [],
            notes: [],
            reminders: [],
          },
          {
            id: "ir-swing-continuation",
            name: "Swing Continuation (IR entry)",
            journalName: "IR Swing Continuation Setup",
            guidelines: [],
            notes: [],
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
            guidelines: [],
            notes: [],
            reminders: [],
          },
          {
            id: "or-swing-continuation",
            name: "Swing Continuation (OR entry)",
            journalName: "OR Swing Continuation Setup",
            guidelines: [],
            notes: [],
            reminders: [],
          },
          {
            id: "or-extended-reversal",
            name: "Extended Move - Reversal",
            journalName: "OR Extended Move Reversal Setup",
            guidelines: [],
            notes: [],
            reminders: [],
          },
        ],
      },
    ],
  };
})();
