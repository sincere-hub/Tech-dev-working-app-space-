
/* TD_PHONE_BACK_KEYBOARD_SAFE_V2 */

import { useEffect, useRef } from "react";

const MARKER = "__tdPhoneBackGuard";

function isPhone() {

  return (
    /Android|iPhone|iPod/i.test(navigator.userAgent || "") ||
    navigator.userAgentData?.mobile === true ||
    window.matchMedia(
      "(max-width: 767px) and (pointer: coarse)"
    ).matches
  );

}

function isEditing() {

  return Boolean(
    document.activeElement?.matches(
      'input,textarea,[contenteditable="true"]'
    )
  );

}

export default function usePhoneBackNavigation({
  enabled,
  onBack
}) {

  const callback = useRef(onBack);

  callback.current = onBack;

  useEffect(() => {

    if (!enabled || !isPhone()) return;

    let live = true;
    let timer;
    let pending = false;

    function arm() {

      if (!live) return;

      if (window.history.state?.[MARKER]) {

        pending = false;
        return;

      }

      try {

        window.history.pushState(

          {
            ...(window.history.state || {}),
            [MARKER]: true
          },

          "",
          window.location.href

        );

        pending = false;

      } catch {}

    }

    function keyboardOpen() {

      return Boolean(

        document.querySelector(
          ".td-chat-keyboard-open"
        ) ||

        (
          isEditing() &&
          window.visualViewport &&
          window.innerHeight -
            window.visualViewport.height > 120
        )

      );

    }

    function scheduleArm() {

      clearTimeout(timer);

      timer = setTimeout(() => {

        if (!live) return;

        if (keyboardOpen()) {

          pending = true;
          return;

        }

        arm();

      }, 350);

    }

    function handlePopState(event) {

      if (!live || event.state?.[MARKER]) {
        return;
      }

      // Do not close, blur or refocus the keyboard.
      // Let the phone manage its own keyboard.

      if (keyboardOpen()) {

        pending = true;
        scheduleArm();

        return;

      }

      arm();

      callback.current?.();

    }

    function activate(event) {

      if (!event.isTrusted) return;

      if (
        event.target?.closest?.(
          'input,textarea,[contenteditable="true"]'
        ) ||
        isEditing()
      ) {

        return;

      }

      arm();

    }

    function viewportChanged() {

      if (pending && !keyboardOpen()) {

        scheduleArm();

      }

    }

    window.addEventListener(
      "popstate",
      handlePopState
    );

    document.addEventListener(
      "click",
      activate,
      true
    );

    document.addEventListener(
      "focusout",
      viewportChanged
    );

    window.visualViewport?.addEventListener(
      "resize",
      viewportChanged
    );

    if (
      !isEditing() &&
      (
        !navigator.userActivation ||
        navigator.userActivation.hasBeenActive
      )
    ) {

      arm();

    }

    return () => {

      live = false;

      clearTimeout(timer);

      window.removeEventListener(
        "popstate",
        handlePopState
      );

      document.removeEventListener(
        "click",
        activate,
        true
      );

      document.removeEventListener(
        "focusout",
        viewportChanged
      );

      window.visualViewport?.removeEventListener(
        "resize",
        viewportChanged
      );

    };

  }, [enabled]);

}
