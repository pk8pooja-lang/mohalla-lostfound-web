// Registers this site's operations with the agent runtime. Only the names in
// agent-manifest.json "actions.agentTools" become tools, called website_<name>.
//
// Design rule: the assistant never receives a secret. It can search, and it can open the
// claim or report form on the page, but the proof answer and the finder's contact are typed
// by the visitor into the page's own form and never pass through the model.
import { App } from "./script.js";
import { CATEGORIES } from "./js/board.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.searchAction());
    actions.register(SiteActions.claimAction());
    actions.register(SiteActions.reportAction());
  }

  static searchAction() {
    return {
      name: "search_items",
      description: "Search this site's board of found items. Call it before answering about what has been found here, and again in each turn that needs it. Optional words match the title, description, category and place; leave both empty to list everything. Returns this site's name and link, today's date, the other lost-and-found sites with their links, and the matching items with id, title, category, place, date, public description and proof question. It never returns proof answers or contact details. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          text: { type: "string", maxLength: 120, description: "Words describing the item, such as 'black wallet'. Optional." },
          category: { type: "string", enum: ["any", ...CATEGORIES], description: "Limit to one category. Optional." },
        },
      },
      execute: SiteActions.search,
    };
  }

  static search(args) {
    return App.page.getState(args);
  }

  static claimAction() {
    return {
      name: "open_claim_form",
      description: "Call it only when the visitor says an item on THIS site is theirs, with its id from website_search_items. It opens that item's claim form on the page and scrolls to it. The visitor then types the answer to the proof question in the form themselves. Never ask for the answer or the contact, and never guess them. Returns ok with the item, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 20, description: "The item id from website_search_items." },
        },
      },
      execute: SiteActions.openClaim,
    };
  }

  static openClaim(args) {
    return App.page.openClaim(args.id);
  }

  static reportAction() {
    return {
      name: "open_report_form",
      description: "Call it only when the visitor says they found something and wants to list it on THIS site. It opens the report form on the page and fills in the public details the visitor gave. The visitor types the secret proof answer and their contact into the form themselves: never ask for them and never put them in a call. Returns ok or a refusal.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          title: { type: "string", maxLength: 80, description: "Short name of the item, such as 'Green dupatta'." },
          category: { type: "string", enum: CATEGORIES, description: "The closest category." },
          place: { type: "string", maxLength: 80, description: "Where it was found." },
          description: { type: "string", maxLength: 300, description: "Public description, without the secret detail." },
          proofQuestion: { type: "string", maxLength: 120, description: "A question only the owner can answer, such as 'What is written inside the cover?'. Optional: the visitor can write it." },
        },
      },
      execute: SiteActions.openReport,
    };
  }

  static openReport(args) {
    return App.page.openReport(args);
  }
}

export const registerActions = SiteActions.registerActions;
