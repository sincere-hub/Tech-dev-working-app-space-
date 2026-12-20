
/* TD_DEVEN_MENTION_AVATAR_V1 */

import { GroupDevenAvatar } from "./GroupDeven.jsx";


/* TD_STABLE_MENTION_PANEL_V1 */
import { useLayoutEffect, useRef } from "react";
import "./chat-input-stability.css";
/* TD_DEVEN_GROUP_MENTIONS_V1 */
import { useMemo, useState } from "react";
import emojiData from "@emoji-mart/data";

const labels = {
  people: "People",
  nature: "Nature",
  foods: "Food",
  activity: "Activities",
  places: "Travel",
  objects: "Objects",
  symbols: "Symbols",
};

const blocked =
  /middle_finger|kiss|biting_lip|bikini|underwear|eggplant|peach|gun|bomb|dagger|hocho|crossed_swords|bow_and_arrow|smoking|cigarette|beer|wine_glass|cocktail|champagne|sake|tumbler_glass|clinking_glasses|syringe|drop_of_blood|coffin|headstone|skull|hankey|face_vomiting|underage|pill|face_with_symbols_on_mouth/i;

const base = [];
const tones = [];

for (const category of emojiData.categories) {
  if (!labels[category.id]) continue;

  for (const id of category.emojis) {
    const emoji = emojiData.emojis[id];

    if (!emoji || blocked.test(id)) continue;

    emoji.skins.forEach((skin, index) => {
      const entry = {
        native: skin.native,
        name: emoji.name,
        category: category.id,
        search: [
          emoji.name,
          id,
          ...(emoji.keywords || []),
        ].join(" ").toLowerCase(),
      };

      (index ? tones : base).push(entry);
    });
  }
}

const choices = [
  ...new Map(
    [...base, ...tones].map(item => [item.native, item])
  ).values(),
].slice(0, 2000);

const normalize = value =>
  String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

export function mentionPeople(employees) {
  const people = [
    ...new Map(
      employees
        .filter(person => person.id && person.display_name)
        .map(person => [person.id, person])
    ).values(),
  ];

  const handle = person =>
    normalize(person.display_name)
      .replace(/[^\p{L}\p{N}_]/gu, "") || "employee";

  const counts = new Map();

  people.forEach(person => {
    const name = handle(person);
    counts.set(name, (counts.get(name) || 0) + 1);
  });

  return people
    .map(person => ({
      ...person,
      handle:
        handle(person) +
        (
          counts.get(handle(person)) > 1
            ? `_${String(person.id).replace(/[^a-z0-9]/gi, "")}`
            : ""
        ),
    }))
    .sort((a, b) =>
      a.display_name.localeCompare(b.display_name)
    );
}

