// The names and the faces of people, live: whose board it is, who may come to it, and who has written
// something.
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
    return this.personAt(id)?.name ?? meanwhile;
  }

  /** The address of their picture, if they have one. */
  public faceOf(id: string, meanwhile: string | null = null): string | null {
    const person = this.personAt(id);
    return person === undefined ? meanwhile : person.image;
  }

  private personAt(id: string): EntityOf<typeof userContract> | undefined {
    const person =
      this.held.get(id) ?? holdEntity(this.store, { contract: userContract, id }, this.tell);
    this.held.set(id, person);
    return person.current().data;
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
