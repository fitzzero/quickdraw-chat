// The names of people, live. The list of boards needs them, and the panel in which
// somebody shares one.
import type { EntityOf } from "@fitzzero/quickdraw-core";
import {
  type EntitySnapshot,
  type Holding,
  type LiveStore,
  holdEntity,
} from "@fitzzero/quickdraw-core/client/core";
import { userContract } from "@project/shared";

export class People {
  private readonly held = new Map<string, Holding<EntitySnapshot<EntityOf<typeof userContract>>>>();

  /** `tell` hears whenever a name has come or changed. */
  constructor(
    private readonly store: LiveStore,
    private readonly tell: () => void,
  ) {}

  public nameOf(id: string): string {
    const person =
      this.held.get(id) ?? holdEntity(this.store, { contract: userContract, id }, this.tell);
    this.held.set(id, person);
    return person.current().data?.name ?? "Someone";
  }

  /** Whether every name has come that somebody asked for. */
  public get haveCome(): boolean {
    return [...this.held.values()].every((person) => !person.current().isLoading);
  }

  public release(): void {
    for (const person of this.held.values()) person.release();
    this.held.clear();
  }
}