export function mentionRange(text, caret) {
  const match = text
    .slice(0, caret)
    .match(/(?:^|[\s(])@([\p{L}\p{N}_]*)$/u);

  if (!match) return null;

  const start = caret - match[1].length - 1;

  const rest = text
    .slice(caret)
    .match(/^[\p{L}\p{N}_]*/u)[0];

  return {
    start,
    end: caret + rest.length,
    query: normalize(match[1]),
  };
}

export function useChatTools({
      allowDeven = false,
  draft,
  setDraft,
  input,
  employees,
  busy,
}) {
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [hidden, setHidden] = useState("");
  const [note, setNote] = useState("");

  const people = useMemo(
    () => {
      const members = mentionPeople(employees);

      if (!allowDeven) return members;

      return [
        {
          id: "techdev-deven-assistant",
          display_name: "Deven · AI Assistant",
          handle: "Deven"
        },
        ...members.filter(person =>
          person.handle.toLowerCase() !== "deven"
        )
      ];
    },
    [employees, allowDeven]
  );

  const range = mentionRange(draft, caret);
  const signature = range ? `${draft}:${caret}` : "";

  const open = Boolean(
    range && signature !== hidden && !busy
  );

  const suggestions = open
    ? people
        .filter(person =>
          normalize(
            `${person.display_name} ${person.handle}`
          ).includes(range.query)
        )
        .slice(0, 8)
    : [];

  const selected = suggestions.length
    ? active % suggestions.length
    : 0;

  function replace(start, end, text) {
    if (busy) return;

    const next =
      draft.slice(0, start) +
      text +
      draft.slice(end);

    if (next.length > 2000) {
      setNote(
        "This would exceed the 2,000-character message limit."
      );
      return;
    }

    const position = start + text.length;

    setDraft(next);
    setCaret(position);
    setHidden(`${next}:${position}`);
    setNote("");

    
    const editor = input.current;

    if (
      editor &&
      document.activeElement !== editor
    ) {
      editor.focus({ preventScroll: true });
    }

    window.requestAnimationFrame(() => {

      if (
        editor &&
        input.current === editor &&
        document.activeElement === editor
      ) {

        editor.setSelectionRange(
          position,
          position
        );

      }

    });

  }

  function choose(person) {
    if (range) {
      replace(
        range.start,
        range.end,
        `@${person.handle} `
      );
    }
  }

  return {
    open,
    suggestions,
    selected,
    note,
    choose,

    change(event) {
      setDraft(event.target.value);
      setCaret(event.target.selectionStart);
      setActive(0);
      setHidden("");
      setNote("");
    },

    select(event) {
      setCaret(event.currentTarget.selectionStart);
    },

    keyDown(event) {
      if (event.nativeEvent.isComposing) return;

      if (open && event.key === "Escape") {
        event.preventDefault();
        setHidden(signature);
        return;
      }

      if (!open || !suggestions.length) return;

      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp"
      ) {
        event.preventDefault();

        setActive(value =>
          (
            value +
            (
              event.key === "ArrowDown"
                ? 1
                : suggestions.length - 1
            )
          ) % suggestions.length
        );
      } else if (
        ["Enter", "Tab"].includes(event.key) &&
        !event.shiftKey
      ) {
        event.preventDefault();

        if (!event.repeat) {
          choose(suggestions[selected]);
        }
      }
    },

    emoji(native) {
      replace(
        input.current?.selectionStart ?? draft.length,
        input.current?.selectionEnd ?? draft.length,
        native
      );
    },
  };
}

