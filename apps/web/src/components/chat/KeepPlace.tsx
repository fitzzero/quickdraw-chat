import * as React from "react";

export interface KeepPlaceProps {
  /** What scrolls. */
  list: React.RefObject<HTMLElement | null>;
  /** What people read: one element after the other, each with a key. */
  children: React.ReactNode;
}

/** Something in view, and how far down the screen it stood. */
interface Place {
  readonly element: Element;
  readonly top: number;
}

/**
 * Leaves what somebody reads where it is on the screen while the list changes
 * above it: older messages come in, a button goes, a message is deleted.
 *
 * The place is "this message, so many pixels down", never a height added up,
 * so it doesn't matter what changed. Some browsers do the same by themselves
 * once a list is scrolled a little, but none at its very top, and Safari never.
 *
 * A class, because a hook can't look at the page right before it changes.
 */
export class KeepPlace extends React.Component<KeepPlaceProps> {
  private readonly content = React.createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(): readonly Place[] {
    const view = this.props.list.current?.getBoundingClientRect();
    if (view === undefined) return [];
    return [...(this.content.current?.children ?? [])].flatMap((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > view.top && top < view.bottom ? [{ element, top }] : [];
    });
  }

  componentDidUpdate(
    _previous: KeepPlaceProps,
    _previousState: unknown,
    places: readonly Place[],
  ): void {
    const list = this.props.list.current;
    // the topmost of them that is still there
    const place = places.find(({ element }) => element.isConnected);
    if (list === null || place === undefined) return;
    const moved = place.element.getBoundingClientRect().top - place.top;
    // setting it at all would stop a smooth scroll on its way
    if (moved !== 0) list.scrollTop += moved;
  }

  render(): React.ReactNode {
    return <div ref={this.content}>{this.props.children}</div>;
  }
}
