// What this site shares with other agent sites through its action bridge.
// A hidden frame on this site's origin loads this file when another site's assistant asks
// this site's network. It has no page, so it uses only the board's data and rules.
//
// Shared: a read of the public board (anyone may call it: it returns exactly what the
// public page shows) and the claim write (only the sibling sites listed in data.js).
import { Board, CATEGORIES } from "../js/board.js";
import { SITE } from "../js/data.js";
import { ClaimWindow } from "./claim-window.js";

class BridgeActions {
  /** Every site, for a read that returns only what the public page already shows. */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.searchAction());
    actions.register(ClaimWindow.definition());
  }

  static searchAction() {
    return {
      name: "search_items",
      description: "Search this site's board of found items. Call it before answering about what has been found here. Optional words match the title, description, category and place. Returns this site's name and link, today's date, and the matching items with id, title, category, place, date, public description and proof question. Never returns proof answers or contact details. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          text: { type: "string", maxLength: 120, description: "Words describing the item, such as 'black wallet'. Optional." },
          category: { type: "string", enum: ["any", ...CATEGORIES], description: "Limit to one category. Optional." },
        },
      },
      execute: BridgeActions.search,
    };
  }

  static search(args) {
    // A fresh board: the frame has no page and cannot see what one visitor reported in
    // their own browser, so only this site's published list is shared.
    const board = new Board(SITE, null);
    const items = board.search(args);
    return {
      site: { name: SITE.name, place: SITE.place, url: SITE.url },
      today: board.clock(),
      matches: items.length,
      items,
    };
  }
}

export const registerActions = BridgeActions.registerActions;
