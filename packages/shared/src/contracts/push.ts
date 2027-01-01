// The contract of pushService: quickdraw's push kit, with its admin screen.

import { defineContract, push } from "@fitzzero/quickdraw-core";

export const pushContract = defineContract("pushService", {
  describe:
    "The Web Push endpoints of the caller's browsers, which get a notification of each new message while the user is away.",
  entity: push.entity,
  methods: { ...push.contract({ admin: true }) },
});
