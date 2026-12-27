-- What somebody calls a key for their agents, and when one used it last. The key
-- itself is a row in "sessions", and this goes with it
-- (apps/api/src/auth/board-keys.ts).
-- CreateTable
CREATE TABLE "board_keys" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "last_used_at" TIMESTAMP(3),

    CONSTRAINT "board_keys_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "board_keys" ADD CONSTRAINT "board_keys_id_fkey" FOREIGN KEY ("id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
