// The names of people, live: whose board it is, who may come to it, and who has written something.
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

  /** `meanwhile` stands there until the name has come. */
  public nameOf(id: string, meanwhile = "Someone"): string {
    const person =
      this.held.get(id) ?? holdEntity(this.store, { contract: userContract, id }, this.tell);
    this.held.set(id, person);
    return person.current().data?.name ?? meanwhile;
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