export function MentionText({ text, employees }) {
  const people = useMemo(
    () =>
      new Map(
        mentionPeople(employees).map(person => [
          person.handle,
          person,
        ])
      ),
    [employees]
  );

  const value = String(text || "");
  const pieces = [];
  const pattern = /(^|[\s(])(@[\p{L}\p{N}_]+)/gu;

  let match;
  let cursor = 0;

  while ((match = pattern.exec(value))) {
    const start = match.index + match[1].length;

    const person = people.get(
      normalize(match[2].slice(1))
    );

    if (!person) continue;

    pieces.push(value.slice(cursor, start));

    pieces.push(
      <strong
        className="lc-mention"
        title={person.display_name}
        key={start}
      >
        {match[2]}
      </strong>
    );

    cursor = start + match[2].length;
  }

  pieces.push(value.slice(cursor));

  return pieces;
}

export default function ChatTools({
  tools,
  emojiOpen,
  busy,
}) {

    const popup = useRef(null);

    const suggestionKey = tools.suggestions
      .map(person => person.id)
      .join("|");

    useLayoutEffect(() => {

      const panel = popup.current;

      if (!panel || !tools.open) return;

      const viewport = window.visualViewport;

      let frame = 0;

      function measure() {

        frame = 0;

        const composer = panel.closest(
          ".td-chat-composer"
        );

        const room = panel.closest(
          ".td-chat-room"
        );

        if (!composer || !room) return;

        const top = Math.max(
          room.getBoundingClientRect().top,
          viewport?.offsetTop || 0
        );

        const bottom =
          composer.getBoundingClientRect().top;

        const available = Math.max(
          0,
          Math.floor(bottom - top - 12)
        );

        panel.style.setProperty(
          "--td-mention-max-height",
          Math.min(360, available) + "px"
        );

      }

      function schedule() {

        if (!frame) {

          frame = requestAnimationFrame(measure);

        }

      }

      // Always start with the first matching employee.

      panel.scrollTop = 0;

      measure();

      window.addEventListener("resize", schedule);

      viewport?.addEventListener("resize", schedule);
      viewport?.addEventListener("scroll", schedule);

      return () => {

        cancelAnimationFrame(frame);

        window.removeEventListener(
          "resize",
          schedule
        );

        viewport?.removeEventListener(
          "resize",
          schedule
        );

        viewport?.removeEventListener(
          "scroll",
          schedule
        );

        panel.style.removeProperty(
          "--td-mention-max-height"
        );

      };

    }, [tools.open, suggestionKey, emojiOpen]);

    useLayoutEffect(() => {

      const panel = popup.current;

      if (!panel || !tools.open) return;

      const selected = panel.querySelector(
        '[aria-selected="true"]'
      );

      if (!selected) return;

      const bounds = panel.getBoundingClientRect();
      const row = selected.getBoundingClientRect();

      // Scroll only the suggestions.
      // Never scroll or reposition the entire phone screen.

      if (tools.selected === 0) {

        panel.scrollTop = 0;

      } else if (row.bottom > bounds.bottom) {

        panel.scrollTop +=
          row.bottom - bounds.bottom + 6;

      } else if (row.top < bounds.top) {

        panel.scrollTop -=
          bounds.top - row.top + 6;

      }

    }, [tools.open, tools.selected, suggestionKey]);


  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [limit, setLimit] = useState(80);

  const filtered = choices.filter(item =>
    (
      category === "all" ||
      item.category === category
    ) &&
    item.search.includes(search.trim().toLowerCase())
  );

  return (
    <div
      ref={popup}
     className={"lc-tools" + (
       tools.open ? " td-mentions-open" : ""
     )}
      hidden={!tools.open && !emojiOpen && !tools.note}
    >
      {tools.open && (
        <div
          className="lc-mentions"
          role="listbox"
          id="lc-mention-list"
          aria-label="Mention someone"
        >
          <small>
            Choose a person or assistant · Enter or Tab to select
          </small>

          {!tools.suggestions.length && (
            <p>No matching person or assistant.</p>
          )}

          {tools.suggestions.map((person, index) => (
            <button
              type="button"
              role="option"
              aria-selected={index === tools.selected}
              className={
                index === tools.selected
                  ? "is-selected"
                  : ""
              }
              id={`lc-mention-${index}`}
              key={person.id}
              onPointerDown={event => {
      event.preventDefault();
    }}
    onMouseDown={event => event.preventDefault()}
              onClick={() => tools.choose(person)}
            >
              
    {person.id === "techdev-deven-assistant" ? (

      <span className="td-deven-mention-entry">

        <GroupDevenAvatar/>

        <span className="td-deven-mention-copy">

          <strong>Deven</strong>

          <small>@Deven · AI Assistant</small>

        </span>

      </span>

    ) : (

      <>
        <strong>{person.display_name}</strong>
        <span>@{person.handle}</span>
      </>

    )}

            </button>
          ))}
        </div>
      )}

      {emojiOpen && (
        <section
          className="lc-emoji-panel"
          aria-label="Emoji picker"
        >
          <header>
            <strong>Emoji</strong>

            <small>
              {choices.length.toLocaleString()} choices
              {" · "}includes skin tones
            </small>
          </header>

          <input
            type="search"
            aria-label="Search emojis"
            placeholder="Search: smile, thanks, celebration…"
            value={search}
            disabled={busy}
            onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
              }
            }}
            onChange={event => {
              setSearch(event.target.value);
              setLimit(80);
            }}
          />

          <div
            className="lc-emoji-categories"
            role="group"
            aria-label="Emoji categories"
          >
            {Object.entries({
              all: "All",
              ...labels,
            }).map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-pressed={category === id}
                disabled={busy}
                onClick={() => {
                  setCategory(id);
                  setLimit(80);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className="lc-emoji-grid"
            role="group"
            aria-label="Choose an emoji"
          >
            {filtered.slice(0, limit).map(item => (
              <button
                type="button"
                key={item.native}
                title={item.name}
                aria-label={`Insert ${item.name} ${item.native}`}
                disabled={busy}
                onMouseDown={event => event.preventDefault()}
                onClick={() => tools.emoji(item.native)}
              >
                {item.native}
              </button>
            ))}
          </div>

          {!filtered.length && (
            <p>No matching emojis.</p>
          )}

          {filtered.length > limit && (
            <button
              type="button"
              className="lc-more-emoji"
              disabled={busy}
              onClick={() => setLimit(value => value + 80)}
            >
              Show more · {filtered.length - limit} remaining
            </button>
          )}
        </section>
      )}

      {tools.note && (
        <p className="lc-error" role="status">
          {tools.note}
        </p>
      )}
    </div>
  );
}