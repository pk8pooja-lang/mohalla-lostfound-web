// The claim, made in a window on THIS site. Another site's assistant starts it, but the
// visitor types the proof answer here, and the finder's contact is shown here. The calling
// chat gets only a reference and what was done, never the answer or the contact.
import { Board, MAX_WRONG } from "../js/board.js";
import { SITE } from "../js/data.js";

export class ClaimWindow {
  /** Only this site's sibling sites may start a claim. Never "*". */
  static CALLERS = SITE.peers.map((peer) => peer.origin);

  static definition() {
    return {
      name: "claim_item",
      description: "Start a claim for one item on this site, with its id from search_items. A window opens on this site where the visitor reads the proof question and types the answer themselves; if it is right, the finder's contact is shown in that window only. Never ask the visitor for the answer or the contact. It returns only after the visitor finishes or cancels there: ok true means the claim was verified and the contact was shown to the visitor, with a reference. Otherwise ok false with a reason.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: ClaimWindow.CALLERS,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 20, description: "The item id from search_items." },
        },
      },
      execute: ClaimWindow.start,
    };
  }

  static start(args, context) {
    const board = new Board(SITE, null);
    const problem = board.claimProblem(args.id);
    if (problem) {
      return { ok: false, reason: problem };
    }
    const state = { board, id: args.id, item: board.find(args.id), caller: ClaimWindow.hostOf(context?.callerOrigin), done: false };
    return new Promise((resolve) => {
      state.resolve = resolve;
      ClaimWindow.show(state);
    });
  }

  static show(state) {
    document.title = SITE.name;
    document.body.style.setProperty("--brand", SITE.color);
    document.body.style.setProperty("--brand-dark", SITE.colorDark);
    document.body.style.setProperty("--brand-soft", SITE.colorSoft);
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);
    const root = ClaimWindow.el("main", "", "win");
    state.root = root;
    const head = ClaimWindow.el("h1", SITE.name);
    head.style.fontSize = "1.3rem";
    root.append(
      head,
      ClaimWindow.el("p", `The assistant on ${state.caller} asked us to start this claim. Type your answer here, not in the chat. Nothing you type here is sent to the chat or to any AI.`),
      ClaimWindow.summary(state),
      ClaimWindow.form(state),
    );
    document.body.append(root);
    state.input.focus();
  }

  static summary(state) {
    const item = Board.publicView({ ...state.item, source: "listed" }, SITE.name);
    const box = ClaimWindow.el("section", "", "panel");
    box.append(
      ClaimWindow.el("strong", item.title),
      ClaimWindow.el("span", `${item.category} · ${item.place} · found ${item.foundOn}`),
      ClaimWindow.el("span", item.description),
    );
    return box;
  }

  static form(state) {
    const form = ClaimWindow.el("form", "", "panel");
    form.noValidate = true;
    const label = ClaimWindow.el("label", state.item.proofQuestion);
    label.htmlFor = "answer";
    label.style.fontWeight = "600";
    const input = document.createElement("input");
    input.id = "answer";
    input.autocomplete = "off";
    input.maxLength = 80;
    state.input = input;
    const message = ClaimWindow.el("p", "", "msg");
    message.setAttribute("role", "alert");
    const check = ClaimWindow.el("button", "Check my answer", "btn");
    check.type = "submit";
    const cancel = ClaimWindow.el("button", "Cancel", "btn secondary");
    cancel.type = "button";
    const actions = ClaimWindow.el("div", "", "actions");
    actions.append(check, cancel);
    form.append(label, input, message, actions);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (state.done) {
        return;
      }
      const result = await state.board.claim(state.id, input.value);
      if (result.ok) {
        ClaimWindow.reveal(state, result);
      } else if (state.board.claimProblem(state.id)) {
        ClaimWindow.finish(state, { ok: false, reason: `The visitor could not prove ownership in ${MAX_WRONG} tries. Nothing was revealed.` }, "Too many wrong answers. Please visit the desk of this place in person.");
      } else {
        message.textContent = result.reason;
        input.focus();
      }
    });
    cancel.addEventListener("click", () => {
      ClaimWindow.finish(state, { ok: false, reason: "The visitor cancelled in this site's window. Nothing was revealed." }, "Cancelled. Nothing was revealed. You can close this window.");
    });
    return form;
  }

  static reveal(state, result) {
    const box = ClaimWindow.el("section", "", "panel");
    box.append(
      ClaimWindow.el("h2", "Correct. This is yours."),
      ClaimWindow.el("p", `The finder left this contact for "${result.title}":`),
      ClaimWindow.el("p", result.contact, "contact"),
      ClaimWindow.el("p", "Copy it now. It is shown only in this window and the chat will not see it."),
    );
    const done = ClaimWindow.el("button", "I have noted it. Close", "btn");
    done.type = "button";
    done.addEventListener("click", () => {
      ClaimWindow.finish(state, {
        ok: true,
        reference: `CLAIM-${state.id.toUpperCase()}`,
        summary: `Ownership of "${result.title}" was verified on ${SITE.name}. The finder's contact was shown to the visitor in this site's window and is not shared with the chat.`,
      }, "You can close this window.");
    });
    state.root.querySelector("form").replaceWith(box, done);
  }

  static finish(state, value, text) {
    if (state.done) {
      return;
    }
    state.done = true;
    state.root.replaceChildren(ClaimWindow.el("p", text, "panel"));
    state.resolve(value);
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  static el(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) {
      node.className = className;
    }
    return node;
  }
}
