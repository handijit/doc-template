import { act, fireEvent, render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";

/** The few user actions the editor tests take, each through React's act. */
type User = {
  click: (element: Element) => Promise<void>;
  /** Types `text` at the end of a field's value. */
  type: (
    element: HTMLInputElement | HTMLTextAreaElement,
    text: string
  ) => Promise<void>;
  /** ⌘/Ctrl + Enter on the focused element. */
  modEnter: () => Promise<void>;
};

const user: User = {
  click: async (element) => {
    await act(async () => {
      fireEvent.click(element);
      // The editor saves, then publishes: let both promises settle.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  },
  type: async (element, text) => {
    await act(async () => {
      fireEvent.change(element, { target: { value: element.value + text } });
      await Promise.resolve();
    });
  },
  modEnter: async () => {
    await act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Enter",
        ctrlKey: true,
      });
      await Promise.resolve();
    });
  },
};

/** A clean page before each test: no theme, no platform left by the last one. */
const prepareDom = (): void => {
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-platform");
};

/** Renders a tree and hands back the user actions with Testing Library's queries. */
const renderDom = (tree: ReactElement): RenderResult & { user: User } => ({
  ...render(tree),
  user,
});

export { prepareDom, renderDom };
